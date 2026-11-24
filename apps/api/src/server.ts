import { buildApp } from './app.js';
import { loadConfig, loadDotEnv } from './config/env.js';
import { createDb } from './infra/db/client.js';

loadDotEnv();
const config = loadConfig();
const handle = createDb(config.databaseUrl, { max: config.dbPoolMax });
const { server } = buildApp({ config, db: handle.db });
server.addHook('onClose', () => handle.close());

const shutdown = (): void => {
  server.close().then(
    () => process.exit(0),
    () => process.exit(1),
  );
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

server.listen({ port: config.port, host: '0.0.0.0' }).catch((err: unknown) => {
  server.log.error(err);
  process.exit(1);
});
