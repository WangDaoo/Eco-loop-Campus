const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const source = readFileSync(join(__dirname, "AiTesterPage.js"), "utf8");

test("AiTesterPage checks backend health before uploading to the AI model", () => {
  expect(source).toMatch(/checkBackendHealth/);
  expect(source).toMatch(/Chưa kết nối được máy chủ AI/);
  expect(source).toMatch(/\/predict\/queue/);
  expect(source.indexOf("await checkBackendHealth()")).toBeLessThan(source.indexOf("await predictWithQueue()"));
});

test("AiTesterPage does not collapse connection failures into the generic predict error", () => {
  expect(source).toMatch(/BACKEND_HEALTH_MESSAGE/);
  expect(source).toMatch(/isBackendConnectionError/);
  expect(source).not.toMatch(/Không gọi được backend \/predict"\);/);
});

test("AiTesterPage sends Authorization header with every prediction request", () => {
  expect(source).toMatch(/TOKEN_KEY/);
  expect(source).toMatch(/getPredictionHeaders/);
  expect(source).toMatch(/Authorization/);
  expect(source).not.toMatch(/const predictionHeaders = \{/);
  expect(source).toMatch(/\/predict\/jobs\/\$\{jobId\}`, \{ headers: getAuthHeaders\(\) \}/);
});

test("AiTesterPage distinguishes 401/403 from 413/400 and from network errors", () => {
  expect(source).toMatch(/isAuthError/);
  expect(source).toMatch(/isPayloadError/);
  expect(source).toMatch(/Phiên đăng nhập đã hết hạn hoặc không có quyền/);
  expect(source).toMatch(/Ảnh quá lớn hoặc không đọc được/);
});
