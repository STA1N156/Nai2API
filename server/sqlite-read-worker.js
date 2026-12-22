import { parentPort, workerData } from 'node:worker_threads';
import Database from 'better-sqlite3';

const sqlite = new Database(workerData.dbPath, { readonly: true, fileMustExist: true });
sqlite.pragma('query_only = ON');
sqlite.pragma('busy_timeout = 3000');

parentPort.on('message', ({ id, type, payload = {} }) => {
  try {
    const result = type === 'adminStats'
      ? readAdminStats(payload)
      : type === 'imagePage'
        ? readImagePage(payload)
        : type === 'userPage'
          ? readUserPage(payload)
          : (() => { throw new Error(`Unknown read task: ${type}`); })();
    parentPort.postMessage({ id, result });
  } catch (error) {
    parentPort.postMessage({ id, error: error?.message || String(error) });
  }
});

function readAdminStats({ now = Date.now(), days = 7 } = {}) {
  const oneMinuteAgo = new Date(now - 60_000).toISOString();
  const oneHourAgo = new Date(now - 60 * 60_000).toISOString();
  const requestRow = sqlite.prepare(`
    SELECT COUNT(*) AS total
    FROM jobs INDEXED BY idx_jobs_created_stats
    WHERE created_at >= ?
  `).get(oneMinuteAgo);
  // Generation prices start at 1; zero/fractional-cost completions are cached deliveries.
  const generationRow = sqlite.prepare(`
    SELECT COUNT(*) AS total
    FROM jobs INDEXED BY idx_jobs_updated_stats
    WHERE updated_at >= @since AND updated_at <= @now
      AND status = 'done' AND cost >= 1
  `).get({ since: oneMinuteAgo, now: new Date(now).toISOString() });
  const accountRows = sqlite.prepare(`
    SELECT status, account_id AS accountId, stats_excluded AS statsExcluded, COUNT(*) AS count
    FROM jobs INDEXED BY idx_jobs_created_stats
    WHERE created_at >= @since
      AND status IN ('done', 'failed')
    GROUP BY status, account_id, stats_excluded
  `).all({ since: oneHourAgo });
  const speedRows = sqlite.prepare(`
    SELECT
      CASE
        WHEN model LIKE 'nai-diffusion-5%' THEN 'v5'
        WHEN model LIKE 'nai-diffusion-4-5%' THEN 'v45'
        ELSE ''
      END AS modelVersion,
      COUNT(*) AS count,
      SUM(MAX(0, (julianday(updated_at) - julianday(created_at)) * 86400.0)) AS durationSeconds
    FROM jobs INDEXED BY idx_jobs_updated_stats
    WHERE updated_at >= @since
      AND status = 'done'
      AND created_at IS NOT NULL
      AND model LIKE 'nai-diffusion-%'
    GROUP BY modelVersion
  `).all({ since: oneHourAgo });
  const jobStats = { done: 0, failed: 0 };
  const accountStats = {};
  const speed = {
    v45: { seconds: null, count: 0 },
    v5: { seconds: null, count: 0 }
  };
  const speedTotals = { v45: 0, v5: 0 };

  for (const row of accountRows) {
    const count = Number(row.count || 0);
    if (!row.statsExcluded && (row.status === 'done' || row.status === 'failed')) {
      jobStats[row.status] += count;
      if (row.accountId) {
        accountStats[row.accountId] ||= { done: 0, failed: 0 };
        accountStats[row.accountId][row.status] += count;
      }
    }
  }
  for (const row of speedRows) {
    if (!speed[row.modelVersion]) continue;
    speed[row.modelVersion].count = Number(row.count || 0);
    speedTotals[row.modelVersion] = Number(row.durationSeconds || 0);
  }

  for (const version of Object.keys(speed)) {
    const count = speed[version].count;
    speed[version].seconds = count ? Math.max(0, speedTotals[version] / count) : null;
  }
  for (const accountId of Object.keys(accountStats)) accountStats[accountId] = finalizeStats(accountStats[accountId]);

  const previousUsage = usageCache?.result;
  const usageHourlyDays = readUsageDays(now, days);
  return {
    requestStats1m: { total: Number(requestRow?.total || 0) },
    generationStats1m: { total: Number(generationRow?.total || 0) },
    jobStats1h: finalizeStats(jobStats),
    generationSpeed1h: speed,
    accountStats1h: accountStats,
    usageHourlyDays,
    statsRowsRead: accountRows.length + speedRows.length + (usageHourlyDays === previousUsage ? 0 : days * 24) + 2
  };
}

