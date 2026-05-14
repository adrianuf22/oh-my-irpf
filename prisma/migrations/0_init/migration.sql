-- CreateTable
CREATE TABLE "Workspace" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "txCsv" TEXT NOT NULL DEFAULT '',
    "splitCsv" TEXT NOT NULL DEFAULT '',
    "eventsCsv" TEXT NOT NULL DEFAULT '',
    "balanceCsv" TEXT NOT NULL DEFAULT '',
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ManualPrice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "price" REAL NOT NULL
);

-- CreateTable
CREATE TABLE "IncorporationMapping" (
    "targetTicker" TEXT NOT NULL PRIMARY KEY,
    "sourceTicker" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "CompanyName" (
    "ticker" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "controllerUrl" TEXT
);

-- CreateTable
CREATE TABLE "AssetChecklist" (
    "ticker" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "rendimentosIsentos" BOOLEAN NOT NULL DEFAULT false,
    "rendimentosExclusivos" BOOLEAN NOT NULL DEFAULT false,
    "bensEDireitos" BOOLEAN NOT NULL DEFAULT false,

    PRIMARY KEY ("ticker", "year")
);

