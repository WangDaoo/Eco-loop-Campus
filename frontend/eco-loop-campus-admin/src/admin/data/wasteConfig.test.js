import { DEFAULT_POINT_RULES, getBinGroup, getGroupColor, getPredictionGroup, getWasteLabel, normalizePrediction, resolveBinGroup } from "./wasteConfig";

test("maps all AI classes into the expected school bin groups", () => {
  expect(getBinGroup("biological")).toBe("Hữu cơ");
  expect(getBinGroup("paper")).toBe("Tái chế");
  expect(getBinGroup("cardboard")).toBe("Tái chế");
  expect(getBinGroup("plastic")).toBe("Tái chế");
  expect(getBinGroup("glass")).toBe("Tái chế");
  expect(getBinGroup("metal")).toBe("Tái chế");
  expect(getBinGroup("battery")).toBe("Pin / nguy hại");
  expect(getBinGroup("clothes")).toBe("Còn lại");
  expect(getBinGroup("shoes")).toBe("Còn lại");
  expect(getBinGroup("trash")).toBe("Còn lại");
});

test("default point rules keep each AI class key separated by bin group", () => {
  const groupsByClassKey = Object.fromEntries(
    DEFAULT_POINT_RULES.map(rule => [rule.classKeys[0], rule.binGroup])
  );

  expect(DEFAULT_POINT_RULES).toHaveLength(10);
  expect(DEFAULT_POINT_RULES.every(rule => rule.classKeys.length === 1)).toBe(true);
  expect(groupsByClassKey).toEqual({
    battery: "Pin / nguy hại",
    biological: "Hữu cơ",
    cardboard: "Tái chế",
    clothes: "Còn lại",
    glass: "Tái chế",
    metal: "Tái chế",
    paper: "Tái chế",
    plastic: "Tái chế",
    shoes: "Còn lại",
    trash: "Còn lại",
  });
});

test("falls back safely for unknown waste classes", () => {
  expect(getWasteLabel("unknown-waste")).toBe("unknown-waste");
  expect(getBinGroup("unknown-waste")).toBe("Còn lại");
});

test("normalizes dirty waste class keys before mapping labels and bin groups", () => {
  expect(getWasteLabel(" Plastic ")).toBe("Nhựa");
  expect(getBinGroup(" PAPER ")).toBe("Tái chế");
  expect(getBinGroup(" Battery ")).toBe("Pin / nguy hại");
});

test("normalizes dirty bin group labels before choosing group colors", () => {
  expect(getGroupColor(" Tái chế ")).toBe("#4680ff");
  expect(getGroupColor(" hữu cơ ")).toBe("#2ca87f");
  expect(getGroupColor(" PIN / NGUY HẠI ")).toBe("#e58a00");
});

test("normalizes predictions and clamps invalid confidence values", () => {
  expect(normalizePrediction({ class: "plastic", confidence: -0.4 }).confidence).toBe(0);
  expect(normalizePrediction({ class: "plastic", confidence: 1.8 }).confidence).toBe(1);
  expect(normalizePrediction({ class: "plastic", confidence: "bad" }).confidence).toBe(0);
  expect(normalizePrediction({ class: "plastic", confidence: 0.73 }).confidence).toBe(0.73);
});

test("normalizes prediction image URLs for review previews", () => {
  const prediction = normalizePrediction({
    class: "plastic",
    confidence: 0.73,
    imageUrl: "https://storage.example/full.jpg",
    thumbnailUrl: "https://storage.example/thumb.jpg",
  });

  expect(prediction.imageUrl).toBe("https://storage.example/full.jpg");
  expect(prediction.thumbnailUrl).toBe("https://storage.example/thumb.jpg");
});

test("normalizes non-string prediction classes to the safe fallback class", () => {
  expect(() => normalizePrediction({ class: 123, confidence: 0.7 })).not.toThrow();
  expect(normalizePrediction({ class: 123, confidence: 0.7 }).class).toBe("trash");
  expect(normalizePrediction({ className: { value: "paper" }, confidence: 0.7 }).class).toBe("trash");
});

test("resolves the detailed backend groups to the four campus bins", () => {
  expect(resolveBinGroup("Giấy")).toBe("Tái chế");
  expect(resolveBinGroup("Nhựa")).toBe("Tái chế");
  expect(resolveBinGroup("Thủy tinh")).toBe("Tái chế");
  expect(resolveBinGroup("Lon kim loại")).toBe("Tái chế");
  expect(resolveBinGroup("Điện tử")).toBe("Pin / nguy hại");
  expect(resolveBinGroup("Không tái chế")).toBe("Còn lại");
  expect(resolveBinGroup(" hữu cơ ")).toBe("Hữu cơ");
  expect(resolveBinGroup("Nhóm chưa có")).toBeNull();
  expect(resolveBinGroup(null)).toBeNull();
});

test("falls back to the waste class when a prediction has no usable group", () => {
  expect(getPredictionGroup({ class: "battery", binGroup: "" })).toBe("Pin / nguy hại");
  expect(getPredictionGroup({ class: "plastic", binGroup: "Nhựa" })).toBe("Tái chế");
});
