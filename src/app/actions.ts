'use server';

import { PrismaClient } from '@prisma/client';
import * as xlsx from 'xlsx';

const prisma = new PrismaClient();

export async function fetchWorkspaceData() {
  const workspace = await prisma.workspace.findUnique({ where: { id: 'default' } });
  const manualPrices = await prisma.manualPrice.findMany();
  const incorporations = await prisma.incorporationMapping.findMany();
  const rawCompanyNames = await prisma.companyName.findMany();
  const rawChecklists = await prisma.assetChecklist.findMany();

  const manualPricesMap: Record<string, number> = {};
  manualPrices.forEach((mp) => {
    manualPricesMap[mp.id] = mp.price;
  });

  const incorporationsMap: Record<string, string> = {};
  incorporations.forEach((inc) => {
    incorporationsMap[inc.targetTicker] = inc.sourceTicker;
  });

  const companyNamesMap: Record<string, string> = {};
  const controllerUrlsMap: Record<string, string> = {};
  rawCompanyNames.forEach((c) => {
    companyNamesMap[c.ticker] = c.name;
    if (c.controllerUrl) {
      controllerUrlsMap[c.ticker] = c.controllerUrl;
    }
  });

  const checklistsMap: Record<string, any> = {};
  rawChecklists.forEach((chk) => {
    checklistsMap[`${chk.ticker}-${chk.year}`] = {
      rendimentosIsentos: chk.rendimentosIsentos,
      rendimentosExclusivos: chk.rendimentosExclusivos,
      bensEDireitos: chk.bensEDireitos,
    };
  });

  return {
    workspace: workspace ? {
      txCsv: workspace.txCsv,
      splitCsv: workspace.splitCsv,
      eventsCsv: workspace.eventsCsv,
      balanceCsv: workspace.balanceCsv,
    } : null,
    manualPrices: manualPricesMap,
    incorporations: incorporationsMap,
    companyNames: companyNamesMap,
    controllerUrls: controllerUrlsMap,
    checklists: checklistsMap,
  };
}

export async function saveWorkspace(
  txCsv: string,
  splitCsv: string,
  eventsCsv: string,
  balanceCsv: string
) {
  await prisma.workspace.upsert({
    where: { id: 'default' },
    update: {
      txCsv,
      splitCsv,
      eventsCsv,
      balanceCsv,
    },
    create: {
      id: 'default',
      txCsv,
      splitCsv,
      eventsCsv,
      balanceCsv,
    },
  });
}

export async function upsertManualPrice(id: string, price: number) {
  await prisma.manualPrice.upsert({
    where: { id },
    update: { price },
    create: { id, price },
  });
}

export async function addIncorporation(targetTicker: string, sourceTicker: string) {
  await prisma.incorporationMapping.upsert({
    where: { targetTicker },
    update: { sourceTicker },
    create: { targetTicker, sourceTicker },
  });
}

export async function removeIncorporation(targetTicker: string) {
  await prisma.incorporationMapping.delete({
    where: { targetTicker },
  });
}

export async function upsertCompanyName(ticker: string, name: string) {
  await prisma.companyName.upsert({
    where: { ticker },
    update: { name },
    create: { ticker, name },
  });
}

export async function upsertControllerUrl(ticker: string, url: string) {
  // If company name doesn't exist, we must create it with empty string
  const existing = await prisma.companyName.findUnique({ where: { ticker } });
  const name = existing ? existing.name : '';
  await prisma.companyName.upsert({
    where: { ticker },
    update: { controllerUrl: url },
    create: { ticker, name, controllerUrl: url },
  });
}

export async function toggleChecklist(
  ticker: string, 
  year: number, 
  field: 'rendimentosIsentos' | 'rendimentosExclusivos' | 'bensEDireitos', 
  value: boolean
) {
  await prisma.assetChecklist.upsert({
    where: { ticker_year: { ticker, year } },
    update: { [field]: value },
    create: { ticker, year, [field]: value },
  });
}

export async function resetData() {
  await prisma.workspace.deleteMany();
  await prisma.manualPrice.deleteMany();
  await prisma.incorporationMapping.deleteMany();
}

export async function exportToExcel(
  monthlyData: any[],
  portfolio: any[],
  sales: any[]
): Promise<string> {
  // Create workbook
  const wb = xlsx.utils.book_new();

  // Format Monthly Data
  const monthlyFormatted = monthlyData.map((m) => ({
    'Month/Year': m.month,
    'Total Sales Value (R$)': m.totalSalesValue,
    'Total Profit/Loss (R$)': m.totalProfit,
    'Status': m.isExempt ? 'Exempt (<20k)' : m.totalProfit > 0 ? 'Taxable' : 'Loss',
    'Tax Owed (R$)': m.taxOwed,
  }));
  const wsMonthly = xlsx.utils.json_to_sheet(monthlyFormatted);
  xlsx.utils.book_append_sheet(wb, wsMonthly, 'Monthly Taxes');

  // Format Portfolio Data
  const portfolioFormatted = portfolio.map((p) => ({
    'Ticker': p.ticker,
    'Quantity': p.quantity,
    'Average Price (R$)': p.averagePrice,
    'Total Cost (R$)': p.totalCost,
  }));
  const wsPortfolio = xlsx.utils.json_to_sheet(portfolioFormatted);
  xlsx.utils.book_append_sheet(wb, wsPortfolio, 'Current Portfolio');

  // Format Sales Data
  const salesFormatted = sales.map((s) => ({
    'Date': s.date instanceof Date ? s.date.toLocaleDateString('pt-BR') : new Date(s.date).toLocaleDateString('pt-BR'),
    'Ticker': s.ticker + (s.isLeilao ? ' (Leilão)' : ''),
    'Quantity': s.quantity,
    'Sale Price (R$)': s.salePrice,
    'B3 Fee (R$)': s.fee,
    'Net Sale Value (R$)': s.saleValue - s.fee,
    'Average Cost At Sale (R$)': s.averagePriceAtSale,
    'Profit/Loss (R$)': s.profit,
  }));
  const wsSales = xlsx.utils.json_to_sheet(salesFormatted);
  xlsx.utils.book_append_sheet(wb, wsSales, 'Sales Breakdown');

  // Generate Base64
  const base64Str = xlsx.write(wb, { type: 'base64', bookType: 'xlsx' });
  return base64Str;
}
