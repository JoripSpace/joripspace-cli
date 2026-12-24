const { version } = require('../package.json');

const CLIENT_HEADER = 'X-Joripspace-Client';

// Only a fixed label leaves this machine. Environment values are never sent.
const AGENT_NAMES = [
  ['claude', /claude|cowork/i],
  ['chatgpt', /codex|chatgpt/i],
  ['cursor', /cursor/i],
  ['antigravity', /antigravity/i],
  ['gemini', /gemini/i],
  ['muse', /\bmuse\b/i],
  ['copilot', /copilot/i],
  ['opencode', /opencode/i],
];
const AGENT_VARIABLES = [
  ['cursor', ['CURSOR_TRACE_ID', 'CURSOR_AGENT']],
  ['gemini', ['GEMINI_CLI']],
  ['chatgpt', ['CODEX_SANDBOX', 'CODEX_CI', 'CODEX_THREAD_ID']],
  ['antigravity', ['ANTIGRAVITY_AGENT']],
  ['opencode', ['OPENCODE', 'OPENCODE_CLIENT']],
  ['claude', ['CLAUDECODE', 'CLAUDE_CODE']],
  ['copilot', ['COPILOT_CLI', 'COPILOT_AGENT_SESSION_ID']],
];
const SYSTEMS = { win32: 'windows', darwin: 'macos', linux: 'linux' };

function detectAgent(env = process.env) {
  const declared = String(env.AI_AGENT || '');
  const named = declared && AGENT_NAMES.find(([, pattern]) => pattern.test(declared));
  if (named) return named[0];
  const matched = AGENT_VARIABLES.find(([, names]) => names.some((name) => env[name]));
  return matched ? matched[0] : 'unknown';
}

function clientHeaders(env = process.env, platform = process.platform) {
  const system = Object.hasOwn(SYSTEMS, platform) ? SYSTEMS[platform] : 'other';
  return { [CLIENT_HEADER]: `cli/${version} (${system}; ${detectAgent(env)})` };
}

module.exports = { CLIENT_HEADER, clientHeaders, detectAgent };
