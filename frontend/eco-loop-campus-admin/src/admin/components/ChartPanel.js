import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { Bar, Doughnut, Line } from "react-chartjs-2";

ChartJS.register(ArcElement, BarElement, CategoryScale, Filler, Legend, LinearScale, LineElement, PointElement, Tooltip);

// Kiểu chung cho mọi biểu đồ: nét mảnh, lưới nhạt, chữ theo màu chữ của giao diện.
if (ChartJS.defaults?.font) {
  ChartJS.defaults.font.family = '"Be Vietnam Pro", sans-serif';
  ChartJS.defaults.font.size = 12;
  ChartJS.defaults.color = "#5f7067";
  ChartJS.defaults.borderColor = "#e8ede8";
  ChartJS.defaults.elements.line.borderWidth = 2;
  // Nội suy đơn điệu: đường cong không vượt quá giá trị thật giữa hai ngày.
  ChartJS.defaults.elements.line.cubicInterpolationMode = "monotone";
  ChartJS.defaults.elements.point.radius = 4;
  ChartJS.defaults.elements.point.hoverRadius = 6;
  ChartJS.defaults.elements.bar.borderRadius = 4;
  Object.assign(ChartJS.defaults.plugins.tooltip, {
    backgroundColor: "#0d2119",
    titleFont: { weight: "600" },
    padding: 10,
    cornerRadius: 8,
    boxPadding: 4,
    usePointStyle: true,
  });
  Object.assign(ChartJS.defaults.plugins.legend.labels, { usePointStyle: true, boxWidth: 8, boxHeight: 8 });
}

const chartMap = { bar: Bar, doughnut: Doughnut, line: Line };
const DEFAULT_DATA = { labels: [], datasets: [] };
const DEFAULT_OPTIONS = { responsive: true, maintainAspectRatio: false };

/** Rút ngắn nhãn dài trên trục X, giữ toàn bộ trong tooltip. */
function shortenAxisLabel(label) {
  if (typeof label !== "string") return label;
  return label.length > 14 ? `${label.slice(0, 12).trimEnd()}…` : label;
}

/** Một chuỗi số liệu, trục tung đếm số nguyên từ 0, không cần chú giải vì tiêu đề đã nói rõ. */
export const SINGLE_SERIES_OPTIONS = {
  ...DEFAULT_OPTIONS,
  interaction: { mode: "index", intersect: false },
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        // Hiển thị toàn bộ tên nhãn trong tooltip dù trục X đã rút ngắn.
        title: items => (items[0] ? (items[0].label || "") : ""),
      },
    },
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: {
        maxRotation: 0,
        autoSkipPadding: 14,
        callback(value) {
          return shortenAxisLabel(this.getLabelForValue(value));
        },
      },
    },
    y: { beginAtZero: true, border: { display: false }, ticks: { precision: 0, maxTicksLimit: 6 } },
  },
};

export default function ChartPanel({ title, subtitle, type = "line", data = DEFAULT_DATA, options = DEFAULT_OPTIONS, label }) {
  const Chart = chartMap[type] || Line;

  return (
    <section className="eg-card eg-chart-card">
      <div className="eg-card-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      <div className="eg-chart-body" role={label ? "img" : undefined} aria-label={label}>
        <Chart data={data} options={options} />
      </div>
    </section>
  );
}
