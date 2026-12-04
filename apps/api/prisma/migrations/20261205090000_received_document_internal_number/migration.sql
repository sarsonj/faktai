-- CR-0065: interní evidenční číslo přijatých dokladů (PD + rok zaevidování + pořadí).
ALTER TABLE "ReceivedDocument" ADD COLUMN "internalNumber" TEXT NOT NULL DEFAULT '';

-- Doplnění čísel existujícím dokladům podle pořadí zaevidování v rámci subjektu a roku.
WITH numbered AS (
  SELECT
    "id",
    CAST(CASE typeof("createdAt") WHEN 'integer' THEN strftime('%Y', "createdAt" / 1000, 'unixepoch') ELSE strftime('%Y', "createdAt") END AS INTEGER) AS "year",
    ROW_NUMBER() OVER (
      PARTITION BY "subjectId",
        CASE typeof("createdAt") WHEN 'integer' THEN strftime('%Y', "createdAt" / 1000, 'unixepoch') ELSE strftime('%Y', "createdAt") END
      ORDER BY "createdAt", "id"
    ) AS "seq"
  FROM "ReceivedDocument"
)
UPDATE "ReceivedDocument"
SET "internalNumber" = (
  SELECT 'PD' || numbered."year" || printf('%04d', numbered."seq")
  FROM numbered
  WHERE numbered."id" = "ReceivedDocument"."id"
);


-- Odstranění pomocného výchozího '' (SQLite neumí ALTER COLUMN) a unikátní index.
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ReceivedDocument" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectId" TEXT NOT NULL,
    "internalNumber" TEXT NOT NULL,
    "documentNumber" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "supplierIco" TEXT,
    "supplierVatId" TEXT,
    "supplierStreet" TEXT,
    "supplierCity" TEXT,
    "supplierPostalCode" TEXT,
    "supplierCountryCode" TEXT NOT NULL DEFAULT 'CZ',
    "description" TEXT,
    "issueDate" DATETIME,
    "taxableSupplyDate" DATETIME NOT NULL,
    "deductionDate" DATETIME NOT NULL,
    "dueDate" DATETIME,
    "paidAt" DATETIME,
    "vatRegime" TEXT NOT NULL,
    "reverseChargeCode" TEXT,
    "totalWithoutVat" DECIMAL NOT NULL,
    "totalVat" DECIMAL NOT NULL,
    "totalPayable" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CZK',
    "exchangeRate" DECIMAL,
    "exchangeRateDate" DATETIME,
    "totalPayableForeign" DECIMAL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ReceivedDocument_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ReceivedDocument" ("createdAt", "currency", "deductionDate", "description", "documentNumber", "dueDate", "exchangeRate", "exchangeRateDate", "id", "internalNumber", "issueDate", "note", "paidAt", "reverseChargeCode", "subjectId", "supplierCity", "supplierCountryCode", "supplierIco", "supplierName", "supplierPostalCode", "supplierStreet", "supplierVatId", "taxableSupplyDate", "totalPayable", "totalPayableForeign", "totalVat", "totalWithoutVat", "updatedAt", "vatRegime") SELECT "createdAt", "currency", "deductionDate", "description", "documentNumber", "dueDate", "exchangeRate", "exchangeRateDate", "id", "internalNumber", "issueDate", "note", "paidAt", "reverseChargeCode", "subjectId", "supplierCity", "supplierCountryCode", "supplierIco", "supplierName", "supplierPostalCode", "supplierStreet", "supplierVatId", "taxableSupplyDate", "totalPayable", "totalPayableForeign", "totalVat", "totalWithoutVat", "updatedAt", "vatRegime" FROM "ReceivedDocument";
DROP TABLE "ReceivedDocument";
ALTER TABLE "new_ReceivedDocument" RENAME TO "ReceivedDocument";
CREATE INDEX "ReceivedDocument_subjectId_taxableSupplyDate_idx" ON "ReceivedDocument"("subjectId", "taxableSupplyDate");
CREATE INDEX "ReceivedDocument_subjectId_deductionDate_idx" ON "ReceivedDocument"("subjectId", "deductionDate");
CREATE UNIQUE INDEX "ReceivedDocument_subjectId_internalNumber_key" ON "ReceivedDocument"("subjectId", "internalNumber");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

