import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "fs";
import { join } from "path";
import AuthLayout from "./AuthLayout";
import { BIN_GROUPS } from "../data/wasteConfig";

const styles = readFileSync(join(__dirname, "..", "styles", "auth.css"), "utf8");

function mockMotion(reduced) {
  const listeners = new Set();
  const query = {
    matches: reduced,
    addEventListener: jest.fn((_, listener) => listeners.add(listener)),
    removeEventListener: jest.fn((_, listener) => listeners.delete(listener)),
  };
  window.matchMedia = jest.fn(() => query);
  return { query, listeners };
}

const frame = () => act(() => new Promise(resolve => window.requestAnimationFrame(() => resolve())));

afterEach(() => { delete window.matchMedia; });

test("cảnh trang trí ẩn với trình đọc màn hình, bốn nhóm thùng vẫn có danh sách chữ", () => {
  mockMotion(false);
  const { container } = render(<AuthLayout><p>Nội dung</p></AuthLayout>);

  expect(container.querySelector(".eg-scene")).toHaveAttribute("aria-hidden", "true");
  container.querySelectorAll(".eg-scene svg").forEach(svg => expect(svg).toHaveAttribute("focusable", "false"));
  const list = screen.getByRole("list", { name: "Bốn nhóm thùng rác" });
  BIN_GROUPS.forEach(group => expect(list).toHaveTextContent(group.label));
  expect(container.querySelectorAll(".eg-bin")).toHaveLength(BIN_GROUPS.length);
});

test("mood đi thẳng vào cảnh, thiếu mood thì là idle", () => {
  mockMotion(false);
  const { container, rerender } = render(<AuthLayout />);
  expect(container.querySelector(".eg-scene")).toHaveAttribute("data-mood", "idle");
  rerender(<AuthLayout mood="hiding" />);
  expect(container.querySelector(".eg-scene")).toHaveAttribute("data-mood", "hiding");
});

test("lúc kiểm tra phiên chỉ có nền, chưa cho linh vật vào cảnh", () => {
  mockMotion(false);
  const { container } = render(<AuthLayout backdropOnly><p>Đang kiểm tra</p></AuthLayout>);
  expect(container.querySelector(".eg-mascot")).toBeNull();
  expect(screen.getByText("Đang kiểm tra")).toBeInTheDocument();
});

test("mắt linh vật dõi theo chuột và gỡ hết trình nghe khi rời trang", async () => {
  const { listeners } = mockMotion(false);
  const remove = jest.spyOn(window, "removeEventListener");
  const { container, unmount } = render(<AuthLayout />);
  fireEvent(window, new MouseEvent("pointermove", { clientX: 900, clientY: 300 }));
  await frame();
  expect(container.querySelector(".eg-scene").style.getPropertyValue("--gaze-x")).not.toBe("");
  unmount();
  expect(remove).toHaveBeenCalledWith("pointermove", expect.any(Function));
  expect(listeners.size).toBe(0);
  remove.mockRestore();
});

test("tắt chuyển động thì mắt không chạy theo chuột", async () => {
  mockMotion(true);
  const { container } = render(<AuthLayout />);
  fireEvent(window, new MouseEvent("pointermove", { clientX: 900, clientY: 300 }));
  await frame();
  expect(container.querySelector(".eg-scene").style.getPropertyValue("--gaze-x")).toBe("");
  expect(styles).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/);
});
