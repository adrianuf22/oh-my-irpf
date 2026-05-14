# B3 Tax Calculator - Technical Specification

## Overview
The B3 Tax Calculator is a monolithic client-side application designed to calculate Brazilian Income Tax (IRPF) for stock market (B3) swing trades. The application takes exported CSV files from a brokerage or B3 directly, computes the running Average Price (Preço Médio), processes corporate events, and outputs monthly consolidated statements determining tax exemptions and exact amounts owed.

To prioritize user privacy and execution speed, the app is completely client-side. No financial data is sent to external servers.

---

## Architecture & Technology Stack
- **Framework:** Next.js (App Router)
- **Language:** TypeScript
- **Styling:** Vanilla CSS
- **Data Parsing:** Papaparse (CSV) and SheetJS (XLSX Exports)
- **Persistence:** Local SQLite Database via Prisma ORM
- **Hosting/Execution:** Client browser & Local Node.js server

---

## Data Inputs
The application requires four separate CSV files to compute accurate taxes:

1. **Transactions CSV (`Negociação`)**
   - Contains standard buy (`Compra`) and sell (`Venda`) transactions.
   - Key fields: Date, Ticker, Type, Quantity, Price, and Total Value.
2. **Split/Reverse CSV (`split-reverse.csv`)**
   - Contains corporate structure changes (`Desdobramento` and `Agrupamento`).
   - Key fields: Date, Ticker, and the `Ajuste` ratio (e.g., "40:1").
3. **Events-B3 CSV (`events-b3.csv`)**
   - Contains specific secondary events tied to corporate actions.
   - Specifically used to track `LEILÃO DE FRAÇÕES` (auction of fractional shares).
4. **Balance CSV (`Posição / balance.csv`)**
   - Used to extract corporate events that B3 commonly drops from `transactions.csv`, such as `Bonificação em Ativos`, `Incorporação`, and `Resgate`.

---

## Core Calculation Logic

### 1. Data Normalization & Constraints
- **Target Tax Year:** The user specifies the target year for the IRPF declaration (default 2025). The engine enforces a hard constraint where any transactions or events occurring *after* this year are completely ignored.
- **Ticker Normalization:** Fractional market tickers (e.g., `EGIE3F`) are stripped of their trailing `F` to seamlessly merge them with standard market lots (`EGIE3`), ensuring total quantities remain accurate.

### 2. Preço Médio (Average Price)
The core of the Brazilian tax system is the Preço Médio. 
- **Purchases:** The B3 fee (0.0275%) is added to the total transaction value. The new Average Price is `(Previous Total Cost + New Transaction Cost) / Total Quantity`.
- **Sales:** The B3 fee is subtracted from the gross transaction value. The cost basis used to calculate profit is `Quantity Sold * Preço Médio`.

### 3. Corporate Events (Splits, Bonuses & Incorporations)
- **Splits & Reverse Splits:** To avoid floating-point drift caused by B3's aggressive rounding, the application parses the string `Ajuste` format (e.g., "40:1", "1:80") to divide/multiply average price and quantity.
- **Bonificação:** Extracted from `balance.csv`. Processed automatically as a zero-cost addition of shares. This mathematically functions identically to a split (e.g. adding 2 shares to 50 results in a 52:50 ratio), seamlessly diluting the `Preço Médio` without requiring any manual price inputs or custom CSV modifications.
- **Resgate (Redemption):** Extracted from `balance.csv`. Treated as a liquidation of the stock, automatically selling all current holdings of that ticker.
- **Incorporação (Mergers/Acquisitions):** 
   - `balance.csv` reports the arrival of the new ticker, but drops the sale record of the old ticker. 
   - A dynamic "Incorporations Mapping" UI lets the user link the old ticker to the new ticker (e.g., `SULA11` -> `RDOR3`).
   - The engine automatically zero-balances the old ticker, taking its exact Total Cost Basis and injecting it seamlessly as the cost basis for the newly incorporated ticker.

### 4. Fractional Shares & Leilão de Frações
- **Auto-Auctioning:** B3 does not support holding fractional shares. The application tracks any decimal remainder created by a `Desdobramento`, `Agrupamento`, or `Bonificação`. The decimal remainder is automatically removed from the active quantity (`pos.quantity`) and pushed into the sales ledger as a `Leilão de Fração`.
- **Cross-Referencing:** Because B3 frequently reports `0` as the value for auctions, the UI flags these fractional sales and permits manual price input to accurately close the tax event.

### 5. Swing Trade Exemption & Tax Owed
- **Monthly Consolidation:** All sales are grouped by month (YYYY-MM).
- **R$ 20k Exemption:** If the total *Sales Value* (Vendas) in a month is less than or equal to R$ 20,000, all profits in that month are exempt from income tax.
- **Tax Calculation:** If the month is not exempt, a 15% tax is levied on the total monthly net profit.
- **Loss Carry-forward:** Losses incurred in previous months are tracked and mathematically deducted from future profitable months before any 15% tax is calculated.

---

## User Interface & Dynamic Interactivity

### File Upload Component
- A dashboard accepting all four CSV files and a user-configurable Tax Declaration Year input.

### Dashboard & Reporting
1. **Incorporations Mapping:**
   - Interactive section to input mappings for merged/acquired companies.
2. **Current Portfolio (Bens e Direitos):**
   - Provides the ending balance for all active assets at the end of the `targetYear`.
   - Automatically includes stocks that were **fully sold** (quantity 0) *during* the `targetYear`, ensuring compliance with Receita Federal rules which mandate declaring liquidated assets.
   - Allows user-input for **Company Name** (persisted to SQLite).
   - Allows user-input for **Escriturador URL**, adding a direct link to the controller's portal to fetch "Informes de Rendimentos".
   - Features an interactive **Checklist (IRPF)** per asset (Rendimentos Isentos, Exclusivos, Bens e Direitos) synced specifically to the active declaration `targetYear`. A global progress counter (e.g. `12/35 done`) displays completion status.
   - Offers a one-click **Discriminação (IRPF)** text generator:
     - Automatically structures the verbose description requested by the RFB.
     - Dynamically switches formats based on whether the stock is currently held or was fully sold.
3. **Monthly Taxes:**
   - Provides the summary of total sales, total profit/loss, and calculated tax owed per calendar month.
   - Applies the R$ 20,000 exemption rule natively.
   - Month rows are expandable to display the precise sale-by-sale breakdown that produced the summary.
4. **Manual Adjustments Required:**
   - A specific table highlighting `Incorporação` events imported from `balance.csv`. These require user-provided "Total Cost Basis" inputs because B3 does not export cost values for these corporate events.
5. **Sales Breakdown:**
   - A granular log of every sale transaction. Identifies `Leilão` actions and flags rows where the B3 `Valor` equals zero, enabling on-the-fly manual price inputs that trigger automatic system recalculations.
