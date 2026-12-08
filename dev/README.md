# ECS MCP Server - development

MCP server (Streamable HTTP, stateless) on Node.js + Express for product search via the ECS (happless) API.
API background and project context: [../CLAUDE.md](../CLAUDE.md).

## Requirements

Node.js 22 LTS or newer.

## Run

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

- MCP endpoint: `http://127.0.0.1:3000/mcp`
- Health check: `http://127.0.0.1:3000/health`
- Try the tools: `npm run inspect` (MCP Inspector, transport Streamable HTTP, URL above)

## Tools

| Tool | ECS API endpoint | Description |
|---|---|---|
| `search_products` | `GET /search/{searchterm}`, `GET /product/byIsbns` | Full-text search with paging (`pageSize`, `pageNumber`) and filters (`available`, `newProduct`, `priceMin/Max`). A query that is an ISBN is looked up via `byIsbns`. `includeDetails` adds descriptions via `byIds`. |
| `get_product_details` | `GET /product/byIds?profileName=KNV_Catentry_detail` | Full data and descriptions by `uniqueID` and/or ISBN (up to 50). |

### Differences from the originally documented API usage

Checked against the QA OpenAPI spec (`/q/openapi`) on 2026-12-08:

- The example `.../api/search/search?...&search=potter` actually searches for the word "search": the API ignores the `search` parameter and always returns the same results. The correct path is `/api/search/{searchterm}`.
- `profileName=KNV_Catentry_detail` does not add descriptions to search results. Descriptions (`shortDescription`, `contentDescription`) come from `/api/product/byIds` with that profile.
- `/api/product/byIds` and `/api/product/byIsbns` take repeated parameters (`productIds=a&productIds=b`). A comma-separated list returns HTTP 500.
- When a search result page contains exactly one product (e.g. `pageSize=1`, or an exact ISBN match), `/api/search/{term}` returns an empty `{}`. The server always requests at least 2 items and routes ISBN queries to `byIsbns`.
- `/api/search/suggestions/{term}` returns NOT_FOUND on QA, so it is not exposed.

## Layout

```
src/index.js       Express + MCP transport
src/mcpServer.js   tool definitions
src/ecsClient.js   ECS API HTTP client
src/config.js      settings from the environment
scripts/build.mjs  build into ../prod
```

## Production build

```powershell
npm run build
```

Builds `../prod/server.js` (esbuild, one file with all dependencies) plus `package.json` and `.env.example`. In prod run `npm start` inside the `prod` folder.
