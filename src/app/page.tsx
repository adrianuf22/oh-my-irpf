import Dashboard from '../components/Dashboard';

export const metadata = {
  title: 'B3 Tax Calculator',
  description: 'Calculate your IRPF taxes for B3 swing trades easily',
};

export default function Home() {
  return (
    <main>
      <header className="hero">
        <h1>B3 Tax Calculator</h1>
        <p>Easily calculate your Preço Médio and Swing Trade Taxes for IRPF</p>
      </header>
      
      <Dashboard />
    </main>
  );
}
