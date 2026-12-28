-- CreateEnum
CREATE TYPE "StockType" AS ENUM ('STOCK', 'ETF');

-- CreateTable
CREATE TABLE "Stock" (
    "id" SERIAL NOT NULL,
    "symbol" TEXT NOT NULL,
    "name" TEXT,
    "type" "StockType" NOT NULL,
    "currency" TEXT NOT NULL,

    CONSTRAINT "Stock_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Stock_symbol_normalized" CHECK ("symbol" ~ '^[A-Z0-9][A-Z0-9./-]*$')
);

-- CreateTable
CREATE TABLE "PriceHistory" (
    "stockId" INTEGER NOT NULL,
    "tradingDate" DATE NOT NULL,
    "open" DECIMAL(20,8) NOT NULL,
    "high" DECIMAL(20,8) NOT NULL,
    "low" DECIMAL(20,8) NOT NULL,
    "close" DECIMAL(20,8) NOT NULL,
    "volume" BIGINT NOT NULL,

    CONSTRAINT "PriceHistory_pkey" PRIMARY KEY ("stockId","tradingDate"),
    CONSTRAINT "PriceHistory_volume_nonnegative" CHECK ("volume" >= 0),
    CONSTRAINT "PriceHistory_valid_prices" CHECK (
        "low" >= 0 AND "low" <= "open" AND "open" <= "high"
        AND "low" <= "close" AND "close" <= "high"
        AND "high" <> 'NaN'::numeric
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "Stock_symbol_key" ON "Stock"("symbol");

-- AddForeignKey
ALTER TABLE "PriceHistory" ADD CONSTRAINT "PriceHistory_stockId_fkey" FOREIGN KEY ("stockId") REFERENCES "Stock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
