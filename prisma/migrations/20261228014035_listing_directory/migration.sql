-- CreateTable
CREATE TABLE "Listing" (
    "symbol" TEXT NOT NULL,
    "name" TEXT,
    "exchange" TEXT NOT NULL,
    "type" "StockType" NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',

    CONSTRAINT "Listing_pkey" PRIMARY KEY ("symbol"),
    CONSTRAINT "Listing_symbol_normalized" CHECK ("symbol" ~ '^[A-Z0-9][A-Z0-9./-]*$')
);
