/** Khung khuôn viên (UTM 48N, mét). Vị trí thùng lưu theo phần trăm của khung này. */
export const CAMPUS_FRAME = {
  minX: 609973.5284937217,
  minY: 2315979.1727699493,
  maxX: 610853.1673639194,
  maxY: 2316582.0362756485,
};

export const CAMPUS_WIDTH = CAMPUS_FRAME.maxX - CAMPUS_FRAME.minX;
export const CAMPUS_HEIGHT = CAMPUS_FRAME.maxY - CAMPUS_FRAME.minY;

/** Toạ độ UTM → điểm trong khung vẽ, gốc ở góc trên bên trái, đơn vị mét. */
export function utmToFramePoint([x, y]) {
  return [x - CAMPUS_FRAME.minX, CAMPUS_FRAME.maxY - y];
}

function ringToPath(ring, close) {
  const points = ring.map(point => utmToFramePoint(point).map(value => value.toFixed(1)).join(" "));
  return points.length ? `M${points.join("L")}${close ? "Z" : ""}` : "";
}

/** Chuyển GeoJSON (toạ độ UTM) thành một chuỗi path SVG duy nhất. */
export function geoJsonToPath(collection) {
  return (collection?.features || []).map(({ geometry }) => {
    switch (geometry?.type) {
      case "LineString": return ringToPath(geometry.coordinates, false);
      case "MultiLineString": return geometry.coordinates.map(line => ringToPath(line, false)).join("");
      case "Polygon": return geometry.coordinates.map(ring => ringToPath(ring, true)).join("");
      case "MultiPolygon": return geometry.coordinates.flat().map(ring => ringToPath(ring, true)).join("");
      default: return "";
    }
  }).join("");
}
