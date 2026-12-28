const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const source = readFileSync(join(__dirname, "FeedbackPage.js"), "utf8");

test("patchFeedback guards against null response.data before updating state", () => {
  // Must check response.data before calling setFeedback/setSelected
  expect(source).toMatch(/if \(response\.data\)/);
  // On failure shows error toast
  expect(source).toMatch(/showToast.*danger/);
});

test("changeStatus guards against null response.data before updating state", () => {
  // changeStatus must also guard
  const changeStatusIdx = source.indexOf("const changeStatus");
  expect(changeStatusIdx).toBeGreaterThan(-1);
  const changeStatusBody = source.slice(changeStatusIdx, changeStatusIdx + 400);
  expect(changeStatusBody).toMatch(/if \(response\.data\)/);
});

test("createFeedback giữ biểu mẫu khi máy chủ không lưu được", () => {
  const body = source.slice(source.indexOf("const createFeedback"), source.indexOf("const selectedBin"));
  expect(body).toMatch(/if \(!response\.data\) \{[\s\S]*?showToast\([\s\S]*?"danger"\);\s*return;/);
  expect(body.indexOf("!response.data")).toBeLessThan(body.indexOf("setFeedback"));
});

test("saveNote không đóng hộp chi tiết khi lưu ghi chú thất bại", () => {
  expect(source).toMatch(/if \(updated\) setSelected\(updated\)/);
});
