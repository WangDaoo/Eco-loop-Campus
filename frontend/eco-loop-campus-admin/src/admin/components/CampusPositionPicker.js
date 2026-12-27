import { useEffect, useRef, useState } from "react";
import { CAMPUS_HEIGHT, CAMPUS_WIDTH, geoJsonToPath } from "../data/campusFrame";

const LAYERS = ["roads", "buildings"];

function clampPercent(value) {
  return Math.max(0, Math.min(100, value));
}

function toPercent(value) {
  const parsed = value === "" || value === null || value === undefined ? NaN : Number(value);
  return Number.isFinite(parsed) ? clampPercent(parsed) : null;
}

/**
 * Chọn vị trí thùng trên sơ đồ trường. Dùng cùng khung và cùng GeoJSON với bản đồ
 * ở trang Tổng quan, nên điểm chọn ở đây hiện đúng chỗ trên bản đồ đó và trong ứng dụng.
 */
export default function CampusPositionPicker({ x, y, onChange }) {
  const surfaceRef = useRef(null);
  const [paths, setPaths] = useState({});

  useEffect(() => {
    if (typeof window.fetch !== "function") return undefined;
    let active = true;
    LAYERS.forEach(name => {
      Promise.resolve(window.fetch(`/assets/geojson/${name}.geojson`))
        .then(response => (response?.ok ? response.json() : null))
        .then(data => {
          if (active && data) setPaths(current => ({ ...current, [name]: geoJsonToPath(data) }));
        })
        .catch(() => {
          // Không có sơ đồ nền vẫn nhập được toạ độ bằng số.
        });
    });
    return () => {
      active = false;
    };
  }, []);

  const pick = event => {
    const rect = surfaceRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    onChange(
      clampPercent(((event.clientX - rect.left) / rect.width) * 100).toFixed(1),
      clampPercent(((event.clientY - rect.top) / rect.height) * 100).toFixed(1),
    );
  };

  const startDrag = event => {
    event.preventDefault();
    pick(event);
    const stop = () => {
      window.removeEventListener("pointermove", pick);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", pick);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  const left = toPercent(x);
  const top = toPercent(y);

  return (
    <div className="eg-map-picker" ref={surfaceRef} role="img" aria-label="Sơ đồ khuôn viên để chọn vị trí thùng" onPointerDown={startDrag}>
      <svg viewBox={`0 0 ${CAMPUS_WIDTH} ${CAMPUS_HEIGHT}`} aria-hidden="true">
        {paths.roads && <path className="is-road" d={paths.roads} />}
        {paths.buildings && <path className="is-building" d={paths.buildings} />}
      </svg>
      {left !== null && top !== null && <span className="eg-map-marker" style={{ left: `${left}%`, top: `${top}%` }} />}
    </div>
  );
}
