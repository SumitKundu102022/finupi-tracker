import { useCallback, useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { API_ORIGIN, api, del, post } from '../lib/api';
import type { DeviceKey } from '../lib/types';

export default function DeviceKeysPanel({ onKeysChanged }: { onKeysChanged?: (keys: DeviceKey[]) => void }) {
  const [keys, setKeys] = useState<DeviceKey[]>([]);
  const [label, setLabel] = useState('');
  const [secret, setSecret] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const serverBase = (import.meta.env.VITE_PUBLIC_API_URL || API_ORIGIN || window.location.origin).replace(/\/+$/, '');
  const apkUrl = (import.meta.env.VITE_ANDROID_APK_URL || '').trim();
  const endpoint = `${serverBase}/api/transactions/ingest-notification`;
  const pairUri = secret
    ? `findos://pair?url=${encodeURIComponent(serverBase)}&key=${encodeURIComponent(secret)}`
    : null;

  const load = useCallback(() => {
    api<{ keys: DeviceKey[] }>('/device-keys')
      .then((d) => { setKeys(d.keys); onKeysChanged?.(d.keys); })
      .catch((e: Error) => setError(e.message));
  }, [onKeysChanged]);
  useEffect(load, [load]);

  useEffect(() => {
    if (!pairUri) { setQrUrl(null); return; }
    let cancelled = false;
    QRCode.toDataURL(pairUri, { width: 200, margin: 1 })
      .then((url) => { if (!cancelled) setQrUrl(url); })
      .catch(() => { if (!cancelled) setQrUrl(null); });
    return () => { cancelled = true; };
  }, [pairUri]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCopied(false);
    try {
      const r = await post<{ key: { secret: string } }>('/device-keys', { label });
      setSecret(r.key.secret);
      setLabel('');
      load();
    } catch (err) { setError((err as Error).message); }
  }

  async function revoke(id: string) {
    if (!confirm('Revoke this key? The phone using it will stop syncing.')) return;
    setError(null);
    try {
      await post(`/device-keys/${id}/revoke`);
      load();
    } catch (err) { setError((err as Error).message); }
  }

  async function remove(id: string) {
    if (!confirm('Delete this revoked key from the list?')) return;
    setError(null);
    try {
      await del(`/device-keys/${id}`);
      load();
    } catch (err) { setError((err as Error).message); }
  }

  async function copyKey(val: string) {
    await navigator.clipboard.writeText(val);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-medium">Phone sync keys (FinDos)</h3>
          <p className="text-sm text-slate-500">Create a key per Android phone and pair it via QR code or one-tap link.</p>
        </div>
        {apkUrl ? (
          <a href={apkUrl} target="_blank" rel="noreferrer" className="btn-primary whitespace-nowrap">
            Download FinDos APK
          </a>
        ) : (
          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-500">
            APK source in <code>android/</code>
          </span>
        )}
      </div>

      <ol className="list-inside list-decimal space-y-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
        <li>Install the <strong>FinDos</strong> Android app and tap <strong>Grant notification access</strong>.</li>
        <li>Create a key below for your phone.</li>
        <li>Scan the QR code in FinDos (or tap <strong>Open in FinDos</strong> if browsing on your phone).</li>
      </ol>

      <form onSubmit={create} className="flex gap-2">
        <input className="input" placeholder="e.g. Pixel 8" value={label} onChange={(e) => setLabel(e.target.value)} required maxLength={60} />
        <button className="btn-primary whitespace-nowrap">Create key</button>
      </form>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {secret && pairUri && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
          <p className="font-medium text-amber-900">Pair FinDos now — this key won&apos;t be shown again.</p>
          <div className="mt-3 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            {qrUrl && (
              <div className="shrink-0 rounded-lg border border-amber-200 bg-white p-2">
                <img src={qrUrl} alt="FinDos pairing QR code" className="h-40 w-40" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-xs text-amber-900">
                Open <strong>FinDos</strong> on your phone and tap <strong>Scan QR Code</strong>, or copy the key manually:
              </p>
              <code className="block break-all rounded bg-white p-2 text-xs text-slate-800">{secret}</code>
              <div className="flex flex-wrap gap-2">
                <a href={pairUri} className="btn-primary text-xs">Open in FinDos</a>
                <button type="button" className="btn-ghost text-xs" onClick={() => copyKey(secret)}>
                  {copied ? 'Copied!' : 'Copy key'}
                </button>
                <button type="button" className="btn-ghost text-xs" onClick={() => setSecret(null)}>Done</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* <p className="text-xs text-slate-500">
        Ingest endpoint: <code className="break-all">{endpoint}</code>
      </p> */}

      <ul className="divide-y divide-slate-100 text-sm">
        {keys.map((k) => (
          <li key={k.id} className="flex items-center justify-between gap-3 py-2">
            <div>
              <p className="font-medium">{k.label} <span className="font-mono text-xs text-slate-400">{k.key_prefix}…</span></p>
              <p className="text-xs text-slate-500">
                {k.revoked_at ? 'Revoked' : k.last_used_at ? `Last used ${new Date(k.last_used_at).toLocaleString()}` : 'Never used'}
              </p>
            </div>
            {k.revoked_at ? (
              <button type="button" className="btn-ghost text-red-600" onClick={() => remove(k.id)}>Delete</button>
            ) : (
              <button type="button" className="btn-ghost text-red-600" onClick={() => revoke(k.id)}>Revoke</button>
            )}
          </li>
        ))}
        {keys.length === 0 && <li className="py-2 text-slate-400">No key has been created yet.</li>}
      </ul>
    </div>
  );
}
