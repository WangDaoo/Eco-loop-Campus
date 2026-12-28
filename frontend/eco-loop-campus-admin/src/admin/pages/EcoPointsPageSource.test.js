const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const source = readFileSync(join(__dirname, "EcoPointsPage.js"), "utf8");

test("EcoPointsPage does not let admins create reward redemptions manually", () => {
  expect(source).not.toMatch(/Quy đổi phần thưởng/);
  expect(source).not.toMatch(/Tạo yêu cầu đổi thưởng/);
  expect(source).not.toMatch(/eg-reward-redemption-form/);
  expect(source).not.toMatch(/saveRewardRedemption/);
  expect(source).not.toMatch(/const submitReward =/);
  expect(source).not.toMatch(/onSubmit=\{submitReward\}/);
  expect(source).not.toMatch(/rewardUserQuery/);
});

test("EcoPointsPage keeps reward catalog and redemption history management", () => {
  expect(source).toMatch(/Sản phẩm đổi thưởng/);
  expect(source).toMatch(/Lưu danh mục quà tặng/);
  expect(source).toMatch(/Lưu sản phẩm đổi thưởng/);
  expect(source).toMatch(/Yêu cầu đổi thưởng/);
  expect(source).toMatch(/<h2>Lịch sử đổi thưởng<\/h2>/);
  expect(source).toMatch(/updateRewardRedemption/);
  expect(source).toMatch(/finalizeRewardRedemptionBatch/);
});

test("EcoPointsPage fills reward batch requests into the main redemption table", () => {
  expect(source).toMatch(/const rewardExchangeRows = useMemo/);
  expect(source).toMatch(/String\(row\.status \|\| ""\)\.toLowerCase\(\) === "pending"/);
  expect(source).toMatch(/rows=\{rewardExchangeRows\}/);
  expect(source).not.toMatch(/rows=\{rewardRequests\}/);
});

test("EcoPointsPage keeps only processed reward batches in the lower history section", () => {
  expect(source).toMatch(/const processedRewardRows = useMemo/);
  expect(source).toMatch(/String\(row\.status \|\| ""\)\.toLowerCase\(\) !== "pending"/);
  expect(source).toMatch(/rows=\{processedRewardRows\}/);
  expect(source).not.toMatch(/rewardBatches\.map\(batch => \(/);
});

test("EcoPointsPage groups management areas into focused tabs", () => {
  expect(source).toMatch(/const ECOPOINT_TABS = \[/);
  for (const label of ["Tổng quan", "Cộng điểm", "Quy tắc điểm", "Sản phẩm", "Gửi rác", "Đổi thưởng", "Xếp hạng"]) {
    expect(source).toMatch(new RegExp(`label: "${label}"`));
  }
  expect(source).toMatch(/role="tablist"/);
  expect(source).toMatch(/role="tab"/);
  expect(source).toMatch(/aria-selected=\{activeTab === tab\.id\}/);
  expect(source).toMatch(/activeTab === "overview"/);
  expect(source).toMatch(/activeTab === "manual"/);
  expect(source).toMatch(/activeTab === "rules"/);
  expect(source).toMatch(/activeTab === "catalog"/);
  expect(source).toMatch(/activeTab === "submissions"/);
  expect(source).toMatch(/activeTab === "redemptions"/);
  expect(source).toMatch(/activeTab === "rankings"/);
});

test("EcoPointsPage shows who approved recycling submission points", () => {
  expect(source).toMatch(/label: "Người duyệt"/);
  expect(source).toMatch(/reviewerName/);
});

test("EcoPointsPage shows who approved reward redemptions", () => {
  expect(source).toMatch(/const rewardReviewerNameFor = /);
  expect(source).toMatch(/resolveReviewerName/);
  expect(source).toMatch(/rewardColumns[\s\S]*label: "Người duyệt"/);
  expect(source).toMatch(/rewardColumns[\s\S]*reviewerName/);
});

test("EcoPointsPage only promises a refund when points were actually taken", () => {
  const reject = source.slice(source.indexOf("const askRejectBatch"), source.indexOf("const askUndoBatch"));
  const undo = source.slice(source.indexOf("const askUndoBatch"), source.indexOf("const rejectRecyclingSubmission"));
  expect(reject).toMatch(/finalizeBatch\(row, "rejected"\)/);
  expect(reject).toMatch(/giữ nguyên/);
  expect(reject).not.toMatch(/hoàn lại/);
  expect(undo).toMatch(/finalizeBatch\(row, "cancelled"\)/);
  expect(undo).toMatch(/hoàn lại/);
});

test("EcoPointsPage ignores a second click while an approval is still being sent", () => {
  expect(source).toMatch(/if \(sendingRef\.current\.has\(id\)\) return;/);
  expect(source).toMatch(/onceAtATime\(row\.id, \(\) => approveRecyclingSubmission\(row\)\)/);
});

test("EcoPointsPage requires confirmation before approving/fulfilling rewards", () => {
  expect(source).toMatch(/askApproveBatch/);
  expect(source).toMatch(/askFulfillReward/);
  expect(source).toMatch(/Duyệt đổi thưởng/);
  expect(source).toMatch(/Hoàn tất đổi thưởng/);
  expect(source).toMatch(/confirmLabel: "Duyệt",\r?\n    positive: true/);
  expect(source).toMatch(/confirmModal\.positive \? "eg-primary-btn" : "eg-danger-btn"/);
  expect(source).toMatch(/confirmLabel: "Hoàn tất"/);
});
