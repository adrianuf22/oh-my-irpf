'use client';
import { useState } from 'react';

export default function UploadArea({ onUpload }: { onUpload: (txCsv: string, splitCsv: string, eventsCsv: string, balanceCsv: string, year: number) => void }) {
  const [txFile, setTxFile] = useState<File | null>(null);
  const [splitFile, setSplitFile] = useState<File | null>(null);
  const [eventsFile, setEventsFile] = useState<File | null>(null);
  const [balanceFile, setBalanceFile] = useState<File | null>(null);
  const [targetYear, setTargetYear] = useState<number>(new Date().getFullYear() - 1);

  const handleProcess = async () => {
    if (!txFile || !splitFile || !eventsFile || !balanceFile) {
      alert('Please upload all four CSV files (Transactions, Split-Reverse, Events-B3, Balance).');
      return;
    }

    const txText = await txFile.text();
    const splitText = await splitFile.text();
    const eventsText = await eventsFile.text();
    const balanceText = await balanceFile.text();
    onUpload(txText, splitText, eventsText, balanceText, targetYear);
  };

  return (
    <div className="upload-container">
      <h2>Upload B3 Data</h2>
      <p>Upload your exported B3 Transactions, Events, and Balance CSV files.</p>
      
      <div className="target-year-box">
        <label>
          <strong>Tax Declaration Year:</strong>
          <input 
            type="number" 
            value={targetYear}
            onChange={e => setTargetYear(Number(e.target.value))}
            className="year-input"
          />
        </label>
        <p className="year-hint">All records after this year will be ignored.</p>
      </div>

      <div className="upload-grid">
        <div className="upload-box">
          <label>
            <strong>Transactions CSV</strong> (Negociação)
            <input 
              type="file" 
              accept=".csv" 
              onChange={e => setTxFile(e.target.files?.[0] || null)}
            />
          </label>
          {txFile && <span className="file-name">Selected: {txFile.name}</span>}
        </div>

        <div className="upload-box">
          <label>
            <strong>Split/Reverse CSV</strong> (Old Eventos)
            <input 
              type="file" 
              accept=".csv" 
              onChange={e => setSplitFile(e.target.files?.[0] || null)}
            />
          </label>
          {splitFile && <span className="file-name">Selected: {splitFile.name}</span>}
        </div>

        <div className="upload-box">
          <label>
            <strong>Events-B3 CSV</strong> (New Eventos)
            <input 
              type="file" 
              accept=".csv" 
              onChange={e => setEventsFile(e.target.files?.[0] || null)}
            />
          </label>
          {eventsFile && <span className="file-name">Selected: {eventsFile.name}</span>}
        </div>

        <div className="upload-box">
          <label>
            <strong>Balance CSV</strong> (Posição)
            <input 
              type="file" 
              accept=".csv" 
              onChange={e => setBalanceFile(e.target.files?.[0] || null)}
            />
          </label>
          {balanceFile && <span className="file-name">Selected: {balanceFile.name}</span>}
        </div>
      </div>

      <button className="process-btn" onClick={handleProcess}>
        Calculate Taxes
      </button>

      <style jsx>{`
        .upload-container {
          background: var(--foreground);
          color: var(--background);
          padding: 2rem;
          border-radius: 12px;
          margin-bottom: 2rem;
          text-align: center;
          box-shadow: 0 4px 20px rgba(0,0,0,0.1);
        }
        h2 { margin-bottom: 0.5rem; }
        p { margin-bottom: 1.5rem; opacity: 0.8; }
        
        .target-year-box {
          margin-bottom: 2rem;
          padding: 1.5rem;
          background: rgba(0,0,0,0.05);
          border-radius: 8px;
        }
        
        @media (prefers-color-scheme: dark) {
          .target-year-box { background: rgba(255,255,255,0.1); }
        }

        .year-input {
          padding: 0.5rem;
          font-size: 1.2rem;
          margin-left: 1rem;
          border-radius: 4px;
          border: 1px solid #ccc;
          width: 100px;
          text-align: center;
        }
        
        .year-hint {
          font-size: 0.85rem;
          margin-top: 0.5rem;
          margin-bottom: 0;
          opacity: 0.7;
        }

        .upload-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 1rem;
          margin-bottom: 1.5rem;
        }

        @media (max-width: 768px) {
          .upload-grid {
            grid-template-columns: 1fr;
          }
        }

        .upload-box {
          padding: 1.5rem;
          border: 2px dashed rgba(255,255,255,0.3);
          border-radius: 8px;
          display: flex;
          flex-direction: column;
          align-items: center;
          transition: border-color 0.2s;
          height: 100%;
        }
        .upload-box:hover {
          border-color: rgba(255,255,255,0.7);
        }
        @media (prefers-color-scheme: light) {
          .upload-box { border-color: rgba(0,0,0,0.2); }
          .upload-box:hover { border-color: rgba(0,0,0,0.5); }
        }
        input[type="file"] {
          margin-top: 0.5rem;
        }
        .file-name {
          margin-top: 0.5rem;
          font-size: 0.9rem;
          color: #4ade80;
        }
        .process-btn {
          background: #3b82f6;
          color: white;
          border: none;
          padding: 1rem 2rem;
          font-size: 1.1rem;
          font-weight: bold;
          border-radius: 8px;
          cursor: pointer;
          transition: background 0.2s, transform 0.1s;
          width: 100%;
          max-width: 300px;
        }
        .process-btn:hover {
          background: #2563eb;
        }
        .process-btn:active {
          transform: scale(0.98);
        }
      `}</style>
    </div>
  );
}
