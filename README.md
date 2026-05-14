# B3 Tax Calculator (IRPF)

A local, client-side first application to calculate Brazilian Income Tax (IRPF) for stock market (B3) swing trades. 

This engine is designed to parse B3 export files, calculate accurate running Average Prices (Preço Médio), automatically account for corporate events like splits, reverse splits, and fraction auctions, and generate monthly tax reports.

## Features
- **Local Persistence:** Uses SQLite and Prisma to securely save your uploaded CSVs and manual adjustments directly on your machine.
- **Corporate Event Automation:** Zero-balances incorporated stocks (e.g. `SULA11` -> `RDOR3`) and tracks fractional leftovers.
- **Excel Export:** Instantly download your Monthly Taxes, Current Portfolio (Bens e Direitos), and detailed Sales Breakdown into formatted `xlsx` files.

## Getting Started

Because this project relies on a local SQLite database for persistence, you must initialize the database before running the development server for the first time or after pulling new schema updates.

### 1. Initial Setup
Run the setup script. This will generate the Prisma client and push the schema to create your local `dev.db` database.
```bash
npm run setup
```

### 2. Run the Development Server
Once the database is ready, you can start the Next.js server:
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to use the calculator.

## Migrating Your Database to a New Server

Because this project uses SQLite, migrating your data to a new server is as simple as copying a single file.

1. Locate the `dev.db` file in the root directory of your current installation.
2. Transfer this `dev.db` file to the root directory of your new server's installation.
3. Once the file is in place, run the setup script on the new server:
   ```bash
   npm run setup
   ```
   *Note: Running `npm run setup` will apply any pending database migrations if the new server is running a newer version of the code, while safely preserving your existing data.*
4. Start the application with `npm run dev` or `docker compose up`.

## Documentation
For a full breakdown of the architecture, CSV formats, and calculation logic, please see the [Technical Specification](./spec/specification.md) and the [Project Constitution](./spec/constitution.md) in the `spec/` folder.
