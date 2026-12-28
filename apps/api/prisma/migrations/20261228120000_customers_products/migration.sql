-- CR-0066 adresář odběratelů, CR-0067 katalog produktů.
-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ico" TEXT,
    "dic" TEXT,
    "street" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "postalCode" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL DEFAULT 'CZ',
    "lastInvoicedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Customer_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'ks',
    "unitPrice" DECIMAL NOT NULL,
    "vatRate" INTEGER NOT NULL DEFAULT 21,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Product_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Customer_subjectId_ico_idx" ON "Customer"("subjectId", "ico");

-- CreateIndex
CREATE INDEX "Product_subjectId_idx" ON "Product"("subjectId");


-- Naplnění adresáře z vystavených faktur (CR-0066): jeden odběratel na IČO,
-- bez IČO na název. Údaje se berou z poslední vystavené faktury.
WITH ranked AS (
  SELECT
    i.*,
    ROW_NUMBER() OVER (
      PARTITION BY i."subjectId",
        CASE WHEN COALESCE(TRIM(i."customerIco"), '') <> '' THEN 'ico:' || TRIM(i."customerIco")
             ELSE 'name:' || TRIM(i."customerName") END
      ORDER BY i."issueDate" DESC, i."createdAt" DESC
    ) AS "rn"
  FROM "Invoice" i
  WHERE i."status" <> 'draft' AND TRIM(i."customerName") <> ''
)
INSERT INTO "Customer" ("id", "subjectId", "name", "ico", "dic", "street", "city", "postalCode", "countryCode", "lastInvoicedAt", "createdAt", "updatedAt")
SELECT
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' ||
    substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
  r."subjectId",
  TRIM(r."customerName"),
  NULLIF(TRIM(r."customerIco"), ''),
  NULLIF(TRIM(r."customerDic"), ''),
  r."customerStreet",
  r."customerCity",
  r."customerPostalCode",
  r."customerCountryCode",
  r."issueDate",
  r."createdAt",
  r."updatedAt"
FROM ranked r
WHERE r."rn" = 1;
