-- CR-0064: přijaté doklady v cizí měně
ALTER TABLE "ReceivedDocument" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'CZK';
ALTER TABLE "ReceivedDocument" ADD COLUMN "exchangeRate" DECIMAL;
ALTER TABLE "ReceivedDocument" ADD COLUMN "exchangeRateDate" DATETIME;
ALTER TABLE "ReceivedDocument" ADD COLUMN "totalPayableForeign" DECIMAL;
ALTER TABLE "ReceivedDocumentLine" ADD COLUMN "baseForeign" DECIMAL;
ALTER TABLE "ReceivedDocumentLine" ADD COLUMN "vatForeign" DECIMAL;
