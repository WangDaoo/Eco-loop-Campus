import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowClockwise, CaretRight, Image as ImageIcon } from "@phosphor-icons/react";
import "../styles/ecopoints.css";
import DataTable from "../components/DataTable";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import { BIN_GROUPS, WASTE_CLASSES } from "../data/wasteConfig";
import { buildGroupLeaderboard, buildUserLeaderboard, filterPointHistory, redemptionDisplayStatus, rewardItemLabel } from "../services/ecopointMetrics";
import { shortId } from "../services/auditPresentation";
import {
  listPointHistory,
  listPointRules,
  listRecyclingSubmissions,
  listRewards,
  listRewardCategories,
  listRewardRedemptions,
  listRewardRedemptionBatches,
  finalizeRewardRedemptionBatch,
  listUsers,
  deleteRewardCategory,
  saveManualPointHistory,
  savePointRules,
  saveRewardCategory,
  saveRewardProduct,
  updateRewardRedemption,
  updateRecyclingSubmissionReview,
} from "../services/supabaseStore";

const ecoPointDateFormatter = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });

const formatDate = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Không rõ" : ecoPointDateFormatter.format(date);
};

const formatNumber = value => Number(value || 0).toLocaleString("vi-VN");

const labelCode = value => String(value || "").trim().toLocaleLowerCase("vi-VN");

const cleanLabel = value => String(value || "").trim();

const normalizeLabelFilter = (value, options, fallback = "") => {
  const normalized = labelCode(value);
  if (!normalized) return "";
  return options.find(option => labelCode(option) === normalized) || fallback;
};

const initialManualForm = { userId: "", points: 10, action: "Nộp rác sự kiện xanh" };
const initialRewardCategoryForm = { id: "", name: "", description: "", status: "active", color: "#2F8F5B" };
const initialRewardProductForm = { id: "", title: "", categoryId: "", categoryName: "", costPoints: 100, description: "", rewardType: "physical", badgeKey: "", status: "active", color: "#2F8F5B" };

const ECOPOINT_TABS = [
  { id: "overview", label: "Tổng quan" },
  { id: "manual", label: "Cộng điểm" },
  { id: "rules", label: "Quy tắc điểm" },
  { id: "catalog", label: "Sản phẩm" },
  { id: "submissions", label: "Gửi rác" },
  { id: "redemptions", label: "Đổi thưởng" },
  { id: "rankings", label: "Xếp hạng" },
];

const SUBMISSION_STATUS_LABELS = {
  CREATED: "Chờ tình nguyện viên",
  QR_SCANNED: "Đã quét QR",
  POINT_CONFIRMED: "Đã cộng điểm",
  PENDING_REVIEW: "Chờ admin kiểm tra",
  REJECTED: "Từ chối",
  EXPIRED: "Hết hạn",
  LOCKED: "Đã khóa",
};

const RISK_REASON_LABELS = {
  DUPLICATE_IMAGE: "Ảnh dùng lại",
  QUANTITY_LIMIT: "Vượt ngưỡng số lượng",
  FREQUENCY_LIMIT: "Gửi quá thường xuyên",
};
const riskReasonText = reasons => (reasons || []).map(reason => RISK_REASON_LABELS[reason] || reason).join(", ");

const catalogStatusLabel = status => (status === "active" ? "Đang áp dụng" : "Tạm ẩn");

// classKeys trộn mã nội bộ với lớp AI; người dùng chỉ cần biết AI nhận ra loại rác này là gì.
const aiClassLabels = rule => Array.from(new Set((rule.classKeys || [])
  .map(key => WASTE_CLASSES.find(item => item.key === labelCode(key))?.label)
  .filter(Boolean)));
const conflictingLegacyRules = rule => (rule.legacyRules || []).filter(legacy => legacy.points !== rule.points || legacy.enabled !== rule.enabled);

const submissionStatusCode = value => String(value || "").trim().toUpperCase();
const submissionStatusLabel = value => SUBMISSION_STATUS_LABELS[submissionStatusCode(value)] || value || "Không rõ";
const canRejectSubmission = row => !["POINT_CONFIRMED", "REJECTED", "EXPIRED", "LOCKED"].includes(submissionStatusCode(row.status));
const canApproveSubmission = row => ["CREATED", "QR_SCANNED", "PENDING_REVIEW"].includes(submissionStatusCode(row.status)) && (row.proofImageUrl || Number(row.proofCount || 0) > 0);
const rewardReviewerNameFor = row => row.reviewerName || row.reviewedByName || row.fulfilledByName || row.scannedByName || row.reviewedBy || row.fulfilledBy || row.scannedBy || "";
const hasGreenStudentBadge = user => Boolean(user?.hasGreenStudentBadge || (Array.isArray(user?.badges) && user.badges.includes("green_student")));
const GreenStudentBadge = () => <span className="eg-green-student-badge" title="Sinh viên xanh" aria-label="Sinh viên xanh">SV xanh</span>;
const formatSubmissionQuantity = row => {
  const quantity = row.actualQuantity ?? row.quantity;
  const unit = row.wasteTypeUnit ? ` ${row.wasteTypeUnit}` : "";
  return `${quantity}${unit}`;
};

const userSearchText = user => [user.name, user.email, user.studentCode, user.id, user.group].filter(Boolean).join(" ");

