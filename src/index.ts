import { startStandaloneServer } from '@apollo/server/standalone';
import { createServer } from './graphql/server.js';

const port = Number(process.env.PORT ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

const { url } = await startStandaloneServer(createServer(), {
  listen: { host: '127.0.0.1', port },
});
console.log(`MarketWatch API listening at ${url}`);
