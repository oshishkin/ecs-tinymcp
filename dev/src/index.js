// Entry point: Express + MCP Streamable HTTP transport (stateless)
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { config } from './config.js';
import { createMcpServer } from './mcpServer.js';

const app = createMcpExpressApp({ host: config.host, allowedHosts: config.allowedHosts });

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', ecsEnv: config.ecsEnv, apiBaseUrl: config.apiBaseUrl });
});

// Stateless mode: a new server and transport per request
app.post('/mcp', async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('[mcp] request handling failed:', err);
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
    }
  }
});

// GET/DELETE are not supported in stateless mode
const methodNotAllowed = (_req, res) =>
  res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
app.get('/mcp', methodNotAllowed);
app.delete('/mcp', methodNotAllowed);

app.listen(config.port, config.host, () => {
  console.log(`ECS MCP Server: http://${config.host}:${config.port}/mcp  (ECS API: ${config.apiBaseUrl})`);
});
