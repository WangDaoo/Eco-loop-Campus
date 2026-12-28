import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import LoginPage from "./LoginPage";
import { signInAdmin } from "../services/supabaseStore";

jest.mock("../services/authContext", () => ({
  useAdminAuth: () => ({ applyAuthUser: jest.fn() }),
}));
jest.mock("../services/supabaseStore", () => ({
  signInAdmin: jest.fn(),
  requestPasswordRecovery: jest.fn(),
  resetPassword: jest.fn(),
}));

const openPage = () => {
  const { container } = render(<MemoryRouter><LoginPage /></MemoryRouter>);
  return () => container.querySelector(".eg-scene").getAttribute("data-mood");
};

test("linh vật nhìn ô email, che mắt ở ô mật khẩu và hé nhìn khi hiện mật khẩu", () => {
  const mood = openPage();
  expect(mood()).toBe("idle");

  userEvent.click(screen.getByLabelText("Email"));
  expect(mood()).toBe("looking");

  userEvent.click(screen.getByLabelText("Mật khẩu"));
  expect(mood()).toBe("hiding");

  userEvent.click(screen.getByRole("button", { name: "Hiện mật khẩu" }));
  expect(screen.getByLabelText("Mật khẩu")).toHaveFocus();
  expect(screen.getByLabelText("Mật khẩu")).toHaveAttribute("type", "text");
  expect(mood()).toBe("peeking");

  userEvent.click(screen.getByRole("button", { name: "Ẩn mật khẩu" }));
  expect(mood()).toBe("hiding");

  fireEvent.blur(screen.getByLabelText("Mật khẩu"));
  expect(mood()).toBe("idle");
});

test("đăng nhập sai thì linh vật buồn một lúc rồi trở lại theo ô đang nhập", async () => {
  signInAdmin.mockRejectedValue(new Error("Email hoặc mật khẩu không đúng."));
  const mood = openPage();
  userEvent.type(screen.getByLabelText("Email"), "admin@hyute.edu.vn");
  userEvent.type(screen.getByLabelText("Mật khẩu"), "sai-mat-khau");
  jest.useFakeTimers();
  try {
    await act(async () => { fireEvent.submit(screen.getByRole("button", { name: "Đăng nhập" }).closest("form")); });
    expect(mood()).toBe("sad");
    expect(screen.getByRole("status")).toHaveTextContent("Không đăng nhập được: Email hoặc mật khẩu không đúng.");
    act(() => { jest.advanceTimersByTime(2300); });
    expect(mood()).toBe("hiding");
  } finally {
    jest.useRealTimers();
  }
});
