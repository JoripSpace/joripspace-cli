function deploymentSummary(item) {
  if (!item) return null;
  const { deployment_id, version, status, created_at, error_code } = item;
  return { deployment_id, version, status, created_at, error_code };
}

async function readStatus(project, get) {
  const id = project.project_slug || project.project_id;
  const base = `/v1/projects/${encodeURIComponent(id)}`;
  const errors = {};
  async function section(name, path, summarize) {
    try {
      return summarize(await get(base + path));
    } catch (error) {
      errors[name] = error.code || 'request_failed';
      return null;
    }
  }

  // Bound the number of simultaneous requests even for large accounts.
  const [deployments, errorsRecent, usage] = await Promise.all([
    section('deployments', '/deployments?limit=20', ({ deployments }) => ({
      inspected: deployments.length,
      latest: deploymentSummary(deployments[0]),
      success: deploymentSummary(deployments.find((item) => item.status === 'success')),
      failed: deploymentSummary(deployments.find((item) => item.status === 'failed')),
    })),
    section('recent_errors', '/runtime-events?event_type=error&limit=5', ({ events }) =>
      events.map(({ id, created_at, status, method }) => ({ id, created_at, status, method }))
    ),
    section('usage', '/usage/summary', ({ range, totals }) => ({
      range,
      requests_total: totals.requests_total,
      errors_total: totals.errors_total,
      d1_storage_bytes: totals.d1_storage_bytes,
      r2_storage_bytes: totals.r2_storage_bytes,
      deployment_source_storage_bytes: totals.deployment_source_storage_bytes,
    })),
  ]);
  const [domains, crons, mail] = await Promise.all([
    section('domains', '/domains', ({ domains, next_cursor }) => ({
      items: domains.map(({ hostname, status, ssl_status }) => ({ hostname, status, ssl_status })),
      next_cursor: next_cursor || null,
    })),
    section('crons', '/crons', ({ crons }) =>
      crons.map(({ cron_id, status, last_status, last_run_at, next_run_at }) =>
        ({ cron_id, status, last_status, last_run_at, next_run_at }))
    ),
    section('mail', '/mail/status', ({ mail }) => ({ configured: mail.configured, status: mail.status })),
  ]);
  return {
    project_id: id,
    status: project.status,
    last_deployed_at: project.last_deployed_at,
    deployments,
    recent_errors: errorsRecent,
    usage,
    domains,
    crons,
    mail,
    partial: Object.keys(errors).length > 0,
    errors,
  };
}

async function projectStatus(project, get) {
  if (project) {
    const details = await get(`/v1/projects/${encodeURIComponent(project)}`);
    return readStatus(details, get);
  }
  const { projects } = await get('/v1/me/projects');
  const results = [];
  for (const item of projects) {
    results.push(await readStatus(item, get));
  }
  return { projects: results, partial: results.some((item) => item.partial) };
}

module.exports = { projectStatus };
