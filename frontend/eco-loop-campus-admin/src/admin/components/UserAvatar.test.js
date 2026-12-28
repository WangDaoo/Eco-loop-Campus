import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import UserAvatar from "./UserAvatar";

test("UserAvatar hiện ảnh khi có url", () => {
  render(<UserAvatar name="Nguyễn Văn A" url="https://example.com/photo.jpg" />);
  const img = screen.getByRole("img");
  expect(img).toHaveAttribute("src", "https://example.com/photo.jpg");
  expect(img).toHaveAttribute("alt", "Nguyễn Văn A");
});

test("UserAvatar hiện chữ viết tắt khi không có url", () => {
  render(<UserAvatar name="Nguyễn Văn A" url="" />);
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByText("NA")).toBeInTheDocument();
});

test("UserAvatar hiện dấu hỏi khi không có tên", () => {
  render(<UserAvatar name="" url="" />);
  expect(screen.getByText("?")).toBeInTheDocument();
});

test("UserAvatar áp dụng class eg-user-avatar", () => {
  const { container } = render(<UserAvatar name="Trần Thị B" url="" />);
  expect(container.firstChild).toHaveClass("eg-user-avatar");
});

test("UserAvatar thử tải lại khi người dùng đổi sang ảnh khác sau một ảnh lỗi", () => {
  const { rerender } = render(<UserAvatar name="Nguyễn Văn A" url="https://example.com/hong.jpg" />);
  fireEvent.error(screen.getByRole("img"));
  expect(screen.getByText("NA")).toBeInTheDocument();
  rerender(<UserAvatar name="Nguyễn Văn A" url="https://example.com/moi.jpg" />);
  expect(screen.getByRole("img")).toHaveAttribute("src", "https://example.com/moi.jpg");
});

test("UserAvatar vẫn bấm được bằng trình đọc màn hình khi ảnh tải lỗi", () => {
  const onClick = jest.fn();
  render(<UserAvatar name="Nguyễn Văn A" url="" onClick={onClick} />);
  fireEvent.keyDown(screen.getByRole("button", { name: "Xem ảnh của Nguyễn Văn A" }), { key: "Enter" });
  expect(onClick).toHaveBeenCalledTimes(1);
});
