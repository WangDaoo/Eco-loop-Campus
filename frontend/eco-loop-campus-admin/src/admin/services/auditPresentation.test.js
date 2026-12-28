import { auditChanges, auditObjectName, formatAuditValue, resourceLabel, shortId } from "./auditPresentation";

test("an update lists only the fields that really changed", () => {
  expect(
    auditChanges({
      beforeData: { name: "An", status: "active", updated_at: "1" },
      afterData: { name: "An", status: "locked", updated_at: "2" },
    }),
  ).toEqual([{ field: "status", before: "active", after: "locked" }]);
});

test("a creation lists only the fields that hold a value", () => {
  expect(
    auditChanges({ beforeData: null, afterData: { name: "Bút", note: "", stock: 0, badges: [] } }).map((item) => item.field),
  ).toEqual(["name", "stock"]);
});

test("objects and tables get readable names", () => {
  expect(auditObjectName({ afterData: { title: "Gửi 5 chai nhựa" } })).toBe("Gửi 5 chai nhựa");
  expect(auditObjectName({ beforeData: null, afterData: null })).toBe("");
  expect(resourceLabel("reward_stock_movements")).toBe("Nhập xuất kho quà");
  expect(resourceLabel("table_not_known_yet")).toBe("table_not_known_yet");
  expect(formatAuditValue(false)).toBe("Không");
  expect(formatAuditValue(0)).toBe("0");
  expect(auditObjectName({ afterData: { partner_name: "Xanh Việt" } })).toBe("Xanh Việt");
});

test("coded values and long ids are shown the way the pages name them", () => {
  expect(formatAuditValue("dispatched", "status")).toBe("Đã giao");
  expect(formatAuditValue("POINT_CONFIRMED", "status")).toBe("Đã cộng điểm");
  expect(formatAuditValue("code_not_known_yet", "status")).toBe("code_not_known_yet");
  expect(formatAuditValue("received", "note")).toBe("received");
  expect(formatAuditValue(5000000, "amount_vnd")).toBe("5.000.000");
  expect(formatAuditValue("119d04c9-1338-41c6-850e-6081e4747927", "batch_id")).toBe("119d04c9");
});

test("records without a name are described by data people recognise", () => {
  const name = (resource, afterData) => auditObjectName({ resource, afterData });
  expect(name("recycling_submissions", { qr_token: "ECL-SUB-20261227105301-613925" })).toBe("Mã đối chiếu 613925");
  expect(name("reward_redemption_batches", { total_cost_points: 60 })).toBe("Mã đổi thưởng 60 điểm");
  expect(name("point_history", { points: -1200 })).toBe("Trừ 1.200 điểm");
  expect(name("campaign_funding", { kind: "receipt", amount_vnd: 5000000 })).toBe("Đã nhận tiền 5.000.000 đ");
  expect(name("collection_tasks", { task_type: "maintenance" })).toBe("Bảo trì");
  expect(name("point_rules", { label: "Pin" })).toBe("Pin");
  expect(name("recycling_submissions", { qr_token: null })).toBe("");
  expect(name("duty_shifts", { status: "scheduled" })).toBe("");
});

test("long ids are shortened, readable codes are kept", () => {
  expect(shortId("119d04c9-1338-41c6-850e-6081e4747927")).toBe("119d04c9");
  expect(shortId("pred-c26b1f9a-3fec-48fa-9f52-1ebc169fb609")).toBe("c26b1f9a");
  expect(shortId("scan-1798434198748-f943a62dfac2b8")).toBe("f943a62d");
  expect(shortId("UTEHY_BIN_A1")).toBe("UTEHY_BIN_A1");
  expect(shortId(null)).toBe("");
});
