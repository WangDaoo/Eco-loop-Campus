import assert from 'node:assert/strict';
import test from 'node:test';
import { binGroupColors } from '../theme/colors';
import {
  armRaiseTrack,
  badgeTrack,
  binSpots,
  flightTracks,
  gazeTrack,
  lidTrack,
  loginSceneLayout,
  LOOP_SECONDS,
  nearestAngle,
  STILL_CLOCK,
  tosses,
  waveTrack,
} from './loginSceneLayout';
import type { Track } from './loginSceneLayout';

const phone = { width: 411, height: 868, insetTop: 24, insetBottom: 24 };
const smallPhone = { width: 360, height: 640, insetTop: 24, insetBottom: 24 };
const tablet = { width: 800, height: 1280, insetTop: 24, insetBottom: 24 };

/** Giá trị của khoảng nội suy tại một giây trong vòng lặp. */
function valueAt({ inputRange, outputRange }: Track, second: number) {
  const at = second / LOOP_SECONDS;
  if (at <= inputRange[0]) return outputRange[0];
  for (let i = 1; i < inputRange.length; i += 1) {
    if (at <= inputRange[i]) {
      const p = (at - inputRange[i - 1]) / (inputRange[i] - inputRange[i - 1]);
      return outputRange[i - 1] + (outputRange[i] - outputRange[i - 1]) * p;
    }
  }
  return outputRange[outputRange.length - 1];
}

test('điện thoại thường thấy đủ tên app, khẩu hiệu và cả biểu mẫu', () => {
  const layout = loginSceneLayout(phone);
  assert.equal(layout.unit, 1);
  assert.ok(layout.showBrand && layout.showTagline);
  assert.ok(phone.height - layout.panelTop - phone.insetBottom >= 474);
});

test('máy nhỏ bỏ chữ để nhường chỗ cho biểu mẫu nhưng vẫn giữ linh vật', () => {
  const layout = loginSceneLayout(smallPhone);
  assert.equal(layout.showTagline, false);
  assert.ok(layout.unit >= 0.6 && layout.unit < 1);
  assert.ok(layout.panelTop < smallPhone.height * 0.3);
});

test('máy tính bảng phóng to cảnh trong giới hạn và đặt linh vật ở giữa', () => {
  const layout = loginSceneLayout(tablet);
  assert.ok(layout.unit > 1.2 && layout.unit <= 1.5);
  assert.equal(layout.centerX, 400);
  assert.ok(layout.panelTop < tablet.height * 0.53);
});

test('chữ to trong máy làm biểu mẫu cao hơn nên cảnh thấp xuống', () => {
  assert.ok(loginSceneLayout({ ...phone, fontScale: 1.3 }).panelTop < loginSceneLayout(phone).panelTop);
  assert.equal(loginSceneLayout({ ...phone, fontScale: 0.85 }).panelTop, loginSceneLayout(phone).panelTop);
});

test('bàn phím mở thì khung lên cao và linh vật không tràn khỏi thanh trạng thái', () => {
  for (const screen of [phone, smallPhone, tablet]) {
    const layout = loginSceneLayout(screen);
    assert.ok(layout.compactTop <= layout.panelTop);
    assert.ok(182 * layout.unit * layout.compactScale <= layout.compactTop - screen.insetTop);
  }
});

test('mọi khoảng nội suy đều tăng dần và nằm trong một vòng, đúng yêu cầu của Animated', () => {
  const tracks: Track[] = [armRaiseTrack(-1), armRaiseTrack(1), gazeTrack(), waveTrack(3, 0.25)];
  tosses.forEach((_, index) => {
    tracks.push(lidTrack(index), badgeTrack(index), ...Object.values(flightTracks(index, { x: 0, y: 0 }, { x: 100, y: 50 }, 40)));
  });
  for (const { inputRange, outputRange } of tracks) {
    assert.equal(inputRange.length, outputRange.length);
    assert.ok(inputRange[0] >= 0 && inputRange[inputRange.length - 1] <= 1);
    for (let i = 1; i < inputRange.length; i += 1) assert.ok(inputRange[i] > inputRange[i - 1]);
  }
});

test('mỗi nhóm rác được ném một lần vào thùng cùng phía với tay ném', () => {
  assert.deepEqual([...tosses.map(toss => toss.bin)].sort(), Object.keys(binGroupColors).sort());
  for (const { bin, side } of tosses) assert.equal(Math.sign(binSpots[bin].x), side);
});

test('vật bay từ bàn tay, vọt lên rồi rơi đúng thùng khi nắp đang mở', () => {
  tosses.forEach((toss, index) => {
    const from = { x: toss.side * 60, y: -100 };
    const to = { x: binSpots[toss.bin].x, y: -20 };
    const flight = flightTracks(index, from, to, 60);
    const release = flight.x.inputRange[0] * LOOP_SECONDS;
    const land = flight.x.inputRange[flight.x.inputRange.length - 1] * LOOP_SECONDS;
    assert.ok(Math.abs(valueAt(flight.x, release) - from.x) < 1e-6);
    assert.ok(Math.abs(valueAt(flight.x, land) - to.x) < 1e-6);
    assert.ok(Math.abs(valueAt(flight.y, land) - to.y) < 1e-6);
    assert.ok(Math.min(...flight.y.outputRange) < from.y);
    assert.equal(valueAt(lidTrack(index), land), 1);
    assert.equal(valueAt(armRaiseTrack(toss.side), release), 1);
    assert.equal(valueAt(gazeTrack(), land), toss.side);
    assert.equal(valueAt(badgeTrack(index), land), 0);
    assert.equal(valueAt(badgeTrack(index), land + 0.6), 1);
  });
});

test('hình tĩnh khi giảm chuyển động có một vật đang bay', () => {
  const show = flightTracks(0, { x: 0, y: 0 }, { x: 1, y: 1 }, 1).show;
  assert.equal(valueAt(show, STILL_CLOCK * LOOP_SECONDS), 1);
});

test('tay xoay theo đường ngắn nhất', () => {
  assert.equal(nearestAngle(160, -146), 214);
  assert.equal(nearestAngle(-146, 160), -200);
  assert.equal(nearestAngle(0, 62), 62);
});
