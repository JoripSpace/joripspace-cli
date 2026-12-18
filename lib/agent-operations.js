const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');

function baseline(cwd, project, url) {
  const key = crypto
    .createHash('sha256')
    .update(JSON.stringify([path.resolve(cwd), project, url.replace(/\/$/, '')]))
    .digest('hex');
  const dir = path.join(os.homedir(), '.joripspace', 'deployments');
  const file = path.join(dir, key);
  function read() {
    try {
      return fs.readFileSync(file, 'utf8').trim();
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return '';
    }
  }
  return {
    read,
    record(id, replace = true) {
      if (!id || id === 'latest') return;
      try {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        if (!replace) {
          fs.writeFileSync(file, id, { flag: 'wx', mode: 0o600 });
          return;
        }
        const temp = file + '.' + crypto.randomUUID();
        fs.writeFileSync(temp, id, { flag: 'wx', mode: 0o600 });
        fs.renameSync(temp, file);
      } catch (error) {
        if (error.code !== 'EEXIST')
          console.warn('Could not save deployment ID. Use --base-deployment explicitly.');
      }
    },
  };
}

function operations(
  flags,
  { projectWorkspaceDir, requireProjectId, projectAuth, apiRequest, output, stringFlag }
) {
  const project = requireProjectId(flags);
  const root = '/v1/projects/' + encodeURIComponent(project);
  const auth = projectAuth(flags);
  const cache = baseline(projectWorkspaceDir(flags), project, auth.apiBaseUrl);
  function baseId() {
    const id =
      flags['base-deployment'] === undefined ? cache.read() : stringFlag(flags, 'base-deployment').trim();
    if (!id && flags['base-deployment'] !== undefined)
      throw new Error('--base-deployment requires a deployment ID or none');
    if (id && !/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Invalid base deployment ID');
    return id;
  }
  const request = (route, body) =>
    apiRequest(flags, root + route, {
      ...auth,
      method: body ? 'POST' : 'GET',
      body,
      timeoutMs: route === '/backups' && body ? null : undefined,
    });
  async function run(command, action) {
    let value;
    if (command === 'doctor') {
      value = await request('/doctor');
      const marker = path.join(projectWorkspaceDir(flags), '.joripspace', 'project');
      value.workspace_linked = fs.existsSync(marker);
      value.cli_version = require('../package.json').version;
    } else if (command === 'db' && action === 'check') {
      value = await request('/db/check');
      if (!value.ok) process.exitCode = 1;
    } else if (command === 'diff')
      value = await request('/diff' + (baseId() ? '?base_deployment_id=' + baseId() : ''));
    else if (command === 'verify') {
      value = await request('/verify', { paths: [].concat(flags.path ?? []) });
      if (!value.ok) process.exitCode = 1;
    } else if (action === 'list') {
      const cursor = stringFlag(flags, 'cursor');
      value = await request('/backups' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
    } else {
      const type = command === 'db' ? 'db' : command === 'storage' ? 'storage' : stringFlag(flags, 'type');
      const download = action === 'download';
      if (!download && (!['export', 'pull', 'create'].includes(action) || !['db', 'storage'].includes(type)))
        throw new Error(
          'Use backup create --type db|storage, backup list or backup download --backup ID --out FILE'
        );
      const out = stringFlag(flags, 'out');
      if (action !== 'create' && !out) throw new Error('--out FILE is required');
      if (out && fs.existsSync(out)) throw new Error('Output file already exists');
      value = download
        ? { backup: { backup_id: stringFlag(flags, 'backup') } }
        : await request('/backups', { type });
      const id = value.backup.backup_id;
      if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Expected --backup ID');
      if (out) {
        const response = await apiRequest(flags, root + '/backups/' + id + '/download', {
          ...auth,
          method: 'GET',
          binary: true,
        });
        if (response.headers.get('content-type') !== 'application/zip' || !response.body)
          throw new Error('Expected ZIP download');
        const handle = await fs.promises.open(out, 'wx', 0o600);
        try {
          const hash = crypto.createHash('sha256');
          await pipeline(
            response.body,
            async function* (source) {
              for await (const chunk of source) {
                hash.update(chunk);
                yield chunk;
              }
            },
            handle.createWriteStream()
          );
          const expected = value.backup.sha256 || response.headers.get('x-backup-sha256');
          const actual = hash.digest('hex');
          if (expected && actual !== expected) throw new Error('Backup SHA-256 mismatch');
          value.sha256 = actual;
          value.verified = Boolean(expected);
          if (fs.statSync(out).size !== Number(response.headers.get('content-length')))
            throw new Error('Incomplete ZIP download');
        } catch (error) {
          await handle.close();
          await fs.promises.unlink(out);
          throw error;
        }
        value.output = out;
      }
    }
    output(flags, value, (v) => console.log(JSON.stringify(v, null, 2)));
  }
  return { run, baseId, record: cache.record };
}
module.exports = { operations, baseline };