function SearchableUserPicker({ label, searchLabel, users, value, query, onQueryChange, onSelect }) {
  const selectedUser = users.find(user => user.id === value);
  const normalizedQuery = labelCode(query);
  const isSelectedQuery = Boolean(selectedUser) && normalizedQuery === labelCode(`${selectedUser.name} · ${selectedUser.studentCode || selectedUser.email}`);
  const visibleUsers = useMemo(() => {
    const source = normalizedQuery
      ? users.filter(user => labelCode(userSearchText(user)).includes(normalizedQuery))
      : users;
    return source.slice(0, 8);
  }, [normalizedQuery, users]);

  const updateQuery = nextValue => {
    onQueryChange(nextValue);
    const exactUser = users.find(user => {
      const terms = [user.id, user.studentCode, user.email, user.name].map(item => labelCode(item));
      return terms.includes(labelCode(nextValue));
    });
    if (exactUser) onSelect(exactUser);
  };

  return (
    <div className="eg-user-picker">
      <label>
        {label}
        <input
          aria-label={searchLabel}
          type="search"
          value={query}
          onChange={event => updateQuery(event.target.value)}
          placeholder="Tìm theo tên, mã, email"
          autoComplete="off"
        />
      </label>
      {selectedUser && <span className="eg-cell-sub">Đã chọn {selectedUser.name} · {selectedUser.studentCode || selectedUser.email} · đang có {formatNumber(selectedUser.points)} điểm</span>}
      {query && !isSelectedQuery && visibleUsers.length > 0 && (
        <div className="eg-user-picker-list" role="listbox" aria-label={`${label} gợi ý`}>
          {visibleUsers.map(user => (
            <button
              key={user.id}
              type="button"
              role="option"
              aria-selected={user.id === value}
              className="eg-user-picker-option"
              onClick={() => {
                onSelect(user);
                onQueryChange(`${user.name} · ${user.studentCode || user.email}`);
              }}
            >
              <strong>{user.name}</strong>
              <span>{user.studentCode || user.email} · {user.group || "Không rõ"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProofThumb({ url, label }) {
  const [broken, setBroken] = useState(false);
  if (!url) return <span className="eg-proof-thumb is-empty" title="Không có ảnh minh chứng"><ImageIcon size={18} aria-hidden="true" /></span>;
  return (
    <a className="eg-proof-thumb" href={url} target="_blank" rel="noreferrer" aria-label={label} title="Xem ảnh minh chứng">
      {broken ? <ImageIcon size={18} aria-hidden="true" /> : <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} />}
    </a>
  );
}

function ListSkeleton() {
  return (
    <div className="eg-skeleton-list" role="status" aria-label="Đang tải dữ liệu">
      {[72, 58, 66, 49].map(width => <span key={width} className="eg-skeleton" style={{ width: `${width}%` }} />)}
    </div>
  );
}

export default function EcoPointsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [rules, setRules] = useState([]);
  const [history, setHistory] = useState([]);
  const [users, setUsers] = useState([]);
  const [rewardRequests, setRewardRequests] = useState([]);
  const [rewardBatches, setRewardBatches] = useState([]);
  const [rewardProducts, setRewardProducts] = useState([]);
  const [rewardCategories, setRewardCategories] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [manualForm, setManualForm] = useState(initialManualForm);
  const [rewardCategoryForm, setRewardCategoryForm] = useState(initialRewardCategoryForm);
  const [rewardProductForm, setRewardProductForm] = useState(initialRewardProductForm);
  const [manualUserQuery, setManualUserQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState("");
  const [toastTone, setToastTone] = useState("success");
  const [activeTab, setActiveTab] = useState("overview");
  const [selectedRewardDetail, setSelectedRewardDetail] = useState(null);
  const tabListRef = useRef(null);
  const [tabsAtEnd, setTabsAtEnd] = useState(false);
  // Modal: ghi chú kiểm tra rủi ro trước khi duyệt giao dịch
  const [riskModal, setRiskModal] = useState({ open: false, row: null, note: "" });
  const [riskModalBusy, setRiskModalBusy] = useState(false);
  const sendingRef = useRef(new Set());
  const [sendingIds, setSendingIds] = useState([]);
  // Modal: xác nhận xóa danh mục quà tặng
  const [deleteCategoryModal, setDeleteCategoryModal] = useState({ open: false, row: null });
  const [deleteCategoryBusy, setDeleteCategoryBusy] = useState(false);
  // Modal: form thêm/sửa danh mục quà tặng
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  // Modal: form thêm/sửa sản phẩm đổi thưởng
  const [showProductModal, setShowProductModal] = useState(false);
  // Trạng thái bận của các nút gửi form
  const [manualBusy, setManualBusy] = useState(false);
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [productBusy, setProductBusy] = useState(false);
  const [rulesDirty, setRulesDirty] = useState(false);
  const [rulesBusy, setRulesBusy] = useState(false);
  // Modal: xác nhận các thao tác từ chối, hủy mã, hoàn tác
  const [confirmModal, setConfirmModal] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Phát hiện khi thanh tab đã cuộn hết để ẩn fade
  useEffect(() => {
    const el = tabListRef.current;
    if (!el) return undefined;
    const update = () => setTabsAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
    el.addEventListener("scroll", update, { passive: true });
    update();
    return () => el.removeEventListener("scroll", update);
  }, []);

  // Cuộn tab đang chọn vào vùng hiển thị
  useEffect(() => {
    const btn = tabListRef.current?.querySelector('[aria-selected="true"]');
    btn?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [activeTab]);

  const showToast = (message, tone = "success") => {
    setToastTone(tone);
    setToast(message);
  };

  const loadData = useCallback(async (active = true) => {
      setLoading(true);
      const [rulesResponse, historyResponse, usersResponse, rewardRequestsResponse, rewardProductsResponse, rewardCategoriesResponse, submissionsResponse, rewardBatchesResponse] = await Promise.all([listPointRules(), listPointHistory(), listUsers(), listRewardRedemptions(), listRewards(), listRewardCategories(), listRecyclingSubmissions(), listRewardRedemptionBatches()]);
      if (!active) return;
      setRules(rulesResponse.data);
      setRulesDirty(false);
      setHistory(historyResponse.data);
      setUsers(usersResponse.data);
      setRewardRequests(rewardRequestsResponse.data);
      setRewardBatches(rewardBatchesResponse.data);
      setRewardProducts(rewardProductsResponse.data);
      setRewardCategories(rewardCategoriesResponse.data);
      setSubmissions(submissionsResponse.data);
      setError(rulesResponse.error || historyResponse.error || usersResponse.error || rewardRequestsResponse.error || rewardProductsResponse.error || rewardCategoriesResponse.error || submissionsResponse.error || rewardBatchesResponse.error);
      setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    loadData(active);
    return () => {
      active = false;
    };
  }, [loadData]);

  const refreshData = async () => {
    await loadData(true);
    showToast("Đã tải lại dữ liệu Ecopoint");
  };

  // A second click before the server answers would be refused and show an error over the success message.
  const onceAtATime = async (id, action) => {
    if (sendingRef.current.has(id)) return;
    sendingRef.current.add(id);
    setSendingIds([...sendingRef.current]);
    try {
      await action();
    } finally {
      sendingRef.current.delete(id);
      setSendingIds([...sendingRef.current]);
    }
  };

  const finalizeBatch = async (batch, status) => {
    const response = await finalizeRewardRedemptionBatch(batch.id, status);
    if (response.error || !response.data) {
      showToast(response.error?.message || "Không thể cập nhật đổi thưởng", "danger");
      return;
    }
    setRewardBatches(current => current.map(item => item.id === batch.id ? { ...item, ...response.data } : item));
    showToast({ fulfilled: "Đã hoàn tất đổi thưởng", rejected: "Đã từ chối đổi thưởng" }[status] || "Đã hoàn điểm đổi thưởng");
  };

  const approveRecyclingSubmission = async row => {
    // Giao dịch có cảnh báo rủi ro: mở Modal để admin ghi lý do kiểm tra
    if (row.riskReasons?.length) {
      setRiskModal({ open: true, row, note: "" });
      return;
    }
    await doApproveSubmission(row, "");
  };

  const doApproveSubmission = async (row, riskNote) => {
    setRiskModalBusy(true);
    const response = await updateRecyclingSubmissionReview(row, {
      status: "POINT_CONFIRMED",
      actualQuantity: row.actualQuantity || row.quantity || 1,
      volunteerNote: riskNote.trim() || row.volunteerNote || "Admin duyệt trên web",
    });
    setRiskModalBusy(false);
    if (response.error || !response.data) {
      showToast(response.error?.message || "Không thể duyệt giao dịch gửi rác", "danger");
      return;
    }
    setRiskModal({ open: false, row: null, note: "" });
    setSubmissions(current => current.map(item => item.id === row.id ? { ...item, ...response.data } : item));
    await loadData(true);
    showToast("Đã duyệt giao dịch gửi rác và cộng Ecopoint");
  };

  const userGroups = useMemo(() => Array.from(new Set(users.map(user => String(user.group || "").trim()).filter(Boolean))).sort(), [users]);
  const binGroupOptions = useMemo(() => BIN_GROUPS.map(group => group.label), []);
  const groupQuery = searchParams.get("group") || "";
  const groupFallback = cleanLabel(groupQuery) === groupQuery ? groupQuery : "";

  const filters = {
    dateFrom: searchParams.get("dateFrom") || "",
    dateTo: searchParams.get("dateTo") || "",
    userGroup: normalizeLabelFilter(groupQuery, userGroups, groupFallback),
    binGroup: normalizeLabelFilter(searchParams.get("binGroup"), binGroupOptions),
    userId: searchParams.get("userId") || "",
  };
  const { dateFrom, dateTo, userGroup, binGroup, userId } = filters;

  const updateFilter = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  };

  const visibleUserGroups = userGroup && !userGroups.includes(userGroup) ? [userGroup, ...userGroups] : userGroups;
  const filteredHistory = useMemo(() => filterPointHistory(history, users, { dateFrom, dateTo, userGroup, binGroup, userId }), [history, users, dateFrom, dateTo, userGroup, binGroup, userId]);
  const useProfilePointsForLeaderboard = !(dateFrom || dateTo || binGroup || userId);
  const userLeaderboard = useMemo(() => buildUserLeaderboard(users, filteredHistory, { useProfilePoints: useProfilePointsForLeaderboard, userGroup }).slice(0, 10), [users, filteredHistory, useProfilePointsForLeaderboard, userGroup]);
  const groupLeaderboard = useMemo(() => buildGroupLeaderboard(users, filteredHistory, { useProfilePoints: useProfilePointsForLeaderboard, userGroup }).slice(0, 10), [users, filteredHistory, useProfilePointsForLeaderboard, userGroup]);
  const rewardProductsWithCategories = useMemo(() => rewardProducts.map(product => {
    const category = rewardCategories.find(item => item.id === product.categoryId);
    return { ...product, categoryName: category?.name || product.categoryName || "" };
  }), [rewardProducts, rewardCategories]);
  const allRewardExchangeRows = useMemo(() => {
    const legacyRows = rewardRequests.map(item => ({
      ...item,
      exchangeType: "legacy",
      status: String(item.status || "").trim().toLowerCase() === "approved" ? "fulfilled" : item.status,
      qrToken: item.qrToken || "",
      requestedAt: item.requestedAt || item.createdAt,
      reviewedAt: item.reviewedAt || item.fulfilledAt,
      confirmedSource: item.confirmedSource || "Admin web",
    }));
    const batchRows = rewardBatches.map(batch => {
      const user = users.find(row => row.id === (batch.studentId || batch.userId));
      const reviewerId = batch.confirmedBy || batch.scannedBy || batch.fulfilledBy || batch.approvedBy || batch.reviewedBy || "";
      const reviewer = users.find(row => row.id === reviewerId);
      const items = Array.isArray(batch.items) ? batch.items : [];
      const rewardLabel = items.length
        ? items.map(rewardItemLabel).join(", ")
        : batch.rewardLabel || batch.rewardId || "Mã đổi thưởng";
      const costPoints = Number(batch.totalPoints ?? batch.costPoints ?? items.reduce((sum, item) => sum + Number(item.pointsTotal || 0), 0));
      return {
        ...batch,
        status: redemptionDisplayStatus(batch),
        exchangeType: "batch",
        userId: batch.studentId || batch.userId,
        userName: user?.name || batch.userName || batch.studentId || batch.userId || "Chưa rõ người dùng",
        userGroup: user?.group || batch.userGroup || "",
        userHasGreenStudentBadge: hasGreenStudentBadge(user),
        reviewerName: reviewer?.name || batch.reviewerName || reviewerId,
        reviewerGroup: reviewer?.group || batch.reviewerGroup || "",
        confirmedBy: reviewerId,
        confirmedSource: batch.confirmedSource || (batch.scannedBy ? "Quét QR" : "Admin web"),
        adminNote: batch.adminNote || "",
        rewardLabel,
        costPoints: Number.isFinite(costPoints) ? costPoints : 0,
        requestedAt: batch.requestedAt || batch.createdAt,
        reviewedAt: batch.reviewedAt || batch.fulfilledAt || batch.scannedAt,
      };
    });
    return [...batchRows, ...legacyRows].sort((a, b) => new Date(b.requestedAt || b.createdAt || 0) - new Date(a.requestedAt || a.createdAt || 0));
  }, [rewardBatches, rewardRequests, users]);
  const rewardExchangeRows = useMemo(
    () => allRewardExchangeRows.filter(row => String(row.status || "").toLowerCase() === "pending"),
    [allRewardExchangeRows]
  );
  const processedRewardRows = useMemo(
    () => allRewardExchangeRows.filter(row => String(row.status || "").toLowerCase() !== "pending"),
    [allRewardExchangeRows]
  );

  const updateRule = (id, updates) => {
    setRules(current => current.map(rule => rule.id === id ? { ...rule, ...updates } : rule));
    setRulesDirty(true);
  };

  const saveRules = async () => {
    if (rules.some(rule => !Number.isInteger(Number(rule.points)) || Number(rule.points) < 0)) {
      showToast("Điểm quy tắc không được âm hoặc không hợp lệ", "danger");
      return;
    }
    setRulesBusy(true);
    const response = await savePointRules(rules);
    setRulesBusy(false);
    if (response.error || !response.data) {
      showToast(response.error?.message || "Không thể lưu quy tắc điểm", "danger");
      return;
    }
    setRules(response.data);
    setRulesDirty(false);
    setError(response.error);
    showToast("Đã lưu quy tắc điểm");
  };

  const submitManualPoint = async event => {
    event.preventDefault();
    const points = Number(manualForm.points);
    if (!manualForm.userId || !manualForm.action.trim()) {
      showToast("Chọn người nhận và nhập lý do trước khi cộng điểm", "danger");
      return;
    }
    if (!Number.isFinite(points) || points === 0) {
      showToast("Số điểm phải khác 0", "danger");
      return;
    }
    setManualBusy(true);
    const response = await saveManualPointHistory({
      userId: manualForm.userId,
      points,
      action: manualForm.action.trim(),
      adminNote: manualForm.action.trim(),
    });
    setManualBusy(false);
    if (response.error || !response.data) {
      setError(response.error);
      showToast(response.error?.message || "Không thể điều chỉnh Ecopoint", "danger");
      return;
    }
    const user = users.find(item => item.id === response.data.userId);
    setHistory(current => [{
      id: response.data.historyId || `manual-${Date.now()}`,
      ...response.data,
      action: manualForm.action.trim(),
      timestamp: new Date().toISOString(),
      source: "manual_adjustment",
      status: "confirmed",
      userName: user?.name || response.data.userId,
      binName: "Chưa gắn thùng",
    }, ...current]);
    setUsers(current => current.map(item => item.id === response.data.userId ? { ...item, points: Number(response.data.balanceAfter ?? (Number(item.points || 0) + Number(response.data.points || 0))) } : item));
    setError(response.error);
    showToast("Đã cộng điểm thủ công");
  };

  const submitRewardCategory = async event => {
    event.preventDefault();
    if (!rewardCategoryForm.name.trim()) {
      showToast("Nhập tên danh mục quà tặng", "danger");
      return;
    }
    setCategoryBusy(true);
    const response = await saveRewardCategory(rewardCategoryForm);
    setCategoryBusy(false);
    if (!response.data) {
      setError(response.error);
      showToast("Chưa lưu được danh mục quà tặng", "danger");
      return;
    }
    setRewardCategories(current => [response.data, ...current.filter(item => item.id !== response.data.id)].sort((a, b) => a.name.localeCompare(b.name, "vi")));
    setRewardCategoryForm(initialRewardCategoryForm);
    setShowCategoryModal(false);
    setError(response.error);
    showToast("Đã lưu danh mục quà tặng");
  };

  const submitRewardProduct = async event => {
    event.preventDefault();
    const costPoints = Number(rewardProductForm.costPoints);
    const selectedCategory = rewardCategories.find(category => category.id === rewardProductForm.categoryId);
    if (!rewardProductForm.title.trim()) {
      showToast("Nhập tên sản phẩm đổi thưởng", "danger");
      return;
    }
    if (!Number.isFinite(costPoints) || costPoints < 0) {
      showToast("Điểm cần đổi không hợp lệ", "danger");
      return;
    }
    setProductBusy(true);
    const response = await saveRewardProduct({ ...rewardProductForm, categoryName: selectedCategory?.name || "", costPoints });
    setProductBusy(false);
    if (!response.data) {
      setError(response.error);
      showToast("Chưa lưu được sản phẩm đổi thưởng", "danger");
      return;
    }
    setRewardProducts(current => [response.data, ...current.filter(item => item.id !== response.data.id)].sort((a, b) => Number(a.costPoints || 0) - Number(b.costPoints || 0)));
    setRewardProductForm(initialRewardProductForm);
    setShowProductModal(false);
    setError(response.error);
    showToast("Đã lưu sản phẩm đổi thưởng");
  };

  const removeRewardCategory = row => {
    setDeleteCategoryModal({ open: true, row });
  };

  const doRemoveRewardCategory = async () => {
    const row = deleteCategoryModal.row;
    if (!row) return;
    setDeleteCategoryBusy(true);
    const response = await deleteRewardCategory(row.id);
    setDeleteCategoryBusy(false);
    setError(response.error);
    if (response.error) {
      showToast("Chưa xóa được danh mục. Kiểm tra quà tặng đang dùng danh mục này.", "danger");
      return;
    }
    setDeleteCategoryModal({ open: false, row: null });
    setRewardCategories(current => current.filter(item => item.id !== row.id));
    setRewardProducts(current => current.map(item => item.categoryId === row.id ? { ...item, categoryId: "", categoryName: "" } : item));
    if (rewardCategoryForm.id === row.id) setRewardCategoryForm(initialRewardCategoryForm);
    showToast("Đã xóa danh mục quà tặng");
  };

  const reviewReward = async (reward, status) => {
    const response = await updateRewardRedemption(reward, { status, reviewedAt: new Date().toISOString() });
    if (response.error || !response.data) {
      showToast(response.error?.message || "Không thể cập nhật đổi thưởng", "danger");
      return;
    }
    setRewardRequests(current => current.map(item => item.id === reward.id ? { ...item, ...response.data } : item));
    showToast(status === "fulfilled" ? "Đã hoàn tất đổi thưởng" : "Đã từ chối đổi thưởng");
  };

  const runConfirmedAction = async () => {
    setConfirmBusy(true);
    await confirmModal.run();
    setConfirmBusy(false);
    setConfirmModal(null);
  };

  const askRejectSubmission = row => setConfirmModal({
    title: "Từ chối giao dịch gửi rác",
    message: <>Giao dịch <strong>{row.qrToken}</strong> của <strong>{row.userName}</strong> sẽ đóng lại và không được cộng điểm.</>,
    confirmLabel: "Từ chối giao dịch",
    run: () => rejectRecyclingSubmission(row),
  });

  const askRejectReward = row => setConfirmModal({
    title: "Từ chối đổi thưởng",
    message: <>Từ chối yêu cầu đổi <strong>{row.rewardLabel}</strong> của <strong>{row.userName}</strong>?</>,
    confirmLabel: "Từ chối yêu cầu",
    run: () => reviewReward(row, "rejected"),
  });

  const askFulfillReward = row => setConfirmModal({
    title: "Hoàn tất đổi thưởng",
    message: <>Xác nhận phát phần thưởng <strong>{row.rewardLabel}</strong> ({formatNumber(row.costPoints)} điểm) cho <strong>{row.userName}</strong>?</>,
    confirmLabel: "Hoàn tất",
    positive: true,
    run: () => reviewReward(row, "fulfilled"),
  });

  const askApproveBatch = row => setConfirmModal({
    title: "Duyệt đổi thưởng",
    message: <>Xác nhận phát phần thưởng <strong>{row.rewardLabel}</strong> ({formatNumber(row.costPoints)} điểm) cho <strong>{row.userName}</strong>?</>,
    confirmLabel: "Duyệt",
    positive: true,
    run: () => finalizeBatch(row, "fulfilled"),
  });

  // Points are only taken when the code is scanned, so refusing a pending code refunds nothing.
  const askRejectBatch = row => setConfirmModal({
    title: "Từ chối đổi thưởng",
    message: <>Mã đổi thưởng <strong>{shortId(row.id)}</strong> của <strong>{row.userName}</strong> sẽ không dùng được nữa. Mã chưa quét nên chưa trừ điểm, số điểm của sinh viên giữ nguyên.</>,
    confirmLabel: "Từ chối yêu cầu",
    run: () => finalizeBatch(row, "rejected"),
  });

  const askUndoBatch = row => setConfirmModal({
    title: "Hoàn tác đổi thưởng",
    message: <>{formatNumber(row.costPoints)} điểm sẽ được hoàn lại cho <strong>{row.userName}</strong>, phần thưởng được cộng lại vào kho.</>,
    confirmLabel: "Hoàn tác và hoàn điểm",
    run: () => finalizeBatch(row, "cancelled"),
  });

  const rejectRecyclingSubmission = async row => {
    const response = await updateRecyclingSubmissionReview(row, {
      status: "REJECTED",
      volunteerNote: row.volunteerNote || "Admin từ chối sau khi kiểm tra",
    });
    setSubmissions(current => current.map(item => item.id === row.id ? { ...item, ...response.data } : item));
    setError(response.error);
    showToast(response.error ? "Không từ chối được giao dịch gửi rác" : "Đã từ chối giao dịch gửi rác", response.error ? "danger" : "success");
  };

  const resolveReviewerName = useCallback(row => {
    const name = row.reviewerName || row.reviewedByName || row.fulfilledByName || row.scannedByName;
    if (name) return name;
    const id = row.reviewedBy || row.fulfilledBy || row.scannedBy;
    if (!id) return "";
    const user = users.find(u => u.id === id);
    return user ? user.name : id;
  }, [users]);

  const personCell = (name, group, hasBadge) => (
    <div>
      <div className="eg-user-name-cell"><strong>{name}</strong>{hasBadge && <GreenStudentBadge />}</div>
      {group && <span className="eg-cell-sub">{group}</span>}
    </div>
  );
  const placeCell = (main, sub) => <div><span className="eg-cell-main">{main}</span>{sub && <span className="eg-cell-sub">{sub}</span>}</div>;
  const reviewerCell = (name, group, emptyLabel = "Chưa duyệt") => name ? placeCell(name, group) : <span className="eg-cell-none">{emptyLabel}</span>;

  const historyColumns = [
    { key: "userName", label: "Người dùng", render: row => <strong>{row.userName}</strong> },
    { key: "binName", label: "Trạm", render: row => placeCell(row.binName, row.binLocation) },
    { key: "action", label: "Hoạt động", render: row => <span className="eg-text-cell">{row.action}</span> },
    { key: "points", label: "Điểm", className: "is-right", render: row => <strong className={Number(row.points || 0) < 0 ? "eg-points is-minus" : "eg-points"}>{Number(row.points || 0) > 0 ? `+${row.points}` : row.points}</strong> },
    { key: "timestamp", label: "Thời gian", className: "is-nowrap", render: row => formatDate(row.timestamp || row.createdAt) },
  ];

  const userColumns = [
    { key: "rank", label: "Hạng", render: row => <span className={`eg-rank-number is-top-${row.rank}`}>{row.rank}</span> },
    { key: "name", label: "Người dùng", render: row => personCell(row.name, row.group, hasGreenStudentBadge(row)) },
    { key: "scanCount", label: "Lượt cộng", className: "is-right" },
    { key: "totalPoints", label: "Điểm", className: "is-right", render: row => <strong>{formatNumber(row.totalPoints)}</strong> },
  ];

  const groupColumns = [
    { key: "rank", label: "Hạng", render: row => <span className={`eg-rank-number is-top-${row.rank}`}>{row.rank}</span> },
    { key: "group", label: "Lớp/khoa", render: row => <strong>{row.group}</strong> },
    { key: "scanCount", label: "Lượt cộng", className: "is-right" },
    { key: "totalPoints", label: "Điểm", className: "is-right", render: row => <strong>{formatNumber(row.totalPoints)}</strong> },
  ];

  const rewardColumns = [
    { key: "userName", label: "Người đổi", render: row => personCell(row.userName, row.userGroup, row.userHasGreenStudentBadge) },
    { key: "rewardLabel", label: "Phần thưởng", render: row => <span className="eg-text-cell">{row.rewardLabel}</span> },
    { key: "id", label: "Mã phiếu", render: row => <span className="eg-code" title={row.qrToken || row.id}>{shortId(row.id)}</span> },
    { key: "costPoints", label: "Điểm", className: "is-right", render: row => <strong>{formatNumber(row.costPoints)}</strong> },
    { key: "status", label: "Trạng thái", render: row => <StatusBadge status={row.status} /> },
    { key: "reviewerName", label: "Người duyệt", render: row => reviewerCell(resolveReviewerName(row), row.reviewerGroup) },
    { key: "requestedAt", label: "Thời gian", className: "is-nowrap", render: row => row.requestedAt ? formatDate(row.requestedAt) : "Chưa rõ" },
    {
      key: "actions",
      label: "Thao tác",
      render: row => row.exchangeType === "batch" ? (
        <div className="eg-table-actions">
          <button type="button" className="eg-small-btn success" disabled={sendingIds.includes(row.id)} onClick={() => askApproveBatch(row)}>Duyệt</button>
          <button type="button" className="eg-small-btn danger" disabled={sendingIds.includes(row.id)} onClick={() => askRejectBatch(row)}>Từ chối</button>
        </div>
      ) : (
        <div className="eg-table-actions">
          <button type="button" className="eg-small-btn success" disabled={sendingIds.includes(row.id)} onClick={() => askFulfillReward(row)}>Hoàn tất</button>
          <button type="button" className="eg-small-btn danger" disabled={sendingIds.includes(row.id)} onClick={() => askRejectReward(row)}>Từ chối</button>
        </div>
      ),
    },
  ];

  const completedRewardColumns = [
    { key: "userName", label: "Sinh viên", render: row => personCell(row.userName, row.userGroup, row.userHasGreenStudentBadge) },
    { key: "rewardLabel", label: "Phần thưởng", render: row => <span className="eg-text-cell">{row.rewardLabel}</span> },
    { key: "id", label: "Mã phiếu", render: row => <span className="eg-code" title={row.id}>{shortId(row.id)}</span> },
    { key: "costPoints", label: "Điểm", className: "is-right", render: row => <strong>{formatNumber(row.costPoints)}</strong> },
    { key: "status", label: "Trạng thái", render: row => <StatusBadge status={row.status} /> },
    { key: "reviewerName", label: "Người duyệt", render: row => reviewerCell(resolveReviewerName(row), row.reviewerGroup, "Không ghi nhận") },
    { key: "reviewedAt", label: "Thời gian", className: "is-nowrap", render: row => row.reviewedAt || row.requestedAt ? formatDate(row.reviewedAt || row.requestedAt) : <span className="eg-cell-none">Không ghi nhận</span> },
    {
      key: "actions",
      label: "Thao tác",
      render: row => (
        <div className="eg-table-actions">
          <button type="button" className="eg-small-btn" aria-label={`Xem chi tiết ${row.id}`} onClick={() => setSelectedRewardDetail(row)}>Chi tiết</button>
          {row.exchangeType === "batch" && row.status === "fulfilled" && <button type="button" className="eg-small-btn danger" aria-label={`Hoàn tác đổi thưởng ${row.id}`} onClick={() => askUndoBatch(row)}>Hoàn tác</button>}
        </div>
      ),
    },
  ];

  const rewardProductColumns = [
    { key: "title", label: "Sản phẩm", render: row => placeCell(row.title, row.description) },
    { key: "categoryName", label: "Danh mục", render: row => row.categoryName || <span className="eg-cell-none">Chưa phân loại</span> },
    { key: "rewardType", label: "Loại", render: row => ({ physical: "Hiện vật", badge: "Huy hiệu", title: "Danh hiệu" }[row.rewardType] || "Hiện vật") },
    { key: "costPoints", label: "Điểm cần đổi", className: "is-right", render: row => <strong>{formatNumber(row.costPoints)}</strong> },
    { key: "status", label: "Trạng thái", render: row => <StatusBadge status={row.status}>{catalogStatusLabel(row.status)}</StatusBadge> },
    {
      key: "actions",
      label: "Thao tác",
      render: row => <div className="eg-table-actions"><button type="button" className="eg-small-btn" aria-label={`Sửa sản phẩm ${row.title}`} onClick={() => { setRewardProductForm(row); setShowProductModal(true); }}>Sửa</button></div>,
    },
  ];

  const rewardCategoryColumns = [
    { key: "name", label: "Danh mục", render: row => placeCell(row.name, row.description) },
    { key: "productCount", label: "Số sản phẩm", className: "is-right", render: row => rewardProducts.filter(item => item.categoryId === row.id).length },
    { key: "status", label: "Trạng thái", render: row => <StatusBadge status={row.status}>{catalogStatusLabel(row.status)}</StatusBadge> },
    {
      key: "actions",
      label: "Thao tác",
      render: row => (
        <div className="eg-table-actions">
          <button type="button" className="eg-small-btn" aria-label={`Sửa danh mục ${row.name}`} onClick={() => { setRewardCategoryForm(row); setShowCategoryModal(true); }}>Sửa</button>
          <button type="button" className="eg-small-btn danger" aria-label={`Xóa danh mục ${row.name}`} onClick={() => removeRewardCategory(row)}>Xóa</button>
        </div>
      ),
    },
  ];

  const ruleColumns = [
    {
      key: "label",
      label: "Loại rác",
      render: rule => {
        const labels = aiClassLabels(rule).filter(label => label !== rule.label);
        const notes = [
          labels.length ? `AI nhận diện: ${labels.join(", ")}` : "",
          rules.filter(item => item.label === rule.label).length > 1 ? `Mã ${rule.id}` : "",
        ].filter(Boolean);
        return placeCell(rule.label, notes.join(" · "));
      },
    },
    { key: "binGroup", label: "Nhóm thùng", render: rule => <StatusBadge group={rule.binGroup} /> },
    {
      key: "points",
      label: "Điểm cộng",
      render: rule => (
        <span className="eg-rule-points">
          <input aria-label={`Điểm cho ${rule.label}`} type="number" min="0" value={rule.points} onChange={event => updateRule(rule.id, { points: Number(event.target.value) })} />
          <span>điểm / {!rule.unit || rule.unit === "item" ? "món" : rule.unit}</span>
        </span>
      ),
    },
    {
      key: "enabled",
      label: "Trạng thái",
      render: rule => (
        <label className="eg-switch">
          <input type="checkbox" aria-label={`Cộng điểm cho ${rule.label}`} checked={rule.enabled} onChange={event => updateRule(rule.id, { enabled: event.target.checked })} />
          <span>{rule.enabled ? "Đang bật" : "Đang tắt"}</span>
        </label>
      ),
    },
    ...(rules.some(rule => conflictingLegacyRules(rule).length) ? [{
      key: "legacyRules",
      label: "Quy tắc cũ",
      render: rule => {
        const conflicts = conflictingLegacyRules(rule);
        if (!conflicts.length) return <span className="eg-cell-none">Như hiện tại</span>;
        const values = Array.from(new Set(conflicts.map(legacy => `${legacy.points} điểm${legacy.enabled ? "" : " (đã tắt)"}`)));
        return <span className="eg-cell-none" title={`Mã quy tắc: ${conflicts.map(legacy => legacy.id).join(", ")}`}>{values.join(", ")}</span>;
      },
    }] : []),
  ];

  const submissionColumns = [
    { key: "userName", label: "Sinh viên", render: row => personCell(row.userName, row.userGroup) },
    {
      key: "wasteTypeName",
      label: "Rác gửi",
      render: row => (
        <div className="eg-proof-cell">
          <ProofThumb url={row.proofImageUrl} label={`Xem ảnh minh chứng của ${row.userName}`} />
          {placeCell(row.wasteTypeName, `${formatSubmissionQuantity(row)}${row.pointsPerUnitSnapshot != null ? ` · ${row.pointsPerUnitSnapshot} điểm/${row.unit || row.wasteTypeUnit || "món"}` : ""}`)}
        </div>
      ),
    },
    { key: "binName", label: "Trạm", render: row => placeCell(row.binName, row.binLocation) },
    {
      key: "status",
      label: "Trạng thái",
      render: row => (
        <div className="eg-status-cell">
          <StatusBadge status={row.status}>{submissionStatusLabel(row.status)}</StatusBadge>
          <span className="eg-code">{row.qrToken}</span>
        </div>
      ),
    },
    {
      key: "reviewerName",
      label: "Người duyệt",
      render: row => (
        <div className="eg-submission-note">
          {row.reviewerName ? <span className="eg-cell-main">{row.reviewerName}</span> : <span className="eg-cell-none">{["POINT_CONFIRMED", "REJECTED"].includes(row.status) ? "Không ghi nhận" : "Chưa duyệt"}</span>}
          {row.riskReasons?.length > 0 && <strong>Cần kiểm tra: {riskReasonText(row.riskReasons)}</strong>}
          {row.volunteerNote && <span>{row.volunteerNote}</span>}
        </div>
      ),
    },
    {
      key: "actions",
      label: "Thao tác",
      render: row => canApproveSubmission(row) || canRejectSubmission(row) ? (
        <div className="eg-table-actions">
          {canApproveSubmission(row) && <button type="button" className="eg-small-btn success" disabled={sendingIds.includes(row.id)} aria-label={`Duyệt giao dịch ${row.qrToken}`} onClick={() => void onceAtATime(row.id, () => approveRecyclingSubmission(row))}>Duyệt</button>}
          {canRejectSubmission(row) && <button type="button" className="eg-small-btn danger" disabled={sendingIds.includes(row.id)} aria-label={`Từ chối giao dịch ${row.qrToken}`} onClick={() => askRejectSubmission(row)}>Từ chối</button>}
        </div>
      ) : <span className="eg-cell-none">Đã xử lý</span>,
    },
  ];

  const rankedUsers = userLeaderboard.map((row, index) => ({ ...row, rank: index + 1 }));
  const rankedGroups = groupLeaderboard.map((row, index) => ({ ...row, rank: index + 1 }));
  const positiveHistory = filteredHistory.filter(row => Number(row.points || 0) > 0);
  const totalGrantedPoints = positiveHistory.reduce((sum, row) => sum + Number(row.points || 0), 0);
  const pendingSubmissions = submissions.filter(row => canRejectSubmission(row));
  const pendingSubmissionCount = pendingSubmissions.length;
  const pendingRewardCount = rewardExchangeRows.filter(row => row.status === "pending").length;
  const activeRewardProductCount = rewardProductsWithCategories.filter(row => row.status === "active").length;
  const filterTabs = ["overview", "manual", "rankings"];
  const showFilters = filterTabs.includes(activeTab);
  const hasFilters = Boolean(dateFrom || dateTo || userGroup || binGroup || userId);
  const firstLoad = loading && !users.length && !rules.length;
  const stat = value => (firstLoad ? <span className="eg-skeleton is-stat" aria-label="Đang tải" /> : formatNumber(value));

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Ecopoint</h1>
          <p>Duyệt giao dịch gửi rác, điều chỉnh điểm và quản lý quà đổi thưởng.</p>
        </div>
        <div className="eg-button-row">
          <button type="button" className="eg-secondary-btn" onClick={refreshData} disabled={loading} aria-busy={loading}><ArrowClockwise size={17} aria-hidden="true" className={loading ? "eg-spin" : undefined} />Tải lại dữ liệu</button>
        </div>
      </div>

      {!loading && error && <section className="eg-alert">Không tải được dữ liệu. Kiểm tra kết nối mạng và thử lại.</section>}

      <nav ref={tabListRef} className={`eg-tab-list${tabsAtEnd ? " is-tabs-end" : ""}`} role="tablist" aria-label="Khu vực quản lý Ecopoint">
        {ECOPOINT_TABS.map(tab => {
          const badge = tab.id === "submissions" ? pendingSubmissionCount : tab.id === "redemptions" ? pendingRewardCount : 0;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={activeTab === tab.id ? "eg-tab-button is-active" : "eg-tab-button"}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
              {badge > 0 && <span className="eg-tab-badge" aria-label={`${badge} cần xử lý`}>{badge}</span>}
            </button>
          );
        })}
      </nav>

      {showFilters && (
        <section className="eg-card eg-filter-panel" aria-label="Bộ lọc Ecopoint">
          <div className="eg-filter-row">
            <label>
              Từ ngày
              <input type="date" value={filters.dateFrom} onChange={event => updateFilter("dateFrom", event.target.value)} />
            </label>
            <label>
              Đến ngày
              <input type="date" value={filters.dateTo} onChange={event => updateFilter("dateTo", event.target.value)} />
            </label>
            <label>
              Lớp/khoa
              <select aria-label="Lớp/khoa" value={filters.userGroup} onChange={event => updateFilter("group", event.target.value)}>
                <option value="">Tất cả lớp/khoa</option>
                {visibleUserGroups.map(group => <option key={group} value={group}>{group}</option>)}
              </select>
            </label>
            <label>
              Nhóm rác
              <select aria-label="Nhóm rác" value={filters.binGroup} onChange={event => updateFilter("binGroup", event.target.value)}>
                <option value="">Tất cả nhóm rác</option>
                {BIN_GROUPS.map(group => <option key={group.id} value={group.label}>{group.label}</option>)}
              </select>
            </label>
            {hasFilters && <button type="button" className="eg-secondary-btn" onClick={() => setSearchParams(new URLSearchParams())}>Xóa bộ lọc</button>}
          </div>
        </section>
      )}

      <div className="eg-tab-panel">
        {activeTab === "overview" && (
          <>
            <div className="eg-stat-grid">
              <article className="eg-stat-card tone-green">
                <div><span>Ecopoint đã cấp</span><strong>{stat(totalGrantedPoints)}</strong><small>{positiveHistory.length} lượt cộng theo bộ lọc</small></div>
              </article>
              <article className="eg-stat-card tone-orange">
                <div><span>Giao dịch cần xử lý</span><strong>{stat(pendingSubmissionCount)}</strong><small>Lượt gửi rác chưa xác nhận</small></div>
              </article>
              <article className="eg-stat-card">
                <div><span>Đổi thưởng chờ duyệt</span><strong>{stat(pendingRewardCount)}</strong><small>Yêu cầu chưa trao quà</small></div>
              </article>
              <article className="eg-stat-card tone-green">
                <div><span>Sản phẩm đang đổi</span><strong>{stat(activeRewardProductCount)}</strong><small>{rewardCategories.length} danh mục quà tặng</small></div>
              </article>
            </div>
            <div className="eg-two-col">
              <section className="eg-card">
                <div className="eg-card-head">
                  <h2>Top sinh viên</h2>
                  <button type="button" className="eg-card-link" onClick={() => setActiveTab("rankings")}>Bảng xếp hạng<CaretRight size={14} aria-hidden="true" /></button>
                </div>
                {firstLoad ? <ListSkeleton /> : rankedUsers.length === 0 ? <p className="eg-muted-block">Chưa có điểm theo bộ lọc.</p> : (
                  <div className="eg-ecopoint-rank-list">
                    {rankedUsers.slice(0, 5).map(row => (
                      <div key={row.id || row.name} className="eg-ecopoint-rank-item">
                        <span className={`eg-rank-number is-top-${row.rank}`}>{row.rank}</span>
                        <div>
                          <strong>{row.name} {hasGreenStudentBadge(row) && <GreenStudentBadge />}</strong>
                          <span>{row.group || "Không rõ lớp/khoa"}</span>
                        </div>
                        <strong>{formatNumber(row.totalPoints)}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <section className="eg-card">
                <div className="eg-card-head">
                  <h2>Việc cần xử lý</h2>
                  {pendingSubmissionCount > 0 && <button type="button" className="eg-card-link" onClick={() => setActiveTab("submissions")}>Xem tất cả {pendingSubmissionCount}<CaretRight size={14} aria-hidden="true" /></button>}
                </div>
                {firstLoad ? <ListSkeleton /> : pendingSubmissions.length === 0 ? <p className="eg-muted-block">Không có giao dịch gửi rác cần xử lý.</p> : (
                  <div className="eg-ecopoint-action-list">
                    {pendingSubmissions.slice(0, 5).map(row => (
                      <button key={row.id || row.qrToken} type="button" className="eg-ecopoint-action-item" onClick={() => setActiveTab("submissions")}>
                        <span className="eg-ecopoint-action-text">
                          <strong>{row.userName}</strong>
                          <small>{row.wasteTypeName || "Chưa rõ loại rác"} · {formatSubmissionQuantity(row)} · {row.binName}</small>
                        </span>
                        <StatusBadge status={row.status}>{submissionStatusLabel(row.status)}</StatusBadge>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </>
        )}

        {activeTab === "manual" && (
          <>
            <section className="eg-card">
              <div className="eg-card-head">
                <div>
                  <h2>Điều chỉnh điểm thủ công</h2>
                  <p>Nhập số âm để trừ điểm. Mọi thay đổi được ghi vào nhật ký kèm lý do.</p>
                </div>
              </div>
              <form className="eg-point-form" onSubmit={submitManualPoint}>
                <SearchableUserPicker
                  label="Người nhận điểm"
                  searchLabel="Tìm người nhận điểm"
                  users={users}
                  value={manualForm.userId}
                  query={manualUserQuery}
                  onQueryChange={setManualUserQuery}
                  onSelect={user => setManualForm(current => ({ ...current, userId: user.id }))}
                />
                <label>
                  Số điểm
                  <input aria-label="Số điểm" type="number" value={manualForm.points} onChange={event => setManualForm(current => ({ ...current, points: event.target.value }))} />
                </label>
                <label>
                  Lý do
                  <input aria-label="Lý do" value={manualForm.action} onChange={event => setManualForm(current => ({ ...current, action: event.target.value }))} />
                </label>
                <button type="submit" className="eg-primary-btn" disabled={manualBusy}>{manualBusy ? "Đang lưu…" : Number(manualForm.points) < 0 ? "Trừ điểm thủ công" : "Cộng điểm thủ công"}</button>
              </form>
            </section>
            <section className="eg-card">
              <div className="eg-card-head"><h2>Lịch sử cộng điểm</h2></div>
              <DataTable columns={historyColumns} rows={filteredHistory} loading={firstLoad} emptyText={hasFilters ? "Không có lượt cộng điểm nào khớp bộ lọc." : "Chưa có lịch sử cộng điểm."} />
            </section>
          </>
        )}

        {activeTab === "rules" && (
          <section className="eg-card">
            <div className="eg-card-head">
              <div>
                <h2>Điểm theo loại rác</h2>
                <p>Áp dụng cho lượt gửi tạo sau khi lưu. Lượt đã tạo giữ nguyên đơn giá cũ.{rules.some(rule => conflictingLegacyRules(rule).length) && " Cột Quy tắc cũ chỉ để đối chiếu."}</p>
              </div>
              <div className="eg-button-row">
                {rulesDirty && <span className="eg-unsaved-note" role="note">Có thay đổi chưa lưu</span>}
                <button type="button" className="eg-primary-btn" onClick={saveRules} disabled={!rulesDirty || rulesBusy}>{rulesBusy ? "Đang lưu…" : "Lưu quy tắc điểm"}</button>
              </div>
            </div>
            <DataTable columns={ruleColumns} rows={rules} loading={firstLoad} emptyText="Chưa có loại rác nào." />
          </section>
        )}

        {activeTab === "catalog" && (
          <div className="eg-stack">
            <section className="eg-card">
              <div className="eg-card-head">
                <h2>Danh mục quà tặng</h2>
                <button type="button" className="eg-primary-btn" onClick={() => { setRewardCategoryForm(initialRewardCategoryForm); setShowCategoryModal(true); }}>Thêm danh mục</button>
              </div>
              <DataTable columns={rewardCategoryColumns} rows={rewardCategories} loading={firstLoad} emptyText="Chưa có danh mục quà tặng." />
            </section>
            <section className="eg-card">
              <div className="eg-card-head">
                <h2>Sản phẩm đổi thưởng</h2>
                <button type="button" className="eg-primary-btn" onClick={() => { setRewardProductForm(initialRewardProductForm); setShowProductModal(true); }}>Thêm sản phẩm</button>
              </div>
              <DataTable columns={rewardProductColumns} rows={rewardProductsWithCategories} loading={firstLoad} emptyText="Chưa có sản phẩm đổi thưởng." />
            </section>
          </div>
        )}

        {activeTab === "submissions" && (
          <section className="eg-card">
            <div className="eg-card-head">
              <div>
                <h2>Giao dịch gửi rác</h2>
                <p>Theo dõi QR sinh viên, ảnh minh chứng và trạng thái xác minh từ tình nguyện viên.</p>
              </div>
            </div>
            <DataTable columns={submissionColumns} rows={submissions} loading={firstLoad} emptyText="Chưa có giao dịch gửi rác." />
          </section>
        )}

        {activeTab === "redemptions" && (
          <>
            <section className="eg-card">
              <div className="eg-card-head"><h2>Yêu cầu đổi thưởng</h2></div>
              <DataTable columns={rewardColumns} rows={rewardExchangeRows} loading={firstLoad} emptyText="Chưa có yêu cầu đổi thưởng." />
            </section>
            <section className="eg-card">
              <div className="eg-card-head"><h2>Lịch sử đổi thưởng</h2></div>
              <DataTable columns={completedRewardColumns} rows={processedRewardRows} loading={firstLoad} emptyText="Chưa có yêu cầu đổi thưởng nào đã xử lý." />
            </section>
          </>
        )}

        {activeTab === "rankings" && (
          <div className="eg-two-col">
            <section className="eg-card">
              <div className="eg-card-head"><h2>Bảng xếp hạng cá nhân</h2></div>
              <DataTable compact columns={userColumns} rows={rankedUsers} loading={firstLoad} emptyText="Chưa có điểm theo bộ lọc." />
            </section>
            <section className="eg-card">
              <div className="eg-card-head"><h2>Bảng xếp hạng lớp/khoa</h2></div>
              <DataTable compact columns={groupColumns} rows={rankedGroups} loading={firstLoad} emptyText="Chưa có lớp/khoa có điểm." />
            </section>
          </div>
        )}
      </div>
      {/* Modal: ghi chú kiểm tra rủi ro trước khi duyệt */}
      <Modal open={riskModal.open} title="Giao dịch có cảnh báo — cần kiểm tra" onClose={() => setRiskModal({ open: false, row: null, note: "" })}>
        <form className="eg-form is-single" onSubmit={async event => { event.preventDefault(); if (!riskModal.note.trim()) return; await doApproveSubmission(riskModal.row, riskModal.note); }}>
          {riskModal.row?.riskReasons?.length > 0 && (
            <p className="eg-alert is-warning">
              Cảnh báo: {riskReasonText(riskModal.row.riskReasons)}
            </p>
          )}
          <label>
            Kết quả kiểm tra và lý do duyệt
            <small>Bắt buộc điền trước khi xác nhận duyệt giao dịch này.</small>
            <textarea
              aria-label="Kết quả kiểm tra và lý do duyệt"
              rows="3"
              required
              value={riskModal.note}
              onChange={event => setRiskModal(current => ({ ...current, note: event.target.value }))}
            />
          </label>
          <div className="eg-form-actions">
            <button type="button" className="eg-secondary-btn" onClick={() => setRiskModal({ open: false, row: null, note: "" })}>Hủy</button>
            <button type="submit" className="eg-primary-btn" disabled={riskModalBusy || !riskModal.note.trim()}>{riskModalBusy ? "Đang duyệt…" : "Xác nhận duyệt"}</button>
          </div>
        </form>
      </Modal>

      {/* Modal: xác nhận từ chối, hủy mã, hoàn tác */}
      <Modal open={Boolean(confirmModal)} title={confirmModal?.title || ""} onClose={() => setConfirmModal(null)}>
        {confirmModal && (
          <div className="eg-form is-single">
            <p>{confirmModal.message}</p>
            <div className="eg-form-actions">
              <button type="button" className="eg-secondary-btn" onClick={() => setConfirmModal(null)}>Quay lại</button>
              <button type="button" className={confirmModal.positive ? "eg-primary-btn" : "eg-danger-btn"} disabled={confirmBusy} onClick={runConfirmedAction}>{confirmBusy ? "Đang xử lý…" : confirmModal.confirmLabel}</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: xác nhận xóa danh mục quà tặng */}
      <Modal open={deleteCategoryModal.open} title="Xóa danh mục quà tặng" onClose={() => setDeleteCategoryModal({ open: false, row: null })}>
        <div className="eg-form is-single">
          <p>Xóa danh mục <strong>{deleteCategoryModal.row?.name}</strong>? Hành động này không thể hoàn tác. Các sản phẩm đang dùng danh mục này sẽ không còn được phân loại.</p>
          <div className="eg-form-actions">
            <button type="button" className="eg-secondary-btn" onClick={() => setDeleteCategoryModal({ open: false, row: null })}>Hủy</button>
            <button type="button" className="eg-danger-btn" disabled={deleteCategoryBusy} onClick={doRemoveRewardCategory}>{deleteCategoryBusy ? "Đang xóa…" : "Xóa danh mục"}</button>
          </div>
        </div>
      </Modal>

      {/* Modal: form thêm/sửa danh mục */}
      <Modal open={showCategoryModal} title={rewardCategoryForm.id ? "Sửa danh mục quà tặng" : "Thêm danh mục quà tặng"} onClose={() => { setShowCategoryModal(false); setRewardCategoryForm(initialRewardCategoryForm); }}>
        <form className="eg-form" onSubmit={submitRewardCategory}>
          <label>
            Tên danh mục
            <input aria-label="Tên danh mục quà tặng" value={rewardCategoryForm.name} onChange={event => setRewardCategoryForm(current => ({ ...current, name: event.target.value }))} />
          </label>
          <label>
            Trạng thái
            <select aria-label="Trạng thái danh mục quà tặng" value={rewardCategoryForm.status} onChange={event => setRewardCategoryForm(current => ({ ...current, status: event.target.value }))}>
              <option value="active">Đang áp dụng</option>
              <option value="inactive">Tạm ẩn</option>
            </select>
          </label>
          <label>
            Màu hiển thị
            <input aria-label="Màu danh mục quà tặng" type="color" value={rewardCategoryForm.color} onChange={event => setRewardCategoryForm(current => ({ ...current, color: event.target.value }))} />
          </label>
          <label className="eg-wide-field">
            Mô tả
            <textarea aria-label="Mô tả danh mục quà tặng" rows="2" value={rewardCategoryForm.description} onChange={event => setRewardCategoryForm(current => ({ ...current, description: event.target.value }))} />
          </label>
          <div className="eg-form-actions">
            <button type="button" className="eg-secondary-btn" onClick={() => { setShowCategoryModal(false); setRewardCategoryForm(initialRewardCategoryForm); }}>Hủy</button>
            <button type="submit" className="eg-primary-btn" disabled={categoryBusy}>{categoryBusy ? "Đang lưu…" : "Lưu danh mục quà tặng"}</button>
          </div>
        </form>
      </Modal>

      {/* Modal: form thêm/sửa sản phẩm */}
      <Modal open={showProductModal} title={rewardProductForm.id ? "Sửa sản phẩm đổi thưởng" : "Thêm sản phẩm đổi thưởng"} onClose={() => { setShowProductModal(false); setRewardProductForm(initialRewardProductForm); }}>
        <form className="eg-form" onSubmit={submitRewardProduct}>
          <label>
            Tên sản phẩm
            <input aria-label="Tên sản phẩm" value={rewardProductForm.title} onChange={event => setRewardProductForm(current => ({ ...current, title: event.target.value }))} />
          </label>
          <label>
            Danh mục
            <select aria-label="Danh mục sản phẩm" value={rewardProductForm.categoryId} onChange={event => setRewardProductForm(current => ({ ...current, categoryId: event.target.value, categoryName: rewardCategories.find(category => category.id === event.target.value)?.name || "" }))}>
              <option value="">Chưa phân loại</option>
              {rewardCategories.filter(category => category.status === "active" || category.id === rewardProductForm.categoryId).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label>
            Điểm cần đổi
            <input aria-label="Điểm cần đổi" type="number" min="0" value={rewardProductForm.costPoints} onChange={event => setRewardProductForm(current => ({ ...current, costPoints: event.target.value }))} />
          </label>
          <label>
            Trạng thái
            <select aria-label="Trạng thái sản phẩm" value={rewardProductForm.status} onChange={event => setRewardProductForm(current => ({ ...current, status: event.target.value }))}>
              <option value="active">Đang áp dụng</option>
              <option value="inactive">Tạm ẩn</option>
            </select>
          </label>
          <label>
            Loại phần thưởng
            <select aria-label="Loại phần thưởng" value={rewardProductForm.rewardType || "physical"} onChange={event => setRewardProductForm(current => ({ ...current, rewardType: event.target.value, badgeKey: event.target.value === "physical" ? "" : (current.badgeKey || "green_student") }))}>
              <option value="physical">Hiện vật</option>
              <option value="badge">Huy hiệu</option>
              <option value="title">Danh hiệu</option>
            </select>
          </label>
          {(rewardProductForm.rewardType === "badge" || rewardProductForm.rewardType === "title") && (
            <label>
              Mã huy hiệu
              <input aria-label="Mã huy hiệu" value={rewardProductForm.badgeKey || "green_student"} onChange={event => setRewardProductForm(current => ({ ...current, badgeKey: event.target.value }))} />
            </label>
          )}
          <label>
            Màu hiển thị
            <input aria-label="Màu hiển thị" type="color" value={rewardProductForm.color} onChange={event => setRewardProductForm(current => ({ ...current, color: event.target.value }))} />
          </label>
          <label className="eg-wide-field">
            Mô tả sản phẩm
            <textarea aria-label="Mô tả sản phẩm" rows="3" value={rewardProductForm.description} onChange={event => setRewardProductForm(current => ({ ...current, description: event.target.value }))} />
          </label>
          <div className="eg-form-actions">
            <button type="button" className="eg-secondary-btn" onClick={() => { setShowProductModal(false); setRewardProductForm(initialRewardProductForm); }}>Hủy</button>
            <button type="submit" className="eg-primary-btn" disabled={productBusy}>{productBusy ? "Đang lưu…" : "Lưu sản phẩm đổi thưởng"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(selectedRewardDetail)} title="Chi tiết đổi thưởng" onClose={() => setSelectedRewardDetail(null)}>
        {selectedRewardDetail && (
          <div className="eg-reward-detail">
            <div className="eg-detail-grid">
              <div><span>Mã phiếu</span><strong>{selectedRewardDetail.id}</strong></div>
              <div><span>Sinh viên</span><strong>{selectedRewardDetail.userName}</strong></div>
              <div><span>Tổng điểm</span><strong>{selectedRewardDetail.costPoints}</strong></div>
              <div><span>Nguồn xác nhận</span><strong>{selectedRewardDetail.confirmedSource || "Admin web"}</strong></div>
              <div><span>Người xác nhận</span><strong>{rewardReviewerNameFor(selectedRewardDetail) || "Không rõ"}</strong></div>
              <div><span>Thời gian</span><strong>{selectedRewardDetail.reviewedAt ? formatDate(selectedRewardDetail.reviewedAt) : "Chưa rõ"}</strong></div>
            </div>
            <DataTable
              columns={[
                { key: "rewardTitle", label: "Sản phẩm", render: row => row.rewardTitle || row.rewardLabel || row.rewardId || "Phần thưởng" },
                { key: "quantity", label: "Số lượng" },
                { key: "pointsEach", label: "Điểm từng món" },
                { key: "pointsTotal", label: "Tổng điểm" },
              ]}
              rows={(() => {
                const items = selectedRewardDetail.items || [];
                if (items.length) {
                  return items.map((item, index) => ({
                    id: item.id || `${selectedRewardDetail.id}-${index}`,
                    rewardTitle: item.rewardTitle || item.rewardLabel || item.rewardId,
                    quantity: item.quantity || 1,
                    pointsEach: item.pointsEach || 0,
                    pointsTotal: item.pointsTotal || 0,
                  }));
                }
                if (selectedRewardDetail.rewardLabel || selectedRewardDetail.costPoints) {
                  return [{
                    id: `${selectedRewardDetail.id}-0`,
                    rewardTitle: selectedRewardDetail.rewardLabel || "Phần thưởng",
                    quantity: 1,
                    pointsEach: selectedRewardDetail.costPoints || 0,
                    pointsTotal: selectedRewardDetail.costPoints || 0,
                  }];
                }
                return [];
              })()}
              emptyText="Không có chi tiết sản phẩm."
            />
            {selectedRewardDetail.adminNote && <p className="eg-detail-note"><strong>Ghi chú:</strong> {selectedRewardDetail.adminNote}</p>}
          </div>
        )}
      </Modal>
      <Toast message={toast} tone={toastTone} onClose={() => setToast("")} />
    </div>
  );
}
