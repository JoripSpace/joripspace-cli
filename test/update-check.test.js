const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { checkForUpdate, isNewerVersion, shouldCheckForUpdate } = require('../lib/update-check');

const DAY = 24 * 60 * 60 * 1000;

function dataRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'joripspace-update-check-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function registry(version, calls = []) {
  return async (url) => {
    calls.push(url);
    return { ok: true, json: async () => ({ version }) };
  };
}

test('compares release versions numerically', () => {
  assert.equal(isNewerVersion('0.9.10', '0.9.2'), true);
  assert.equal(isNewerVersion('1.0.0', '0.9.9'), true);
  assert.equal(isNewerVersion('0.9.2', '0.9.2'), false);
  assert.equal(isNewerVersion('0.9.1', '0.9.2'), false);
  assert.equal(isNewerVersion('1.0.0-beta.1', '0.9.2'), false);
  assert.equal(isNewerVersion('garbage', '0.9.2'), false);
});

test('skips JSON output, CI, tests and explicit opt-out', () => {
  assert.equal(shouldCheckForUpdate(['deploy'], {}), true);
  assert.equal(shouldCheckForUpdate(['deploy', '--json'], {}), false);
  assert.equal(shouldCheckForUpdate(['deploy', '--json=true'], {}), false);
  for (const name of ['JORIPSPACE_NO_UPDATE_CHECK', 'NO_UPDATE_NOTIFIER', 'CI', 'NODE_TEST_CONTEXT']) {
    assert.equal(shouldCheckForUpdate(['deploy'], { [name]: '1' }), false, name);
  }
});

test('reports a newer release and caches the registry answer for a day', async (t) => {
  const root = dataRoot(t);
  const calls = [];
  const options = { currentVersion: '0.9.2', argv: ['deploy'], env: {}, dataRoot: root, now: 1_000 };
  const notice = await checkForUpdate({ ...options, fetchImpl: registry('0.9.3', calls) });
  assert.match(notice, /0\.9\.2 -> 0\.9\.3/);
  assert.match(notice, /npm install -g @joripspace\/cli@latest/);
  assert.equal(calls.length, 1);
  const cached = await checkForUpdate({ ...options, now: 1_000 + DAY - 1, fetchImpl: registry('9.9.9', calls) });
  assert.match(cached, /0\.9\.3/);
  assert.equal(calls.length, 1, 'cached result must be reused within a day');
  await checkForUpdate({ ...options, now: 1_000 + DAY, fetchImpl: registry('0.9.4', calls) });
  assert.equal(calls.length, 2, 'stale cache must be refreshed');
});

test('stays silent when current, offline or disabled', async (t) => {
  const root = dataRoot(t);
  const base = { currentVersion: '0.9.2', argv: ['deploy'], env: {}, dataRoot: root, now: 1_000 };
  assert.equal(await checkForUpdate({ ...base, fetchImpl: registry('0.9.2') }), null);
  const offlineRoot = dataRoot(t);
  const offline = async () => {
    throw new Error('network down');
  };
  assert.equal(await checkForUpdate({ ...base, dataRoot: offlineRoot, fetchImpl: offline }), null);
  const calls = [];
  assert.equal(await checkForUpdate({ ...base, argv: ['deploy', '--json'], fetchImpl: registry('1.0.0', calls) }), null);
  assert.equal(calls.length, 0);
});
