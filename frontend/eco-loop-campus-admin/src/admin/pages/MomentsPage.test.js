import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import MomentsPage from "./MomentsPage";
import { requestBackend } from "../services/supabaseStore";

jest.mock("../services/supabaseStore", () => ({ requestBackend: jest.fn() }));

const moment = (id, name, extra = {}) => ({
  id,
  caption: `Lời kể ${id}`,
  imageUrl: `/uploads/moments/${id}.jpg`,
  imageWidth: 1280,
  imageHeight: 960,
  status: "published",
  moderationNote: "",
  createdAt: "2027-01-02T01:00:00+00:00",
  author: { id: `user-${id}`, name, group: "Khoa Môi trường", role: "student", avatarUrl: "" },
  likeCount: 4,
  moderatedAt: null,
  moderatedByName: null,
  reports: [],
  ...extra,
});
const report = (reason, note = "") => ({ reason, note, createdAt: "2027-01-02T02:00:00+00:00", reporterName: "Người báo cáo" });

const held = moment("held", "Lan", { status: "held", reports: [report("inappropriate"), report("inappropriate"), report("privacy", "Có mặt em tôi")] });
const reported = moment("reported", "Minh", { reports: [report("spam")] });
const hidden = moment("hidden", "Tú", { status: "hidden", moderationNote: "Ảnh không phù hợp", moderatedByName: "Quản trị viên" });
const counts = { reported: 2, published: 31, hidden: 1 };

let pages;
const listCalls = () => requestBackend.mock.calls.filter(([path]) => path.includes("?status="));
const row = async name => (await screen.findByText(name)).closest("tr");

beforeEach(() => {
  jest.clearAllMocks();
  pages = {
    "status=reported": { items: [held, reported], nextCursor: null, counts },
    "status=published": { items: [reported], nextCursor: "trang-2", counts },
    "status=published&before=trang-2": { items: [moment("older", "Bình")], nextCursor: null, counts },
    "status=hidden": { items: [hidden], nextCursor: null, counts },
  };
  requestBackend.mockImplementation(async (path, options) => {
    if (options?.method === "POST") return { ok: true };
    const answer = pages[path.split("?")[1]];
    if (answer instanceof Error) throw answer;
    return answer;
  });
});

