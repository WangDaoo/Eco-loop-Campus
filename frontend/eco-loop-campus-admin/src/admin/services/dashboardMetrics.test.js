import { buildDailySeries, buildGroupShares } from "./dashboardMetrics";

const now = new Date(2026, 11, 27, 15, 0);
const getDate = row => row.timestamp;

test("daily series puts each row on its real calendar day", () => {
  const rows = [
    { timestamp: new Date(2026, 11, 27, 0, 5).toISOString() },
    { timestamp: new Date(2026, 11, 26, 23, 55).toISOString() },
    { timestamp: new Date(2026, 11, 26, 8, 0).toISOString() },
  ];

  const series = buildDailySeries(rows, { days: 7, now, getDate });

  expect(series.labels).toEqual(["21/12", "22/12", "23/12", "24/12", "25/12", "26/12", "27/12"]);
  expect(series.values).toEqual([0, 0, 0, 0, 0, 2, 1]);
  expect(series.total).toBe(3);
});

test("daily series ignores rows outside the range, bad dates and bad values", () => {
  const rows = [
    null,
    { timestamp: "not-a-date", points: 5 },
    { timestamp: new Date(2026, 10, 1).toISOString(), points: 5 },
    { timestamp: new Date(2026, 11, 27, 9).toISOString(), points: "bad" },
    { timestamp: new Date(2026, 11, 27, 10).toISOString(), points: 8 },
  ];

  const series = buildDailySeries(rows, { days: 7, now, getDate, getValue: row => row.points });

  expect(series.total).toBe(8);
  expect(series.values[6]).toBe(8);
});

test("daily series shows zeros instead of sample numbers when there is no data", () => {
  expect(buildDailySeries([], { days: 7, now, getDate }).values).toEqual([0, 0, 0, 0, 0, 0, 0]);
});

test("group shares fold detailed backend groups into the four campus bins", () => {
  const shares = buildGroupShares([
    { class: "paper", binGroup: "Giấy" },
    { class: "plastic", binGroup: " TÁI CHẾ " },
    { class: "battery", binGroup: "Điện tử" },
    { class: "biological", binGroup: "Hữu cơ" },
  ]);

  expect(Object.fromEntries(shares.map(item => [item.label, item.count]))).toEqual({
    "Hữu cơ": 1, "Tái chế": 2, "Pin / nguy hại": 1, "Còn lại": 0,
  });
  expect(shares.find(item => item.label === "Tái chế").share).toBe(50);
});
