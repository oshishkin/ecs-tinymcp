// Client for the ECS (happless) REST API.
// Endpoints verified against the QA OpenAPI spec (https://happless-api.qa.zeitfracht.digital/q/openapi):
//   GET /api/search/{searchterm}  - full-text search (Solr), no full descriptions
//   GET /api/product/byIds        - products by uniqueID; with profileName=KNV_Catentry_detail returns full data
//   GET /api/product/byIsbns      - products by ISBN (short data)
// API quirk: when a search result page contains exactly one product, /search returns an empty object {}.
import { config } from './config.js';

export class EcsApiError extends Error {
  constructor(message, { status, url, body } = {}) {
    super(message);
    this.name = 'EcsApiError';
    this.status = status;
    this.url = url;
    this.body = body;
  }
}

function storeParams({ storeId, catalogId, langId } = {}) {
  return {
    storeId: storeId ?? config.defaults.storeId,
    catalogId: catalogId ?? config.defaults.catalogId,
    langId: langId ?? config.defaults.langId,
  };
}

async function request(path, params = {}) {
  const url = new URL(config.apiBaseUrl + path);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    // Arrays are sent as repeated parameters: productIds=a&productIds=b (comma-separated gives HTTP 500)
    if (Array.isArray(value)) value.forEach((v) => url.searchParams.append(key, String(v)));
    else url.searchParams.set(key, String(value));
  }

  const started = Date.now();
  let res;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        accept: `application/json;version=${config.apiVersion}`,
      },
      signal: AbortSignal.timeout(config.apiTimeoutMs),
    });
  } catch (err) {
    const reason = err.name === 'TimeoutError' ? `timeout after ${config.apiTimeoutMs} ms` : err.message;
    throw new EcsApiError(`ECS API request failed: ${reason}`, { url: url.toString() });
  }

  const text = await res.text();
  console.log(`[ecs] GET ${url.pathname}${url.search} -> ${res.status} (${Date.now() - started} ms)`);

  if (!res.ok) {
    throw new EcsApiError(`ECS API returned HTTP ${res.status}`, { status: res.status, url: url.toString(), body: text.slice(0, 1000) });
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new EcsApiError('ECS API returned a non-JSON response', { status: res.status, url: url.toString(), body: text.slice(0, 1000) });
  }
}

/** Full-text search: GET /search/{searchterm} */
export function searchProducts({ query, pageSize, pageNumber, available, newProduct, priceMin, priceMax, ...store }) {
  return request(`/search/${encodeURIComponent(query)}`, {
    ...storeParams(store),
    pageSize,
    pageNumber,
    available,
    newProduct,
    priceRangeMin: priceMin,
    priceRangeMax: priceMax,
  });
}

/** Products by ISBN: GET /product/byIsbns?productIsbn=..&productIsbn=.. (short data, no descriptions) */
export function getProductsByIsbns({ isbns, ...store }) {
  return request('/product/byIsbns', { ...storeParams(store), productIsbn: isbns });
}

/** Full product data by uniqueID: GET /product/byIds?productIds=..&profileName=KNV_Catentry_detail */
export function getProductsByIds({ productIds, detailed = true, ...store }) {
  return request('/product/byIds', {
    ...storeParams(store),
    productIds,
    profileName: detailed ? config.detailProfile : undefined,
  });
}
