-- CR-0070 párování plateb z Fio banky.
-- CreateTable
CREATE TABLE "BankConnection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectId" TEXT NOT NULL,
    "tokenEncrypted" TEXT NOT NULL,
    "tokenHint" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "bankCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "tokenFailures" INTEGER NOT NULL DEFAULT 0,
    "lastCheckedAt" DATETIME,
    "lastSuccessAt" DATETIME,
    "lastError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BankConnection_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BankPayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectId" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "amount" DECIMAL NOT NULL,
    "counterAccount" TEXT,
    "counterBank" TEXT,
    "counterName" TEXT,
    "variableSymbol" TEXT,
    "message" TEXT,
    "status" TEXT NOT NULL,
    "matchedBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BankPayment_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BankPaymentRejection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BankPaymentRejection_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BankPaymentRejection_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "KnownPayer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectId" TEXT NOT NULL,
    "payerKey" TEXT NOT NULL,
    "customerKey" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "KnownPayer_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- AlterTable: jen přidané sloupce, tabulka faktur se nepřestavuje
ALTER TABLE "Invoice" ADD COLUMN "bankPaymentId" TEXT REFERENCES "BankPayment" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD COLUMN "autoMatchDisabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Invoice_bankPaymentId_idx" ON "Invoice"("bankPaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "BankConnection_subjectId_key" ON "BankConnection"("subjectId");

-- CreateIndex
CREATE INDEX "BankPayment_subjectId_status_idx" ON "BankPayment"("subjectId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "BankPayment_subjectId_accountNumber_transactionId_key" ON "BankPayment"("subjectId", "accountNumber", "transactionId");

-- CreateIndex
CREATE INDEX "BankPaymentRejection_invoiceId_idx" ON "BankPaymentRejection"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "BankPaymentRejection_subjectId_transactionId_invoiceId_key" ON "BankPaymentRejection"("subjectId", "transactionId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "KnownPayer_subjectId_payerKey_customerKey_key" ON "KnownPayer"("subjectId", "payerKey", "customerKey");
