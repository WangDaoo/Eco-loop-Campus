import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PartnerHandoverPage from "./PartnerHandoverPage";
import {
  confirmPartnerHandover,
  loadPartnerHandover,
} from "../services/operationsStore";

jest.mock("../services/operationsStore", () => ({
  confirmPartnerHandover: jest.fn(),
  loadPartnerHandover: jest.fn(),
}));

test("partner opens only the linked batch and submits actual weights with receiver identity", async () => {
  const batch = {
    id: "batch-1",
    partnerName: "Đối tác A",
    items: [
      {
        id: "item-1",
        wasteTypeName: "Giấy",
        binName: "Trạm A",
        sentQuantity: 5,
        unit: "kg",
        sentWeightKg: 5,
      },
    ],
  };
  loadPartnerHandover.mockResolvedValue({ data: batch });
  confirmPartnerHandover.mockResolvedValue({
    data: {
      ...batch,
      receivedBy: "Người nhận A",
      receivedAt: "2026-12-08T02:00:00Z",
    },
  });
  render(
    <MemoryRouter initialEntries={["/handover/private-token"]}>
      <Routes>
        <Route path="/handover/:token" element={<PartnerHandoverPage />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(
    await screen.findByRole("heading", { name: "Đối tác A" }),
  ).toBeInTheDocument();
  expect(loadPartnerHandover).toHaveBeenCalledWith("private-token");
  fireEvent.change(screen.getByLabelText("Khối lượng thực nhận item-1"), {
    target: { value: "4.8" },
  });
  fireEvent.change(screen.getByLabelText("Họ tên người nhận"), {
    target: { value: "Người nhận A" },
  });
  // Cân thiếu 0,2 kg: phải nêu lý do trước khi gửi.
  expect(screen.getByText("Thiếu 0,2 kg")).toBeInTheDocument();
  expect(screen.getByLabelText("Lý do chênh lệch")).toBeRequired();
  fireEvent.change(screen.getByLabelText("Lý do chênh lệch"), {
    target: { value: "Chênh lệch cân tại điểm nhận" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Xác nhận đã nhận" }));
  await waitFor(() =>
    expect(confirmPartnerHandover).toHaveBeenCalledWith("private-token", {
      receivedBy: "Người nhận A",
      note: "Chênh lệch cân tại điểm nhận",
      items: [{ id: "item-1", receivedQuantity: "5", receivedWeightKg: "4.8" }],
    }),
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Đã ghi nhận xác nhận thực nhận",
  );
  expect(
    screen.queryByRole("button", { name: "Xác nhận đã nhận" }),
  ).not.toBeInTheDocument();
});
