import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import OperationsPage from "./OperationsPage";
import {
  loadOperations,
  saveOperation,
  transitionOperation,
} from "../services/operationsStore";
import { listBins, listUsers } from "../services/supabaseStore";

jest.mock("../services/operationsStore", () => ({
  loadOperations: jest.fn(),
  saveOperation: jest.fn(),
  transitionOperation: jest.fn(),
}));
jest.mock("../services/supabaseStore", () => ({
  listBins: jest.fn(),
  listUsers: jest.fn(),
}));
const data = {
  dutyShifts: [],
  collectionTasks: [],
  partners: [{ id: "partner-1", name: "Đối tác tái chế", status: "active" }],
  collectionItems: [
    {
      id: "item-1",
      binName: "Trạm A",
      wasteTypeName: "Giấy",
      quantity: 5,
      unit: "kg",
      collectedAt: "2026-12-08T01:00:00Z",
    },
  ],
  batches: [
    {
      id: "batch-1",
      partnerName: "Đối tác tái chế",
      status: "draft",
      items: [],
      createdAt: "2026-12-08T01:00:00Z",
    },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  listUsers.mockResolvedValue({
    data: [
      {
        id: "volunteer-1",
        name: "Tình nguyện viên A",
        role: "volunteer",
        status: "active",
      },
    ],
  });
  listBins.mockResolvedValue({ data: [{ id: "bin-1", name: "Trạm A" }] });
  loadOperations.mockResolvedValue({ data });
  saveOperation.mockResolvedValue({ data: {} });
  transitionOperation.mockImplementation(async (kind) => {
    // The server marks the batch as dispatched before it hands out the link.
    if (kind === "batches") {
      loadOperations.mockResolvedValue({
        data: {
          ...data,
          batches: [{ ...data.batches[0], status: "dispatched" }],
        },
      });
    }
    return { data: {}, partnerToken: "one-time-partner-token" };
  });
});

test("admin assigns a real shift with station, volunteer and UTC timestamps", async () => {
  render(<OperationsPage />);
  expect(
    await screen.findByRole("option", { name: "Tình nguyện viên A" }),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Tình nguyện viên"), {
    target: { value: "volunteer-1" },
  });
  fireEvent.change(screen.getByLabelText("Trạm trực"), {
    target: { value: "bin-1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Phân công" }));
  await waitFor(() =>
    expect(saveOperation).toHaveBeenCalledWith(
      "shifts",
      expect.objectContaining({
        volunteerId: "volunteer-1",
        binId: "bin-1",
        startsAt: expect.stringMatching(/Z$/),
        endsAt: expect.stringMatching(/Z$/),
      }),
    ),
  );
});

test("admin creates a weighed batch and obtains the partner receipt link", async () => {
  render(<OperationsPage />);
  await screen.findByRole("option", { name: "Tình nguyện viên A" });
  fireEvent.click(screen.getByRole("button", { name: "Lô bàn giao" }));
  fireEvent.change(screen.getByLabelText("Đơn vị nhận"), {
    target: { value: "partner-1" },
  });
  fireEvent.click(screen.getByLabelText("Chọn vật liệu item-1"));
  fireEvent.change(screen.getByLabelText("Khối lượng item-1"), {
    target: { value: "4.75" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Tạo lô" }));
  await waitFor(() =>
    expect(saveOperation).toHaveBeenCalledWith("batches", {
      partnerId: "partner-1",
      note: "",
      items: [{ collectionItemId: "item-1", sentWeightKg: 4.75 }],
    }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Ghi nhận giao và tạo liên kết" }),
    ).toBeEnabled(),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Ghi nhận giao và tạo liên kết" }),
  );
  await waitFor(() =>
    expect(screen.getByLabelText("Liên kết xác nhận bàn giao").value).toContain(
      "#/handover/one-time-partner-token",
    ),
  );
});

test("shift form rejects an end time that is already in the past", async () => {
  render(<OperationsPage />);
  await screen.findByRole("option", { name: "Tình nguyện viên A" });
  fireEvent.change(screen.getByLabelText("Tình nguyện viên"), {
    target: { value: "volunteer-1" },
  });
  fireEvent.change(screen.getByLabelText("Trạm trực"), {
    target: { value: "bin-1" },
  });
  // Set endsAt to a time in the past
  const pastTime = new Date(Date.now() - 3600 * 1000).toISOString().slice(0, 16);
  fireEvent.change(screen.getByLabelText("Kết thúc"), {
    target: { value: pastTime },
  });
  fireEvent.click(screen.getByRole("button", { name: "Phân công" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Hãy chọn thời gian kết thúc ở tương lai",
  );
  expect(saveOperation).not.toHaveBeenCalled();
});
