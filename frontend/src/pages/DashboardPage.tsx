import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { monthLabel } from '../lib/format';
import type { Dashboard } from '../lib/types';
import KpiCards from '../components/KpiCards';
import Charts from '../components/Charts';
import TransactionsTable from '../components/TransactionsTable';
import MonthlySetupModal from '../components/MonthlySetupModal';
import DeviceKeysPanel from '../components/DeviceKeysPanel';
import SimulatorPanel from '../components/SimulatorPanel';

const POLL_MS = 10_000;

export default function DashboardPage() {
  const { user, signOut } = useAuth();
  const [data, setData] = useState<Dashboard | null>(null);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(false);
  const [devMode, setDevMode] = useState(() => localStorage.getItem('upi_dev') === '1');
  const [devAvailable, setDevAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    api<{ dev_simulator: boolean }>('/meta').then((m) => setDevAvailable(m.dev_simulator)).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<Dashboard>('/dashboard')
      .then((d) => { if (!cancelled) { setData(d); setError(null); } })
      .catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [tick]);

  // Near-real-time: re-poll while the tab is visible so phone notifications show up on their own.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const toggleDev = () => {
    const next = !devMode;
    setDevMode(next);
    localStorage.setItem('upi_dev', next ? '1' : '0');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Hi, {user?.name}</h1>
          <p className="text-sm text-slate-500">{data ? monthLabel(data.month_year) : ' '}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data && !data.needs_setup && <button className="btn-ghost" onClick={() => setEditing(true)}>Edit month setup</button>}
          {devAvailable && (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={devMode} onChange={toggleDev} /> Developer mode
            </label>
          )}
          <button className="btn-ghost" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {data && !data.needs_setup && data.kpis && (
        <>
          <KpiCards kpis={data.kpis} />
          <Charts data={data} />
        </>
      )}

      <TransactionsTable refreshKey={tick} onChanged={refresh} />

      <div className={`grid gap-4 ${devAvailable && devMode ? 'lg:grid-cols-2' : ''}`}>
        <DeviceKeysPanel />
        {devAvailable && devMode && <SimulatorPanel onIngested={refresh} />}
      </div>

      {data?.needs_setup && <MonthlySetupModal monthYear={data.month_year} onSaved={refresh} />}
      {editing && data && !data.needs_setup && (
        <MonthlySetupModal
          monthYear={data.month_year}
          initial={data.config}
          dismissible
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); refresh(); }}
        />
      )}
    </div>
  );
}