function readImagePage({ limit = 60, offset = 0, q = '', tier = '', model = '' } = {}) {
  const filters = [];
  const params = { limit, offset };
  if (tier) {
    filters.push('resolution_tier = @tier');
    params.tier = tier;
  }
  if (model) {
    filters.push('model = @model');
    params.model = model;
  }
  if (q) {
    filters.push('search_text LIKE @q');
    params.q = `%${q}%`;
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const total = Number(sqlite.prepare('SELECT COUNT(*) AS count FROM images').get()?.count || 0);
  const matched = filters.length
    ? Number(sqlite.prepare(`SELECT COUNT(*) AS count FROM images ${where}`).get(params)?.count || 0)
    : total;
  const rows = sqlite.prepare(`
    SELECT data FROM images
    ${where}
    ORDER BY order_value DESC
    LIMIT @limit OFFSET @offset
  `).all(params);
  return { images: parseRows(rows), total, matched, offset, limit };
}

function readUserPage({ limit = 300, offset = 0, q = '' } = {}) {
  const params = { limit, offset };
  const where = q ? 'WHERE search_text LIKE @q' : '';
  if (q) params.q = `%${q}%`;
  const total = Number(sqlite.prepare('SELECT COUNT(*) AS count FROM users').get()?.count || 0);
  const matched = q
    ? Number(sqlite.prepare(`SELECT COUNT(*) AS count FROM users ${where}`).get(params)?.count || 0)
    : total;
  const rows = sqlite.prepare(`
    SELECT data FROM users
    ${where}
    ORDER BY order_value DESC
    LIMIT @limit OFFSET @offset
  `).all(params);
  return { users: parseRows(rows), total, matched, offset, limit };
}

function parseRows(rows) {
  const values = [];
  for (const row of rows) {
    try {
      values.push(JSON.parse(row.data));
    } catch {
      // Skip corrupt rows without failing the whole admin page.
    }
  }
  return values;
}

// Seek each Beijing hour in the covering index instead of formatting and sorting every job.
const hourlyTotals = sqlite.prepare(`
  SELECT COUNT(*) FILTER (WHERE status = 'done' AND cost >= 1) AS done,
         COUNT(*) FILTER (WHERE status = 'failed') AS failed,
         COALESCE(SUM(cost) FILTER (WHERE status = 'done'), 0) AS credits
  FROM jobs INDEXED BY idx_jobs_updated_stats
  WHERE updated_at >= ? AND updated_at < ?
`);

// This worker is read-only. A commit from any writer changes data_version.
let usageCache;
const readUsageDays = sqlite.transaction((now, days) => {
  const hourMs = 3600_000;
  const dayMs = 24 * hourMs;
  const midnight = Math.floor((now + 8 * hourMs) / dayMs) * dayMs;
  const version = sqlite.pragma('data_version', { simple: true });
  if (usageCache?.version === version && usageCache.midnight === midnight && usageCache.days === days) {
    return usageCache.result;
  }
  const result = Array.from({ length: days }, (_, index) => {
    const start = midnight + (index - days + 1) * dayMs;
    const date = new Date(start).toISOString().slice(0, 10);
    const day = { date, label: date.slice(5), done: 0, failed: 0, credits: 0 };
    const utcStart = start - 8 * hourMs;
    let from = new Date(utcStart).toISOString();
    day.hours = Array.from({ length: 24 }, (_, hour) => {
      const to = new Date(utcStart + (hour + 1) * hourMs).toISOString();
      const row = hourlyTotals.get(from, to);
      from = to;
      const credits = Math.max(0, row.credits);
      day.done += row.done;
      day.failed += row.failed;
      day.credits += credits;
      return { hour, label: `${String(hour).padStart(2, '0')}:00`, ...finalizeStats(row), credits };
    });
    return Object.assign(day, finalizeStats(day));
  });
  usageCache = { version, midnight, days, result };
  return result;
});

function finalizeStats(value) {
  const done = Number(value.done || 0);
  const failed = Number(value.failed || 0);
  const total = done + failed;
  return { done, failed, total, successRate: total ? done / total : 0 };
}
