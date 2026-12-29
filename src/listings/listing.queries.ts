import { Prisma } from '../generated/prisma/client.js';

// Rank exact tickers before ticker prefixes and literal name matches.
export function rankedListingSearch(query: string, limit: number): Prisma.Sql {
  const ticker = query.toUpperCase();
  return Prisma.sql`
    SELECT "symbol", "name", "type", "exchange", "currency"
    FROM "Listing"
    WHERE starts_with("symbol", ${ticker})
       OR strpos(lower("name"), lower(${query})) > 0
    ORDER BY CASE
      WHEN "symbol" = ${ticker} THEN 0
      WHEN starts_with("symbol", ${ticker}) THEN 1
      ELSE 2
    END, "symbol"
    LIMIT ${limit}
  `;
}
