const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { zipSync } = require('fflate');
const { projectFiles } = require('../lib/checkpoint-client');
const { resolveDeploySourceFile } = require('../lib/deploy-files');
const { operations } = require('../lib/agent-operations');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'joripspace-ops-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('backup content excluded after rename while ordinary ZIPs remain', (t) => {
  const dir = fixture(t);
  for (const type of ['db', 'storage', 'ordinary']) {
    const file = path.join(dir, type === 'db' ? 'renamed.bin' : type + '.zip');
    fs.writeFileSync(
      file,
      zipSync({ 'README.txt': Buffer.from('JoripSpace ' + type + ' backup\nProject: demo\n') }, { level: 0 })
    );
    if (type !== 'ordinary') assert.throws(() => resolveDeploySourceFile(file, dir), /backup/);
  }
  assert.deepEqual(
    projectFiles(dir).map(([name]) => name),
    ['ordinary.zip']
  );
});
test('download rejects equal-size corruption, cleans partial file and preserves existing output', async (t) => {
  const dir = fixture(t);
  const out = path.join(dir, 'db.zip');
  const client = operations(
    { out, backup: 'bkp_test' },
    {
      projectWorkspaceDir: () => dir,
      requireProjectId: () => 'demo',
      projectAuth: () => ({ apiBaseUrl: 'https://example.test' }),
      stringFlag: (flags, key) => flags[key],
      apiRequest: async () =>
        new Response('bad', {
          headers: {
            'content-length': '3',
            'content-type': 'application/zip',
            'x-backup-sha256': '0'.repeat(64),
          },
        }),
    }
  );
  await assert.rejects(client.run('backup', 'download'), /SHA-256 mismatch/);
  assert.equal(fs.existsSync(out), false);
  fs.writeFileSync(out, 'existing');
  await assert.rejects(client.run('backup', 'download'), /already exists/);
  assert.equal(fs.readFileSync(out, 'utf8'), 'existing');
});
