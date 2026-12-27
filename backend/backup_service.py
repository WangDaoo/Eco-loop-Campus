"""Database + uploads archives, verified before restoring into an empty environment."""

import argparse
from contextvars import ContextVar
from datetime import datetime, timezone
from functools import wraps
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import tempfile
import uuid
import zipfile

import psycopg
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from fastapi import APIRouter, Header, HTTPException
from fastapi.responses import FileResponse

FILE_LOCK = 737418299416
_file_lock_held = ContextVar("backup_file_lock_held", default=False)


class BackupError(ValueError):
    pass


def coordinate_uploads(database_url):
    def decorate(function):
        @wraps(function)
        def wrapped(*args, **kwargs):
            url = database_url()
            if not url or _file_lock_held.get():
                return function(*args, **kwargs)
            with psycopg.connect(url) as connection:
                with connection.cursor() as cursor:
                    cursor.execute(
                        "select pg_advisory_xact_lock_shared(%s)", (FILE_LOCK,)
                    )
                token = _file_lock_held.set(True)
                try:
                    return function(*args, **kwargs)
                finally:
                    _file_lock_held.reset(token)

        return wrapped

    return decorate


def binary(name):
    configured = os.getenv("POSTGRES_BIN", "")
    candidates = (
        [Path(configured) / (name + (".exe" if os.name == "nt" else ""))]
        if configured
        else []
    )
    if os.name == "nt":
        candidates += sorted(
            Path("C:/Program Files/PostgreSQL").glob(f"*/bin/{name}.exe"), reverse=True
        )
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    found = shutil.which(name)
    if found:
        return found
    raise BackupError("POSTGRES_BACKUP_BINARY_MISSING")


def pg_run(name, url, args):
    info = conninfo_to_dict(url)
    environment = os.environ.copy()
    password = info.pop("password", None)
    if password is not None:
        environment["PGPASSWORD"] = password
    command = [binary(name), "--dbname", make_conninfo(**info), *args]
    try:
        result = subprocess.run(
            command, env=environment, capture_output=True, timeout=3600
        )
    except (subprocess.TimeoutExpired, OSError) as error:
        raise BackupError(f"{name.upper()}_FAILED") from error
    if result.returncode:
        raise BackupError(f"{name.upper()}_FAILED")


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def create_backup(url, uploads, directory):
    uploads, directory = Path(uploads).resolve(), Path(directory).resolve()
    if directory.is_relative_to(uploads):
        raise BackupError("BACKUP_DIRECTORY_INSIDE_UPLOADS")
    directory.mkdir(parents=True, exist_ok=True)
    name = f"ecoloop-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}-{uuid.uuid4().hex[:12]}.zip"
    destination = directory / name
    # Staging files are private to this invocation and cleaned by TemporaryDirectory.
    with tempfile.TemporaryDirectory(prefix="ecoloop-backup-") as temporary:
        dump = Path(temporary) / "database.dump"
        with psycopg.connect(url, autocommit=True) as connection:
            locked = connection.execute(
                "select pg_try_advisory_lock(%s)", (FILE_LOCK,)
            ).fetchone()[0]
            if not locked:
                raise BackupError("BACKUP_ALREADY_RUNNING_OR_UPLOAD_BUSY")
            try:
                pg_run(
                    "pg_dump",
                    url,
                    ["--format=custom", "--no-owner", "--no-acl", "--file", str(dump)],
                )
                files = {"database.dump": dump}
                if uploads.exists():
                    for source in uploads.rglob("*"):
                        if source.is_symlink() or not source.resolve().is_relative_to(
                            uploads
                        ):
                            raise BackupError("UPLOAD_SYMLINK_NOT_SUPPORTED")
                        if source.is_file():
                            files[
                                "uploads/" + source.relative_to(uploads).as_posix()
                            ] = source
                manifest = {
                    "format": 1,
                    "createdAt": datetime.now(timezone.utc).isoformat(),
                    "files": {
                        key: {"sha256": sha256(source), "size": source.stat().st_size}
                        for key, source in files.items()
                    },
                }
                partial = directory / (name + ".partial")
                try:
                    with zipfile.ZipFile(
                        partial, "w", compression=zipfile.ZIP_DEFLATED
                    ) as archive:
                        for key, source in files.items():
                            archive.write(source, key)
                        archive.writestr(
                            "manifest.json", json.dumps(manifest, ensure_ascii=False)
                        )
                    verify_backup(partial)
                    partial.replace(destination)
                finally:
                    partial.unlink(missing_ok=True)
            finally:
                connection.execute("select pg_advisory_unlock(%s)", (FILE_LOCK,))
    return {
        "name": name,
        "size": destination.stat().st_size,
        "createdAt": manifest["createdAt"],
        "fileCount": len(manifest["files"]),
    }


