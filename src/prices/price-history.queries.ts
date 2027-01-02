import { Prisma } from '../generated/prisma/client.js';
import type { DailyBar } from '../market-data/market-data.client.js';

// Insert new sessions and update only rows whose OHLCV values have changed.
export function upsertDailyBars(stockId: number, bars: readonly DailyBar[]): Prisma.Sql {
  const rows = bars.map(bar => Prisma.sql`(
    ${stockId}, ${bar.tradingDate}::date,
    ${bar.open}::numeric, ${bar.high}::numeric, ${bar.low}::numeric, ${bar.close}::numeric,
    ${bar.volume}::bigint
  )`);

  return Prisma.sql`
    INSERT INTO "PriceHistory" AS history
      ("stockId", "tradingDate", "open", "high", "low", "close", "volume")
    VALUES ${Prisma.join(rows)}
    ON CONFLICT ("stockId", "tradingDate") DO UPDATE SET
      "open" = EXCLUDED."open",
      "high" = EXCLUDED."high",
      "low" = EXCLUDED."low",
      "close" = EXCLUDED."close",
      "volume" = EXCLUDED."volume"
    WHERE (history."open", history."high", history."low", history."close", history."volume")
      IS DISTINCT FROM
      (EXCLUDED."open", EXCLUDED."high", EXCLUDED."low", EXCLUDED."close", EXCLUDED."volume")
  `;
}
