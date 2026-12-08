import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LoginPage from "./LoginPage";
import {
  requestPasswordRecovery,
  resetPassword,
} from "../services/supabaseStore";

jest.mock("../services/authContext", () => ({
  useAdminAuth: () => ({ applyAuthUser: jest.fn() }),
}));
jest.mock("../services/supabaseStore", () => ({
  signInAdmin: jest.fn(),
  requestPasswordRecovery: jest.fn(),
  resetPassword: jest.fn(),
}));

test("user can request a recovery code and set a new password from login", async () => {
  requestPasswordRecovery.mockResolvedValue({
    message: "Kiểm tra email để lấy mã.",
  });
  resetPassword.mockResolvedValue({ ok: true });
  render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Quên mật khẩu" }));
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "admin@hyute.edu.vn" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Gửi mã qua email" }));
  fireEvent.change(await screen.findByLabelText("Mã khôi phục"), {
    target: { value: "12345678" },
  });
  fireEvent.change(screen.getByLabelText("Mật khẩu mới"), {
    target: { value: "NewPassword" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Đặt lại mật khẩu" }));
  await waitFor(() =>
    expect(resetPassword).toHaveBeenCalledWith(
      "admin@hyute.edu.vn",
      "12345678",
      "NewPassword",
    ),
  );
  expect(
    await screen.findByRole("heading", { name: "Đăng nhập quản trị" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Mật khẩu")).toHaveValue("");
});
