// Configuration from environment variables (see .env.example).
// A .env file is loaded via `node --env-file-if-exists=.env`.

function num(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (Number.isNaN(n)) throw new Error(`${name} must be a number, got: ${raw}`);
  return n;
}

const ENVIRONMENTS = {
  qa: 'https://happless-api.qa.zeitfracht.digital/api',
  prod: 'https://happless-api-prod.zeitfracht.digital/api',
};

const ecsEnv = (process.env.ECS_ENV || 'qa').toLowerCase();

export const config = {
  host: process.env.HOST || '127.0.0.1',
  port: num('PORT', 3000),
  allowedHosts: process.env.ALLOWED_HOSTS
    ? process.env.ALLOWED_HOSTS.split(',').map((h) => h.trim()).filter(Boolean)
    : undefined,

  ecsEnv,
  apiBaseUrl: (process.env.ECS_API_BASE_URL || ENVIRONMENTS[ecsEnv] || ENVIRONMENTS.qa).replace(/\/+$/, ''),
  apiVersion: process.env.ECS_API_VERSION || '1.0.0',
  // The ECS API can be slow (up to 2 minutes, reported 2026-09-13)
  apiTimeoutMs: num('ECS_API_TIMEOUT_MS', 120_000),

  defaults: {
    storeId: num('ECS_STORE_ID', 167206),
    catalogId: num('ECS_CATALOG_ID', 10002),
    langId: num('ECS_LANG_ID', -3),
  },

  // Product profile that returns full descriptions
  detailProfile: process.env.ECS_DETAIL_PROFILE || 'KNV_Catentry_detail',
};
