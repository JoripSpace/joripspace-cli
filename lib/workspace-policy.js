// Shared by the control API, the CLI and the MCP program generator.
const SOURCE_PREFIX = '.joripspace-source/';
const WORKSPACE_POLICY = {
  sourcePrefix: SOURCE_PREFIX,
  metadata: ['.joripspace/deploy.json', '.joripspace/project.json', '.joripspace/project', '.joripspace-deploy.json'],
  excluded: [
    '.git', '.agents', '.claude', '.codex', '.cursor', '.gemini', '.opencode',
    '.joripspace', '.joripspace-source', '.joripspace-artifact', '.wrangler', '.cache',
    'node_modules', 'coverage', 'tmp', 'temp', 'agents.md', 'claude.md', '.ds_store', 'thumbs.db', 'desktop.ini',
  ],
  privatePrefixes: ['.env', '.dev.vars'],
  privateSuffixes: ['.pem', '.key', '.log', '.tmp', '.temp'],
};

function excludedOriginal(name) {
  const parts = name.replace(/\\/g, '/').toLowerCase().split('/');
  return WORKSPACE_POLICY.metadata.includes(parts.join('/')) ||
    parts.some(part => WORKSPACE_POLICY.excluded.includes(part) ||
      WORKSPACE_POLICY.privatePrefixes.some(prefix => part.startsWith(prefix))) ||
    WORKSPACE_POLICY.privateSuffixes.some(suffix => parts.at(-1).endsWith(suffix));
}

function restoreLayout(files) {
  const originals = files.filter(file => file.path.startsWith(SOURCE_PREFIX));
  const prefix = originals.length ? SOURCE_PREFIX : '';
  return {
    version: 1,
    source_prefix: prefix,
    original_file_count: originals.length,
    files: files.map(file => {
      const relative = file.path.startsWith(prefix) ? file.path.slice(prefix.length) : '';
      const workspace_path = relative && !excludedOriginal(relative) ? relative : null;
      return { ...file, workspace_path };
    }),
  };
}

// Sort ASCII rows so Unicode paths have identical ordering across runtimes.
function treeInput(rows) {
  return rows.map(({ encodedPath, hash }) => encodedPath + ':' + hash).sort().join('\n');
}

module.exports = { SOURCE_PREFIX, WORKSPACE_POLICY, excludedOriginal, restoreLayout, treeInput };
