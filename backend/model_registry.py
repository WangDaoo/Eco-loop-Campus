"""Validated local artifacts, immutable deployment history and per-process serving state."""

import hashlib
import json
from pathlib import Path
import threading

from fastapi import APIRouter, Header, HTTPException
import numpy as np

from campus_operations import camelize, one, query, text

MODEL_LOCK = 737418299417


def checksum(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


class Registry:
    def __init__(self, directory, loader, class_keys, connect, getdb):
        self.directory = Path(directory).resolve()
        self.loader = loader
        self.class_keys = list(class_keys)
        self.connect = connect
        self.getdb = getdb
        self.lock = threading.RLock()
        self.cached = None
        self.cached_key = None
        self.serving = None

    def path(self, name):
        if (
            not isinstance(name, str)
            or len(name) > 180
            or Path(name).name != name
            or Path(name).suffix not in (".h5", ".keras")
        ):
            raise HTTPException(400, "INVALID_MODEL_ARTIFACT")
        path = (self.directory / name).resolve()
        if not path.is_relative_to(self.directory) or not path.is_file():
            raise HTTPException(404, "MODEL_ARTIFACT_NOT_FOUND")
        return path

    def inspect(self, name, expected_hash=None):
        path = self.path(name)
        digest = checksum(path)
        if expected_hash and digest != expected_hash:
            raise HTTPException(409, "MODEL_ARTIFACT_CHANGED")
        try:
            candidate = self.loader(str(path))
            if tuple(candidate.input_shape) != (None, 224, 224, 3) or tuple(
                candidate.output_shape
            ) != (None, len(self.class_keys)):
                raise ValueError("shape")
            scores = np.asarray(
                candidate.predict(
                    np.zeros((1, 224, 224, 3), dtype=np.float32), verbose=0
                ),
                dtype=float,
            ).reshape(-1)
            if (
                len(scores) != len(self.class_keys)
                or not np.isfinite(scores).all()
                or ((scores < 0) | (scores > 1)).any()
            ):
                raise ValueError("output")
        except Exception as error:
            raise HTTPException(400, "MODEL_VALIDATION_FAILED") from error
        if checksum(path) != digest:
            raise HTTPException(409, "MODEL_ARTIFACT_CHANGED")
        return candidate, digest

    def resolve(self):
        url = self.getdb()
        if not url:
            return None
        with self.connect(url) as connection:
            rows = query(
                connection,
                "select v.*,d.id as deployment_id from model_runtime_state s join model_deployments d on d.id=s.deployment_id join model_versions v on v.id=d.version_id where s.id='default'",
            )
        if not rows:
            return None
        version = rows[0]
        path = self.path(version["artifact_name"])
        stat = path.stat()
        key = (
            version["deployment_id"],
            version["id"],
            version["sha256"],
            stat.st_size,
            stat.st_mtime_ns,
        )
        with self.lock:
            if key != self.cached_key:
                if version["class_keys"] != self.class_keys:
                    raise HTTPException(409, "MODEL_CLASSES_MISMATCH")
                candidate, _ = self.inspect(version["artifact_name"], version["sha256"])
                self.cached = candidate
                self.cached_key = key
                self.serving = {
                    "versionId": version["id"],
                    "name": version["name"],
                    "deploymentId": version["deployment_id"],
                    "sha256": version["sha256"],
                }
            return self.cached, dict(self.serving)

    def log_inference(self, version, user_id, image_bytes, result, latency_ms):
        with self.connect(self.getdb()) as connection:
            row = one(
                connection,
                "insert into model_inference_events(version_id,user_id,image_hash,predicted_class,confidence,latency_ms) values(%s,%s,%s,%s,%s,%s) returning id",
                (
                    version["versionId"],
                    user_id,
                    hashlib.sha256(image_bytes).hexdigest(),
                    result["class"],
                    result["confidence"],
                    latency_ms,
                ),
            )
        return row["id"]

    def router(self, require_admin):
        router = APIRouter()

        @router.get("/api/admin/models")
        def overview(authorization: str | None = Header(default=None)):
            require_admin(authorization)
            with self.connect(self.getdb()) as connection:
                versions = query(
                    connection,
                    "select v.*,(select count(*) from model_inference_events e where e.version_id=v.id) as inference_count,(select avg(confidence) from model_inference_events e where e.version_id=v.id) as mean_confidence,(select avg(latency_ms) from model_inference_events e where e.version_id=v.id) as mean_latency_ms from model_versions v order by v.created_at desc",
                )
                deployments = query(
                    connection,
                    "select d.*,v.name from model_deployments d join model_versions v on v.id=d.version_id order by d.id desc",
                )
                active = query(
                    connection,
                    "select deployment_id from model_runtime_state where id='default'",
                )
            artifacts = [
                {"name": p.name, "size": p.stat().st_size}
                for p in (self.directory.iterdir() if self.directory.is_dir() else [])
                if p.is_file()
                and p.suffix in (".h5", ".keras")
                and p.resolve().is_relative_to(self.directory)
            ]
            return {
                "data": {
                    "versions": camelize(versions),
                    "deployments": camelize(deployments),
                    "activeDeploymentId": active[0]["deployment_id"]
                    if active
                    else None,
                    "serving": self.serving,
                    "artifacts": artifacts,
                    "classKeys": self.class_keys,
                }
            }

        @router.post("/api/admin/models/register")
        def register(payload: dict, authorization: str | None = Header(default=None)):
            admin = require_admin(authorization)
            name = text(payload, "name", True)
            artifact = text(payload, "artifactName", True)
            note = text(payload, "evaluationNote", True)
            if payload.get("classKeys") != self.class_keys:
                raise HTTPException(409, "MODEL_CLASSES_MISMATCH")
            metrics = payload.get("metrics", {})
            if not isinstance(metrics, dict) or set(metrics) - {
                "accuracy",
                "f1",
                "sampleCount",
            }:
                raise HTTPException(400, "INVALID_MODEL_METRICS")
            for key, value in metrics.items():
                if (
                    isinstance(value, bool)
                    or not isinstance(value, (float, int))
                    or not np.isfinite(value)
                    or value < 0
                    or (key in ("accuracy", "f1") and value > 1)
                    or (
                        key == "sampleCount"
                        and (not isinstance(value, int) or value > 1_000_000_000)
                    )
                ):
                    raise HTTPException(400, "INVALID_MODEL_METRICS")
            _, digest = self.inspect(artifact)
            with self.connect(self.getdb()) as connection:
                row = one(
                    connection,
                    "insert into model_versions(name,artifact_name,sha256,class_keys,evaluation_note,metrics,created_by) values(%s,%s,%s,%s::jsonb,%s,%s::jsonb,%s) on conflict(sha256) do update set sha256=excluded.sha256 returning *",
                    (
                        name,
                        artifact,
                        digest,
                        json.dumps(self.class_keys),
                        note,
                        json.dumps(metrics),
                        admin["id"],
                    ),
                )
            return {"data": camelize(row)}

        @router.post("/api/admin/models/{version_id}/activate")
        def activate(
            version_id: str,
            payload: dict,
            authorization: str | None = Header(default=None),
        ):
            admin = require_admin(authorization)
            note = text(payload, "note", True)
            with self.connect(self.getdb()) as connection:
                query(connection, "select pg_advisory_xact_lock(%s)", (MODEL_LOCK,))
                version = one(
                    connection,
                    "select * from model_versions where id=%s",
                    (version_id,),
                )
                if version["class_keys"] != self.class_keys:
                    raise HTTPException(409, "MODEL_CLASSES_MISMATCH")
                self.inspect(version["artifact_name"], version["sha256"])
                deployment = one(
                    connection,
                    "insert into model_deployments(version_id,deployed_by,note) values(%s,%s,%s) returning *",
                    (version_id, admin["id"], note),
                )
                query(
                    connection,
                    "insert into model_runtime_state(id,deployment_id) values('default',%s) on conflict(id) do update set deployment_id=excluded.deployment_id",
                    (deployment["id"],),
                )
                # The admin site reads a single settings row (the first by id), so update that
                # one: adding another would hide the confidence threshold the admin saved.
                described = (version["name"], len(self.class_keys))
                query(
                    connection,
                    "update settings set model_name=%s,class_count=%s,updated_at=now() where id=(select id from settings order by id limit 1)",
                    described,
                )
                query(
                    connection,
                    "insert into settings(id,model_name,class_count) select 'default',%s,%s where not exists (select 1 from settings)",
                    described,
                )
            return {"data": camelize(deployment)}

        return router
