'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

const HISTORY_LIMIT = 2016;
const INCIDENT_LIMIT = 100;
const EXPECTED_COMPONENTS = ['homepage', 'businessApi', 'staticAssets'];
const INCIDENT_TITLES = Object.freeze({
  businessApi: '业务服务暂未就绪',
  website: '网站页面或静态资源异常',
});

function validateTarget(value) {
  let parsed;
  try { parsed = new URL(String(value || '')); } catch (_) { throw new Error('STATUS_TARGET_URL must be a valid HTTPS origin'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash
      || !['', '/'].includes(parsed.pathname) || !parsed.hostname || parsed.hostname.length > 253
      || parsed.hostname === 'localhost' || parsed.hostname.endsWith('.localhost') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(parsed.hostname)) {
    throw new Error('STATUS_TARGET_URL must be a public HTTPS origin without credentials or a path');
  }
  return parsed.origin;
}

function safeComponent(value) {
  if (!value || typeof value !== 'object' || typeof value.ok !== 'boolean') return null;
  const statusCode = value.statusCode === null ? null : Number(value.statusCode);
  const latencyMs = Number(value.latencyMs);
  if (statusCode !== null && (!Number.isInteger(statusCode) || statusCode < 100 || statusCode > 599)) return null;
  if (!Number.isSafeInteger(latencyMs) || latencyMs < 0 || latencyMs > 120000) return null;
  return { ok: value.ok, statusCode, latencyMs };
}

function safeCheck(value) {
  if (!value || typeof value !== 'object' || typeof value.at !== 'string' || Number.isNaN(Date.parse(value.at))
      || typeof value.ok !== 'boolean' || !value.components || typeof value.components !== 'object') return null;
  const components = {};
  for (const name of EXPECTED_COMPONENTS) {
    components[name] = safeComponent(value.components[name]);
    if (!components[name]) return null;
  }
  return { at: new Date(value.at).toISOString(), ok: value.ok, components };
}

function safePrevious(value) {
  const empty = { version: 1, updatedAt: null, status: 'unknown', consecutiveFailures: 0, consecutiveSuccesses: 0,
    activeIncidentId: null, current: null, checks: [], incidents: [] };
  if (!value || typeof value !== 'object' || value.version !== 1 || !Array.isArray(value.checks) || !Array.isArray(value.incidents)) return empty;
  const checks = value.checks.map(safeCheck).filter(Boolean).slice(-HISTORY_LIMIT);
  const incidents = value.incidents.slice(0, INCIDENT_LIMIT).filter((item) => item && typeof item === 'object'
    && typeof item.id === 'string' && /^[a-f0-9]{24}$/.test(item.id)
    && typeof item.startedAt === 'string' && !Number.isNaN(Date.parse(item.startedAt))
    && (item.resolvedAt === null || typeof item.resolvedAt === 'string' && !Number.isNaN(Date.parse(item.resolvedAt)))
    && Object.values(INCIDENT_TITLES).includes(item.title))
    .map((item) => ({ id: item.id, title: item.title, startedAt: new Date(item.startedAt).toISOString(),
      resolvedAt: item.resolvedAt ? new Date(item.resolvedAt).toISOString() : null }));
  const current = safeCheck(value.current);
  const activeIncidentId = typeof value.activeIncidentId === 'string' && incidents.some((item) => item.id === value.activeIncidentId && item.resolvedAt === null)
    ? value.activeIncidentId : null;
  return {
    version: 1,
    updatedAt: typeof value.updatedAt === 'string' && !Number.isNaN(Date.parse(value.updatedAt)) ? new Date(value.updatedAt).toISOString() : null,
    status: ['unknown', 'operational', 'degraded', 'outage'].includes(value.status) ? value.status : 'unknown',
    consecutiveFailures: Number.isSafeInteger(value.consecutiveFailures) ? Math.max(0, Math.min(100000, value.consecutiveFailures)) : 0,
    consecutiveSuccesses: Number.isSafeInteger(value.consecutiveSuccesses) ? Math.max(0, Math.min(100000, value.consecutiveSuccesses)) : 0,
    activeIncidentId, current, checks, incidents,
  };
}

function buildSnapshot(previousValue, checkValue, time = new Date()) {
  const previous = safePrevious(previousValue);
  const check = safeCheck(checkValue);
  if (!check) throw new Error('Invalid probe result');
  const now = new Date(time).toISOString();
  const failures = check.ok ? 0 : previous.consecutiveFailures + 1;
  const successes = check.ok ? previous.consecutiveSuccesses + 1 : 0;
  const incidents = previous.incidents.map((item) => ({ ...item }));
  let activeIncidentId = previous.activeIncidentId;
  const active = incidents.find((item) => item.id === activeIncidentId && item.resolvedAt === null);

  if (!activeIncidentId && failures >= 2) {
    const title = !check.components.businessApi.ok ? INCIDENT_TITLES.businessApi : INCIDENT_TITLES.website;
    const incident = { id: require('node:crypto').randomBytes(12).toString('hex'), title, startedAt: check.at, resolvedAt: null };
    incidents.unshift(incident); activeIncidentId = incident.id;
  } else if (active && successes >= 2) {
    active.resolvedAt = check.at;
    activeIncidentId = null;
  }

  const status = activeIncidentId ? 'outage' : check.ok ? 'operational' : failures >= 2 ? 'outage' : 'degraded';
  return {
    version: 1,
    updatedAt: now,
    status,
    consecutiveFailures: failures,
    consecutiveSuccesses: successes,
    activeIncidentId,
    current: check,
    checks: previous.checks.concat(check).slice(-HISTORY_LIMIT),
    incidents: incidents.slice(0, INCIDENT_LIMIT),
  };
}

async function checkEndpoint(origin, pathname, kind, fetchImpl = global.fetch) {
  const started = Date.now();
  let statusCode = null, ok = false;
  try {
    const response = await fetchImpl(new URL(pathname, origin), {
      method: 'GET', redirect: 'manual', cache: 'no-store',
      headers: { Accept: kind === 'html' ? 'text/html' : 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    statusCode = response.status;
    if (response.status === 200) {
      if (kind === 'ready') {
        const payload = await response.json();
        ok = payload && payload.code === 0 && payload.data && payload.data.ready === true;
      } else if (kind === 'manifest') {
        const payload = await response.json();
        ok = payload && Array.isArray(payload.scripts) && Array.isArray(payload.styles);
      } else {
        ok = true;
        if (response.body && typeof response.body.cancel === 'function') await response.body.cancel().catch(() => {});
      }
    } else if (response.body && typeof response.body.cancel === 'function') {
      await response.body.cancel().catch(() => {});
    }
  } catch (_) {
    ok = false;
  }
  return { ok, statusCode, latencyMs: Math.min(120000, Math.max(0, Date.now() - started)) };
}

async function probe(origin, fetchImpl = global.fetch, time = new Date()) {
  const components = await Promise.all([
    checkEndpoint(origin, '/', 'html', fetchImpl),
    checkEndpoint(origin, '/api/ready', 'ready', fetchImpl),
    checkEndpoint(origin, '/asset-manifest.json', 'manifest', fetchImpl),
  ]);
  const result = { at: new Date(time).toISOString(), ok: components.every((item) => item.ok), components: {
    homepage: components[0], businessApi: components[1], staticAssets: components[2],
  } };
  return result;
}

async function fetchPrevious(url, fetchImpl = global.fetch) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'xiaofeixiang007.github.io' || parsed.username || parsed.password) return safePrevious(null);
    const response = await fetchImpl(parsed, { method: 'GET', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(8000) });
    if (response.status !== 200) return safePrevious(null);
    return safePrevious(await response.json());
  } catch (_) { return safePrevious(null); }
}

async function main(env = process.env) {
  const origin = validateTarget(env.STATUS_TARGET_URL || 'https://wkcc.cc.cd');
  const historyUrl = env.STATUS_HISTORY_URL || 'https://xiaofeixiang007.github.io/course-query-status/status.json';
  const previous = await fetchPrevious(historyUrl);
  const checkedAt = new Date();
  const check = await probe(origin, global.fetch, checkedAt);
  const snapshot = buildSnapshot(previous, check, checkedAt);
  const output = path.resolve(__dirname, '../status-page/status.json');
  await fs.writeFile(output, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'w' });
  console.log('[status-probe] checked=' + check.at + ' status=' + snapshot.status + ' components=' + EXPECTED_COMPONENTS.map((key) => key + ':' + (check.components[key].ok ? 'up' : 'down')).join(','));
  return snapshot;
}

if (require.main === module) main().catch((error) => { console.error('[status-probe] ' + error.message); process.exitCode = 1; });
module.exports = { validateTarget, safeCheck, safePrevious, buildSnapshot, checkEndpoint, probe, fetchPrevious, main, HISTORY_LIMIT };
