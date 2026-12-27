import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import EngagementPage from "./EngagementPage";
import ModelVersionsPanel from "../components/ModelVersionsPanel";
import { requestBackend } from "../services/supabaseStore";
jest.mock("../services/supabaseStore", () => ({
  requestBackend: jest.fn(),
  downloadImpactReport: jest.fn(),
}));
const data = {
  campaigns: [
    {
      id: "c",
      title: "Tuần xanh",
      description: "Thử",
      startsAt: "2026-12-08T00:00:00Z",
      endsAt: "2026-12-15T00:00:00Z",
      status: "active",
      participantCount: 1,
      activeParticipantCount: 1,
      progress: [],
      funding: { receipt: 1000, expense: 0 },
    },
  ],
  sponsors: [
    { id: "s", name: "Nhà tài trợ", contact: "Đầu mối", status: "active" },
  ],
  fundingEntries: [],
  groups: [],
  messages: [],
  wasteTypes: [],
  bins: [],
  devices: [],
  readings: [],
  impactFactors: [],
  impact: {
    confirmedByUnit: [],
    receipts: [],
    receivedWeightKg: 0,
    unestimatedWeightKg: 0,
    estimatedCo2Kg: null,
    methodology: "Khối lượng thực nhận",
  },
};
beforeEach(() => {
  jest.clearAllMocks();
  requestBackend.mockResolvedValue({ data });
});

test("funding submits the campaign, evidence reference and actual received amount", async () => {
  render(<EngagementPage />);
  await screen.findByRole("button", { name: "Sửa Tuần xanh" });
  fireEvent.click(screen.getByRole("button", { name: "Tài trợ" }));
  // Form ghi nhận nằm trong modal — cần mở modal trước
  fireEvent.click(screen.getByRole("button", { name: "Ghi nhận chứng từ mới" }));
  fireEvent.change(screen.getByLabelText("Chiến dịch nhận tài trợ"), {
    target: { value: "c" },
  });
  fireEvent.change(screen.getByLabelText("Nhà tài trợ"), {
    target: { value: "s" },
  });
  fireEvent.change(screen.getByLabelText("Số tiền (VND)"), {
    target: { value: "500000" },
  });
  fireEvent.change(screen.getByLabelText("Mã tham chiếu chứng từ"), {
    target: { value: "RCPT-1" },
  });
  fireEvent.change(screen.getByLabelText("Nội dung / căn cứ"), {
    target: { value: "Đã nhận theo chứng từ" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Ghi nhận tài trợ / chi" }),
  );
  await waitFor(() =>
    expect(requestBackend).toHaveBeenCalledWith(
      "/api/admin/engagement/funding",
      {
        method: "POST",
        body: {
          kind: "receipt",
          campaignId: "c",
          sponsorId: "s",
          amountVnd: 500000,
          reference: "RCPT-1",
          note: "Đã nhận theo chứng từ",
        },
      },
    ),
  );
});

test("moderation sends the choice shown on screen even when the admin changes nothing", async () => {
  requestBackend.mockResolvedValue({
    data: {
      ...data,
      groups: [{ id: "g", name: "Nhóm xanh", description: "", status: "active" }],
      messages: [
        { id: "msg-1", groupId: "g", authorName: "Sinh viên A", message: "Chào cả nhóm", status: "pending", createdAt: "2026-12-08T00:00:00Z" },
      ],
    },
  });
  render(<EngagementPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Cộng đồng" }));
  expect(await screen.findByLabelText("Kết quả duyệt")).toHaveValue("published");
  fireEvent.click(screen.getByRole("button", { name: "Lưu kiểm duyệt" }));
  await waitFor(() =>
    expect(requestBackend).toHaveBeenCalledWith(
      "/api/admin/engagement/messages/msg-1/moderate",
      { method: "POST", body: { status: "published", note: "" } },
    ),
  );
  expect(screen.queryByText(/msg-1/)).toBeNull();
});

test("impact report leaves CO2 unestimated when no factor exists", async () => {
  render(<EngagementPage />);
  await screen.findByRole("button", { name: "Sửa Tuần xanh" });
  fireEvent.click(screen.getByRole("button", { name: "Tác động" }));
  expect(screen.getByText(/Chưa có hệ số/)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Xuất căn cứ tác động CSV" }),
  ).toBeInTheDocument();
});

const modelVersion = (id, name) => ({
  id,
  name,
  artifactName: `${id}.h5`,
  sha256: "abc",
  metrics: {},
  inferenceCount: 0,
  meanConfidence: null,
  meanLatencyMs: null,
});

test("model activation requires a reason and preserves checksum rejection from server", async () => {
  requestBackend.mockResolvedValue({
    data: {
      classKeys: ["paper"],
      artifacts: [],
      activeDeploymentId: 7,
      serving: { versionId: "v1", name: "Bản trước" },
      deployments: [{ id: 7, versionId: "v1", name: "Bản trước", note: "", createdAt: "2026-12-01T08:00:00Z" }],
      versions: [modelVersion("v1", "Bản trước"), modelVersion("v2", "Bản mới")],
    },
  });
  render(<ModelVersionsPanel />);
  // Bản đang chạy được nhận ra qua lượt kích hoạt, không so trực tiếp hai loại mã.
  expect(await screen.findByText("Đang dùng")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Kích hoạt Bản trước" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Kích hoạt Bản mới" }));
  const dialog = within(screen.getByRole("dialog"));
  const confirm = dialog.getByRole("button", { name: "Xác nhận kích hoạt" });
  expect(confirm).toBeDisabled();
  const reason = dialog.getByLabelText(/Lý do kích hoạt/);
  fireEvent.change(reason, { target: { value: "Thử bản đánh giá mới" } });
  requestBackend.mockRejectedValueOnce(new Error("MODEL_ARTIFACT_CHANGED"));
  fireEvent.click(confirm);

  expect(await dialog.findByRole("alert")).toHaveTextContent(/Tệp model đã thay đổi/);
  expect(reason).toHaveValue("Thử bản đánh giá mới");
});
