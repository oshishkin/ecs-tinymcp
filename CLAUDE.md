# ECS MCP Server - project context

MCP server (Node.js 22 + Express, MCP Streamable HTTP, stateless) that exposes product search over the ECS "happless" REST API (KNV book catalog). Integration target: an external AI shopping assistant agent.

## Repository layout

- `dev/` - source and development (`npm run dev`, `npm run build`). See `dev/README.md`.
- `prod/` - generated production build (`server.js` bundle). Do not edit by hand; regenerate with `npm run build` in `dev/`.
- All code, comments and docs are in English.

## ECS API environments

| Purpose | URL |
|---|---|
| QA API | `https://happless-api.qa.zeitfracht.digital/api/` |
| QA Swagger UI | `https://happless-api.qa.zeitfracht.digital/q/swagger-ui/` |
| QA OpenAPI spec | `https://happless-api.qa.zeitfracht.digital/q/openapi` |
| PROD API | `https://happless-api-prod.zeitfracht.digital/api/` |

- Swagger UI / OpenAPI exist on QA only. The PROD API is stated to be identical to QA.
- `https://happless-api.prod.zeitfracht.digital` (dot instead of dash) is not reachable; use the dashed host above.
- No authentication is needed for the read endpoints used here.

## Request basics

Required headers:

```
Content-Type: application/json
accept: application/json;version=1.0.0
```

Common query parameters:

| Parameter | Default | Meaning |
|---|---|---|
| `storeId` | `167206` | Store ID (required) |
| `catalogId` | `10002` | Catalog ID (required) |
| `langId` | `-3` | Language ID (German); effectively required |

Test stores: `5475206` (e-books), `5469207` (e-books + VLB).

Keep TLS verification on. The original cURL example used `-k`; do not copy that into code.

## Endpoints used by the server

| Endpoint | Use |
|---|---|
| `GET /api/search/{searchterm}` | Full-text search (Solr). Params: `pageSize`, `pageNumber`, `available`, `newProduct`, `priceRangeMin`, `priceRangeMax`, also `orderBy`, `facet`, `mediaTypes`, `categoryId` (values undocumented). Returns `{count, products[]}` without full descriptions. |
| `GET /api/product/byIds?productIds=..` | Products by `uniqueID`. With `profileName=KNV_Catentry_detail` returns full data: `shortDescription`, `contentDescription` (HTML), `subTitle`, series, binding, language, pages, age group, keywords, reviews. |
| `GET /api/product/byIsbns?productIsbn=..` | Products by ISBN (hyphens allowed). Short data only. |

Other endpoints in the spec: `GET /api/product/byId/{productId}`, `GET /api/product/id/{productId}`, `GET /api/product/availability`, `GET /api/product/inventory/{type}`, `POST /api/search` (search with filter body), cart/wishlist/product-list endpoints.

## Architecture notes

- Search results come from Solr. Full product descriptions are not in the Solr index; they are loaded from the database later. That is why search results carry no descriptions and details must be fetched via `byIds` + `KNV_Catentry_detail`.
- No bulk "descriptions by uniqueID list" endpoint was planned beyond `byIds`; API changes on PROD require a change window.

## Known API quirks (verified on QA, 2026-12-08)

- `GET /api/search/search?search=term` is wrong: it searches for the literal word "search" and ignores the `search` parameter. Use `/api/search/{searchterm}`.
- `profileName=KNV_Catentry_detail` has no effect on the search endpoint; use it with `byIds`.
- Array parameters (`productIds`, `productIsbn`) must be repeated (`productIds=a&productIds=b`). A comma-separated list gives HTTP 500.
- If a search result page contains exactly one product (`pageSize=1`, or a single match such as an exact ISBN), `/api/search/{term}` returns an empty `{}`. The server requests at least 2 items and routes ISBN queries to `byIsbns`.
- `GET /api/search/suggestions/{term}` returns NOT_FOUND on QA.
- Response times are usually under 1 s on QA, but slowdowns of up to ~2 minutes have been reported; the client timeout defaults to 120 s (`ECS_API_TIMEOUT_MS`).

## Related assistant / widget setup (external system)

- Assistant agent test page: `https://kolibri.agent.snackz.ai/widget/`
- Widget script URL (current): `https://widget.kolibri.agent.snackz.ai/snackz-widget.js` (old: `https://kolibri.agent.snackz.ai/widget/snackz-widget.js`)
- Widget config: `window.SnackzConfig` with `apiUrl` (`https://kolibri.agent.snackz.ai/`), `apiKey`, `locale` (`de` or `en`); uses Socket.IO.
- Test storefront: `https://91209.frontend.zeitfracht.digital/`
- Store-specific assistant knowledge (service email, shop info) is maintained as plain text in the agent dashboard field "Wissen für den Assistenten".
- Never commit API keys; the widget `apiKey` must come from configuration and should be rotated if it was ever shared in plain text.
- Open question: list of cookies set by the assistant widget (needed for consent manager configuration).
