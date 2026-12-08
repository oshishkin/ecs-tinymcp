# ecs-tinymcp

A small [Model Context Protocol](https://modelcontextprotocol.io) server that lets AI assistants search a book/media product catalog through the ECS ("happless") REST API.

Built with Node.js 22, Express and the official MCP TypeScript SDK. It uses the Streamable HTTP transport in stateless mode, so every request is independent and the server scales horizontally.

## Tools

| Tool | What it does |
|---|---|
| `search_products` | Full-text search by title, author or keywords, with paging (`pageSize`, `pageNumber`) and filters (`available`, `newProduct`, `priceMin`, `priceMax`). A query that is an ISBN-10/13 is looked up directly. `includeDetails: true` adds descriptions and full product data. |
| `get_product_details` | Full product data (description, blurb, series, binding, language, pages, age group, keywords, rating) for up to 50 `uniqueID`s and/or ISBNs. Unknown identifiers are listed in `notFound`. |

Optional `storeId`, `catalogId` and `langId` arguments override the configured defaults on every tool.

## Quick start

Requires Node.js 22 or newer.

```powershell
cd dev
npm install
Copy-Item .env.example .env   # optional, defaults target the QA API
npm run dev
```

- MCP endpoint: `http://127.0.0.1:3000/mcp`
- Health check: `http://127.0.0.1:3000/health`

### Try it

With the MCP Inspector (choose transport **Streamable HTTP**, URL `http://127.0.0.1:3000/mcp`):

```powershell
cd dev
npm run inspect
```

Or call a tool directly:

```powershell
$body = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_products","arguments":{"query":"harry potter","pageSize":3}}}'
Invoke-RestMethod http://127.0.0.1:3000/mcp -Method Post -ContentType 'application/json' -Headers @{ Accept = 'application/json, text/event-stream' } -Body $body
```

### Use it from Claude Code

```powershell
claude mcp add --transport http ecs-search http://127.0.0.1:3000/mcp
```

## Configuration

Set through environment variables or a `.env` file (see [`dev/.env.example`](dev/.env.example)).

| Variable | Default | Purpose |
|---|---|---|
| `HOST` / `PORT` | `127.0.0.1` / `3000` | Listen address |
| `ALLOWED_HOSTS` | – | Allowed `Host` headers when binding to `0.0.0.0` (DNS rebinding protection) |
| `ECS_ENV` | `qa` | `qa` or `prod` API environment |
| `ECS_API_BASE_URL` | – | Explicit API base URL, overrides `ECS_ENV` |
| `ECS_API_TIMEOUT_MS` | `120000` | Upstream request timeout |
| `ECS_STORE_ID` / `ECS_CATALOG_ID` / `ECS_LANG_ID` | `167206` / `10002` / `-3` | Default store, catalog and language |
| `ECS_DETAIL_PROFILE` | `KNV_Catentry_detail` | Product profile that returns full descriptions |

## Production build

```powershell
cd dev
npm run build
cd ..\prod
npm start
```

`npm run build` bundles the server and all dependencies with esbuild into `prod/server.js`. The `prod` folder needs no `npm install`; copy it to the target host together with a `.env`.

## Repository layout

```
dev/             sources and tooling
  src/index.js       Express app and MCP transport
  src/mcpServer.js   tool definitions
  src/ecsClient.js   ECS API client
  src/config.js      environment configuration
  scripts/build.mjs  production build
prod/            generated production build (bundle is not committed)
CLAUDE.md        project context: API endpoints, parameters and known quirks
```

See [CLAUDE.md](CLAUDE.md) for API details and behavior verified against the live QA API.
