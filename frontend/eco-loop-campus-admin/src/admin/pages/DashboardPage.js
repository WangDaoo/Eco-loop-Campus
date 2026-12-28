import { CaretRight, ChartLineUp, ChatCircleText, CheckCircle, Clock, ClockCountdown, Coins, Trash, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import ChartPanel, { SINGLE_SERIES_OPTIONS } from "../components/ChartPanel";
import CampusMap from "../components/CampusMap";
import DataTable from "../components/DataTable";
import StatCard from "../components/StatCard";
import StatusBadge from "../components/StatusBadge";
import { getFeedbackCategoryLabel, isOpenFeedback } from "../data/feedbackConfig";
import { getPredictionGroup, getWasteLabel } from "../data/wasteConfig";
import { buildDailySeries, buildGroupShares } from "../services/dashboardMetrics";
import { loadDashboardData, saveBin } from "../services/supabaseStore";

const LOW_CONFIDENCE_THRESHOLD = 0.65;
const BIN_CAPACITY_WARNING = 85;
const MAX_LEVEL_BINS = 12;
const CHART_RANGES = [7, 30];
const PRIORITY_ICONS = {
  feedback: ChatCircleText,
  "low-confidence": WarningCircle,
  "pending-scans": ClockCountdown,
  "bin-alerts": Trash,
};
const dateFormatter = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const safeNumber = value => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const safePercent = value => Math.min(100, Math.max(0, safeNumber(value)));

const formatDate = value => {
  const date = new Date(value);
  // Không có năm thì vi-VN viết "27-12"; các trang khác đều viết "27/12".
  return Number.isNaN(date.getTime()) ? "Không rõ" : dateFormatter.format(date).replace("-", "/");
};
const formatPercent = value => `${Math.round(safeNumber(value) * 100)}%`;
const statusCode = value => String(value || "").trim().toLowerCase();
const safeList = items => Array.isArray(items) ? items.filter(Boolean) : [];
const isPendingScan = item => Boolean(item) && statusCode(item.status) === "pending";
const isMaintenanceBin = bin => Boolean(bin) && statusCode(bin.status) === "maintenance";
const isBinAttention = bin => Boolean(bin) && (isMaintenanceBin(bin) || statusCode(bin.status) === "full" || safePercent(bin.capacity) >= BIN_CAPACITY_WARNING);

const formatPoints = value => {
  const points = safeNumber(value);
  return points > 0 ? `+${points}` : String(points);
};

function makeSeriesData(label, series, style) {
  return { labels: series.labels, datasets: [{ label, data: series.values, ...style }] };
}

/** Thùng đầy nhất đứng trước; thùng bảo trì xuống cuối vì không nhận rác. */
function sortBinsByLevel(bins) {
  return [...bins].sort((a, b) => isMaintenanceBin(a) - isMaintenanceBin(b) || safePercent(b.capacity) - safePercent(a.capacity));
}

function makePriorityItems(predictions, bins, feedback, confidenceThreshold = LOW_CONFIDENCE_THRESHOLD) {
  const safePredictions = safeList(predictions);
  const safeBins = safeList(bins);
  const safeFeedback = safeList(feedback);
  const openFeedback = safeFeedback.filter(isOpenFeedback);
  const threshold = safeNumber(confidenceThreshold) || LOW_CONFIDENCE_THRESHOLD;
  const lowConfidenceScans = safePredictions.filter(item => isPendingScan(item) && safeNumber(item.confidence) < threshold);
  const pendingScans = safePredictions.filter(isPendingScan);
  const binAlerts = safeBins.filter(isBinAttention);
  const items = [];

  if (openFeedback.length) {
    items.push({
      id: "feedback",
      href: "/feedback?status=open",
      tone: "red",
      title: `${openFeedback.length} phản hồi chưa xử lý`,
      detail: "Ưu tiên phản hồi chưa đọc hoặc đang xử lý",
      meta: `${getFeedbackCategoryLabel(openFeedback[0].category)} · ${openFeedback[0].userName || "Chưa rõ người gửi"}`,
    });
  }

  if (lowConfidenceScans.length) {
    const first = lowConfidenceScans[0];
    items.push({
      id: "low-confidence",
      href: "/scans?status=pending&confidence=low",
      tone: "orange",
      title: `${lowConfidenceScans.length} lượt quét độ tin cậy thấp`,
      detail: "Cần admin kiểm tra trước khi cộng điểm",
      meta: `${getWasteLabel(first.class)} · ${formatPercent(first.confidence)} · ${formatDate(first.timestamp)}`,
    });
  }

  if (pendingScans.length) {
    const first = pendingScans[0];
    items.push({
      id: "pending-scans",
      href: "/scans?status=pending",
      tone: "blue",
      title: `${pendingScans.length} lượt quét chờ duyệt`,
      detail: "Đi tới Lượt quét để duyệt hoặc từ chối",
      meta: `${getWasteLabel(first.class)} · ${formatDate(first.timestamp)}`,
    });
  }

  if (binAlerts.length) {
    const first = binAlerts[0];
    items.push({
      id: "bin-alerts",
      href: "/bins?status=attention",
      tone: "green",
      title: `${binAlerts.length} thùng cần kiểm tra`,
      detail: `Bảo trì hoặc đầy từ ${BIN_CAPACITY_WARNING}%`,
      meta: `${first.name} · ${first.location}`,
    });
  }

  return items;
}

function BinLevels({ bins }) {
  if (!bins.length) return null;
  const visibleBins = sortBinsByLevel(bins).slice(0, MAX_LEVEL_BINS);

  return (
    <div className="eg-levels">
      <ul className="eg-levels-row" aria-label="Mức đầy từng thùng">
        {visibleBins.map((bin, index) => {
          const level = safePercent(bin.capacity);
          const maintenance = isMaintenanceBin(bin);
          const tone = maintenance ? "is-maintenance" : level >= BIN_CAPACITY_WARNING ? "is-high" : "";
          return (
            <li key={bin.id}>
              <Link
                to={`/bins?q=${encodeURIComponent(bin.name || bin.id)}`}
                className={`eg-level ${tone}`}
                style={{ "--level": `${level}%`, "--delay": `${index * 45}ms` }}
                title={`${bin.name || bin.id}: ${level}%${maintenance ? ", đang bảo trì" : ""}`}
              >
                <span className="eg-level-bin" aria-hidden="true"><i /></span>
                <strong>{level}%</strong>
                <small>{bin.building || bin.location || bin.id}</small>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="eg-levels-key">
        <span><i aria-hidden="true" />Dưới {BIN_CAPACITY_WARNING}%</span>
        <span className="is-high"><i aria-hidden="true" />Từ {BIN_CAPACITY_WARNING}%, nên thu gom</span>
        <span className="is-maintenance"><i aria-hidden="true" />Đang bảo trì</span>
        {bins.length > visibleBins.length && <span>{visibleBins.length} thùng đầy nhất trong {bins.length}</span>}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [dashboard, setDashboard] = useState({ predictions: [], bins: [], users: [], pointRules: [], feedback: [], pointHistory: [], settings: { threshold: LOW_CONFIDENCE_THRESHOLD } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [rangeDays, setRangeDays] = useState(CHART_RANGES[0]);

  const loadData = async () => {
    setLoading(true);
    const response = await loadDashboardData();
    setDashboard(response.data);
    setError(response.error);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const updateBinPosition = async (bin, position) => {
    const updatedBin = { ...bin, ...position };
    const response = await saveBin(updatedBin);
    if (!response.data) {
      setError(response.error);
      return bin;
    }
    setDashboard(current => ({
      ...current,
      bins: safeList(current.bins).map(item => item.id === bin.id ? response.data : item),
    }));
    setError(response.error);
    return response.data;
  };

  const predictions = safeList(dashboard.predictions);
  const bins = safeList(dashboard.bins);
  const users = safeList(dashboard.users);
  const feedback = safeList(dashboard.feedback);
  const pointHistory = safeList(dashboard.pointHistory);
  const awards = pointHistory.filter(item => safeNumber(item.points) > 0);
  const modelThreshold = safeNumber(dashboard.settings?.threshold) || LOW_CONFIDENCE_THRESHOLD;
  const pendingCount = predictions.filter(isPendingScan).length;
  const maintenanceCount = bins.filter(isMaintenanceBin).length;
  const binAttentionCount = bins.filter(isBinAttention).length;
  const totalUserPoints = users.reduce((sum, user) => sum + safeNumber(user.points), 0);
  const totalAwardedPoints = awards.reduce((sum, item) => sum + safeNumber(item.points), 0);
  const avgCapacity = bins.length ? Math.round(bins.reduce((sum, bin) => sum + safePercent(bin.capacity), 0) / bins.length) : 0;
  const avgConfidence = predictions.length ? Math.round(predictions.reduce((sum, item) => sum + safeNumber(item.confidence), 0) / predictions.length * 100) : 0;
  const groupShares = buildGroupShares(predictions);
  const priorityItems = makePriorityItems(predictions, bins, feedback, modelThreshold);

  const { scanSeries, pointSeries, scanChart, pointChart } = useMemo(() => {
    const scans = buildDailySeries(dashboard.predictions, { days: rangeDays, getDate: item => item.timestamp });
    const points = buildDailySeries(dashboard.pointHistory, {
      days: rangeDays,
      getDate: item => item.timestamp || item.createdAt,
      getValue: item => Math.max(0, safeNumber(item.points)),
    });
    const pointRadius = rangeDays > 7 ? 0 : 4;
    return {
      scanSeries: scans,
      pointSeries: points,
      scanChart: makeSeriesData("Lượt quét", scans, { borderColor: "#1c6b4a", backgroundColor: "rgba(28, 107, 74, 0.09)", pointBackgroundColor: "#1c6b4a", pointRadius, fill: true }),
      pointChart: makeSeriesData("Điểm", points, { backgroundColor: "#4c9a75", maxBarThickness: 28 }),
    };
  }, [dashboard.predictions, dashboard.pointHistory, rangeDays]);

  const scanColumns = [
    {
      key: "class",
      label: "Loại rác",
      render: row => (
        <>
          <strong className="eg-cell-main">{getWasteLabel(row.class)}</strong>
          <small className="eg-cell-sub">{formatDate(row.timestamp)}</small>
        </>
      ),
    },
    { key: "group", label: "Nhóm thùng", render: row => <StatusBadge group={getPredictionGroup(row)} /> },
    { key: "confidence", label: "Tin cậy", className: "is-right", render: row => formatPercent(row.confidence) },
    { key: "status", label: "Trạng thái", render: row => <StatusBadge status={row.status} /> },
  ];

  const pointColumns = [
    {
      key: "action",
      label: "Hoạt động",
      render: row => (
        <>
          <strong className="eg-cell-main">{row.action || "Cộng điểm"}</strong>
          <small className="eg-cell-sub">{formatDate(row.timestamp || row.createdAt)}</small>
        </>
      ),
    },
    {
      key: "user",
      label: "Người nhận",
      render: row => (
        <>
          <strong className="eg-cell-main">{row.userName || row.userId || "Chưa rõ"}</strong>
          <small className="eg-cell-sub">{row.binName || row.binId || "Không qua thùng"}</small>
        </>
      ),
    },
    {
      key: "points",
      label: "Điểm",
      className: "is-right",
      render: row => <strong className={safeNumber(row.points) < 0 ? "eg-negative-points" : "eg-positive-points"}>{formatPoints(row.points)}</strong>,
    },
  ];

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Tổng quan quản trị</h1>
          <p>Việc cần làm, mức đầy của thùng và hoạt động quét rác trong trường.</p>
        </div>
      </div>

      {error && <section className="eg-alert" role="alert">Không tải được dữ liệu từ máy chủ. Kiểm tra kết nối hoặc quyền truy cập rồi tải lại trang.</section>}

      <div className="eg-overview">
        <section className="eg-card eg-priority-panel" aria-labelledby="priority-work-title">
          <div className="eg-card-head">
            <div>
              <h2 id="priority-work-title">Việc cần xử lý hôm nay</h2>
              <p>Bấm vào từng dòng để mở danh sách đã lọc sẵn.</p>
            </div>
          </div>
          {priorityItems.length ? (
            <div className="eg-priority-list">
              {priorityItems.map(item => {
                const Icon = PRIORITY_ICONS[item.id];
                return (
                  <Link key={item.id} to={item.href} className={`eg-priority-item tone-${item.tone}`}>
                    <span className="eg-priority-icon" aria-hidden="true"><Icon size={18} /></span>
                    <strong>{item.title}</strong>
                    <small>{item.meta}</small>
                    <CaretRight className="eg-priority-go" size={16} aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="eg-priority-empty">
              {!loading && !error && <CheckCircle size={26} aria-hidden="true" />}
              <span>{loading ? "Đang tải dữ liệu..." : error ? "Chưa tải được danh sách việc." : "Không có cảnh báo cần xử lý ngay."}</span>
            </div>
          )}
        </section>

        <section className="eg-command-panel" aria-labelledby="ops-center-title">
          <div>
            <h2 id="ops-center-title">Trung tâm điều phối</h2>
            <p>Mực trong mỗi cột là mức đầy hiện tại của thùng.</p>
          </div>
          <div className="eg-command-metrics">
            <article>
              <span>Mức độ đầy trung bình</span>
              <strong>{loading ? "–" : `${avgCapacity}%`}</strong>
            </article>
            <article>
              <span>Cảnh báo bảo trì</span>
              <strong>{loading ? "–" : maintenanceCount}</strong>
            </article>
            <article>
              <span>Độ tin cậy AI</span>
              <strong>{loading ? "–" : `${avgConfidence}%`}</strong>
            </article>
          </div>
          <BinLevels bins={bins} />
        </section>
      </div>

      <div className="eg-stat-grid">
        <StatCard title="Tổng lượt quét" value={loading ? "–" : predictions.length} hint="Tất cả lượt quét đã lưu" tone="blue" icon={ChartLineUp} />
        <StatCard title="Chờ duyệt" value={loading ? "–" : pendingCount} hint="Cần quản trị viên kiểm tra" tone="orange" icon={Clock} />
        <StatCard title="Thùng cần kiểm tra" value={loading ? "–" : binAttentionCount} hint={loading ? "" : `${bins.length} điểm thu gom`} tone="red" icon={Trash} />
        <StatCard title="Ecopoint đã cấp" value={loading ? "–" : totalAwardedPoints} hint={loading ? "" : `${awards.length} lượt cộng điểm · ${totalUserPoints} điểm người dùng`} tone="green" icon={Coins} />
      </div>

      <div className="eg-section-heading">
        <h2>Hoạt động</h2>
        <div className="eg-segmented" role="group" aria-label="Khoảng thời gian của biểu đồ">
          {CHART_RANGES.map(days => (
            <button key={days} type="button" aria-pressed={rangeDays === days} onClick={() => setRangeDays(days)}>{days} ngày</button>
          ))}
        </div>
      </div>

      <div className="eg-dashboard-grid">
        <ChartPanel
          title="Lượt quét theo ngày"
          subtitle={`${scanSeries.total} lượt trong ${rangeDays} ngày qua`}
          type="line"
          data={scanChart}
          options={SINGLE_SERIES_OPTIONS}
          label={`Lượt quét theo ngày, tổng ${scanSeries.total} lượt trong ${rangeDays} ngày qua`}
        />
        <ChartPanel
          title="Điểm thưởng theo ngày"
          subtitle={`${pointSeries.total} điểm trong ${rangeDays} ngày qua`}
          type="bar"
          data={pointChart}
          options={SINGLE_SERIES_OPTIONS}
          label={`Điểm thưởng theo ngày, tổng ${pointSeries.total} điểm trong ${rangeDays} ngày qua`}
        />
        <section className="eg-card">
          <div className="eg-card-head">
            <div>
              <h2>Phân bổ nhóm thùng</h2>
              <p>Tính trên toàn bộ lượt quét</p>
            </div>
          </div>
          <div className="eg-group-strip">
            {groupShares.map(group => (
              <article key={group.id} className="eg-group-card" style={{ "--group-color": group.color, "--share": `${group.share}%` }}>
                <span>{group.label}</span>
                <strong>{group.count}</strong>
                <small>{group.share}%</small>
                <i aria-hidden="true" />
              </article>
            ))}
          </div>
        </section>
      </div>

      <CampusMap bins={bins} feedback={feedback} onUpdateBinPosition={updateBinPosition} />

      <div className="eg-latest-grid">
        <section className="eg-card">
          <div className="eg-card-head">
            <h2>Lượt quét mới nhất</h2>
            <Link to="/scans" className="eg-card-link">Xem tất cả</Link>
          </div>
          <DataTable columns={scanColumns} rows={predictions.slice(0, 6)} emptyText={loading ? "Đang tải dữ liệu..." : "Chưa có lượt quét nào."} />
        </section>

        <section className="eg-card">
          <div className="eg-card-head">
            <h2>Hoạt động cộng điểm mới nhất</h2>
            <Link to="/ecopoints" className="eg-card-link">Xem tất cả</Link>
          </div>
          <DataTable columns={pointColumns} rows={pointHistory.slice(0, 6)} emptyText={loading ? "Đang tải dữ liệu..." : "Chưa có lịch sử cộng điểm."} />
        </section>
      </div>
    </div>
  );
}

export const __testing = {
  isMaintenanceBin,
  isBinAttention,
  makePriorityItems,
};
