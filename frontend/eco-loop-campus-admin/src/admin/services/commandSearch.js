import { STATUS_LABELS, getWasteLabel } from "../data/wasteConfig";
import { matchesQuery } from "../utils/text";
import { shortId } from "./auditPresentation";
import { loadDashboardData } from "./supabaseStore";

const RESULTS_PER_GROUP = 4;
const CACHE_MS = 60000;

let cache = null;

/** Dữ liệu cho ô tìm nhanh. Chỉ tải khi người dùng mở ô tìm, dùng lại trong một phút. */
export function loadSearchData(now = Date.now()) {
  if (cache && now - cache.loadedAt < CACHE_MS) return cache.promise;
  const promise = loadDashboardData().then(response => {
    if (response.error) cache = null;
    return { data: response.data, failed: Boolean(response.error) };
  });
  cache = { loadedAt: now, promise };
  return promise;
}

export function clearSearchCache() {
  cache = null;
}

function firstMatches(rows, query, fieldsOf) {
  return (Array.isArray(rows) ? rows : []).filter(row => row && matchesQuery(query, fieldsOf(row))).slice(0, RESULTS_PER_GROUP);
}

export function buildSearchGroups(query, pages, data) {
  if (!String(query || "").trim()) return [];
  const groups = [
    {
      label: "Trang",
      options: firstMatches(pages, query, page => [page.label])
        .map(page => ({ id: `page-${page.path}`, title: page.label, detail: "Mở trang", href: page.path })),
    },
    {
      label: "Người dùng",
      options: firstMatches(data?.users, query, user => [user.id, user.name, user.email, user.studentCode])
        .map(user => ({
          id: `user-${user.id}`,
          title: user.name || user.email || user.id,
          detail: user.studentCode || user.email || user.id,
          href: `/users?q=${encodeURIComponent(user.email || user.studentCode || user.name || user.id)}`,
        })),
    },
    {
      label: "Thùng rác",
      options: firstMatches(data?.bins, query, bin => [bin.id, bin.name, bin.location, bin.building])
        .map(bin => ({
          id: `bin-${bin.id}`,
          title: bin.name || bin.id,
          detail: bin.location || bin.building || bin.id,
          href: `/bins?q=${encodeURIComponent(bin.name || bin.id)}`,
        })),
    },
    {
      label: "Lượt quét",
      options: firstMatches(data?.predictions, query, scan => [scan.id, getWasteLabel(scan.class), scan.binGroup, STATUS_LABELS[scan.status]])
        .map(scan => ({
          id: `scan-${scan.id}`,
          title: `${getWasteLabel(scan.class)} · ${shortId(scan.id)}`,
          detail: STATUS_LABELS[scan.status] || scan.status,
          href: `/scans?q=${encodeURIComponent(scan.id)}`,
        })),
    },
  ];
  return groups.filter(group => group.options.length);
}
