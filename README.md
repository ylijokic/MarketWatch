# MarketWatch API

MarketWatch is a GraphQL API for tracking stocks, ETFs, prices and personal watchlists. The API exposes a liveness query. Phase 2 adds a market data client that can be exercised independently of GraphQL and PostgreSQL.

## Local development

Use Node.js 22.18+ within Node 22 or 24.11+ within Node 24, npm, and Docker with Compose v2 for the database. Start Docker before running Compose.

```sh
npm ci
cp -n .env.example .env
npm test
npm start
```

The API listens on `127.0.0.1:4000` by default. The test script builds the TypeScript first. After editing source files, run `npm run build` and restart the API. Use `npm run typecheck` to check types without writing build output.

## GraphQL

Send a POST request to the root endpoint from a second terminal.

```sh
curl -sS http://127.0.0.1:4000/ \
  -H 'Content-Type: application/json' \
  -d '{"query":"query Health { health }"}'
```

Expected response

```json
{"data":{"health":true}}
```

A successful response confirms that the server can execute GraphQL. A database outage leaves this result unchanged. This allows a process supervisor to distinguish a failed API process from an unavailable dependency.

### How the request reaches the resolver

1. `curl -d` sends a POST. The JSON content type tells Apollo's HTTP handler how to decode the body. The resulting object has a `query` property whose value is the string `query Health { health }`.
2. Apollo uses GraphQL to parse the string and validate the requested fields against `src/graphql/schema.ts`. `Health` names the operation. The field inside the braces is `health` on the root type `Query`.
3. The executor calls `resolvers.Query.health` from `src/graphql/resolvers.ts`. It returns `true`, which satisfies the schema's non-null Boolean type.
4. GraphQL puts the value under `data.health`. Apollo sends that result as JSON. Try changing the operation to `query Health { alive: health }` to see the same resolver return its value under `data.alive`.

## Market data search and quotes

The shared contract and errors live in `src/market-data/`. Each provider gets its own directory so its client, HTTP handling and response mapping stay together.

