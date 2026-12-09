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
  expect(screen.getByLabelText("Mục tiêu")).toBeDisabled();
  expect(screen.getByLabelText("Điểm thưởng")).toBeDisabled();
  const form = screen.getByRole("group", { name: "Sửa nhiệm vụ" });
  expect(within(form).getByLabelText("Trạng thái")).not.toBeDisabled();
});

test("a work link opens the exact appeal and focuses its source record", async () => {
  window.location.hash = "#/daily?focus=appeal";
  dailyRequest.mockResolvedValue({ data });
  try {
    render(<DailyToolsPage />);
    expect(
      await screen.findByRole("group", { name: "Xử lý khiếu nại appeal" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(document.getElementById("appeal-appeal")).toHaveFocus(),
    );
  } finally {
    window.location.hash = "";
  }
});
