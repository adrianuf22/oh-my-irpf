import Papa from 'papaparse';

export interface B3Transaction {
  date: Date;
  type: 'Compra' | 'Venda' | 'Bonificação' | 'Incorporação' | string;
  market: string;
  ticker: string;
  quantity: number;
  price: number;
  value: number;
  fee: number; // 0.0275% of value
  broker: string;
  isBonus?: boolean;
  isIncorporacao?: boolean;
  id?: string;
}

export interface B3Event {
  date: Date;
  type: 'Desdobramento' | 'Agrupamento' | 'Bonificação' | string;
  ticker: string;
  ratio: number; // For 40:1, it will be 1/40. For 1:80, it will be 80.
  factorString: string;
}

export interface B3FractionEvent {
  ticker: string;
  quantity: number;
}

export interface PortfolioPosition {
  ticker: string;
  quantity: number;
  averagePrice: number;
  totalCost: number;
  quantityBeforeTargetYear?: number;
  isNew?: boolean;
}

export interface SaleResult {
  id: string;
  date: Date;
  ticker: string;
  quantity: number;
  salePrice: number;
  saleValue: number;
  averagePriceAtSale: number;
  costBasis: number;
  profit: number;
  fee: number;
  isLeilao?: boolean;
}

export interface MonthlyTax {
  month: string; // YYYY-MM
  totalSalesValue: number;
  totalProfit: number;
  isExempt: boolean; // True if totalSalesValue <= 20000
  taxOwed: number; // 15% of profit if not exempt and profit > 0
}

function parseDate(dateStr: string): Date {
  const [day, month, year] = dateStr.split('/');
  return new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
}

function parseBrazilianNumber(numStr: string): number {
  if (!numStr || numStr === '-') return 0;
  let cleanStr = numStr.replace('R$', '').trim();
  if (cleanStr.includes(',')) {
    cleanStr = cleanStr.replace(/\./g, '').replace(',', '.');
  }
  return parseFloat(cleanStr) || 0;
}

function normalizeTicker(ticker: string): string {
  // Strip trailing 'F' from fractional market tickers (e.g., EGIE3F -> EGIE3)
  return ticker.replace(/([A-Z]{4}\d+)F$/, '$1');
}

