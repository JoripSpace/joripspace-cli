const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

// Windows looks in the current directory before PATH when a bare program name is
// spawned, so a project folder containing git.exe could run instead of Git.
function findOnPath(name, env = process.env) {
  const key = Object.keys(env).find((item) => item.toLowerCase() === 'path');
  for (const entry of String((key && env[key]) || '').split(path.delimiter)) {
    const directory = entry.trim().replace(/^"(.*)"$/, '$1');
    if (!path.isAbsolute(directory)) continue;
    const candidate = path.join(directory, name);
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {}
  }
  return '';
}

function windowsSystemProgram(name, env = process.env) {
  const root = env.SystemRoot || env.windir || 'C:\\Windows';
  return path.join(root, 'System32', name);
}

function gitExecutable(platform = process.platform, env = process.env) {
  if (platform !== 'win32') return 'git';
  // A missing Git resolves to a path that does not exist, keeping the ENOENT result.
  return findOnPath('git.exe', env) || windowsSystemProgram('git.exe', env);
}

// A downloaded folder can carry its own .git/config. core.fsmonitor there would run
// a command on read-only checks; turning it off only skips a speed-up.
const GIT_SAFE_CONFIG = Object.freeze(['-c', 'core.fsmonitor=false']);

function openExternalUrl(url) {
  const command =
    process.platform === 'win32'
      ? { file: windowsSystemProgram('cmd.exe'), args: ['/d', '/c', 'start', '', url] }
      : process.platform === 'darwin'
        ? { file: 'open', args: [url] }
        : { file: 'xdg-open', args: [url] };
  try {
    const child = spawn(command.file, command.args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.once('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

module.exports = { GIT_SAFE_CONFIG, gitExecutable, openExternalUrl };
