const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { zipSync } = require('fflate');
const { readCheckpointFiles, runCheckpointOperation } = require('../lib/checkpoint-client');
const { restoreLayout, treeInput } = require('../lib/workspace-policy');

const data = {
  '.joripspace-source/.gitignore': Buffer.from('dist/\n'),
  'worker.js': Buffer.from('bundle'),
  '.joripspace-deploy.json': Buffer.from('{"entrypoint":"worker.js"}'),
  '.joripspace-source/src/index.ts': Buffer.from('original'),
  '.joripspace-source/assets/사진.bin': Buffer.from([255,0,128]),
};
const files = Object.entries(data).map(([name, bytes]) => ({
  path: name, byte_size: bytes.length,
  content_hash: crypto.createHash('sha256').update(bytes).digest('base64url'),
}));
const options = { projectId:'demo', checkpointId:'one', apiBaseUrl:'https://api.test', apiToken:'test' };

test('deployment and checkpoint restore use the same original tree on old and new servers', async t => {
  const layout = restoreLayout(files);
  assert.equal(layout.original_file_count, 3);
  assert.deepEqual(layout.files.map(f => f.workspace_path), ['.gitignore',null,null,'src/index.ts','assets/사진.bin']);
  let plan = { files };
  t.mock.method(global, 'fetch', async url => new URL(url).pathname.endsWith('/restore-plan')
    ? Response.json(plan) : new Response(zipSync(data)));
  const legacy = await readCheckpointFiles({ ...options, deploymentPull: true });
  plan = { workspace_version: 1, files: layout.files };
  const current = await readCheckpointFiles(options);
  assert.deepEqual(current.planned, legacy.planned);
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'workspace-restore-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const workspaceDir = path.join(root,'target');
  fs.mkdirSync(workspaceDir);
  await runCheckpointOperation('restore', { ...options, workspaceDir, dataDir:path.join(root,'backups'), apply:true });
  assert.deepEqual(fs.readFileSync(path.join(workspaceDir,'assets/사진.bin')), data['.joripspace-source/assets/사진.bin']);
  assert.equal(fs.readFileSync(path.join(workspaceDir,'src/index.ts'),'utf8'),'original');
  assert.equal(fs.existsSync(path.join(workspaceDir,'worker.js')),false);
  const ignore = path.join(workspaceDir,'.gitignore');
  assert.equal(fs.readFileSync(ignore,'utf8'),'dist/\n');
  fs.writeFileSync(ignore,'local/\n');
  const preview = await runCheckpointOperation('restore', { ...options, workspaceDir });
  assert.deepEqual(preview.protected_files_skipped,['.gitignore']);
  assert.equal(fs.readFileSync(ignore,'utf8'),'local/\n');
  plan.files[3].workspace_path = '../escape';
  await assert.rejects(readCheckpointFiles(options), /invalid checkpoint workspace mapping/);
});

test('workspace policy protects local credentials and hashes paths in stable ASCII order', () => {
  const names = ['.env.local','nested/.dev.vars','key.pem','.git/config','.joripspace/project','AGENTS.md'];
  assert.ok(restoreLayout(names.map(name => ({path:'.joripspace-source/'+name}))).files.every(f => f.workspace_path === null));
  assert.equal(treeInput([{encodedPath:'z',hash:'b'},{encodedPath:'A',hash:'a'}]), 'A:a\nz:b');
});
