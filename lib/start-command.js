const { message } = require('./locale');
const fs = require('node:fs');
const path = require('node:path');
const { resolveProjectRoot, startProject, createStartOnboarding } = require('./start');
const { ensureProjectEnvIgnored, readProjectEnv } = require('./project-env');

function createStartProjectCommand(
  apiRequest,
  output,
  resolveConnection,
  stringFlag,
  pullDeploymentSource,
  projectWorkspaceDir,
  persistConnection,
  connectForStart
) {
  return async function startProjectCommand(rest, flags, { pull = false } = {}) {
    const positionalProject = rest[0] || '';
    const flaggedProject = stringFlag(flags, 'project');
    if (positionalProject && flaggedProject && positionalProject !== flaggedProject) {
      throw new Error('start positional project and --project must match');
    }
    const project = flaggedProject || positionalProject;
    if (!project) throw new Error('start requires PROJECT');
    if (rest.length > 1) throw new Error('start accepts exactly one PROJECT');
    const requestedCwd = stringFlag(flags, 'cwd')
      ? path.resolve(stringFlag(flags, 'cwd'))
      : projectWorkspaceDir(flags);
    const cwd = resolveProjectRoot(requestedCwd, 'git');
    readProjectEnv(cwd);
    const guideOnly = flags['guide-only'] === true || flags['guide-only'] === 'true';
    if (!guideOnly && fs.existsSync(path.join(cwd, '.env.joripspace'))) {
      ensureProjectEnvIgnored(cwd);
    }
    const executable = path.resolve(
      process.env.JORIPSPACE_CLI_EXECUTABLE ||
        (process.pkg ? process.execPath : process.argv[1] || process.execPath)
    );
    const resolvedFlags = { ...flags, cwd };
    let connection = resolveConnection(resolvedFlags);
    if (!connection.apiToken) {
      connection = connectForStart
        ? await connectForStart(resolvedFlags, { cwd, executable, project })
        : connection;
    }
    if (!connection?.apiToken) {
      const apiUrlArgument = connection?.apiBaseUrl
        ? ` --api-url ${quoteCliArgument(connection.apiBaseUrl)}`
        : '';
      const loginMethod = `--no-open --project ${quoteCliArgument(project)}`;
      const invocation = `${executable === path.resolve(process.argv[1] || '') ? quoteCliArgument(process.execPath) + ' ' : ''}${quoteCliArgument(executable)}`;
      const loginCommand = `${invocation} login ${loginMethod} --cwd ${quoteCliArgument(cwd)}${apiUrlArgument} --json`;
      const resumeCommand = `${invocation} start ${quoteCliArgument(project)} --cwd ${quoteCliArgument(cwd)}${guideOnly ? ' --guide-only' : ''} --json`;
      const value = {
        ok: false,
        status: 'connection_required',
        project,
        cwd,
        executable,
        message: message('Run login_command, show its approval_url to the user, wait for approval, then run resume_command.', 'login_command를 실행하고 반환된 승인 링크를 사용자에게 보여주세요. 연결 완료 후 resume_command를 실행하세요.'),
        login_command: loginCommand,
        resume_command: resumeCommand,
        next_action: 'run-login-command-then-resume-command',
        connection_method: 'approval_link',
        next_command: createStartOnboarding(executable, cwd, project, false, connection?.apiBaseUrl, '', guideOnly).commands.login,
        continue_with: 'cli',
        onboarding: createStartOnboarding(executable, cwd, project, false, connection?.apiBaseUrl, '', guideOnly),
      };
      throw startCommandError(value.status, value.message, value);
    }
    const apiToken = connection.apiToken;
    const connectionFlags = {
      ...flags,
      cwd,
      'api-token': connection.apiToken,
      'api-url': connection.apiBaseUrl,
    };

    const value = await startProject({
      projectId: project,
      cwd,
      apiToken,
      apiRequest: (apiPath, options) => apiRequest(connectionFlags, apiPath, options),
      executable,
      guideOnly,
      allowLegacyCredentialSession: connection.source === 'legacy-project-session',
      beforeWorkspaceMigration: persistConnection
        ? (context) => persistConnection(resolvedFlags, connection, context)
        : undefined,
    }).catch((error) => {
      error.details = {
        ...error.details,
        onboarding: createStartOnboarding(executable, cwd, project, false, connection.apiBaseUrl, '', guideOnly),
      };
      throw error;
    });
    const sync = value.context?.source_sync;
    const previousSuccess = pull && sync?.reason === 'deployment_source_unavailable' &&
      value.context.latest_deployment?.status === 'failed';
    if (value.ok && (sync?.status === 'latest_deployment_restore_required' || previousSuccess)) {
      const deploymentId = previousSuccess ? 'latest' : sync.deployment_id;
      const deploymentRestore = await pullDeploymentSource(
        { ...connectionFlags, project: value.project, deployment: deploymentId },
        { output: false, backupConflicts: true }
      );
      value.context.source_sync = {
        status: 'synchronized',
        operation: 'deployment_restore',
        deployment_id: deploymentRestore.deployment_id || deploymentId,
        restore: deploymentRestore.restore,
      };
    }
    if (pull && value.ok && value.context?.source_sync?.status === 'existing_workspace_preserved') {
      throw startCommandError('source_unavailable', 'Project linked but deployment source was not restored.', value.context.source_sync);
    }
    if (!value.ok) {
      value.onboarding = createStartOnboarding(executable, cwd, project, false, connection.apiBaseUrl, '', guideOnly);
      throw startCommandError(
        value.status || 'start_incomplete',
        `JoripSpace start stopped: ${value.status || 'incomplete'}`,
        value
      );
    }
    if(!guideOnly){
      const latest=value.context?.latest_deployment;
      const restored=value.context?.source_sync?.operation==='deployment_restore';
      const id=restored?value.context.source_sync.deployment_id:latest?.status==='success'?latest.deployment_id:latest===null?'none':null;
      require('./agent-operations').baseline(cwd,value.project,connection.apiBaseUrl).record(id,restored);
    }
    output(flags, value, (result) => {
      console.log(`Started project: ${result.project}`);
      console.log(`CLI: ${result.executable}`);
      console.log('Session transport: CLI');
      console.log(`Next action: ${result.next_action}`);
      console.log('Read the project instructions now, even if your agent does not automatically load them:');
      for (const file of result.onboarding.read_files) console.log(file);
      console.log('Use --json for the inline guide and executable/argument objects for this session.');
      if (result.template_choice?.status === 'ready') {
        console.log(
          `Templates: ${result.template_choice.templates.length} available plus no-template option`
        );
      }
      if (result.context?.source_sync?.operation === 'deployment_restore') {
        console.log('Latest deployment source restored with conflict backups.');
      }
    });
  };
}

function startCommandError(code, message, details) {
  const error = new Error(message);
  error.code = code;
  error.exitCode = 2;
  error.details = details;
  return error;
}

function quoteCliArgument(value) {
  return `"${String(value).replace(/"/g, '\\"')}"`;
}

module.exports = { createStartProjectCommand };
