import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

// Git trên Windows đổi xuống dòng thành \r\n; các phép so dưới đây viết theo \n.
const read = (...path: string[]) => readFileSync(join(__dirname, '..', ...path), 'utf8').replace(/\r\n/g, '\n');

const screen = read('screens', 'MomentsScreen.tsx');
const card = read('components', 'MomentCard.tsx');
const composer = read('components', 'MomentComposer.tsx');
const options = read('components', 'MomentOptionsSheet.tsx');
const photo = read('services', 'momentPhoto.ts');

test('moments are reachable from the navigator, the profile and their notifications', () => {
  const app = readFileSync(join(__dirname, '..', '..', 'App.tsx'), 'utf8');
  assert.match(app, /<Stack\.Screen name="Moments" component=\{MomentsScreen\} \/>/);
  assert.match(read('types.ts'), /Moments: undefined;/);
  // Tình nguyện viên không có Trang chủ của sinh viên nên vào từ Hồ sơ.
  assert.match(read('screens', 'ProfileScreen.tsx'), /title="Khoảnh khắc"[\s\S]{1,120}navigate\('Moments'\)/);
  assert.match(read('screens', 'DailyToolsScreen.tsx'), /rt === 'moments'\) return \(\) => navigation\.navigate\('Moments'\)/);
});

test('the feed stays light: a virtual list, small batches and one page at a time', () => {
  assert.match(screen, /<FlatList/);
  assert.match(screen, /initialNumToRender=\{3\}/);
  assert.match(screen, /windowSize=\{5\}/);
  assert.match(screen, /onEndReached=\{feed\.loadMore\}/);
  assert.doesNotMatch(screen, /items\.map\(item => <MomentCard/);
  assert.match(card, /export const MomentCard = memo\(/);
  assert.match(card, /resizeMethod="resize"/);
});

test('an older server without moments gets an explanation instead of an error', () => {
  assert.match(screen, /const unsupported = !loaded && isMomentsUnsupported\(error\)/);
  assert.match(screen, /headerRight=\{unsupported \? undefined :/);
  assert.match(screen, /Máy chủ của trường chưa có mục Khoảnh khắc/);
});

test('a failed like goes back to what it was and says so', () => {
  assert.match(screen, /replace\(item => withLike\(item, moment\.liked\)\);\s+Alert\.alert\('Chưa thả tim được'/);
  assert.match(screen, /likingRef\.current\.has\(moment\.id\)\) return/);
});

test('people can delete their own post and report or mute somebody else', () => {
  assert.match(options, /shown\.mine \? \(\s+<ListRow title="Xoá bài"/);
  assert.match(options, /title="Báo cáo bài"/);
  assert.match(options, /api\.setMuted\(shown\.author\.id, true\)/);
  // Xoá là mất hẳn nên phải qua một bước hỏi lại.
  assert.match(options, /title="Xoá bài này\?"/);
  assert.match(options, /không lấy lại được/);
  assert.match(screen, /Mở mục Của tôi để hiện lại/);
});

test('the composer asks about people in the photo and never posts twice', () => {
  assert.match(composer, /Hãy hỏi bạn bè trước khi đăng ảnh có mặt họ/);
  assert.match(composer, /if \(busyRef\.current\) return;\s+busyRef\.current = true;/);
  assert.match(composer, /if \(requestRef\.current\.draft !== draft\)/);
  assert.match(composer, /onClose=\{\(\) => \{ if \(busy !== 'send'\) onClose\(\); \}\}/);
});

test('after posting, the list goes back to the top where the new post is', () => {
  assert.match(screen, /const finishPublish = [\s\S]{1,300}listRef\.current\?\.scrollToOffset\(\{ offset: 0/);
  assert.match(screen, /<FlatList\s+ref=\{listRef\}/);
});

test('a post shows the faculty and the time on separate lines', () => {
  // Tên khoa dài từng đẩy "5 phút trước" gãy làm đôi.
  assert.match(card, /numberOfLines=\{1\}>\{describeMomentAuthor\(author\)\}<\/Text>/);
  assert.match(card, />\{momentTimeLabel\(createdAt\)\}<\/Text>/);
});

test('a photo that failed is tried again when the feed is refreshed', () => {
  // Làm mới trả về đối tượng bài mới nhưng cùng đường dẫn ảnh; một cờ true/false sẽ giữ khung "chưa tải được" mãi.
  assert.match(card, /const failed = failedMoment === moment;/);
  assert.match(card, /onError=\{\(\) => setFailedMoment\(moment\)\}/);
  assert.match(card, /onPress=\{\(\) => setFailedMoment\(null\)\}/);
});

test('every photo is exported again as a smaller JPEG before it is sent', () => {
  assert.match(photo, /momentResizeActions\(asset\.width, asset\.height\)/);
  assert.match(photo, /format: SaveFormat\.JPEG/);
  assert.match(photo, /launchImageLibraryWithFallback/);
  assert.doesNotMatch(photo, /allowsEditing/);
});

test('a failure shows beside the button that was pressed, never scrolled out of sight', () => {
  const footers = (source: string) => source.match(/footer=\{[\s\S]*?\n\s+\}\n\s+>/g) ?? [];
  assert.equal(footers(composer).length, 1);
  for (const footer of footers(composer)) assert.match(footer, /\{error \? <Notice tone="danger"[\s\S]*<AppButton/);
  assert.equal(footers(options).length, 2);
  for (const footer of footers(options)) assert.match(footer, /\{problem\}\s+<AppButton/);
});
