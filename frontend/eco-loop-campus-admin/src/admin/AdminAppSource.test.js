const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const source = readFileSync(join(__dirname, 'AdminApp.js'), 'utf8');

test('AdminApp exposes avatar preset management in the protected admin shell', () => {
  expect(source).toMatch(/AvatarPresetsPage/);
  expect(source).toMatch(/path: "\/avatars"/);
  expect(source).toMatch(/label: "Avatar"/);
});

test('AdminApp gives moment moderation a page and a place in the menu', () => {
  expect(source).toMatch(/path: "\/moments", label: "Khoảnh khắc"/);
  const sidebar = readFileSync(join(__dirname, 'components', 'Sidebar.js'), 'utf8');
  expect(sidebar).toMatch(/"\/moments"/);
});
