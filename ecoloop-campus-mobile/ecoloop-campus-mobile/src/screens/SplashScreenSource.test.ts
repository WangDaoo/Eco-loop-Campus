import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'SplashScreen.tsx'), 'utf8');

test('SplashScreen shows the mascot with a Vietnamese tagline', () => {
  assert.match(source, /<MascotImage name="recycle"/);
  assert.match(source, /Tái chế thông minh\. Sống xanh hơn\./);
  assert.doesNotMatch(source, /Recycle smarter\. Earn greener\./);
});

test('SplashScreen waits for a saved session before showing the login form', () => {
  assert.match(source, /isLoading \? RESTORE_LIMIT_MS : MIN_VISIBLE_MS/);
  assert.match(source, /navigation\.replace\('Login'\)/);
});

test('SplashScreen keeps Vietnamese text clean', () => {
  assert.doesNotMatch(source, /Ã|Â|Ä/);
  assert.match(source, /Eco-loop Campus/);
});
