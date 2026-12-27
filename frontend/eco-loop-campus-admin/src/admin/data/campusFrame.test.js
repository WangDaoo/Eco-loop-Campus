import { CAMPUS_FRAME, CAMPUS_HEIGHT, CAMPUS_WIDTH, geoJsonToPath, utmToFramePoint } from "./campusFrame";

test("campus corners land on the corners of the picker", () => {
  expect(utmToFramePoint([CAMPUS_FRAME.minX, CAMPUS_FRAME.maxY])).toEqual([0, 0]);
  expect(utmToFramePoint([CAMPUS_FRAME.maxX, CAMPUS_FRAME.minY])).toEqual([CAMPUS_WIDTH, CAMPUS_HEIGHT]);
});

test("geojson shapes become one svg path, closed only for polygons", () => {
  const at = (x, y) => [CAMPUS_FRAME.minX + x, CAMPUS_FRAME.maxY - y];
  const path = geoJsonToPath({
    features: [
      { geometry: { type: "LineString", coordinates: [at(1, 2), at(3, 4)] } },
      { geometry: { type: "MultiPolygon", coordinates: [[[at(0, 0), at(5, 0), at(5, 5)]]] } },
      { geometry: { type: "Point", coordinates: at(9, 9) } },
    ],
  });

  expect(path).toBe("M1.0 2.0L3.0 4.0M0.0 0.0L5.0 0.0L5.0 5.0Z");
  expect(geoJsonToPath(null)).toBe("");
});
