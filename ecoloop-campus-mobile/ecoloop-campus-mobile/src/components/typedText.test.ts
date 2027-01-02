import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { syncTypedText, TypedText } from './typedText';

/** Một ô nhập: gõ phím, rồi vẽ lại với chữ mà màn hình giữ. Trả về chữ đã gửi xuống ô, hoặc null nếu không gửi. */
function field(initial: string) {
  let state: TypedText = { inField: initial, sent: initial, fontScale: 1 };
  return {
    type(text: string) {
      state = { ...state, inField: text };
    },
    render(value: string, fontScale = 1) {
      const { send, next } = syncTypedText(state, value, fontScale);
      state = next;
      return send ? value : null;
    },
    get sent() {
      return state.sent;
    },
  };
}

test('Typed text is never written back into the field', () => {
  const phone = field('');
  assert.equal(phone.render(''), null);
  let typed = '';
  for (const digit of '0912345678') {
    typed += digit;
    phone.type(typed);
    assert.equal(phone.render(typed), null);
  }
  // Chữ gửi xuống lúc đầu cũng phải đứng yên: nó đổi là iOS dựng lại cả ô.
  assert.equal(phone.sent, '');
});

test('Text changed by the app reaches the field once', () => {
  const note = field('');
  note.type('Thùng đầy');
  assert.equal(note.render('Thùng đầy'), null);
  assert.equal(note.render(''), '');
  assert.equal(note.render(''), null);
  assert.equal(note.render('ten@utehy.edu.vn'), 'ten@utehy.edu.vn');
  assert.equal(note.render('ten@utehy.edu.vn'), null);
});

test('A clamped number is written back even when the screen keeps the same value', () => {
  const quantity = field('20');
  quantity.type('200');
  assert.equal(quantity.render('20'), '20');
  assert.equal(quantity.render('20'), null);
  quantity.type('201');
  assert.equal(quantity.render('20'), '20');
});

test('A rejected character is removed from the field', () => {
  const phone = field('');
  phone.type('09');
  phone.render('09');
  phone.type('09a');
  assert.equal(phone.render('09'), '09');
});

test('A new system text size sends the current text, not the first one', () => {
  const email = field('');
  email.type('ten@utehy.edu.vn');
  assert.equal(email.render('ten@utehy.edu.vn'), null);
  assert.equal(email.render('ten@utehy.edu.vn', 1.4), 'ten@utehy.edu.vn');
  assert.equal(email.sent, 'ten@utehy.edu.vn');
  assert.equal(email.render('ten@utehy.edu.vn', 1.4), null);
});

test('Only iPhone uses the field that leaves typed text alone', () => {
  const source = readFileSync(join(__dirname, 'AppText.tsx'), 'utf8');
  assert.match(source, /const PlatformTextInput = Platform\.OS === 'ios' \? IosTextInput : NativeTextInput;/);
  assert.match(source, /<PlatformTextInput\s/);
  assert.doesNotMatch(source, /<NativeTextInput\s/);
});
