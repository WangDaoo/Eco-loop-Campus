import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

test("impact report leaves CO2 unestimated when no factor exists", async () => {
  render(<EngagementPage />);
  await screen.findByRole("button", { name: "Sửa Tuần xanh" });
  fireEvent.click(screen.getByRole("button", { name: "Tác động" }));
  expect(screen.getByText(/Chưa có hệ số/)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Xuất căn cứ tác động CSV" }),
  ).toBeInTheDocument();
});

test("model activation requires a reason and preserves checksum rejection from server", async () => {
  requestBackend.mockResolvedValue({
    data: {
      classKeys: ["paper"],
      artifacts: [],
      activeDeploymentId: 1,
      serving: { name: "Bản trước" },
      deployments: [],
      versions: [
        {
          id: "v2",
          name: "Bản mới",
          artifactName: "next.h5",
          sha256: "abc",
          metrics: {},
          inferenceCount: 0,
          meanConfidence: null,
          meanLatencyMs: null,
        },
      ],
    },
  });
  render(<ModelVersionsPanel />);
  const button = await screen.findByRole("button", {
    name: "Kích hoạt / chuyển lại Bản mới",
  });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Lý do kích hoạt / chuyển lại"), {
    target: { value: "Thử bản đánh giá mới" },
  });
  requestBackend.mockRejectedValueOnce(new Error("MODEL_ARTIFACT_CHANGED"));
  fireEvent.click(button);
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Tệp model đã thay đổi",
  );
  expect(screen.getByText(/Tiến trình hiện tại đã dùng/)).toHaveTextContent(
    "Bản trước",
  );
});
