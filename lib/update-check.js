const fs = require('node:fs');
const path = require('node:path');
const { message } = require('./locale');
const { joripspaceDataRoot } = require('./project-paths');

const PACKAGE_NAME = '@joripspace/cli';
const LATEST_URL = 'https://registry.npmjs.org/@joripspace%2fcli/latest';
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 1500;
const CACHE_FILE = 'update-check.json';
const DISABLE_ENV = ['JORIPSPACE_NO_UPDATE_CHECK', 'NO_UPDATE_NOTIFIER', 'CI', 'NODE_TEST_CONTEXT'];

function parseVersion(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(value || '').trim());
  return match ? match.slice(1).map(Number) : null;
}

function isNewerVersion(candidate, current) {
  const next = parseVersion(candidate);
  const now = parseVersion(current);
  if (!next || !now) return false;
  for (let index = 0; index < 3; index += 1) {
    if (next[index] !== now[index]) return next[index] > now[index];
  }
  return false;
}

// JSON output must stay machine-readable, and CI/tests must not reach the registry.
function shouldCheckForUpdate(argv, env) {
  if (argv.some((argument) => argument === '--json' || argument.startsWith('--json='))) return false;
  return !DISABLE_ENV.some((name) => String(env[name] || '').trim() !== '');
}

function readCache(file) {
  try {
    const cached = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Number.isFinite(cached?.checked_at) ? cached : null;
  } catch {
    return null;
  }
}

function writeCache(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(value)}\n`);
  } catch {
    // The update check is advisory; an unwritable cache only means checking again later.
  }
}

async function fetchLatestVersion(fetchImpl) {
  const response = await fetchImpl(LATEST_URL, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) return null;
  const body = await response.json();
  return parseVersion(body?.version) ? body.version : null;
}

async function latestVersion({ cacheFile, fetchImpl, now }) {
  const cached = readCache(cacheFile);
  if (cached && now - cached.checked_at < CHECK_INTERVAL_MS) return cached.latest || null;
  let latest = null;
  try {
    latest = await fetchLatestVersion(fetchImpl);
  } catch {
    latest = null;
  }
  // Record failed checks too so an offline machine is not delayed on every command.
  writeCache(cacheFile, { checked_at: now, latest: latest || cached?.latest || null });
  return latest || cached?.latest || null;
}

function updateNotice(current, latest) {
  return message(
    `A new JoripSpace CLI is available: ${current} -> ${latest}\nUpdate: npm install -g ${PACKAGE_NAME}@latest`,
    `새 조립스페이스 CLI가 있습니다: ${current} -> ${latest}\n업데이트: npm install -g ${PACKAGE_NAME}@latest`
  );
}

// Returns the notice text when a newer release exists, otherwise null. Never throws.
async function checkForUpdate({
  currentVersion,
  argv = process.argv.slice(2),
  env = process.env,
  fetchImpl = globalThis.fetch,
  now = Date.now(),
  dataRoot = '',
} = {}) {
  try {
    if (!shouldCheckForUpdate(argv, env) || typeof fetchImpl !== 'function') return null;
    const cacheFile = path.join(joripspaceDataRoot(dataRoot), CACHE_FILE);
    const latest = await latestVersion({ cacheFile, fetchImpl, now });
    return latest && isNewerVersion(latest, currentVersion) ? updateNotice(currentVersion, latest) : null;
  } catch {
    return null;
  }
}

module.exports = { checkForUpdate, isNewerVersion, shouldCheckForUpdate };