export function parseTransactions(csvString: string, targetYear: number = 2025): B3Transaction[] {
  const parsed = Papa.parse(csvString, { header: true, skipEmptyLines: true });
  return parsed.data
    .filter((row: any) => row['Data do Negócio'] && row['Tipo de Movimentação'] && row['Código de Negociação'])
    .map((row: any) => {
      const quantity = parseBrazilianNumber(row['Quantidade']);
      const price = parseBrazilianNumber(row['Preço']);
      const value = parseBrazilianNumber(row['Valor']) || (quantity * price);
      const fee = value * 0.000275;
      const date = parseDate(row['Data do Negócio']);

      return {
        id: `${date.getTime()}-${row['Código de Negociação']}`,
        date,
        type: row['Tipo de Movimentação'],
        market: row['Mercado'],
        ticker: normalizeTicker(row['Código de Negociação'].split(' ')[0].trim()),
        quantity,
        price,
        value,
        fee,
        broker: row['Instituição'],
        isBonus: row['Tipo de Movimentação'].includes('Bonificação'),
      };
    })
    .filter(t => t.date.getFullYear() <= targetYear)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function parseSplitReverseEvents(csvString: string, targetYear: number = 2025): B3Event[] {
  const parsed = Papa.parse(csvString, { header: true, skipEmptyLines: true });
  return parsed.data
    .filter((row: any) => row['Data do evento'] && row['Tipo de movimentação'] && row['Ajuste'])
    .map((row: any) => {
      const ajusteStr = row['Ajuste'] as string; // e.g. "40:1" or "1:80"
      const [left, right] = ajusteStr.split(':').map(Number);
      let ratio = 1;
      const type = row['Tipo de movimentação'];
      if (left && right) {
        if (type === 'Desdobramento') {
          ratio = Math.max(left, right) / Math.min(left, right);
        } else if (type === 'Agrupamento') {
          ratio = Math.min(left, right) / Math.max(left, right);
        } else {
          ratio = left / right;
        }
      }
      return {
        date: parseDate(row['Data do evento']),
        type: row['Tipo de movimentação'],
        ticker: normalizeTicker(row['Código de negociação'].split(' ')[0].trim()),
        ratio,
        factorString: ajusteStr
      };
    })
    .filter(t => t.date.getFullYear() <= targetYear)
    .filter((event, index, self) => {
      const firstIndex = self.findIndex(e => 
        e.date.getTime() === event.date.getTime() && 
        e.ticker === event.ticker && 
        e.type === event.type &&
        e.ratio === event.ratio
      );
      return firstIndex === index;
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function parseB3Events(csvString: string, targetYear: number = 2025): B3FractionEvent[] {
  const parsed = Papa.parse(csvString, { header: true, skipEmptyLines: true });
  const fractions: B3FractionEvent[] = [];
  
  parsed.data.forEach((row: any) => {
    if (row['Tipo de Evento'] === 'LEILÃO DE FRAÇÕES' && row['Produto']) {
      const dateRaw = row['Previsão de pagamento'];
      if (dateRaw && dateRaw !== '-') {
        const date = parseDate(dateRaw);
        if (date.getFullYear() > targetYear) return;
      }
      const tickerRaw = row['Produto'].split(' - ')[0].trim();
      const ticker = normalizeTicker(tickerRaw.split(' ')[0].trim());
      const qtyStr = typeof row['Quantidade'] === 'string' ? row['Quantidade'] : String(row['Quantidade']);
      
      const quantity = parseBrazilianNumber(qtyStr);
      if (quantity > 0) {
         fractions.push({ ticker, quantity });
      }
    }
  });
  return fractions;
}

export function parseBalanceEvents(csvString: string, targetYear: number = 2025): B3Transaction[] {
  const parsed = Papa.parse(csvString, { header: true, skipEmptyLines: true });
  return parsed.data
    .filter((row: any) => row['Movimentação'] && (row['Movimentação'].includes('Bonificação') || row['Movimentação'] === 'Incorporação' || row['Movimentação'] === 'Resgate'))
    .map((row: any) => {
      const date = parseDate(row['Data']);
      const tickerRaw = row['Produto'].split(' - ')[0].trim();
      const ticker = normalizeTicker(tickerRaw.split(' ')[0].trim());
      const quantity = parseBrazilianNumber(row['Quantidade']);
      const value = parseBrazilianNumber(row['Valor da Operação']);
      const isBonus = row['Movimentação'].includes('Bonificação');
      const isIncorporacao = row['Movimentação'] === 'Incorporação';
      const isResgate = row['Movimentação'] === 'Resgate';
      
      return {
        id: `${date.getTime()}-${ticker}-${row['Movimentação']}`,
        date,
        type: isResgate ? 'Venda' : row['Movimentação'],
        market: '',
        ticker,
        quantity,
        price: value > 0 && quantity > 0 ? value / quantity : 0,
        value,
        fee: 0,
        broker: row['Instituição'],
        isBonus,
        isIncorporacao,
        isResgate
      };
    })
    .filter(t => t.date.getFullYear() <= targetYear)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function calculateTaxes(
  transactions: B3Transaction[], 
  events: B3Event[], 
  fractionEvents: B3FractionEvent[],
  manualPrices: Record<string, number> = {},
  incorporations: Record<string, string> = {},
  targetYear: number = new Date().getFullYear() - 1
) {
  const portfolio: Record<string, PortfolioPosition> = {};
  const sales: SaleResult[] = [];
  const monthlyData: Record<string, MonthlyTax> = {};
  
  // Create a mutable copy of fractions so we can consume them
  const pendingFractions = fractionEvents.map(f => ({...f}));

  const combined: any[] = [
    ...transactions.map(t => ({...t, _sortType: 'transaction'})), 
    ...events.map(e => ({...e, _sortType: 'event'}))
  ];
  
  combined.sort((a, b) => {
    const dDiff = a.date.getTime() - b.date.getTime();
    if (dDiff !== 0) return dDiff;
    if (a._sortType === 'event' && b._sortType === 'transaction') return -1;
    if (a._sortType === 'transaction' && b._sortType === 'event') return 1;
    return 0;
  });

  for (let i = 0; i < combined.length; i++) {
    const item = combined[i];
    
    if (item._sortType === 'event') {
      const event = item as B3Event;
      const pos = portfolio[event.ticker];
      if (!pos) continue;

      if (event.type === 'Desdobramento' || event.type === 'Agrupamento') {
        if (event.ratio > 0) {
           pos.quantity *= event.ratio;
           pos.averagePrice /= event.ratio;

           // Fix JS floating point drift issues (e.g. 1.05000000000001)
           pos.quantity = Number(pos.quantity.toFixed(6));
           
           // If it's a reverse split, check for fractional shares and auction them
           const fractionalPart = Number((pos.quantity % 1).toFixed(6));
           if (fractionalPart > 0) {
              // We simulate LEILÃO DE FRAÇÕES right here if we find a matching pool entry (or just forcefully remove it)
              // Let's find if we have a matching fraction in pendingFractions for this ticker
              const fractionIndex = pendingFractions.findIndex(f => f.ticker === event.ticker && Math.abs(f.quantity - fractionalPart) < 0.001);
              
              let fractionToSell = 0;
              if (fractionIndex !== -1) {
                fractionToSell = pendingFractions[fractionIndex].quantity;
                pendingFractions.splice(fractionIndex, 1);
              } else {
                // If we don't find a matching one, we still deduct the decimal part since B3 does not keep fractions
                fractionToSell = fractionalPart;
              }

              // Apply the sale for the fraction
              const id = `${event.date.getTime()}-${event.ticker}-LEILAO`;
              const manualPrice = manualPrices[id];
              const netSaleValue = manualPrice !== undefined ? manualPrice : 0;
              
              const costBasis = fractionToSell * pos.averagePrice;
              const profit = netSaleValue - costBasis;
              
              pos.quantity -= fractionToSell;
              pos.totalCost -= costBasis;
              
              sales.push({
                id,
                date: event.date,
                ticker: event.ticker,
                quantity: fractionToSell,
                salePrice: netSaleValue > 0 ? netSaleValue / fractionToSell : 0,
                saleValue: netSaleValue,
                fee: 0,
                averagePriceAtSale: pos.averagePrice,
                costBasis,
                profit,
                isLeilao: true
              });

              // Add to monthly
              const monthKey = `${event.date.getFullYear()}-${String(event.date.getMonth() + 1).padStart(2, '0')}`;
              if (!monthlyData[monthKey]) {
                monthlyData[monthKey] = { month: monthKey, totalSalesValue: 0, totalProfit: 0, isExempt: true, taxOwed: 0 };
              }
              monthlyData[monthKey].totalSalesValue += netSaleValue;
              monthlyData[monthKey].totalProfit += profit;
           }
        }
      }
      if (event.date.getFullYear() < targetYear) {
         pos.quantityBeforeTargetYear = pos.quantity;
      }
    } else {
      const t = item as B3Transaction;
      if (!portfolio[t.ticker]) {
        portfolio[t.ticker] = { ticker: t.ticker, quantity: 0, averagePrice: 0, totalCost: 0, quantityBeforeTargetYear: 0 };
      }
      const pos = portfolio[t.ticker];

      if (t.type === 'Compra' || t.isBonus || t.isIncorporacao) {
        let effectiveValue = t.value;
        let isMappedIncorporation = false;

        // If it's an incorporation and mapped, we pull the cost basis from the outgoing ticker
        if (t.isIncorporacao && incorporations[t.ticker]) {
          const sourceTicker = incorporations[t.ticker];
          const sourcePos = portfolio[sourceTicker];
          if (sourcePos && sourcePos.quantity > 0) {
            effectiveValue = sourcePos.totalCost;
            isMappedIncorporation = true;
            
            // Generate a zero-profit sale for the outgoing ticker
            sales.push({
              id: `${t.date.getTime()}-${sourceTicker}-INCORPORACAO-OUT`,
              date: t.date,
              ticker: sourceTicker,
              quantity: sourcePos.quantity,
              salePrice: sourcePos.averagePrice,
              saleValue: sourcePos.totalCost,
              fee: 0,
              averagePriceAtSale: sourcePos.averagePrice,
              costBasis: sourcePos.totalCost,
              profit: 0,
              isLeilao: false
            });
            
            sourcePos.quantity = 0;
            sourcePos.totalCost = 0;
          }
        }

        // Find if user set a manual price for this bonus/incorporation
        if ((t.isBonus || t.isIncorporacao) && t.id && manualPrices[t.id] !== undefined) {
          effectiveValue = manualPrices[t.id];
          isMappedIncorporation = false;
        }

        const totalCostThisTx = effectiveValue + t.fee;
        pos.totalCost += totalCostThisTx;
        pos.quantity += t.quantity;
        pos.quantity = Number(pos.quantity.toFixed(6));
        if (pos.quantity > 0) {
          pos.averagePrice = pos.totalCost / pos.quantity;
        }
        
        if (t.isBonus || t.isIncorporacao) {
           if (isMappedIncorporation) {
             (t as any)._isMappedIncorporation = true;
           }
           const fractionalPart = Number((pos.quantity % 1).toFixed(6));
           if (fractionalPart > 0) {
              const id = `${t.date.getTime()}-${t.ticker}-LEILAO-BONUS`;
              const manualPrice = manualPrices[id];
              const netSaleValue = manualPrice !== undefined ? manualPrice : 0;
              
              const costBasis = fractionalPart * pos.averagePrice;
              const profit = netSaleValue - costBasis;
              
              pos.quantity -= fractionalPart;
              pos.totalCost -= costBasis;
              
              sales.push({
                id,
                date: t.date,
                ticker: t.ticker,
                quantity: fractionalPart,
                salePrice: netSaleValue > 0 ? netSaleValue / fractionalPart : 0,
                saleValue: netSaleValue,
                fee: 0,
                averagePriceAtSale: pos.averagePrice,
                costBasis,
                profit,
                isLeilao: true
              });

              const monthKey = `${t.date.getFullYear()}-${String(t.date.getMonth() + 1).padStart(2, '0')}`;
              if (!monthlyData[monthKey]) {
                monthlyData[monthKey] = { month: monthKey, totalSalesValue: 0, totalProfit: 0, isExempt: true, taxOwed: 0 };
              }
              monthlyData[monthKey].totalSalesValue += netSaleValue;
              monthlyData[monthKey].totalProfit += profit;
           }
        }
      } else if (t.type === 'Venda') {
        let quantityToSell = t.quantity;
        if ((t as any).isResgate && quantityToSell > pos.quantity) {
          quantityToSell = pos.quantity;
        }
        
        if (quantityToSell <= 0.000001) continue;

        const costBasis = quantityToSell * pos.averagePrice;
        const netSaleValue = t.value - t.fee;
        const profit = netSaleValue - costBasis;
        
        pos.quantity -= quantityToSell;
        pos.totalCost -= costBasis;
        
        sales.push({
          id: t.id || `${t.date.getTime()}-${t.ticker}-VENDA`,
          date: t.date,
          ticker: t.ticker,
          quantity: quantityToSell,
          salePrice: quantityToSell > 0 ? netSaleValue / quantityToSell : 0,
          saleValue: t.value,
          fee: t.fee,
          averagePriceAtSale: pos.averagePrice,
          costBasis,
          profit,
          isLeilao: (t as any).isLeilao
        });

        const monthKey = `${t.date.getFullYear()}-${String(t.date.getMonth() + 1).padStart(2, '0')}`;
        if (!monthlyData[monthKey]) {
          monthlyData[monthKey] = { month: monthKey, totalSalesValue: 0, totalProfit: 0, isExempt: true, taxOwed: 0 };
        }
        monthlyData[monthKey].totalSalesValue += t.value;
        monthlyData[monthKey].totalProfit += profit;
      }

      if (t.date.getFullYear() < targetYear) {
         pos.quantityBeforeTargetYear = pos.quantity;
         if (t.isIncorporacao && incorporations[t.ticker]) {
           const sourceTicker = incorporations[t.ticker];
           const sourcePos = portfolio[sourceTicker];
           if (sourcePos) {
             sourcePos.quantityBeforeTargetYear = sourcePos.quantity;
           }
         }
      }
    }
  }

  let accumulatedLoss = 0;
  
  const sortedMonths = Object.keys(monthlyData).sort();
  for (const month of sortedMonths) {
    const data = monthlyData[month];
    data.isExempt = data.totalSalesValue <= 20000;
    
    if (data.totalProfit < 0) {
      accumulatedLoss += Math.abs(data.totalProfit);
      data.taxOwed = 0;
    } else {
      let taxableProfit = data.totalProfit;
      
      if (accumulatedLoss > 0) {
        if (accumulatedLoss >= taxableProfit) {
          accumulatedLoss -= taxableProfit;
          taxableProfit = 0;
        } else {
          taxableProfit -= accumulatedLoss;
          accumulatedLoss = 0;
        }
      }

      if (data.isExempt) {
        data.taxOwed = 0;
      } else {
        data.taxOwed = taxableProfit * 0.15;
      }
    }
  }

  return {
    portfolio: Object.values(portfolio)
      .filter(p => {
         if (p.quantity > 0.0001) return true;
         return sales.some(s => s.ticker === p.ticker && s.date.getFullYear() === targetYear);
      })
      .map(p => {
         const isNew = p.quantityBeforeTargetYear === undefined || p.quantityBeforeTargetYear <= 0.0001;
         return {
           ...p,
           quantity: Math.round(p.quantity * 1000000) / 1000000, // Remove tiny floating point dust
           isNew
         };
      }), 
    sales,
    adjustments: combined.filter(t => t._sortType === 'transaction' && t.isIncorporacao && !(t as any)._isMappedIncorporation),
    monthlyData: Object.values(monthlyData).sort((a, b) => a.month.localeCompare(b.month))
  };
}
