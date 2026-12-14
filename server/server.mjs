import { createServer } from 'node:http';
import { createApp } from './app.mjs';

const port = Number(process.env.PORT || 4310);
const host = process.env.HOST || '0.0.0.0';

const app = createApp();

const server = createServer(app.handler);

server.listen(port, host, () => {
  console.log(`Lowe CodeLab server → http://${host}:${port}`);
  console.log(`  data:     ${app.config.dataDir}`);
  console.log(`  static:   ${app.config.staticDir}`);
  console.log(`  executor: ${app.config.executor}`);
  console.log(`  AI:       ${app.config.aiModel} @ ${app.config.aiBaseUrl}`);
});

function shutdown(signal) {
  console.log(`\n${signal} received — shutting down.`);
  server.close(() => {
    app.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
