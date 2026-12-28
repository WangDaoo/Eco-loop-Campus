import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import UsersPage from "./UsersPage";
import { listUsers, removeUserPhoto } from "../services/supabaseStore";

jest.mock("../services/supabaseStore", () => ({
  listUsers: jest.fn(),
  removeUserPhoto: jest.fn(),
  saveUser: jest.fn(),
  updateUserStatus: jest.fn(),
}));
jest.mock("../services/authContext", () => ({ useAdminAuth: () => ({ profile: { id: "admin-1" } }) }));

const withPhoto = {
  id: "sv-1", name: "Đào Gia Hưng", email: "hung@hyute.edu.vn", role: "student", status: "active", points: 0,
  avatarKey: null, avatarUrl: "http://api.test/uploads/profile-photos/abc.jpg",
};
const withPreset = {
  id: "sv-2", name: "Vũ Hoài Linh", email: "linh@hyute.edu.vn", role: "student", status: "active", points: 0,
  avatarKey: "LEAF", avatarUrl: "http://api.test/uploads/avatars/leaf/leaf.png",
};

async function openPage() {
  listUsers.mockResolvedValue({ data: [withPhoto, withPreset], error: null });
  render(<MemoryRouter><UsersPage /></MemoryRouter>);
  await screen.findByText("Đào Gia Hưng");
}

beforeEach(() => jest.clearAllMocks());

test("chỉ người dùng ảnh riêng mới có nút gỡ ảnh", async () => {
  await openPage();
  expect(screen.getAllByRole("button", { name: "Gỡ ảnh" })).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Xem ảnh của Đào Gia Hưng" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Xem ảnh của Vũ Hoài Linh" })).toBeNull();
});

test("nút xóa ảnh chỉ mở khi lý do đủ 3 ký tự như máy chủ yêu cầu", async () => {
  await openPage();
  fireEvent.click(screen.getByRole("button", { name: "Gỡ ảnh" }));
  const dialog = within(screen.getByRole("dialog"));
  const reason = dialog.getByLabelText("Lý do gỡ ảnh");
  const confirm = dialog.getByRole("button", { name: "Xóa ảnh" });
  expect(confirm).toBeDisabled();
  fireEvent.change(reason, { target: { value: " ab " } });
  expect(confirm).toBeDisabled();
  fireEvent.change(reason, { target: { value: "abc" } });
  expect(confirm).toBeEnabled();
});

test("gỡ xong thì bảng hiện chữ viết tắt thay cho ảnh", async () => {
  await openPage();
  removeUserPhoto.mockResolvedValue({ data: { ...withPhoto, avatarUrl: null }, error: null });
  fireEvent.click(screen.getByRole("button", { name: "Gỡ ảnh" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Lý do gỡ ảnh"), { target: { value: "Ảnh không phù hợp" } });
  fireEvent.click(dialog.getByRole("button", { name: "Xóa ảnh" }));
  await waitFor(() => expect(removeUserPhoto).toHaveBeenCalledWith("sv-1", "Ảnh không phù hợp"));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Gỡ ảnh" })).toBeNull());
  expect(screen.getByText("ĐH")).toBeInTheDocument();
});

test("máy chủ từ chối thì giữ hộp thoại và lý do đã gõ", async () => {
  await openPage();
  removeUserPhoto.mockResolvedValue({ data: null, error: new Error("Người dùng này không còn ảnh riêng.") });
  fireEvent.click(screen.getByRole("button", { name: "Gỡ ảnh" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Lý do gỡ ảnh"), { target: { value: "Ảnh không phù hợp" } });
  fireEvent.click(dialog.getByRole("button", { name: "Xóa ảnh" }));
  expect(await screen.findByText(/Người dùng này không còn ảnh riêng/)).toBeInTheDocument();
  expect(dialog.getByLabelText("Lý do gỡ ảnh")).toHaveValue("Ảnh không phù hợp");
});
