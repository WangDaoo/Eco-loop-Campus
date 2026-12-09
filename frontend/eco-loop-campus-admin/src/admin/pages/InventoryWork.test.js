import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import InventoryPage from "./InventoryPage";
import WorkQueuePage from "./WorkQueuePage";
import { requestBackend } from "../services/supabaseStore";
jest.mock("../services/supabaseStore", () => ({ requestBackend: jest.fn() }));
const inventory = {
  active: true,
  locations: [
    { id: "a", name: "Kho A", status: "active", kind: "pickup" },
    { id: "b", name: "Kho B", status: "active", kind: "pickup" },
  ],
  balances: [
    {
      locationId: "a",
      rewardId: "r",
      title: "Bình nước",
      usable: 3,
      reserved: 1,
      available: 2,
      quarantine: 0,
    },
  ],
  holds: [],
  transfers: [],
  counts: [],
};
beforeEach(() => {
  jest.clearAllMocks();
  requestBackend.mockImplementation((path, options) => {
    if (options) return Promise.resolve({ data: {} });
    if (path === "/api/admin/inventory")
      return Promise.resolve({ data: inventory });
    if (path.endsWith("/preflight"))
      return Promise.resolve({ data: { rewards: [], pendingLegacy: 0 } });
    if (path === "/api/admin/users")
      return Promise.resolve({
        data: [
          {
            id: "u",
            name: "Người vận hành",
            role: "volunteer",
            status: "active",
          },
        ],
      });
    if (path === "/api/admin/rewards")
      return Promise.resolve({ data: [{ id: "r", title: "Bình nước" }] });
    if (path.startsWith("/api/admin/work?"))
      return Promise.resolve({
        data: [
          {
            id: "work",
            title: "Duyệt đề nghị thưởng",
            sourceId: "award",
            sourceType: "award",
            step: "approve_award",
            requiredPermission: "admin",
            status: "open",
            version: 4,
            excludedUsers: [],
            priority: 2,
            dueAt: "2026-12-10T00:00:00Z",
            href: "/lifecycle?section=rewards&focus=award",
          },
        ],
        stats: { total: 1, unassigned: 1, mine: 0, overdue: 0 },
      });
    return Promise.resolve({ data: [] });
  });
});

test("transfer request identifies source and destination without writing global stock", async () => {
  render(
    <MemoryRouter>
      <InventoryPage />
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { name: "Chứng từ điều chuyển" });
  fireEvent.change(screen.getByLabelText("Kho giao"), {
    target: { value: "a" },
  });
  fireEvent.change(screen.getByLabelText("Kho nhận"), {
    target: { value: "b" },
  });
  fireEvent.change(screen.getByLabelText("Quà điều chuyển"), {
    target: { value: "r" },
  });
  fireEvent.change(screen.getByLabelText("Số lượng chuyển"), {
    target: { value: "1" },
  });
  fireEvent.change(screen.getByLabelText("Mã phiếu duy nhất"), {
    target: { value: "MOVE-001" },
  });
  const form = screen
    .getByRole("button", { name: "Đề nghị điều chuyển" })
    .closest("form");
  fireEvent.change(within(form).getByLabelText("Lý do / bằng chứng"), {
    target: { value: "Bổ sung hàng" },
  });
  fireEvent.submit(form);
  await waitFor(() =>
    expect(requestBackend).toHaveBeenCalledWith(
      "/api/admin/inventory/transfers",
      {
        method: "POST",
        body: {
          sourceId: "a",
          destinationId: "b",
          reference: "MOVE-001",
          reason: "Bổ sung hàng",
          items: [{ rewardId: "r", quantity: 1 }],
        },
      },
    ),
  );
});

test("work assignment includes optimistic version and opens the original approval", async () => {
  render(
    <MemoryRouter>
      <WorkQueuePage />
    </MemoryRouter>,
  );
  await screen.findByText("Duyệt đề nghị thưởng · Chưa xử lý");
  fireEvent.change(screen.getByLabelText("Lý do thay đổi công việc"), {
    target: { value: "Phân công độc lập" },
  });
  fireEvent.change(screen.getByLabelText("Giao cho"), {
    target: { value: "u" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Lưu phân công" }));
  await waitFor(() =>
    expect(requestBackend).toHaveBeenCalledWith("/api/admin/work/work/assign", {
      method: "POST",
      body: { version: 4, reason: "Phân công độc lập", assigneeId: "u" },
    }),
  );
  expect(
    screen.getByRole("link", { name: "Mở hồ sơ để xử lý" }),
  ).toHaveAttribute("href", "/lifecycle?section=rewards&focus=award");
  expect(
    screen.queryByRole("button", { name: "Hoàn thành" }),
  ).not.toBeInTheDocument();
});
