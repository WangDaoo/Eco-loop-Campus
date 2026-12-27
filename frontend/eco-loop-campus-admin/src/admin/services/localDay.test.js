import { localDateTime, localDayKey } from "./localDay";
import { buildReportSummary, filterReportData, makeDailyReportData, makeReportCsvRows } from "./reportMetrics";
import { filterPointHistory } from "./ecopointMetrics";

// Dựng thời điểm theo giờ địa phương để test đúng ở mọi múi giờ của máy chạy.
const justAfterMidnight = new Date(2026, 11, 27, 0, 30).toISOString();
const lateEvening = new Date(2026, 11, 27, 23, 30).toISOString();

test("day keys follow the local calendar, not UTC", () => {
  expect(localDayKey(justAfterMidnight)).toBe("2026-12-27");
  expect(localDayKey(lateEvening)).toBe("2026-12-27");
  expect(localDayKey("2026-12-27")).toBe("2026-12-27");
  expect(localDayKey("not-a-date")).toBe("");
  expect(localDateTime(justAfterMidnight)).toBe("2026-12-27 00:30");
});

test("reports keep early and late scans on the day they happened", () => {
  const data = {
    predictions: [{ id: "EARLY", timestamp: justAfterMidnight }, { id: "LATE", timestamp: lateEvening }],
    pointHistory: [],
    feedback: [],
    bins: [],
  };

  expect(makeDailyReportData(data).labels).toEqual(["27/12"]);
  expect(filterReportData(data, { dateFrom: "2026-12-27", dateTo: "2026-12-27" }).predictions).toHaveLength(2);
  expect(filterReportData(data, { dateTo: "2026-12-26" }).predictions).toHaveLength(0);
  expect(makeReportCsvRows(data)[0].thoi_gian).toBe("2026-12-27 00:30");
});

test("ecopoint history filters use the local day as well", () => {
  const history = [{ id: 1, userId: "SV1", points: 5, timestamp: justAfterMidnight }];

  expect(filterPointHistory(history, [], { dateFrom: "2026-12-27", dateTo: "2026-12-27" })).toHaveLength(1);
  expect(filterPointHistory(history, [], { dateTo: "2026-12-26" })).toHaveLength(0);
});

test("awarded points leave out deductions so every page shows the same total", () => {
  const pointHistory = [
    { points: 40, timestamp: justAfterMidnight },
    { points: -10, timestamp: lateEvening },
  ];

  expect(buildReportSummary({ pointHistory }).totalPoints).toBe(40);
  expect(makeDailyReportData({ pointHistory }).datasets[1].data).toEqual([40]);
});
