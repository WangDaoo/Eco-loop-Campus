import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import DailyToolsPage from "./DailyToolsPage";
import CatalogPage from "./CatalogPage";
import { dailyRequest } from "../services/dailyStore";
jest.mock("../services/dailyStore", () => ({ dailyRequest: jest.fn() }));

const data = {
  notifications: [],
  unreadCount: 0,
  feedbacks: [],
  feedbackMessages: [],
  stockMovements: [],
  rewards: [{ id: "reward", title: "Bình nước", stock: 3, minimumStock: 1 }],
  appeals: [
    {
      id: "appeal",
      submissionId: "sub",
      userName: "Sinh viên A",
      status: "open",
      message: "Thiếu điểm",
      createdAt: "2026-12-08T00:00:00Z",
    },
  ],
};
beforeEach(() => {
  jest.clearAllMocks();
  dailyRequest.mockResolvedValue({ data });
});

test("appeal review submits an explicit response and signed point adjustment", async () => {
  render(<DailyToolsPage />);
  await screen.findByRole("heading", { name: /Công cụ hằng ngày/ });
  fireEvent.click(screen.getByRole("button", { name: "Khiếu nại" }));
  await screen.findByText("Thiếu điểm");
  fireEvent.change(screen.getByLabelText("Phúc đáp"), {
    target: { value: "Đã đối soát thêm 5 điểm" },
  });
  fireEvent.change(screen.getByLabelText("Điểm điều chỉnh"), {
    target: { value: "5" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Lưu kết quả khiếu nại" }),
  );
  await waitFor(() =>
    expect(dailyRequest).toHaveBeenCalledWith("/appeals/appeal/resolve", {
      response: "Đã đối soát thêm 5 điểm",
      status: "accepted",
      pointAdjustment: 5,
    }),
  );
});

test("stock form records a reason and preserves server rejection", async () => {
  render(<DailyToolsPage />);
  fireEvent.click(screen.getByRole("button", { name: "Kho quà" }));
  await screen.findByRole("option", { name: "Bình nước" });
  fireEvent.change(screen.getByLabelText("Quà"), {
    target: { value: "reward" },
  });
  fireEvent.change(screen.getByLabelText(/Số lượng nhập/), {
    target: { value: "-4" },
  });
  fireEvent.change(screen.getByLabelText("Lý do"), {
    target: { value: "Xuất sự kiện" },
  });
  dailyRequest.mockRejectedValueOnce(new Error("Không đủ tồn kho"));
  fireEvent.click(screen.getByRole("button", { name: "Ghi sổ kho" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Không đủ tồn kho",
  );
  expect(dailyRequest).toHaveBeenCalledWith("/stock/reward", {
    delta: -4,
    minimumStock: 1,
    reason: "Xuất sự kiện",
  });
});

test("switching tabs clears the success banner", async () => {
  render(<DailyToolsPage />);
  await screen.findByRole("heading", { name: /Công cụ hằng ngày/ });
  await waitFor(() => expect(screen.getByRole("button", { name: "Tải lại dữ liệu" })).not.toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Tải lại dữ liệu" }));
  await screen.findByRole("status");
  fireEvent.click(screen.getByRole("button", { name: "Thông báo" }));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

test("reloading says the data was reloaded, not that something was saved", async () => {
  render(<DailyToolsPage />);
  await screen.findByRole("heading", { name: /Công cụ hằng ngày/ });
  await waitFor(() => expect(screen.getByRole("button", { name: "Tải lại dữ liệu" })).not.toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Tải lại dữ liệu" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Đã tải lại dữ liệu.");
});

test("used missions keep criteria disabled while the title and status can change", async () => {
  dailyRequest.mockResolvedValue({
    data: {
      wasteTypes: [],
      missions: [
        {
          id: "m",
          title: "Thu gom",
          description: "",
          target: 3,
          rewardPoints: 5,
          eventType: "submission_confirmed",
          status: "active",
          hasProgress: true,
        },
      ],
    },
  });
  render(<CatalogPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Sửa Thu gom" }));
  expect(screen.getByLabelText("Cách tính")).toBeDisabled();
  expect(screen.getByLabelText("Mục tiêu")).toBeDisabled();
  expect(screen.getByLabelText("Điểm thưởng")).toBeDisabled();
  const form = screen.getByRole("group", { name: "Sửa nhiệm vụ" });
  expect(within(form).getByLabelText("Trạng thái")).not.toBeDisabled();
});

test("a mission states how it counts and shows the unit of its target", async () => {
  dailyRequest.mockResolvedValue({
    data: {
      wasteTypes: [{ id: "paper", name: "Giấy", unit: "kg", status: "active" }],
      missions: [
        { id: "d", title: "Chuỗi ngày", target: 3, rewardPoints: 10, eventType: "submission_confirmed", progressBy: "days", status: "active" },
        { id: "q", title: "Gom giấy", target: 5, rewardPoints: 10, eventType: "submission_confirmed", progressBy: "quantity", filterWasteTypeId: "paper", status: "active" },
      ],
    },
  });
  render(<CatalogPage />);
  expect(await screen.findByText("3 ngày")).toBeInTheDocument();
  expect(screen.getByText("5 kg")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Thêm nhiệm vụ" }));
  const mode = screen.getByLabelText("Cách tính");
  expect(mode).toHaveValue("times");
  fireEvent.change(mode, { target: { value: "quantity" } });
  fireEvent.change(screen.getByLabelText("Hoạt động"), {
    target: { value: "feedback_created" },
  });
  expect(mode).toHaveValue("times");
  expect(within(mode).queryByText(/số lượng/)).toBeNull();

  fireEvent.change(screen.getByLabelText("Tiêu đề"), { target: { value: "Góp ý" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu nhiệm vụ" }));
  await waitFor(() =>
    expect(dailyRequest).toHaveBeenCalledWith(
      "/catalog/missions",
      expect.objectContaining({ title: "Góp ý", progressBy: "times" }),
    ),
  );
});