def verify_backup(path):
    try:
        with zipfile.ZipFile(path) as archive:
            names = archive.namelist()
            if (
                len(names) != len(set(names))
                or "manifest.json" not in names
                or archive.getinfo("manifest.json").file_size > 5_000_000
            ):
                raise BackupError("INVALID_BACKUP_MANIFEST")
            manifest = json.loads(archive.read("manifest.json"))
            if not isinstance(manifest, dict) or not isinstance(
                manifest.get("createdAt"), str
            ):
                raise BackupError("INVALID_BACKUP_MANIFEST")
            files = manifest.get("files", {})
            if not isinstance(files, dict):
                raise BackupError("INVALID_BACKUP_MANIFEST")
            if (
                manifest.get("format") != 1
                or "database.dump" not in files
                or set(names) != set(files) | {"manifest.json"}
            ):
                raise BackupError("INVALID_BACKUP_MANIFEST")
            total = 0
            for key, entry in files.items():
                if not isinstance(entry, dict):
                    raise BackupError("INVALID_BACKUP_MANIFEST")
                parts = PurePosixPath(key)
                if (
                    parts.is_absolute()
                    or ".." in parts.parts
                    or "\\" in key
                    or ":" in key
                    or not (key == "database.dump" or key.startswith("uploads/"))
                ):
                    raise BackupError("UNSAFE_BACKUP_PATH")
                info = archive.getinfo(key)
                if (info.external_attr >> 16) & 0o170000 == 0o120000:
                    raise BackupError("UNSAFE_BACKUP_PATH")
                total += info.file_size
                if total > 20 * 1024**3 or info.file_size != entry["size"]:
                    raise BackupError("INVALID_BACKUP_SIZE")
                digest = hashlib.sha256()
                with archive.open(key) as stream:
                    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                        digest.update(chunk)
                if digest.hexdigest() != entry["sha256"]:
                    raise BackupError("BACKUP_CHECKSUM_MISMATCH")
            return manifest
    except (zipfile.BadZipFile, KeyError, TypeError, json.JSONDecodeError) as error:
        raise BackupError("INVALID_BACKUP_ARCHIVE") from error


