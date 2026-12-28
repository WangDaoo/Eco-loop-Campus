import "../styles/reports.css";
import { DownloadSimple } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ChartPanel, { SINGLE_SERIES_OPTIONS } from "../components/ChartPanel";
import DataTable from "../components/DataTable";
import StatCard from "../components/StatCard";
import StatusBadge from "../components/StatusBadge";
import { BIN_GROUPS, getPredictionGroup } from "../data/wasteConfig";
import { downloadCsv } from "../services/csv";
import { awardedPoints, buildReportSummary, filterReportData, makeDailyReportData, makeReadableReportRows, makeReportCsvRows } from "../services/reportMetrics";
import { downloadStudentContributionReport, listBins, listFeedback, listPointHistory, listPredictions, listStudentContributionReport } from "../services/supabaseStore";

function countByGroup(items, getGroup) {
  return items.reduce((acc, item) => {
    const key = getGroup(item);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function sumByGroup(items, getGroup, getValue) {
  return items.reduce((acc, item) => {
    const key = getGroup(item);
    acc[key] = (acc[key] || 0) + Number(getValue(item) || 0);
    return acc;
  }, {});
}

function uniqueValues(items, key) {
  return Array.from(new Set(items.map(item => item[key]).filter(Boolean))).sort();
}

function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

const numberFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

/** "2026-12-26" -> "26/12/2026" (bảng) hoặc "26/12" (trục biểu đồ). */
function formatDay(value, withYear = true) {
  const [year, month, day] = String(value || "").slice(0, 10).split("-");
  if (!day) return value || "—";
  return withYear ? `${day}/${month}/${year}` : `${day}/${month}`;
}

function statusCode(value) {
  return String(value || "").trim().toLowerCase();
}

function labelCode(value) {
  return String(value || "").trim().toLocaleLowerCase("vi-VN");
}

function normalizeLabelFilter(value, options) {
  const normalized = labelCode(value);
  if (!normalized) return "";
  return options.find(option => labelCode(option) === normalized) || "";
}

const isReportDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** Lấy nhóm thùng chuẩn của một mục lịch sử điểm (dùng resolver như predictions). */
function getPointGroup(item) {
  return getPredictionGroup({ binGroup: item?.binGroup, class: item?.class });
}

export default function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const dateFromFilter = searchParams.get("dateFrom") || "";
  const dateToFilter = searchParams.get("dateTo") || "";
  const dateFilters = {
    dateFrom: dateFromFilter,
    dateTo: dateToFilter,
  };
  const [predictions, setPredictions] = useState([]);
  const [bins, setBins] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [pointHistory, setPointHistory] = useState([]);
  const [studentReport, setStudentReport] = useState({ summary: {}, dailyRows: [], studentRows: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      setError(null);
      const [predictionResult, binResult, feedbackResult, pointResult, studentReportResult] = await Promise.all([
        listPredictions(),
        listBins(),
        listFeedback(),
        listPointHistory(),
        listStudentContributionReport({ dateFrom: dateFromFilter, dateTo: dateToFilter }),
      ]);
      if (!active) return;
      setPredictions(predictionResult.data);
      setBins(binResult.data);
      setFeedback(feedbackResult.data);
      setPointHistory(pointResult.data);
      setStudentReport(studentReportResult.data);
      setError([predictionResult, binResult, feedbackResult, pointResult, studentReportResult].find(item => item.error)?.error || null);
      setLoading(false);
    }
    loadData();
    return () => {
      active = false;
    };
  }, [dateFromFilter, dateToFilter, reloadKey]);

  const buildingOptions = uniqueValues(bins, "building");
  const binGroupOptions = BIN_GROUPS.map(group => group.label);
  const filters = {
    dateFrom: dateFilters.dateFrom,
    dateTo: dateFilters.dateTo,
    building: normalizeLabelFilter(searchParams.get("building"), buildingOptions),
    binGroup: normalizeLabelFilter(searchParams.get("binGroup"), binGroupOptions),
  };

  // Địa chỉ có ngày hỏng thì bộ lọc bỏ qua ngày đó, nên không báo nhầm là ngược ngày.
  const dateRangeError = isReportDate(filters.dateFrom) && isReportDate(filters.dateTo) && filters.dateFrom > filters.dateTo
    ? "Ngày bắt đầu phải trước ngày kết thúc."
    : null;

  const updateFilter = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  };

  const filtered = filterReportData({ predictions, bins, feedback, pointHistory }, filters);
  const summary = buildReportSummary(filtered);
  const dailyChartData = makeDailyReportData(filtered);
  const csvRows = makeReadableReportRows(makeReportCsvRows(filtered));

  // Dùng resolver chuẩn để gộp đúng nhóm thùng
  const groupCounts = countByGroup(filtered.predictions, getPredictionGroup);
  const pointCounts = sumByGroup(filtered.pointHistory, getPointGroup, awardedPoints);
  const binMap = filtered.bins.reduce((acc, bin) => ({ ...acc, [bin.id]: bin }), {});
  const feedbackCounts = countByGroup(filtered.feedback, item => {
    const bin = binMap[item.binId];
    return bin ? getPredictionGroup({ binGroup: bin.binGroup }) : "Còn lại";
  });
  const fullBinCounts = countByGroup(
    filtered.bins.filter(bin => statusCode(bin.status) === "full" || safeNumber(bin.capacity) >= 85),
    bin => getPredictionGroup({ binGroup: bin.binGroup }),
  );

  const groupRows = BIN_GROUPS.map(group => ({
    id: group.id,
    group: group.label,
    scans: groupCounts[group.label] || 0,
    points: pointCounts[group.label] || 0,
    feedback: feedbackCounts[group.label] || 0,
    fullBins: fullBinCounts[group.label] || 0,
  }));

  const studentSummary = studentReport.summary || {};
  const dailyRows = Array.isArray(studentReport.dailyRows) ? studentReport.dailyRows : [];
  const studentRows = Array.isArray(studentReport.studentRows) ? studentReport.studentRows : [];

  // Biểu đồ vận hành theo ngày: mỗi chỉ số một biểu đồ riêng (tránh pha trộn trục)
  const scanSeries = { labels: dailyChartData.labels, datasets: [{ ...dailyChartData.datasets[0], fill: true }] };
  const pointSeries = { labels: dailyChartData.labels, datasets: [{ ...dailyChartData.datasets[1], fill: true }] };
  const feedbackSeries = { labels: dailyChartData.labels, datasets: [{ ...dailyChartData.datasets[2], fill: true }] };

  // Biểu đồ theo nhóm thùng
  const groupChartData = {
    labels: groupRows.map(row => row.group),
    datasets: [{ label: "Lượt quét", data: groupRows.map(row => row.scans), backgroundColor: BIN_GROUPS.map(group => group.color), borderRadius: 8 }],
  };

  // Biểu đồ sinh viên: ba chỉ số tách riêng
  const contribSeries = {
    labels: dailyRows.map(row => formatDay(row.date, false)),
    datasets: [{ label: "Lượt đóng góp", data: dailyRows.map(row => row.contributions), borderColor: "#2f80ed", backgroundColor: "rgba(47,128,237,0.12)", fill: true }],
  };
  const pointStudentSeries = {
    labels: dailyRows.map(row => formatDay(row.date, false)),
    datasets: [{ label: "Ecopoint", data: dailyRows.map(row => row.points), borderColor: "#16a34a", backgroundColor: "rgba(22,163,74,0.12)", fill: true }],
  };
  const rewardSeries = {
    labels: dailyRows.map(row => formatDay(row.date, false)),
    datasets: [{ label: "Đổi thưởng", data: dailyRows.map(row => row.rewardRedemptions), borderColor: "#b45309", backgroundColor: "rgba(180,83,9,0.12)", fill: true }],
  };

  const columns = [
    { key: "group", label: "Nhóm thùng", render: row => <StatusBadge group={row.group}>{row.group}</StatusBadge> },
    { key: "scans", label: "Lượt quét", className: "is-right" },
    { key: "points", label: "Điểm đã cấp", className: "is-right" },
    { key: "feedback", label: "Phản hồi", className: "is-right" },
    { key: "fullBins", label: "Thùng đầy", className: "is-right" },
  ];
  // Trường chưa lưu lớp riêng thì hai cột trùng nhau, bảng chỉ cần giữ cột Khoa.
  const hasClassColumn = studentRows.some(row => row.group && row.group !== row.faculty);
  const studentColumns = [
    { key: "fullName", label: "Họ tên" },
    { key: "studentCode", label: "Mã SV", className: "is-nowrap" },
    { key: "faculty", label: "Khoa" },
    ...(hasClassColumn ? [{ key: "group", label: "Lớp" }] : []),
    { key: "contributionCount", label: "Lượt đóng góp", className: "is-right" },
    { key: "totalPoints", label: "Tổng điểm", className: "is-right" },
    { key: "rewardSummary", label: "Phần thưởng", render: row => row.rewardSummary || <span className="eg-cell-none">—</span> },
  ];
  const dailyColumns = [
    { key: "date", label: "Ngày", className: "is-nowrap", render: row => formatDay(row.date) },
    { key: "contributions", label: "Lượt đóng góp", className: "is-right" },
    { key: "activeStudents", label: "Số sinh viên tham gia", className: "is-right" },
    { key: "points", label: "Ecopoint", className: "is-right" },
    { key: "feedback", label: "Phản hồi", className: "is-right" },
    { key: "rewardRedemptions", label: "Đổi thưởng", className: "is-right" },
  ];

  const [downloadBusy, setDownloadBusy] = useState(false);
  const downloadStudentReport = async format => {
    setDownloadBusy(true);
    try {
      const response = await downloadStudentContributionReport(format, dateFilters);
      if (response.error || !response.data?.blob) {
        setError(response.error || new Error("Không xuất được danh sách"));
        return;
      }
      const extension = format === "xlsx" ? "xlsx" : "csv";
      const url = URL.createObjectURL(response.data.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `eco-loop-diem-ren-luyen.${extension}`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadBusy(false);
    }
  };

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Báo cáo</h1>
          <p>Tổng hợp lượt quét, điểm và phản hồi theo bộ lọc thời gian và tòa nhà.</p>
        </div>
        <div className="eg-button-row">
          <button type="button" className="eg-secondary-btn" onClick={() => downloadCsv("eco-loop-campus-report.csv", csvRows)} disabled={loading || Boolean(dateRangeError)}>
            <DownloadSimple size={18} aria-hidden="true" /> Xuất CSV
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="eg-alert has-action">
          <span>Chưa tải được đủ dữ liệu báo cáo. Kiểm tra kết nối rồi thử lại.</span>
          <button type="button" className="eg-small-btn" onClick={() => setReloadKey(key => key + 1)}>Thử lại</button>
        </div>
      )}

      {/* Bộ lọc - một hàng ngang */}
      <section className="eg-card" aria-label="Bộ lọc báo cáo">
        {dateRangeError && <p role="alert" className="eg-alert" style={{ marginBottom: 12 }}>{dateRangeError}</p>}
        <div className="eg-filter-row">
          <label>
            Từ ngày
            <input aria-label="Từ ngày" type="date" value={filters.dateFrom} onChange={event => updateFilter("dateFrom", event.target.value)} />
          </label>
          <label>
            Đến ngày
            <input aria-label="Đến ngày" type="date" value={filters.dateTo} onChange={event => updateFilter("dateTo", event.target.value)} />
          </label>
          <label>
            Tòa nhà
            <select aria-label="Tòa nhà" value={filters.building} onChange={event => updateFilter("building", event.target.value)}>
              <option value="">Tất cả tòa nhà</option>
              {buildingOptions.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label>
            Nhóm rác
            <select aria-label="Nhóm rác" value={filters.binGroup} onChange={event => updateFilter("binGroup", event.target.value)}>
              <option value="">Tất cả nhóm</option>
              {BIN_GROUPS.map(group => <option key={group.id} value={group.label}>{group.label}</option>)}
            </select>
          </label>
        </div>
      </section>

      {!dateRangeError && (
      <div className="eg-stat-grid">
        <StatCard title="Lượt quét" value={loading ? "–" : summary.totalScans} hint="Theo bộ lọc hiện tại" />
        <StatCard title="Ecopoint đã cấp" value={loading ? "–" : summary.totalPoints} hint="Chỉ tính lượt cộng điểm" tone="green" />
        <StatCard title="Phản hồi mở" value={loading ? "–" : summary.openFeedback} hint="Chưa hoàn tất xử lý" tone="orange" />
        <StatCard title="Thùng đầy" value={loading ? "–" : summary.fullBins} hint="Đầy từ 85% hoặc đang báo đầy" tone="red" />
      </div>
      )}

      {/* Ba biểu đồ vận hành, mỗi chỉ số một trục riêng */}
      <div className="eg-reports-charts">
        <ChartPanel title="Lượt quét theo ngày" type="line" data={scanSeries} options={SINGLE_SERIES_OPTIONS} label="Biểu đồ lượt quét theo ngày" />
        <ChartPanel title="Ecopoint đã cấp theo ngày" type="line" data={pointSeries} options={SINGLE_SERIES_OPTIONS} label="Biểu đồ Ecopoint theo ngày" />
        <ChartPanel title="Phản hồi theo ngày" type="line" data={feedbackSeries} options={SINGLE_SERIES_OPTIONS} label="Biểu đồ phản hồi theo ngày" />
      </div>

      <div className="eg-reports-charts-pair">
        <ChartPanel title="Lượt quét theo nhóm thùng" subtitle="4 nhóm trong toàn trường" type="bar" data={groupChartData} options={{ ...SINGLE_SERIES_OPTIONS, plugins: { legend: { display: false } } }} label="Biểu đồ lượt quét theo nhóm" />

        <section className="eg-card">
          <div className="eg-card-head compact"><h2>Bảng tổng hợp</h2></div>
          <DataTable columns={columns} rows={groupRows} />
        </section>
      </div>

      {/* Điểm rèn luyện sinh viên */}
      <section className="eg-card">
        <div className="eg-card-head">
          <div>
            <h2>Danh sách điểm rèn luyện</h2>
            <p>Xuất danh sách sinh viên theo khoảng thời gian đang lọc.</p>
          </div>
          <div className="eg-button-row">
            <button type="button" className="eg-secondary-btn" onClick={() => void downloadStudentReport("csv")} disabled={downloadBusy}>
              <DownloadSimple size={18} aria-hidden="true" /> Tải danh sách CSV
            </button>
            <button type="button" className="eg-primary-btn" onClick={() => void downloadStudentReport("xlsx")} disabled={downloadBusy}>
              <DownloadSimple size={18} aria-hidden="true" /> Tải danh sách Excel
            </button>
          </div>
        </div>
        <div className="eg-stat-grid eg-report-summary">
          <StatCard title="Lượt đóng góp" value={studentSummary.totalContributions || 0} hint="Lượt nộp rác đã xác nhận" />
          <StatCard title="Sinh viên tham gia" value={studentSummary.activeStudents || 0} hint="Có ít nhất 1 lượt đóng góp" tone="green" />
          <StatCard title="Tổng điểm" value={studentSummary.totalPoints || 0} hint="Đã trừ điểm đổi quà và thu hồi" tone="orange" />
          <StatCard title="Trung bình mỗi ngày" value={numberFormat.format(studentSummary.averageContributionsPerDay || 0)} hint="Tính trên ngày có hoạt động" />
        </div>
        <DataTable columns={studentColumns} rows={studentRows} loading={loading} emptyText="Chưa có sinh viên đóng góp trong khoảng thời gian này" />
      </section>

      {/* Biến động sinh viên theo ngày */}
      <section className="eg-card">
        <div className="eg-card-head compact"><h2>Biến động theo ngày</h2></div>
        <DataTable columns={dailyColumns} rows={dailyRows} loading={loading} emptyText="Chưa có dữ liệu theo ngày" />
      </section>

      {/* Ba biểu đồ sinh viên, mỗi chỉ số một trục */}
      {dailyRows.length > 0 && (
        <div className="eg-student-charts">
          <ChartPanel title="Lượt đóng góp" type="line" data={contribSeries} options={SINGLE_SERIES_OPTIONS} label="Biểu đồ lượt đóng góp sinh viên" />
          <ChartPanel title="Ecopoint của sinh viên" type="line" data={pointStudentSeries} options={SINGLE_SERIES_OPTIONS} label="Biểu đồ Ecopoint sinh viên" />
          <ChartPanel title="Lượt đổi thưởng" type="line" data={rewardSeries} options={SINGLE_SERIES_OPTIONS} label="Biểu đồ đổi thưởng sinh viên" />
        </div>
      )}
    </div>
  );
}
