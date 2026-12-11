import { useState } from 'react';
import { post, ApiError } from '../lib/api';

const PRESETS: { name: string; app_package: string; title: string; body: string }[] = [
  { name: 'Google Pay – paid merchant', app_package: 'com.google.android.apps.nbu.paisa.user', title: 'Paid ₹250.00 to Swiggy', body: 'Payment successful via Google Pay' },
  { name: 'Google Pay – someone paid you', app_package: 'com.google.android.apps.nbu.paisa.user', title: 'Rahul Sharma paid you ₹1,500', body: 'Tap to view details' },
  { name: 'SuperPay – payment', app_package: 'com.superpay.app', title: 'Payment successful', body: 'You paid ₹89 to Uber India' },
  { name: 'PhonePe – sent to person', app_package: 'com.phonepe.app', title: 'Sent ₹500 to priya@okhdfcbank', body: 'Transaction successful' },
  { name: 'Bank SMS – debit', app_package: 'com.google.android.apps.messaging', title: 'HDFCBK', body: 'Rs.350.00 debited from A/c XX1234 on 08-12-26 to VPA zomato@icici. UPI Ref 6123. Avl Bal Rs.12,400.50' },
  { name: 'Promo (should be ignored)', app_package: 'com.google.android.apps.nbu.paisa.user', title: 'Cashback offer', body: 'Get up to ₹100 cashback on your next recharge!' },
  { name: 'OTP (should be ignored)', app_package: 'com.google.android.apps.messaging', title: 'HDFCBK', body: 'Your OTP is 482913 for ₹500 payment. Do not share.' },
];

const APPS = [
  ['com.google.android.apps.nbu.paisa.user', 'Google Pay'],
  ['com.superpay.app', 'SuperPay'],
  ['com.phonepe.app', 'PhonePe'],
  ['net.one97.paytm', 'Paytm'],
  ['com.google.android.apps.messaging', 'Bank SMS'],
];

interface Props {
  devToken: string | null;
  onIngested: () => void;
  onAuthExpired?: () => void;
}

export default function SimulatorPanel({ devToken, onIngested, onAuthExpired }: Props) {
  const [pkg, setPkg] = useState(APPS[0][0]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [out, setOut] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const payload = () => ({ app_package: pkg, title, body, received_at: new Date().toISOString() });

  async function run(kind: 'parse' | 'send') {
    setBusy(true);
    try {
      const init: RequestInit = devToken ? { headers: { 'X-Dev-Token': devToken } } : {};
      const r = kind === 'parse'
        ? await post('/dev/parse', payload(), init)
        : await post('/transactions/ingest-notification', payload(), init);
      setOut(r);
      if (kind === 'send') onIngested();
    } catch (e) {
      const apiErr = e as ApiError;
      if (apiErr.code === 'DEV_LOCKED') onAuthExpired?.();
      setOut({ error: apiErr.details ?? apiErr.message });
    } finally { setBusy(false); }
  }

  return (
    <div className="card-dark space-y-3 border-dashed border-[#523C14]">
      <div>
        <h3 className="font-medium text-[#F8FAFC]">
          Notification simulator{' '}
          <span className="ml-2 rounded border border-[#523C14] bg-[#282112] px-2 py-0.5 text-xs text-[#F59E0B]">super admin</span>
        </h3>
        <p className="text-sm text-[#94A3B8]">Paste raw notification text to test the parser. &ldquo;Send&rdquo; goes through the same ingestion path as a real phone.</p>
      </div>
      <select className="input" defaultValue="" onChange={(e) => {
        const p = PRESETS[Number(e.target.value)];
        if (p) { setPkg(p.app_package); setTitle(p.title); setBody(p.body); }
      }}>
        <option value="" disabled>Load an example…</option>
        {PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
      </select>
      <select className="input" value={pkg} onChange={(e) => setPkg(e.target.value)}>
        {APPS.map(([v, l]) => <option key={v} value={v}>{l} ({v})</option>)}
      </select>
      <input className="input" placeholder="Notification title" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className="input h-24" placeholder="Notification body" value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="flex gap-2">
        <button className="btn-ghost" disabled={busy || !(title || body)} onClick={() => run('parse')}>Test parser</button>
        <button className="btn-primary" disabled={busy || !(title || body)} onClick={() => run('send')}>Send as notification</button>
      </div>
      {out !== null && <pre className="max-h-64 overflow-auto rounded-lg border border-[#1F2A38] bg-[#0B1018] p-3 text-xs text-[#CBD5E1]">{JSON.stringify(out, null, 2)}</pre>}
    </div>
  );
}