def restore_backup(path, url, uploads):
    manifest = verify_backup(path)
    uploads = Path(uploads).resolve()
    if uploads.exists():
        raise BackupError("RESTORE_UPLOADS_MUST_NOT_EXIST")
    with psycopg.connect(url, autocommit=True) as connection:
        name = connection.execute("select current_database()").fetchone()[0]
        if not name.endswith(("_restore", "_test")):
            raise BackupError("RESTORE_REQUIRES_ISOLATED_DATABASE")
        count = connection.execute(
            "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_toast%' and c.relkind in ('r','p','v','S','m','f')"
        ).fetchone()[0]
        if count:
            raise BackupError("RESTORE_DATABASE_MUST_BE_EMPTY")
        uploads.parent.mkdir(parents=True, exist_ok=True)
        # Refuse to overwrite existing files. A failed SQL restore rolls back all DB writes.
        uploads.mkdir()
        try:
            with (
                tempfile.TemporaryDirectory(prefix="ecoloop-restore-") as temporary,
                zipfile.ZipFile(path) as archive,
            ):
                dump = Path(temporary) / "database.dump"
                with archive.open("database.dump") as source, dump.open("wb") as target:
                    shutil.copyfileobj(source, target)
                for key in manifest["files"]:
                    if not key.startswith("uploads/"):
                        continue
                    target = uploads / key.removeprefix("uploads/")
                    if not target.resolve().is_relative_to(uploads):
                        raise BackupError("UNSAFE_BACKUP_PATH")
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with archive.open(key) as source, target.open("xb") as stream:
                        shutil.copyfileobj(source, stream)
                pg_run(
                    "pg_restore",
                    url,
                    [
                        "--single-transaction",
                        "--exit-on-error",
                        "--no-owner",
                        "--no-acl",
                        str(dump),
                    ],
                )
        except Exception:
            # This directory was created exclusively above, never a pre-existing target.
            shutil.rmtree(uploads)
            raise
    return {
        "database": name,
        "uploads": str(uploads),
        "fileCount": len(manifest["files"]),
    }


def build_router(require_admin, getdb, uploads, directory, status=None):
    router = APIRouter()
    root = Path(directory).resolve()

    def archive_path(name):
        if (
            not name.startswith("ecoloop-")
            or not name.endswith(".zip")
            or Path(name).name != name
        ):
            raise HTTPException(404, "BACKUP_NOT_FOUND")
        path = (root / name).resolve()
        if not path.is_relative_to(root) or not path.is_file():
            raise HTTPException(404, "BACKUP_NOT_FOUND")
        return path

    @router.get("/api/admin/backups")
    def listing(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        rows = [
            {
                "name": p.name,
                "size": p.stat().st_size,
                "createdAt": datetime.fromtimestamp(
                    p.stat().st_mtime, timezone.utc
                ).isoformat(),
            }
            for p in root.glob("ecoloop-*.zip")
            if p.is_file()
        ]
        return {
            "data": sorted(rows, key=lambda r: r["name"], reverse=True),
            "intervalHours": float(os.getenv("BACKUP_INTERVAL_HOURS", "0")),
            "lastError": status() if status else "",
        }

    @router.post("/api/admin/backups")
    def create(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        try:
            return {"data": create_backup(getdb(), uploads, root)}
        except BackupError as error:
            raise HTTPException(409, str(error)) from error

    @router.post("/api/admin/backups/{name}/verify")
    def verify(name: str, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        try:
            result = verify_backup(archive_path(name))
            return {
                "data": {
                    "valid": True,
                    "createdAt": result["createdAt"],
                    "fileCount": len(result["files"]),
                }
            }
        except BackupError as error:
            raise HTTPException(409, str(error)) from error

    @router.get("/api/admin/backups/{name}/download")
    def download(name: str, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        return FileResponse(
            archive_path(name), media_type="application/zip", filename=name
        )

    return router


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["create", "verify", "restore"])
    parser.add_argument("--archive")
    parser.add_argument("--uploads")
    parser.add_argument("--directory", default=".runtime/backups")
    args = parser.parse_args()
    url = os.getenv("DATABASE_URL", "")
    if args.action != "verify" and not url:
        parser.error("Set DATABASE_URL in the environment.")
    if args.action == "create":
        result = create_backup(url, args.uploads or "backend/uploads", args.directory)
    elif args.action == "verify":
        if not args.archive:
            parser.error("--archive is required")
        result = verify_backup(args.archive)
    else:
        if not args.archive or not args.uploads:
            parser.error("--archive and --uploads are required")
        result = restore_backup(args.archive, url, args.uploads)
    print(json.dumps(result, ensure_ascii=False, indent=2))
