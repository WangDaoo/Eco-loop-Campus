import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import LifecyclePage from "./LifecyclePage";
import { requestBackend } from "../services/supabaseStore";
jest.mock("../services/supabaseStore", () => ({ requestBackend: jest.fn() }));

const datasets = {
  permissions: [
    {
      id: "grant",
      userName: "Sinh viên A",
      permission: "reward.fulfill",
      binName: "Trạm A",
      startsAt: "2026-01-01",
      endsAt: "2026-12-31",
      status: "active",
      effectiveStatus: "active",
      reason: "Ca trực",
    },
  ],
  benefits: {
    programs: [],
    requests: [],
    inventory: [],
    returns: [],
    grants: [
      {
        id: "batch",
        userName: "Sinh viên A",
        status: "fulfilled",
        totalCostPoints: 200,
        expiresAt: "2026-12-31",
        items: [{ id: "item", rewardTitle: "Bình nước", quantity: 2 }],
      },
    ],
  },
  recognition: {
    definitions: [],
    periods: [],
    scores: [],
    awards: [],
    benefits: [],
    reconciliations: [],
    jobs: [],
  },
  users: [{ id: "student", name: "Sinh viên A" }],
  bins: [{ id: "station", name: "Trạm A" }],
};
beforeEach(() => {
  jest.clearAllMocks();
  requestBackend.mockImplementation((path, opts) =>
    Promise.resolve({ data: opts ? {} : datasets[path.split("/").pop()] }),
  );
});

test("revocation requires a reason and sends it to the permission ledger", async () => {
  render(<LifecyclePage />);
  const revoke = await screen.findByRole("button", {
    name: "Thu hồi quyền và phiên đăng nhập",
  });
  fireEvent.click(revoke);
  expect(await screen.findByRole("alert")).toHaveTextContent("Nhập lý do");
  expect(requestBackend).not.toHaveBeenCalledWith(
    expect.stringContaining("/revoke"),
    expect.anything(),
  );
  fireEvent.change(screen.getByLabelText("Lý do cho quyết định trên sổ"), {
    target: { value: "Kết thúc phân công" },
  });
  fireEvent.click(revoke);
  await waitFor(() =>
    expect(requestBackend).toHaveBeenCalledWith(
      "/api/admin/permissions/grant/revoke",
      { method: "POST", body: { reason: "Kết thúc phân công" } },
    ),
  );
});

test("partial return selects an original item and resolves its batch", async () => {
  render(<LifecyclePage />);
  await screen.findByRole("button", {
    name: "Thu hồi quyền và phiên đăng nhập",
  });
  fireEvent.click(screen.getByRole("button", { name: "Hoàn trả" }));
  fireEvent.change(screen.getByLabelText("Dòng quà đã nhận"), {
    target: { value: "item" },
  });
  fireEvent.change(screen.getByLabelText("Số lượng trả"), {
    target: { value: "1" },
  });
  fireEvent.change(screen.getByLabelText("Lý do / căn cứ quyết định"), {
    target: { value: "Trả một bình" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Lập yêu cầu trả từng phần" }),
  );
  await waitFor(() =>
    expect(requestBackend).toHaveBeenCalledWith(
      "/api/admin/benefits/grants/batch/returns",
      {
        method: "POST",
        body: {
          reason: "Trả một bình",
          lines: [{ itemId: "item", quantity: 1 }],
        },
      },
    ),
  );
});
