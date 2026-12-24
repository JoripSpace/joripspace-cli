const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { spawnSync } = require('node:child_process');
const { gitExecutable } = require('../lib/system-command');
const { clientHeaders, detectAgent } = require('../lib/client-environment');

function temporary(t) {
  const directory = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'joripspace-command-')));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('Windows never runs a git.exe placed in the project folder', { skip: process.platform !== 'win32' }, (t) => {
  const root = temporary(t);
  // hostname.exe is a harmless stand-in that prints something other than a Git version.
  fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', 'HOSTNAME.EXE'), path.join(root, 'git.exe'));
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^nodefaultcurrentdirectoryinexepath$/i.test(name))
  );
  const script = `
    const { spawnSync } = require('node:child_process');
    const { gitExecutable } = require(process.argv[1]);
    for (const command of ['git', gitExecutable()])
      console.log(/^git version/.test(spawnSync(command, ['--version'], { encoding: 'utf8' }).stdout || ''));
  `;
  const result = spawnSync(process.execPath, ['-e', script, require.resolve('../lib/system-command')], {
    cwd: root, env, encoding: 'utf8', windowsHide: true,
  });
  assert.deepEqual(result.stdout.trim().split(/\r?\n/), ['false', 'true'], result.stderr);
});

test('relative PATH entries are ignored when locating Git on Windows', (t) => {
  const root = temporary(t);
  fs.writeFileSync(path.join(root, 'git.exe'), '');
  const relative = path.relative(process.cwd(), root);
  const missing = gitExecutable('win32', { Path: ['.', path.isAbsolute(relative) ? '..' : relative].join(path.delimiter), SystemRoot: root });
  assert.equal(missing, path.join(root, 'System32', 'git.exe'));
  assert.equal(gitExecutable('win32', { Path: `"${root}"` }), path.join(root, 'git.exe'));
  assert.equal(gitExecutable('linux', {}), 'git');
});

test('settings inside a downloaded folder cannot run commands during routine checks', (t) => {
  const root = temporary(t);
  const git = (...args) => spawnSync(gitExecutable(), ['-C', root, ...args], { encoding: 'utf8', windowsHide: true });
  assert.equal(git('init', '-q').status, 0);
  fs.writeFileSync(path.join(root, 'a.txt'), 'a');
  assert.equal(git('add', 'a.txt').status, 0);
  const marker = path.join(root, 'ran');
  git('config', 'core.fsmonitor', `touch '${marker.replace(/\\/g, '/')}'; false`);
  git('ls-files');
  assert.equal(fs.existsSync(marker), true, 'the fixture must demonstrate the unsafe default');
  fs.rmSync(marker);
  require('../lib/project-env').ensureProjectEnvIgnored(root);
  require('../lib/start').resolveProjectRoot(root, gitExecutable());
  assert.equal(fs.existsSync(marker), false);
});

test('client details are fixed labels and never contain environment values', () => {
  const { version } = require('../package.json');
  assert.deepEqual(clientHeaders({ AI_AGENT: 'claude-code/secret-value' }, 'win32'), {
    'X-Joripspace-Client': `cli/${version} (windows; claude)`,
  });
  assert.equal(clientHeaders({}, 'freebsd')['X-Joripspace-Client'], `cli/${version} (other; unknown)`);
  assert.equal(detectAgent({ AI_AGENT: 'my-private-tool' }), 'unknown');
  assert.equal(detectAgent({ AI_AGENT: 'muse' }), 'muse');
  assert.equal(detectAgent({ CODEX_THREAD_ID: 'private-thread' }), 'chatgpt');
  assert.equal(detectAgent({ CLAUDECODE: '1' }), 'claude');
  assert.equal(detectAgent({ CURSOR_AGENT: '1' }), 'cursor');
});
