'use client';
import { useState, useMemo, useEffect, useRef, Fragment } from 'react';
import UploadArea from './UploadArea';
import {
  parseTransactions,
  parseSplitReverseEvents,
  parseB3Events,
  parseBalanceEvents,
  calculateTaxes,
} from '../lib/b3-calc';
import {
  fetchWorkspaceData,
  saveWorkspace,
  upsertManualPrice,
  addIncorporation,
  removeIncorporation,
  resetData,
  exportToExcel,
  upsertCompanyName,
  upsertControllerUrl,
  toggleChecklist
} from '../app/actions';

export default function Dashboard() {
  const [isLoaded, setIsLoaded] = useState(false);
  const [rawData, setRawData] = useState<{
    txCsv: string;
    splitCsv: string;
    eventsCsv: string;
    balanceCsv: string;
  } | null>(null);

  const [targetYear, setTargetYear] = useState<number>(new Date().getFullYear() - 1);
  const [manualPrices, setManualPrices] = useState<Record<string, number>>({});
  const [incorporations, setIncorporations] = useState<Record<string, string>>({});
  const [companyNames, setCompanyNames] = useState<Record<string, string>>({});
  const [controllerUrls, setControllerUrls] = useState<Record<string, string>>({});
  const [checklists, setChecklists] = useState<Record<string, any>>({});
  const [incFrom, setIncFrom] = useState('');
  const [incTo, setIncTo] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  // Track expanded months in the UI
  const [expandedMonths, setExpandedMonths] = useState<Record<string, boolean>>({});

  // IRPF copy status
  const [copiedTicker, setCopiedTicker] = useState<string | null>(null);
  const [copiedCostTicker, setCopiedCostTicker] = useState<string | null>(null);

  // Debounce ref for price and name inputs
  const priceTimeoutRef = useRef<Record<string, NodeJS.Timeout>>({});
  const nameTimeoutRef = useRef<Record<string, NodeJS.Timeout>>({});
  const urlTimeoutRef = useRef<Record<string, NodeJS.Timeout>>({});

  useEffect(() => {
    async function loadData() {
      try {
        const data = await fetchWorkspaceData();
        if (data.workspace) {
          setRawData(data.workspace);
        }
        setManualPrices(data.manualPrices);
        setIncorporations(data.incorporations);
        if (data.companyNames) setCompanyNames(data.companyNames);
        if (data.controllerUrls) setControllerUrls(data.controllerUrls);
        if (data.checklists) setChecklists(data.checklists);
      } catch (err) {
        console.error("Failed to load workspace data:", err);
      } finally {
        setIsLoaded(true);
      }
    }
    loadData();
  }, []);

  const handleUpload = async (txCsv: string, splitCsv: string, eventsCsv: string, balanceCsv: string, year: number) => {
    await saveWorkspace(txCsv, splitCsv, eventsCsv, balanceCsv);
    setRawData({ txCsv, splitCsv, eventsCsv, balanceCsv });
    setTargetYear(year);
  };

  const handleAddIncorporation = async () => {
    if (incFrom && incTo) {
      const from = incFrom.toUpperCase();
      const to = incTo.toUpperCase();
      await addIncorporation(to, from);
      setIncorporations(prev => ({ ...prev, [to]: from }));
      setIncFrom('');
      setIncTo('');
    }
  };

  const handleRemoveIncorporation = async (incoming: string) => {
    await removeIncorporation(incoming);
    setIncorporations(prev => {
      const copy = { ...prev };
      delete copy[incoming];
      return copy;
    });
  };

  const handleReset = async () => {
    await resetData();
    setRawData(null);
    setManualPrices({});
    setIncorporations({});
  };

  const calculatedData = useMemo(() => {
    if (!rawData) return null;
    try {
      const transactions = parseTransactions(rawData.txCsv, targetYear);
      const splitEvents = parseSplitReverseEvents(rawData.splitCsv, targetYear);
      const b3Events = parseB3Events(rawData.eventsCsv, targetYear);
      const balanceEvents = parseBalanceEvents(rawData.balanceCsv, targetYear);

      const allTx = [...transactions, ...balanceEvents];
      const allFractions = [...b3Events];

      return calculateTaxes(allTx, splitEvents, allFractions, manualPrices, incorporations, targetYear);
    } catch (e) {
      console.error(e);
      return null;
    }
  }, [rawData, manualPrices, incorporations, targetYear]);

  const handlePriceChange = (saleId: string, newPriceStr: string) => {
    const val = parseFloat(newPriceStr.replace(',', '.'));
    const finalVal = isNaN(val) ? 0 : val;

    setManualPrices(prev => ({
      ...prev,
      [saleId]: finalVal
    }));

    if (priceTimeoutRef.current[saleId]) {
      clearTimeout(priceTimeoutRef.current[saleId]);
    }
    priceTimeoutRef.current[saleId] = setTimeout(async () => {
      await upsertManualPrice(saleId, finalVal);
    }, 500);
  };

  const handleExport = async () => {
    if (!calculatedData) return;
    setIsExporting(true);
    try {
      const base64str = await exportToExcel(
        calculatedData.monthlyData,
        calculatedData.portfolio,
        calculatedData.sales
      );

      const link = document.createElement('a');
      link.href = 'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + base64str;
      link.download = `IRPF_B3_Report_${targetYear}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error("Export failed", err);
    } finally {
      setIsExporting(false);
    }
  };

  const toggleMonth = (month: string) => {
    setExpandedMonths(prev => ({ ...prev, [month]: !prev[month] }));
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
  };

  const handleNameChange = (ticker: string, newName: string) => {
    setCompanyNames(prev => ({ ...prev, [ticker]: newName }));
    if (nameTimeoutRef.current[ticker]) {
      clearTimeout(nameTimeoutRef.current[ticker]);
    }
    nameTimeoutRef.current[ticker] = setTimeout(async () => {
      await upsertCompanyName(ticker, newName);
    }, 500);
  };

  const generateDescription = (p: any) => {
    const name = companyNames[p.ticker] ? ` ${companyNames[p.ticker]}` : '';
    if (p.quantity <= 0.0001) {
      return `ACOES DE${name} (${p.ticker}) ADQUIRIDA EM ANOS ANTERIORES E TOTALMENTE VENDIDAS EM ${targetYear}.`;
    } else {
      const avgPrice = formatCurrency(p.averagePrice).replace('R$', 'R$ ');
      return `${Math.floor(p.quantity)} ACOES ${p.ticker}${name}, INCLUINDO BONIFICACOES E FRACOES ARREDONDADAS. A POSICAO FINAL CONSIDERA OS VALORES EFETIVOS EM CUSTODIA. DIVERGENCIAS MINIMAS NA B3 DESCONSIDERADAS POR NAO REPRESENTAREM ATIVOS REAIS. PRECO MEDIO DO ATIVO ${avgPrice}`;
    }
  };

  const handleCopy = (p: any) => {
    const text = generateDescription(p);
    navigator.clipboard.writeText(text);
    setCopiedTicker(p.ticker);
    setTimeout(() => setCopiedTicker(null), 2000);
  };

  const handleCopyCost = (p: any) => {
    const formatted = p.totalCost.toFixed(2).replace('.', ',');
    navigator.clipboard.writeText(formatted);
    setCopiedCostTicker(p.ticker);
    setTimeout(() => setCopiedCostTicker(null), 2000);
  };

  const handleUrlChange = (ticker: string, url: string) => {
    setControllerUrls(prev => ({ ...prev, [ticker]: url }));
    if (urlTimeoutRef.current[ticker]) clearTimeout(urlTimeoutRef.current[ticker]);
    urlTimeoutRef.current[ticker] = setTimeout(async () => {
      await upsertControllerUrl(ticker, url);
    }, 500);
  };

  const handleChecklistToggle = async (ticker: string, field: 'rendimentosIsentos' | 'rendimentosExclusivos' | 'bensEDireitos') => {
    const key = `${ticker}-${targetYear}`;
    const current = checklists[key] || {};
    const newVal = !current[field];

    setChecklists(prev => ({
      ...prev,
      [key]: { ...current, [field]: newVal }
    }));

    await toggleChecklist(ticker, targetYear, field, newVal);
  };

  const checklistStats = useMemo(() => {
    if (!calculatedData) return { completed: 0, total: 0 };
    let completed = 0;
    const total = calculatedData.portfolio.length * 3;
    calculatedData.portfolio.forEach(p => {
      const chk = checklists[`${p.ticker}-${targetYear}`] || {};
      if (chk.rendimentosIsentos) completed++;
      if (chk.rendimentosExclusivos) completed++;
      if (chk.bensEDireitos) completed++;
    });
    return { completed, total };
  }, [calculatedData, checklists, targetYear]);

  if (!isLoaded) {
    return <div className="dashboard loading">Loading workspace data...</div>;
  }

  // Filter the monthly data to ONLY show the selected targetYear
  const visibleMonthlyData = calculatedData?.monthlyData.filter(m => m.month.startsWith(targetYear.toString())) || [];

  return (
    <div className="dashboard">
      {!rawData && <UploadArea onUpload={handleUpload} />}

      {calculatedData && (
        <div className="results">
          <div className="header-actions">
            <button onClick={handleReset} className="reset-btn">Reset Workspace</button>
            <button onClick={handleExport} className="export-btn" disabled={isExporting}>
              {isExporting ? 'Exporting...' : 'Export to Excel'}
            </button>
          </div>

          <div className="year-warning">
            ⚠️ <strong>Currently calculating taxes up to December 31, {targetYear}</strong>.
            Any transactions logged in the following years are being actively ignored.
            <label style={{ marginLeft: '1rem' }}>
              Change Year:
              <input
                type="number"
                value={targetYear}
                onChange={(e) => setTargetYear(parseInt(e.target.value) || new Date().getFullYear() - 1)}
                style={{ marginLeft: '0.5rem', width: '80px', padding: '0.2rem' }}
              />
            </label>
          </div>

          <section className="card">
            <h3>Incorporations Mapping</h3>
            <p className="help-text">
              Did a company you own get acquired or merged? B3 drops the sale record of the old stock.
              Map them below to seamlessly transfer the old stock's cost basis to the new stock! (e.g., SULA11 → RDOR3)
            </p>
            <div className="incorporation-controls">
              <input
                type="text"
                placeholder="Old Ticker (e.g. SULA11)"
                value={incFrom}
                onChange={e => setIncFrom(e.target.value)}
              />
              <span className="arrow">→</span>
              <input
                type="text"
                placeholder="New Ticker (e.g. RDOR3)"
                value={incTo}
                onChange={e => setIncTo(e.target.value)}
              />
              <button onClick={handleAddIncorporation} className="add-btn">Add Mapping</button>
            </div>
            {Object.keys(incorporations).length > 0 && (
              <ul className="incorporations-list">
                {Object.entries(incorporations).map(([to, from]) => (
                  <li key={to}>
                    <strong>{from}</strong> became <strong>{to}</strong>
                    <button onClick={() => handleRemoveIncorporation(to)} className="remove-btn">✕</button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <h3>Monthly Swing Trade Taxes ({targetYear})</h3>
            <p className="help-text">Overview of your sales for the year {targetYear}. Click a row to expand and view the exact sales breakdown for that month.</p>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Month/Year</th>
                    <th>Total Sales Value</th>
                    <th>Total Profit/Loss</th>
                    <th>Status</th>
                    <th>Tax Owed (15%)</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMonthlyData.map(m => {
                    const isExpanded = !!expandedMonths[m.month];

                    // Find sales strictly for this month
                    const monthSales = calculatedData.sales.filter(s => {
                      const d = new Date(s.date);
                      const mm = (d.getMonth() + 1).toString().padStart(2, '0');
                      const yyyy = d.getFullYear();
                      return `${yyyy}-${mm}` === m.month;
                    });

                    return (
                      <Fragment key={m.month}>
                        <tr
                          className="clickable-row"
                          onClick={() => toggleMonth(m.month)}
                        >
                          <td>
                            <span className="expand-icon">{isExpanded ? '▼' : '▶'}</span>
                            <strong>{m.month}</strong>
                          </td>
                          <td>{formatCurrency(m.totalSalesValue)}</td>
                          <td className={m.totalProfit >= 0 ? 'positive' : 'negative'}>
                            {formatCurrency(m.totalProfit)}
                          </td>
                          <td>
                            {m.isExempt ? (
                              <span className="badge exempt">Exempt (&lt;20k)</span>
                            ) : m.totalProfit > 0 ? (
                              <span className="badge taxed">Taxable</span>
                            ) : (
                              <span className="badge loss">Loss</span>
                            )}
                          </td>
                          <td className="tax-owed">{formatCurrency(m.taxOwed)}</td>
                        </tr>
                        {isExpanded && (
                          <tr className="expanded-row">
                            <td colSpan={5} className="expanded-cell">
                              <div className="sub-table-wrapper">
                                <h4>Sales Breakdown ({m.month})</h4>
                                <table className="sub-table">
                                  <thead>
                                    <tr>
                                      <th>Date</th>
                                      <th>Ticker</th>
                                      <th>Quantity</th>
                                      <th>Sale Price</th>
                                      <th>Net Sale Value</th>
                                      <th>Avg Cost</th>
                                      <th>Profit/Loss</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {monthSales.map((s) => {
                                      const isWarning = s.isLeilao && s.saleValue === 0 && manualPrices[s.id] === undefined;
                                      return (
                                        <tr key={s.id} className={isWarning ? 'row-warning' : ''}>
                                          <td>{s.date.toLocaleDateString('pt-BR')}</td>
                                          <td>
                                            {s.ticker}
                                            {s.isLeilao && <span className="leilao-badge"> (Leilão)</span>}
                                          </td>
                                          <td>{s.quantity.toLocaleString('pt-BR')}</td>
                                          <td>
                                            {s.isLeilao ? (
                                              <input
                                                type="number"
                                                step="0.01"
                                                className="price-input"
                                                placeholder="0.00"
                                                value={manualPrices[s.id] !== undefined ? manualPrices[s.id] : ''}
                                                onChange={e => handlePriceChange(s.id, e.target.value)}
                                                onClick={e => e.stopPropagation()}
                                              />
                                            ) : (
                                              formatCurrency(s.salePrice)
                                            )}
                                          </td>
                                          <td>{formatCurrency(s.saleValue - s.fee)}</td>
                                          <td>{formatCurrency(s.averagePriceAtSale)}</td>
                                          <td className={s.profit >= 0 ? 'positive' : 'negative'}>
                                            {formatCurrency(s.profit)}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                    {monthSales.length === 0 && (
                                      <tr><td colSpan={7} className="empty">No sales recorded</td></tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                  {visibleMonthlyData.length === 0 && (
                    <tr><td colSpan={5} className="empty">No sales data found for {targetYear}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>Current Portfolio (Bens e Direitos)</h3>
              <div className="progress-counter">
                {checklistStats.completed}/{checklistStats.total} done
              </div>
            </div>
            <p className="help-text">Use this table for your annual declaration (Average price = Preço Médio).</p>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Ticker</th>
                    <th>IRPF Status</th>
                    <th>Escriturador</th>
                    <th>Company Name (Optional)</th>
                    <th>Quantity</th>
                    <th>Avg Price (R$)</th>
                    <th>Total Cost (R$)</th>
                    <th>Discriminação (IRPF)</th>
                  </tr>
                </thead>
                <tbody>
                  {calculatedData.portfolio.map(p => {
                    const key = `${p.ticker}-${targetYear}`;
                    const chk = checklists[key] || {};
                    let progress = 0;
                    if (chk.rendimentosIsentos) progress += 25;
                    if (chk.rendimentosExclusivos) progress += 25;
                    if (chk.bensEDireitos) progress += 50;
                    const url = controllerUrls[p.ticker] || '';

                    return (
                      <tr key={p.ticker} className={p.quantity <= 0.0001 ? 'row-sold' : ''}>
                        <td>
                          <strong>{p.ticker}</strong>
                          {p.isNew && <span className="new-badge">New</span>}
                        </td>
                        <td>
                          <details className="progress-details">
                            <summary className={`progress-summary progress-${progress}`}>
                              {progress}%
                            </summary>
                            <div className="dropdown-menu">
                              <label className="chk-label"><input type="checkbox" checked={chk.rendimentosIsentos || false} onChange={() => handleChecklistToggle(p.ticker, 'rendimentosIsentos')} /> Rendimentos Isentos (25%)</label>
                              <label className="chk-label"><input type="checkbox" checked={chk.rendimentosExclusivos || false} onChange={() => handleChecklistToggle(p.ticker, 'rendimentosExclusivos')} /> Rend. Exclusivos (25%)</label>
                              <label className="chk-label"><input type="checkbox" checked={chk.bensEDireitos || false} onChange={() => handleChecklistToggle(p.ticker, 'bensEDireitos')} /> Bens e Direitos (50%)</label>
                            </div>
                          </details>
                        </td>
                        <td>
                          <div className="url-input-wrapper">
                            <input type="url" placeholder="https://" className="url-input" value={url} onChange={e => handleUrlChange(p.ticker, e.target.value)} />
                            {url && <a href={url} target="_blank" rel="noopener noreferrer" className="link-btn" title="Open Link">↗</a>}
                          </div>
                        </td>
                        <td>
                          <input
                            type="text"
                            placeholder="e.g. ALUPAR INVESTIMENTO S.A."
                            className="name-input"
                            value={companyNames[p.ticker] || ''}
                            onChange={e => handleNameChange(p.ticker, e.target.value)}
                          />
                        </td>
                        <td>{p.quantity.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 5 })}</td>
                        <td>{formatCurrency(p.averagePrice)}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.4rem' }}>
                            <span>{formatCurrency(p.totalCost)}</span>
                            <button
                              onClick={() => handleCopyCost(p)}
                              className="tiny-copy-btn"
                              title="Copy to clipboard"
                            >
                              {copiedCostTicker === p.ticker ? '✓' : '📋'}
                            </button>
                          </div>
                        </td>
                        <td>
                          <button onClick={() => handleCopy(p)} className="copy-btn">
                            {copiedTicker === p.ticker ? 'Copied!' : 'Copy Text'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {calculatedData.portfolio.length === 0 && (
                    <tr><td colSpan={6} className="empty">Portfolio is empty</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {calculatedData.adjustments && calculatedData.adjustments.length > 0 && (
            <section className="card highlight-card">
              <h3>Manual Adjustments Required</h3>
              <p className="help-text">The following Corporate Events (Incorporações) were found in your balance without a defined total cost. Please enter the Total Cost Basis (Valor Total da Operação) assigned by the company to adjust your average price correctly. (Auto-saves to database)</p>
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Ticker</th>
                      <th>Event Type</th>
                      <th>Quantity Added</th>
                      <th>Total Cost Basis (R$)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calculatedData.adjustments.map((a: any) => {
                      const isWarning = manualPrices[a.id] === undefined && a.value === 0;
                      return (
                        <tr key={a.id} className={isWarning ? 'row-warning' : ''}>
                          <td>{a.date.toLocaleDateString('pt-BR')}</td>
                          <td><strong>{a.ticker}</strong></td>
                          <td>{a.type}</td>
                          <td>{a.quantity.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 5 })}</td>
                          <td>
                            <input
                              type="number"
                              step="0.01"
                              className="price-input manual-input"
                              placeholder={a.value.toFixed(2)}
                              value={manualPrices[a.id] !== undefined ? manualPrices[a.id] : ''}
                              onChange={e => handlePriceChange(a.id, e.target.value)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

        </div>
      )}

      <style jsx>{`
        .dashboard {
          max-width: 1400px;
          margin: 0 auto;
          padding: 2rem;
        }
        .loading {
          text-align: center;
          font-size: 1.2rem;
          opacity: 0.7;
          margin-top: 5rem;
        }
        .year-warning {
          background-color: rgba(234, 179, 8, 0.1);
          border: 1px solid #eab308;
          color: #a16207;
          padding: 1rem;
          border-radius: 8px;
          margin-bottom: 2rem;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .year-warning input {
          background: var(--background);
          color: var(--foreground);
          border: 1px solid rgba(128,128,128,0.5);
          border-radius: 4px;
        }
        .header-actions {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 1rem;
          margin-bottom: 1.5rem;
        }
        .reset-btn {
          background: transparent;
          border: 1px solid #ef4444;
          color: #ef4444;
          padding: 0.5rem 1rem;
          border-radius: 6px;
          cursor: pointer;
          font-weight: bold;
        }
        .reset-btn:hover { background: rgba(239, 68, 68, 0.1); }
        .export-btn {
          background: #10b981;
          border: none;
          color: white;
          padding: 0.5rem 1rem;
          border-radius: 6px;
          cursor: pointer;
          font-weight: bold;
        }
        .export-btn:hover { background: #059669; }
        .export-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .card {
          background: rgba(128,128,128,0.05);
          border: 1px solid rgba(128,128,128,0.2);
          border-radius: 12px;
          padding: 1.5rem;
          margin-bottom: 2rem;
          box-shadow: 0 4px 6px rgba(0,0,0,0.05);
        }
        .highlight-card {
          border: 1px solid #3b82f6;
          background: rgba(59, 130, 246, 0.05);
        }
        .incorporation-controls {
          display: flex;
          align-items: center;
          gap: 1rem;
          margin-bottom: 1rem;
        }
        .incorporation-controls input {
          padding: 0.5rem;
          border-radius: 4px;
          border: 1px solid rgba(128,128,128,0.5);
          background: var(--background);
          color: var(--foreground);
        }
        .add-btn {
          background: #3b82f6;
          color: white;
          border: none;
          padding: 0.5rem 1rem;
          border-radius: 4px;
          cursor: pointer;
          font-weight: bold;
        }
        .add-btn:hover { background: #2563eb; }
        .incorporations-list {
          list-style: none;
          padding: 0;
        }
        .incorporations-list li {
          background: rgba(128,128,128,0.1);
          padding: 0.5rem 1rem;
          border-radius: 4px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 0.5rem;
        }
        .remove-btn {
          background: transparent;
          border: none;
          color: #ef4444;
          cursor: pointer;
          font-weight: bold;
        }
        h3 {
          margin-bottom: 0.2rem;
        }
        .help-text {
          font-size: 0.9rem;
          opacity: 0.7;
          margin-bottom: 1rem;
        }
        .table-wrapper {
          overflow-x: auto;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          font-variant-numeric: tabular-nums;
        }
        th, td {
          text-align: right;
          padding: 0.75rem 1rem;
          border-bottom: 1px solid rgba(128,128,128,0.2);
        }
        th:first-child, td:first-child {
          text-align: left;
        }
        th {
          font-weight: 600;
          opacity: 0.8;
          font-size: 0.9rem;
          text-transform: uppercase;
        }
        
        .clickable-row {
          cursor: pointer;
          transition: background-color 0.15s;
        }
        .clickable-row:hover {
          background-color: rgba(128,128,128,0.08);
        }
        .expand-icon {
          display: inline-block;
          width: 20px;
          font-size: 0.8rem;
          opacity: 0.6;
        }
        .expanded-row {
          background: rgba(0,0,0,0.02);
        }
        @media (prefers-color-scheme: dark) {
          .expanded-row { background: rgba(255,255,255,0.02); }
        }
        .expanded-cell {
          padding: 0;
          border-bottom: 2px solid rgba(128,128,128,0.2);
        }
        .sub-table-wrapper {
          padding: 1.5rem;
          border-left: 4px solid #3b82f6;
        }
        .sub-table-wrapper h4 {
          margin-top: 0;
          margin-bottom: 1rem;
          color: var(--foreground);
          opacity: 0.9;
        }
        .sub-table {
          background: var(--background);
          border-radius: 8px;
          overflow: hidden;
          box-shadow: 0 2px 4px rgba(0,0,0,0.05);
        }
        .sub-table th {
          background: rgba(128,128,128,0.05);
          font-size: 0.8rem;
        }
        .sub-table td {
          font-size: 0.9rem;
        }

        .name-input {
          width: 250px;
          padding: 0.35rem;
          background: var(--background);
          color: var(--foreground);
          border: 1px solid rgba(128,128,128,0.5);
          border-radius: 4px;
        }
        .copy-btn {
          background: rgba(128,128,128,0.1);
          border: 1px solid rgba(128,128,128,0.3);
          color: var(--foreground);
          padding: 0.35rem 0.75rem;
          border-radius: 4px;
          cursor: pointer;
          font-size: 0.8rem;
          font-weight: bold;
        }
        .copy-btn:hover {
          background: rgba(128,128,128,0.2);
        }
        .row-sold td:first-child {
          opacity: 0.6;
        }
        .row-sold td:first-child strong::after {
          content: ' (Sold)';
          font-size: 0.8em;
          color: #ef4444;
          font-weight: normal;
        }
        
        .new-badge {
          margin-left: 0.5rem;
          background: #3b82f6;
          color: white;
          padding: 0.1rem 0.4rem;
          border-radius: 4px;
          font-size: 0.7rem;
          font-weight: bold;
          text-transform: uppercase;
        }

        .tiny-copy-btn {
          background: transparent;
          border: none;
          cursor: pointer;
          font-size: 0.9rem;
          opacity: 0.5;
          padding: 0.2rem;
          border-radius: 4px;
          transition: opacity 0.2s, background 0.2s;
        }
        .tiny-copy-btn:hover {
          opacity: 1;
          background: rgba(128,128,128,0.1);
        }
        
        .progress-counter {
          background: rgba(34,197,94,0.1);
          color: #16a34a;
          border: 1px solid #16a34a;
          padding: 0.35rem 0.75rem;
          border-radius: 20px;
          font-weight: bold;
          font-size: 0.9rem;
        }

        .progress-details {
          position: relative;
          display: inline-block;
        }
        .progress-summary {
          cursor: pointer;
          background: var(--background);
          border: 1px solid rgba(128,128,128,0.5);
          padding: 0.25rem 0.5rem;
          border-radius: 6px;
          font-size: 0.85rem;
          font-weight: bold;
          list-style: none; /* Hide default arrow */
          user-select: none;
        }
        .progress-summary::-webkit-details-marker {
          display: none; /* Hide arrow in Safari */
        }
        .progress-0 { color: #ef4444; border-color: rgba(239,68,68,0.3); background: rgba(239,68,68,0.05); }
        .progress-25, .progress-50, .progress-75 { color: #f59e0b; border-color: rgba(245,158,11,0.3); background: rgba(245,158,11,0.05); }
        .progress-100 { color: #10b981; border-color: rgba(16,185,129,0.3); background: rgba(16,185,129,0.05); }

        .dropdown-menu {
          position: absolute;
          top: 110%;
          left: 0;
          z-index: 100;
          background: var(--background);
          border: 1px solid rgba(128,128,128,0.3);
          border-radius: 8px;
          padding: 0.75rem;
          box-shadow: 0 10px 25px rgba(0,0,0,0.2);
          width: 220px;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        .chk-label {
          font-size: 0.8rem;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 0.4rem;
          white-space: nowrap;
        }
        .chk-label:hover { opacity: 0.8; }
        .url-input-wrapper {
          display: flex;
          align-items: center;
          gap: 0.25rem;
        }
        .url-input {
          width: 140px;
          padding: 0.35rem;
          background: var(--background);
          color: var(--foreground);
          border: 1px solid rgba(128,128,128,0.5);
          border-radius: 4px;
          font-size: 0.8rem;
        }
        .link-btn {
          text-decoration: none;
          background: #3b82f6;
          color: white;
          width: 24px;
          height: 24px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 4px;
          font-weight: bold;
        }
        .link-btn:hover { background: #2563eb; }

        .row-warning {
          background-color: rgba(234, 179, 8, 0.1);
          border-left: 4px solid #eab308;
        }
        .leilao-badge {
          color: #eab308;
          font-size: 0.8rem;
          font-weight: bold;
        }
        .price-input {
          width: 100px;
          padding: 0.35rem;
          text-align: right;
          background: var(--background);
          color: var(--foreground);
          border: 1px solid rgba(128,128,128,0.5);
          border-radius: 4px;
        }
        .manual-input {
          border: 1px solid #3b82f6;
          outline: none;
        }
        .manual-input:focus {
          border-color: #2563eb;
          box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
        }
        .positive { color: #22c55e; }
        .negative { color: #ef4444; }
        .tax-owed { font-weight: bold; color: #ef4444; }
        .empty { text-align: center !important; opacity: 0.5; padding: 2rem !important; }
        .badge {
          padding: 0.25rem 0.5rem;
          border-radius: 4px;
          font-size: 0.8rem;
          font-weight: bold;
        }
        .badge.exempt { background: rgba(34,197,94,0.2); color: #22c55e; }
        .badge.taxed { background: rgba(239,68,68,0.2); color: #ef4444; }
        .badge.loss { background: rgba(128,128,128,0.2); color: var(--foreground); }
      `}</style>
    </div>
  );
}
