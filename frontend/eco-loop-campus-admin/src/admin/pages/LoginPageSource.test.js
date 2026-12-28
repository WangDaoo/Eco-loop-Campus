const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const source = readFileSync(join(__dirname, 'LoginPage.js'), 'utf8');

test('LoginPage keeps admin credentials empty and removes backend explanation copy', () => {
  expect(source).not.toMatch(/admin@school\.edu\.vn/);
  expect(source).not.toMatch(/admin-demo/);
  expect(source).not.toMatch(/Dùng tài khoản backend PostgreSQL/);
  expect(source).not.toMatch(/Tài khoản phải có vai trò admin/);
});

test('LoginPage giữ tất cả chế độ: login, recovery, reset', () => {
  expect(source).toMatch(/mode === "login"/);
  expect(source).toMatch(/mode === "recovery"/);
  expect(source).toMatch(/mode === "reset"/);
  expect(source).toMatch(/submitRecovery/);
  expect(source).toMatch(/submitLogin/);
});

test('LoginPage giữ autocomplete attributes', () => {
  expect(source).toMatch(/autoComplete="email"/);
  // current-password và new-password có thể dùng trong ternary expression
  expect(source).toMatch(/current-password/);
  expect(source).toMatch(/new-password/);
  expect(source).toMatch(/one-time-code/);
});
