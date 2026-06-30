// tests/manifest.test.js
// Integrity checks for the packaged extension: valid manifest, every referenced
// asset exists, and all __MSG_*__ placeholders resolve in the default locale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(resolve(root, rel), 'utf8');
const exists = (rel) => existsSync(resolve(root, rel));

const manifest = JSON.parse(read('manifest.json'));
const messages = JSON.parse(read('_locales/en/messages.json'));

test('manifest is MV3 with a semver version', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
});

test('all declared icon files exist', () => {
  const iconSets = [manifest.icons, manifest.action && manifest.action.default_icon];
  for (const set of iconSets) {
    if (!set) continue;
    for (const path of Object.values(set)) {
      assert.ok(exists(path), `missing icon: ${path}`);
    }
  }
});

test('core HTML/JS entry points exist', () => {
  assert.ok(exists(manifest.background.service_worker), 'service worker missing');
  assert.equal(manifest.background.type, 'module');
  assert.ok(exists(manifest.action.default_popup), 'popup missing');
  assert.ok(exists(manifest.options_ui.page), 'options page missing');
  assert.ok(exists('offscreen.html'), 'offscreen page missing');
  assert.ok(exists('offscreen.js'), 'offscreen script missing');
});

test('required permissions are declared', () => {
  for (const perm of ['storage', 'alarms', 'notifications', 'offscreen']) {
    assert.ok(manifest.permissions.includes(perm), `missing permission: ${perm}`);
  }
});

test('every __MSG_*__ placeholder resolves in en locale', () => {
  const blob = read('manifest.json');
  const used = [...blob.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)].map((m) => m[1]);
  assert.ok(used.length > 0, 'expected localized fields');
  for (const key of used) {
    assert.ok(messages[key] && typeof messages[key].message === 'string', `missing message: ${key}`);
  }
});

test('html files reference scripts that exist', () => {
  for (const page of ['popup.html', 'options.html', 'offscreen.html']) {
    const html = read(page);
    const srcs = [...html.matchAll(/src=["']([^"']+\.js)["']/g)].map((m) => m[1]);
    for (const src of srcs) {
      assert.ok(exists(src), `${page} references missing script ${src}`);
    }
  }
});

test('module imports in lib resolve to real files', () => {
  for (const file of ['lib/core.js', 'lib/storage.js', 'background.js', 'popup.js', 'options.js']) {
    const code = read(file);
    const imports = [...code.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map((m) => m[1]);
    const baseDir = dirname(resolve(root, file));
    for (const imp of imports) {
      const target = resolve(baseDir, imp);
      assert.ok(existsSync(target), `${file} imports missing module ${imp}`);
    }
  }
});
