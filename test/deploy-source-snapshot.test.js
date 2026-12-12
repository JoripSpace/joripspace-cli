const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  isSourceSnapshotExcluded,
  sourceSnapshotFiles,
  sourceWorkspaceForBuildDir,
} = require('../lib/deploy-source-snapshot');

function workspace(t, connected = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'joripspace-source-snapshot-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  if (connected) {
    fs.mkdirSync(path.join(root, '.joripspace'));
    fs.writeFileSync(path.join(root, '.joripspace', 'project'), 'demo\n');
  }
  return root;
}

function write(root, relative, text) {
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
  fs.writeFileSync(path.join(root, relative), text);
}

test('only build output inside a connected project keeps the original source', (t) => {
  const root = workspace(t);
  fs.mkdirSync(path.join(root, 'dist'));
  assert.equal(sourceWorkspaceForBuildDir(root, path.join(root, 'dist')), fs.realpathSync.native(root));
  assert.equal(sourceWorkspaceForBuildDir(root, root), null);
  assert.equal(sourceWorkspaceForBuildDir(root, ''), null);
  const outside = workspace(t, false);
  assert.equal(sourceWorkspaceForBuildDir(root, outside), null);
  const unconnected = workspace(t, false);
  fs.mkdirSync(path.join(unconnected, 'dist'));
  assert.equal(sourceWorkspaceForBuildDir(unconnected, path.join(unconnected, 'dist')), null);
});

test('original source snapshot follows ignore rules and leaves out credentials and build output', (t) => {
  const root = workspace(t);
  write(root, '.gitignore', 'ignored/\n');
  write(root, '.joripspaceignore', 'platform-only.txt\n');
  write(root, 'package.json', '{"name":"demo"}');
  write(root, 'src/index.ts', 'export default {};');
  write(root, 'public/logo.png', 'png');
  write(root, 'dist/worker.js', 'built');
  write(root, 'ignored/file.txt', 'must-not-upload');
  write(root, 'platform-only.txt', 'must-not-upload');
  write(root, '.env', 'KEY=must-not-upload');
  write(root, '.env.production', 'KEY=must-not-upload');
  write(root, '.dev.vars', 'KEY=must-not-upload');
  write(root, '.env.joripspace', 'JORIPSPACE_API_TOKEN=must-not-upload');
  write(root, 'certs/server.key', 'must-not-upload');
  write(root, 'certs/server.pem', 'must-not-upload');
  write(root, 'AGENTS.md', 'agent rules');
  write(root, '.claude/settings.json', '{}');
  write(root, 'node_modules/pkg/index.js', 'module');
  write(root, '.joripspace-source/old.txt', 'reserved');
  const files = sourceSnapshotFiles(root, path.join(root, 'dist'));
  assert.deepEqual(files.map(([name]) => name).sort(), [
    '.joripspace-source/.gitignore',
    '.joripspace-source/.joripspaceignore',
    '.joripspace-source/package.json',
    '.joripspace-source/public/logo.png',
    '.joripspace-source/src/index.ts',
  ]);
  assert.doesNotMatch(
    files.map(([, bytes]) => Buffer.from(bytes).toString('utf8')).join('\n'),
    /must-not-upload/
  );
});

test('deploying the workspace itself does not duplicate the source', (t) => {
  const root = workspace(t);
  write(root, 'worker.js', 'export default {};');
  assert.deepEqual(sourceSnapshotFiles(root, root), []);
});

test('source snapshot exclusion matches the GitHub original source policy', () => {
  for (const name of ['.env', '.env.local', '.dev.vars', 'a/b.pem', 'a/b.key', 'debug.log', 'AGENTS.md']) {
    assert.equal(isSourceSnapshotExcluded(name), true, name);
  }
  for (const name of ['src/session.ts', 'secrets.json', 'README.md', '.gitignore']) {
    assert.equal(isSourceSnapshotExcluded(name), false, name);
  }
});
