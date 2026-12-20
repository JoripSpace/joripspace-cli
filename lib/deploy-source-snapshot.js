const fs = require('node:fs');
const path = require('node:path');
const { projectFileEntries } = require('./checkpoint-client');
const { SOURCE_PREFIX, excludedOriginal: isSourceSnapshotExcluded } = require('./workspace-policy');

// Same reserved prefix as the GitHub workflow: the server keeps it in the
// encrypted restore archive and excludes it from the runtime bundle.
const WORKSPACE_MARKERS = [
  '.env.joripspace',
  path.join('.joripspace', 'project'),
  path.join('.joripspace', 'project.json'),
];

function isConnectedWorkspace(workspaceDir) {
  return WORKSPACE_MARKERS.some((marker) => fs.existsSync(path.join(workspaceDir, marker)));
}

function isContainedPath(root, target) {
  const relative = path.relative(root, target);
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
}

// Only build output inside a connected project (e.g. dist/) loses the original
// source; deploying the workspace itself or an unrelated folder keeps its files.
function sourceWorkspaceForBuildDir(workspaceDir, buildDir) {
  if (!buildDir || !isConnectedWorkspace(workspaceDir)) return null;
  const workspace = fs.realpathSync.native(path.resolve(workspaceDir));
  const build = fs.realpathSync.native(path.resolve(buildDir));
  return build !== workspace && isContainedPath(workspace, build) ? workspace : null;
}

// Returns the original project files under the reserved prefix so a deployment
// made from build output can still be downloaded and continued without Git.
function sourceSnapshotFiles(workspaceDir, buildRoot = null) {
  const workspace = path.resolve(workspaceDir);
  const build = buildRoot ? path.resolve(buildRoot) : null;
  // Deploying the workspace itself already stores every original file.
  if (build && isContainedPath(build, workspace)) return [];
  return projectFileEntries(workspace)
    .filter((entry) => !(build && isContainedPath(build, entry.path)))
    .filter((entry) => !isSourceSnapshotExcluded(entry.relative))
    .map((entry) => [`${SOURCE_PREFIX}${entry.relative}`, new Uint8Array(fs.readFileSync(entry.path))]);
}

module.exports = {
  SOURCE_PREFIX,
  isConnectedWorkspace,
  isSourceSnapshotExcluded,
  sourceSnapshotFiles,
  sourceWorkspaceForBuildDir,
};