test("opens on the reported posts with the reasons and the number waiting", async () => {
  render(<MomentsPage />);
  const heldRow = await row("Lan");
  expect(within(heldRow).getByText("Tự ẩn, chờ xem")).toBeInTheDocument();
  expect(within(heldRow).getByText(/3 báo cáo/)).toBeInTheDocument();
  expect(within(heldRow).getByText(/Không phù hợp \(2\), Lộ thông tin riêng \(1\)/)).toBeInTheDocument();
  expect(within(await row("Minh")).getByText("Đang hiện")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Bị báo cáo 2" })).toHaveAttribute("aria-pressed", "true");
  expect(within(heldRow).getByRole("img", { name: "Ảnh của Lan" })).toHaveAttribute("src", "http://127.0.0.1:8000/uploads/moments/held.jpg");
});

test("keeping a reported post publishes it and reads the list again", async () => {
  render(<MomentsPage />);
  fireEvent.click(within(await row("Lan")).getByRole("button", { name: "Cho hiện lại bài của Lan" }));
  await waitFor(() => expect(requestBackend).toHaveBeenCalledWith("/api/admin/moments/held/moderate", { method: "POST", body: { status: "published", note: "" } }));
  expect(await screen.findByText("Bài của Lan đã hiện lại.")).toBeInTheDocument();
  expect(listCalls()).toHaveLength(2);

  fireEvent.click(within(await row("Minh")).getByRole("button", { name: "Giữ bài của Minh" }));
  expect(await screen.findByText("Đã giữ bài của Minh.")).toBeInTheDocument();
});

test("hiding a post needs a reason, which is sent to the server", async () => {
  render(<MomentsPage />);
  fireEvent.click(within(await row("Minh")).getByRole("button", { name: "Ẩn bài của Minh" }));
  const dialog = screen.getByRole("dialog", { name: "Ẩn bài của Minh" });
  const submit = within(dialog).getByRole("button", { name: "Ẩn bài" });
  expect(submit).toBeDisabled();
  fireEvent.change(within(dialog).getByLabelText(/Lý do/), { target: { value: " ab " } });
  expect(submit).toBeDisabled();
  fireEvent.change(within(dialog).getByLabelText(/Lý do/), { target: { value: "  Bài quảng cáo " } });
  fireEvent.click(submit);
  await waitFor(() => expect(requestBackend).toHaveBeenCalledWith("/api/admin/moments/reported/moderate", { method: "POST", body: { status: "hidden", note: "Bài quảng cáo" } }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

test("deleting warns that it is permanent and uses its own request", async () => {
  render(<MomentsPage />);
  fireEvent.click(within(await row("Lan")).getByRole("button", { name: "Xoá bài của Lan" }));
  const dialog = screen.getByRole("dialog", { name: "Xoá bài của Lan" });
  expect(within(dialog).getByText(/không lấy lại được/)).toBeInTheDocument();
  expect(requestBackend).toHaveBeenCalledTimes(1);
  fireEvent.change(within(dialog).getByLabelText(/Lý do/), { target: { value: "Lộ riêng tư" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Xoá hẳn" }));
  await waitFor(() => expect(requestBackend).toHaveBeenCalledWith("/api/admin/moments/held/remove", { method: "POST", body: { note: "Lộ riêng tư" } }));
  expect(await screen.findByText("Đã xoá bài của Lan.")).toBeInTheDocument();
});

test("a refused action keeps the reason on screen and explains why in Vietnamese", async () => {
  render(<MomentsPage />);
  fireEvent.click(within(await row("Minh")).getByRole("button", { name: "Ẩn bài của Minh" }));
  const dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText(/Lý do/), { target: { value: "Bài quảng cáo" } });
  requestBackend.mockRejectedValueOnce(new Error("MOMENT_NOT_FOUND"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Ẩn bài" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Bài này không còn nữa");
  expect(within(dialog).getByLabelText(/Lý do/)).toHaveValue("Bài quảng cáo");
});

test("the other tabs load their own posts and older pages", async () => {
  render(<MomentsPage />);
  await row("Lan");
  fireEvent.click(screen.getByRole("button", { name: /^Đang hiện/ }));
  await waitFor(() => expect(screen.queryByText("Lan")).not.toBeInTheDocument());
  await row("Minh");
  fireEvent.click(screen.getByRole("button", { name: "Tải thêm bài cũ hơn" }));
  await row("Bình");
  expect(screen.getByText("Minh")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Tải thêm bài cũ hơn" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /^Đã ẩn/ }));
  const hiddenRow = await row("Tú");
  expect(within(hiddenRow).getByText(/Ảnh không phù hợp/)).toBeInTheDocument();
  expect(within(hiddenRow).queryByRole("button", { name: "Ẩn bài của Tú" })).not.toBeInTheDocument();
  expect(within(hiddenRow).getByRole("button", { name: "Cho hiện lại bài của Tú" })).toBeInTheDocument();
});

test("a slow answer for the previous tab never replaces the current one", async () => {
  let finish;
  requestBackend.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  render(<MomentsPage />);
  fireEvent.click(screen.getByRole("button", { name: /^Đã ẩn/ }));
  await row("Tú");
  finish(pages["status=reported"]);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(screen.getByText("Tú")).toBeInTheDocument();
  expect(screen.queryByText("Lan")).not.toBeInTheDocument();
});

test("the photo opens in full with every report and its note", async () => {
  render(<MomentsPage />);
  fireEvent.click(within(await row("Lan")).getByRole("button", { name: "Xem bài của Lan" }));
  const dialog = screen.getByRole("dialog", { name: "Bài của Lan" });
  expect(within(dialog).getByText("Lời kể held")).toBeInTheDocument();
  expect(within(dialog).getByText("Có mặt em tôi")).toBeInTheDocument();
  expect(within(dialog).getAllByText("Người báo cáo")).toHaveLength(3);
});

test("a failed load can be tried again, and an old server is explained", async () => {
  pages["status=reported"] = new Error("Not Found");
  render(<MomentsPage />);
  expect(await screen.findByText(/Máy chủ đang chạy bản cũ/)).toBeInTheDocument();
  pages["status=reported"] = { items: [held], nextCursor: null, counts };
  fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  await row("Lan");
  expect(screen.queryByText(/Máy chủ đang chạy bản cũ/)).not.toBeInTheDocument();
});
