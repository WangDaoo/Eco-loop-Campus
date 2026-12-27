import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import IntegrityPage from "./IntegrityPage";
import {
  loadAuditLog,
  loadRiskSettings,
  saveRiskSettings,
} from "../services/supabaseStore";

jest.mock("../services/supabaseStore", () => ({
  loadAuditLog: jest.fn(),
  loadRiskSettings: jest.fn(),
  saveRiskSettings: jest.fn(),
}));

const settings = {
  duplicateImageEnabled: true,
  maxItemQuantity: 0,
  maxKgQuantity: 0,
  maxGQuantity: 0,
  maxSubmissionsPerHour: 0,
};

beforeEach(() => {
  jest.clearAllMocks();
  loadRiskSettings.mockResolvedValue({ data: settings });
  loadAuditLog.mockResolvedValue({ data: [], nextBeforeId: null });
  saveRiskSettings.mockImplementation(async (data) => ({ data }));
});

test("admin can configure quantity limits and retain form values on failure", async () => {
  render(<IntegrityPage />);
  fireEvent.click(screen.getByRole("button", { name: "Ngưỡng bất thường" }));
  const input = await screen.findByLabelText("Số món tối đa mỗi lượt gửi");
  fireEvent.change(input, { target: { value: "15" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu ngưỡng" }));
  await waitFor(() =>
    expect(saveRiskSettings).toHaveBeenCalledWith({
      ...settings,
      maxItemQuantity: 15,
    }),
  );
  expect(await screen.findByRole("status")).toHaveTextContent("Đã lưu ngưỡng");
  saveRiskSettings.mockRejectedValueOnce(new Error("Mất kết nối"));
  fireEvent.click(screen.getByRole("button", { name: "Lưu ngưỡng" }));
  expect(await screen.findByText("Mất kết nối")).toBeInTheDocument();
  expect(input).toHaveValue(15);
});

test("audit supports resource filtering and pagination", async () => {
  loadAuditLog.mockResolvedValueOnce({
    data: [
      {
        id: 101,
        actorId: "admin-1",
        action: "UPDATE",
        resource: "users",
        resourceId: "student-1",
        createdAt: "2026-12-08T01:00:00Z",
        beforeData: { status: "active" },
        afterData: { status: "locked" },
      },
    ],
    nextBeforeId: 101,
  });
  render(<IntegrityPage />);
  expect(await screen.findByText("student-1")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xem thay đổi của student-1" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("row", { name: "Trạng thái Đang hoạt động Đã khóa" })).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Đóng modal" }));
  fireEvent.click(screen.getByRole("button", { name: "Xem nhật ký cũ hơn" }));
  await waitFor(() => expect(loadAuditLog).toHaveBeenCalledWith("", 101));
  fireEvent.change(screen.getByLabelText("Nhóm dữ liệu"), {
    target: { value: "users" },
  });
  await waitFor(() => expect(loadAuditLog).toHaveBeenCalledWith("users", null));
});

test("a failed audit load keeps the limits usable and can be retried", async () => {
  loadAuditLog.mockRejectedValueOnce(new Error("Mất kết nối"));
  render(<IntegrityPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Mất kết nối");
  fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  await waitFor(() => expect(loadAuditLog).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Ngưỡng bất thường" }));
  expect(screen.getByLabelText("Số món tối đa mỗi lượt gửi")).toBeInTheDocument();
});
