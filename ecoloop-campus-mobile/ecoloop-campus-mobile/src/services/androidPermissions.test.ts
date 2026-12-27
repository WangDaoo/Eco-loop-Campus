import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// `expo prebuild` regenerates MainActivity. Losing this override makes the camera button do
// nothing, without an error, on Android versions that skip the dialog for granted permissions.
test('MainActivity answers permission requests that are already granted', () => {
  const source = readFileSync(
    join(__dirname, '../../android/app/src/main/java/com/ecoloopcampus/mobile/MainActivity.kt'),
    'utf8',
  );
  const override = source.slice(source.indexOf('override fun requestPermissions('));

  assert.notEqual(source.indexOf('override fun requestPermissions('), -1);
  assert.match(override, /permissions\.all \{ checkSelfPermission\(it\) == PackageManager\.PERMISSION_GRANTED \}/);
  assert.match(override, /listener\.onRequestPermissionsResult\(/);
  assert.match(override, /super\.requestPermissions\(permissions, requestCode, listener\)/);
});
