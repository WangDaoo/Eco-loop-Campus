import { __testing } from "./DashboardPage";

test("dashboard bin alert helpers ignore null bin rows", () => {
  expect(__testing.isMaintenanceBin(null)).toBe(false);
  expect(__testing.isBinAttention(null)).toBe(false);
  expect(__testing.makePriorityItems([], [null, { id: "BIN-1", name: "Thùng A1", location: "Nhà A1", status: "full", capacity: 40 }], [])).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "bin-alerts" }),
  ]));
});

test("the work list describes a scan by its waste and time, not by its machine id", () => {
  const scan = { id: "pred-c26b1f9a-3fec-48fa-9f52-1ebc169fb609", class: "paper", status: "pending", confidence: 0.43, timestamp: "2026-12-27T03:00:00Z" };
  const items = __testing.makePriorityItems([scan], [], []);
  expect(items.map(item => item.id)).toEqual(["low-confidence", "pending-scans"]);
  items.forEach(item => {
    expect(item.meta).not.toContain("pred-");
    expect(item.meta).toMatch(/^Giấy · /);
    expect(item.meta).toContain("27/12");
  });
});