- `market-data.client.ts` defines the client interface, search results and end-of-day quotes.
- `market-data.error.ts` defines the shared error class and codes.
- `alpha-vantage/alpha-vantage.client.ts` validates inputs and requests a [symbol search](https://www.alphavantage.co/documentation/#symbolsearch) or a [quote](https://www.alphavantage.co/documentation/#latestprice).
- `alpha-vantage/alpha-vantage.http.ts` builds the URL, checks HTTP status and reads the response body.
- `alpha-vantage/alpha-vantage.response.ts` validates the JSON and checks for provider errors and quota notices.
- `alpha-vantage/alpha-vantage.search.ts` maps eligible matches in provider order.
- `alpha-vantage/alpha-vantage.quote.ts` validates and maps one trading day's prices and volume.

Search maps `Equity` to `STOCK` and `ETF` to `ETF`. The US filter uses the provider's region field. Confirming a specific exchange will require additional listing data.

The client preserves a valid symbol when Alpha Vantage sends the string `"null"` for its name. The returned name is then `null`. A successful search with no eligible matches returns an empty array. The client reports provider failures, quota limits, timeouts and invalid responses as errors. The five-second timeout covers the request and body read. There are no automatic retries.

The default `GLOBAL_QUOTE` endpoint updates at the end of each trading day. Both `price` and `close` use the provider's `05. price` for the returned `tradingDate`. The `08. previous close` field belongs to the prior session. Prices and volume are strings to preserve precision. An empty `Global Quote` object returns `null`. Missing or malformed data raises `INVALID_RESPONSE`.

Run `npm test` to exercise the client with simulated responses. For an optional live check, add `ALPHA_VANTAGE_API_KEY` to your local `.env` using a [free API key](https://www.alphavantage.co/support/#api-key). Each search or quote uses one request from the standard free quota of 25 per day. Run either example after building.

```sh
npm run build
node --env-file=.env --input-type=module <<'JS'
import { AlphaVantageClient } from './dist/market-data/alpha-vantage/alpha-vantage.client.js';
const client = new AlphaVantageClient(process.env.ALPHA_VANTAGE_API_KEY);
console.table(await client.searchStocks('SPY'));
JS
```

```sh
node --env-file=.env --input-type=module <<'JS'
import { AlphaVantageClient } from './dist/market-data/alpha-vantage/alpha-vantage.client.js';
const client = new AlphaVantageClient(process.env.ALPHA_VANTAGE_API_KEY);
console.log(await client.getQuote('SPY'));
JS
```

## PostgreSQL and Prisma

The health query and default Jest run work independently of PostgreSQL. To prepare a local database, run these commands from the project root.

```sh
docker compose config --quiet
docker compose up -d --wait
npx prisma validate
npx prisma migrate deploy
```

Compose maps host port 5433 to PostgreSQL port 5432 inside the container. The `postgres_data` volume persists across `docker compose down`. The database image sets the initial password when it creates the data directory. If you change the example password before first startup, update both `POSTGRES_PASSWORD` and the password in `DATABASE_URL` in your ignored `.env` file. URL-encode special characters in the URL.

Prisma reads `prisma.config.ts` to locate the schema and connection URL. Validation checks the schema locally. Deployment applies pending SQL migrations to the configured database. The build and type check regenerate the typed client from the schema.

### Database schema

- `Stock` stores a US stock or ETF with a unique uppercase ticker, nullable name, type and currency. See the [ticker identity decision](docs/adr/0001-us-stock-identity.md).
- `PriceHistory` stores daily OHLCV for one stock. The trading day uses PostgreSQL `DATE`. Prices use `NUMERIC(20,8)` and volume uses `BIGINT`. The close is the stored end-of-day price.
- The primary key on `(stockId, tradingDate)` prevents duplicate daily prices and supports a backward index scan for the latest price. The migration also checks ticker format, price ranges and nonnegative volume. A stock with price history cannot be deleted.

The stock repository saves a selected search match with an upsert and looks it up by ticker. A missing provider name preserves the known name. Price writes and watchlists are future work.

### Repository integration tests

Use a separate, empty PostgreSQL database for integration tests. With the default Compose credentials, create the test database once and then run the migration and tests.

```sh
docker compose exec postgres createdb -U marketwatch marketwatch_test
export TEST_DATABASE_URL='postgresql://marketwatch:local_dev_only@127.0.0.1:5433/marketwatch_test?schema=public'
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
npm test
```

The repository suite runs when `TEST_DATABASE_URL` is set. It generates a unique test ticker and removes that row afterward. Unset the variable to run only the tests that need no database.

## Architecture and testing

The local deployment runs Node on the host and PostgreSQL in Compose. AWS deployment is deferred to Phase 7.

MarketWatch uses a modular monolith. One Node process keeps local debugging simple and lets related database changes share a transaction. Modules share a release cycle and a process failure can affect every feature. We’ll revisit that tradeoff when scheduled price updates need independent scaling or failure isolation.

GraphQL owns the public contract. As features grow, services will coordinate business rules, repositories will own Prisma queries, and a market data adapter will translate provider responses into application types. The health resolver returns a constant, so it has no business logic to delegate.

Use `docs/adr/` for decisions where the alternatives and tradeoffs matter to future changes.

- `src/index.ts` validates the port and starts Apollo's standalone HTTP listener.
- `src/graphql/` contains the schema, resolvers and server factory.
- `tests/health.test.js` checks the resolver directly and executes valid and invalid GraphQL operations in memory. The HTTP example above tests the listener separately.

The stack uses strict TypeScript, Node ES modules, Apollo Server 6, GraphQL 17, PostgreSQL 16, Prisma 7 and Jest 30. Jest runs the compiled modules using Node's experimental VM modules flag. The npm overrides select patched transitive dependencies for the Prisma CLI and Jest. Revisit them when upstream releases incorporate those fixes.
