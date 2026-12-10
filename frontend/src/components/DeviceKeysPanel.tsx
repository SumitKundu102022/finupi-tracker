import { useCallback, useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { API_ORIGIN, api, del, post } from '../lib/api';
import type { DeviceKey } from '../lib/types';
import ConfirmModal from './ConfirmModal';

interface Props {
  onKeysChanged?: (keys: DeviceKey[]) => void;
  showIngestEndpoint?: boolean;
}

export default function DeviceKeysPanel({ onKeysChanged, showIngestEndpoint = false }: Props) {
  const [keys, setKeys] = useState<DeviceKey[]>([]);
  const [label, setLabel] = useState('');
  const [secret, setSecret] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ kind: 'revoke' | 'delete'; key: DeviceKey } | null>(null);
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
    setBusy(true);
    try {
      const r = await post<{ key: { secret: string } }>('/device-keys', { label });
      setSecret(r.key.secret);
      setLabel('');
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmKeyAction() {
    if (!pendingAction) return;
    setActionBusy(true);
    setError(null);
    try {
      if (pendingAction.kind === 'revoke') {
        await post(`/device-keys/${pendingAction.key.id}/revoke`);
      } else {
        await del(`/device-keys/${pendingAction.key.id}`);
      }
      setPendingAction(null);
      load();
    } catch (err) {
      setError((err as Error).message);
      setPendingAction(null);
    } finally {
      setActionBusy(false);
    }
  }

  async function copyKey(val: string) {
    await navigator.clipboard.writeText(val);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function copyEndpoint() {
    await navigator.clipboard.writeText(endpoint);
    setCopiedEndpoint(true);
    setTimeout(() => setCopiedEndpoint(false), 2000);
  }

  const activeCount = keys.filter((k) => !k.revoked_at).length;

  return (
    <div className="card space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-900">Phone sync keys (FinDos)</h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
              {activeCount} active
            </span>
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            Create a key per Android phone and pair it via QR code or one-tap link.
          </p>
        </div>

        {apkUrl ? (
          <a
            href={apkUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
              <path d="M10.75 2.75a.75.75 0 00-1.5 0v8.614L6.295 8.235a.75.75 0 10-1.09 1.03l4.25 4.5a.75.75 0 001.09 0l4.25-4.5a.75.75 0 00-1.09-1.03l-2.955 3.129V2.75z" />
              <path d="M3.5 12.75a.75.75 0 00-1.5 0v2.5A2.75 2.75 0 004.75 18h10.5A2.75 2.75 0 0018 15.25v-2.5a.75.75 0 00-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5z" />
            </svg>
            Download FinDos APK
          </a>
        ) : (
          <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-500">
            APK source in <code>android/</code>
          </span>
        )}
      </div>

      {/* Setup Steps */}
      <ol className="space-y-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/75 p-3.5 text-xs text-slate-600">
        <li className="flex items-start gap-2">
          <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-700">1</span>
          <span>Install the <strong>FinDos</strong> Android app and tap <strong>Grant notification access</strong>.</span>
        </li>
        <li className="flex items-start gap-2">
          <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-700">2</span>
          <span>Create a key below for your phone.</span>
        </li>
        <li className="flex items-start gap-2">
          <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-700">3</span>
          <span>Scan the QR code in FinDos (or tap <strong>Open in FinDos</strong> if browsing on your phone).</span>
        </li>
      </ol>

      {/* Create Key Toolbar */}
      <form onSubmit={create} className="rounded-2xl border border-slate-200/80 bg-slate-50/75 p-3">
        <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Device label
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <svg viewBox="0 0 20 20" fill="currentColor" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true">
              <path d="M8 16.25a.75.75 0 01.75-.75h2.5a.75.75 0 010 1.5h-2.5a.75.75 0 01-.75-.75z" />
              <path fillRule="evenodd" d="M4 4a3 3 0 013-3h6a3 3 0 013 3v12a3 3 0 01-3 3H7a3 3 0 01-3-3V4zm4-1.5v.75c0 .414.336.75.75.75h2.5a.75.75 0 00.75-.75V2.5h1A1.5 1.5 0 0114.5 4v12a1.5 1.5 0 01-1.5 1.5H7A1.5 1.5 0 015.5 16V4A1.5 1.5 0 017 2.5h1z" clipRule="evenodd" />
            </svg>
            <input
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
              placeholder="e.g. Pixel 8, OnePlus 12…"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
              maxLength={60}
            />
          </div>
          <button
            type="submit"
            disabled={busy || !label.trim()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>+</span>
            <span>{busy ? 'Creating…' : 'Create key'}</span>
          </button>
        </div>
      </form>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}

      {/* QR Pairing Reveal Box */}
      {secret && pairUri && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-sm">
          <p className="font-semibold text-amber-900">Pair FinDos now — this key won&apos;t be shown again.</p>
          <div className="mt-3 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            {qrUrl && (
              <div className="shrink-0 rounded-xl border border-amber-200 bg-white p-2.5 shadow-sm">
                <img src={qrUrl} alt="FinDos pairing QR code" className="h-40 w-40" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-2.5">
              <p className="text-xs text-amber-900">
                Open <strong>FinDos</strong> on your phone and tap <strong>Scan QR Code</strong>, or copy the key manually:
              </p>
              <code className="block break-all rounded-xl border border-amber-200/80 bg-white px-3 py-2 font-mono text-xs text-slate-800">{secret}</code>
              <div className="flex flex-wrap gap-2">
                <a
                  href={pairUri}
                  className="inline-flex h-9 items-center justify-center rounded-xl bg-indigo-600 px-3.5 text-xs font-medium text-white shadow-sm transition hover:bg-indigo-700"
                >
                  Open in FinDos
                </a>
                <button
                  type="button"
                  onClick={() => copyKey(secret)}
                  className="inline-flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
                >
                  {copied ? 'Copied!' : 'Copy key'}
                </button>
                <button
                  type="button"
                  onClick={() => setSecret(null)}
                  className="inline-flex h-9 items-center justify-center rounded-xl border border-transparent px-3 text-xs font-medium text-slate-600 transition hover:bg-amber-100"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Ingest Endpoint: visible only when Super Admin Developer Mode is enabled */}
      {showIngestEndpoint && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3.5 py-2.5 text-xs">
          <div className="min-w-0 flex-1">
            <span className="mr-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
              Dev
            </span>
            <span className="font-medium text-slate-600">Ingest endpoint: </span>
            <code className="break-all font-mono text-slate-800">{endpoint}</code>
          </div>
          <button
            type="button"
            onClick={copyEndpoint}
            className="shrink-0 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-amber-100/60"
          >
            {copiedEndpoint ? 'Copied!' : 'Copy URL'}
          </button>
        </div>
      )}

      {/* Keys List */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <ul className="divide-y divide-slate-100 text-sm">
          {keys.map((k) => {
            const isRevoked = Boolean(k.revoked_at);
            const dotClass = isRevoked
              ? 'bg-slate-300'
              : k.last_used_at
              ? 'bg-emerald-500'
              : 'bg-amber-400';
            return (
              <li key={k.id} className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50/80">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium text-slate-900">{k.label}</p>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-500">
                        {k.key_prefix}…
                      </span>
                      {isRevoked && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          Revoked
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {isRevoked
                        ? `Revoked on ${new Date(k.revoked_at!).toLocaleDateString('en-IN')}`
                        : k.last_used_at
                        ? `Last used ${new Date(k.last_used_at).toLocaleString('en-IN')}`
                        : 'Never used'}
                    </p>
                  </div>
                </div>
                {isRevoked ? (
                  <button
                    type="button"
                    onClick={() => setPendingAction({ kind: 'delete', key: k })}
                    className="inline-flex h-8 shrink-0 items-center rounded-xl border border-red-200 bg-red-50/70 px-3 text-xs font-medium text-red-700 transition hover:bg-red-100"
                  >
                    Delete
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPendingAction({ kind: 'revoke', key: k })}
                    className="inline-flex h-8 shrink-0 items-center rounded-xl border border-amber-200 bg-amber-50/70 px-3 text-xs font-medium text-amber-800 transition hover:bg-amber-100"
                  >
                    Revoke
                  </button>
                )}
              </li>
            );
          })}
          {keys.length === 0 && (
            <li className="px-4 py-8 text-center">
              <p className="text-sm font-medium text-slate-700">No key has been created yet.</p>
              <p className="mt-1 text-xs text-slate-400">Enter your phone name above and click Create key to generate a pairing QR code.</p>
            </li>
          )}
        </ul>
      </div>

      <ConfirmModal
        open={Boolean(pendingAction)}
        tone={pendingAction?.kind === 'revoke' ? 'warning' : 'danger'}
        title={pendingAction?.kind === 'revoke' ? 'Revoke phone sync key?' : 'Delete revoked key?'}
        message={
          pendingAction?.kind === 'revoke'
            ? 'The phone using this key will immediately stop syncing new UPI and bank SMS notifications.'
            : 'This permanently removes the revoked key from your Phone sync keys list. Existing transactions are kept.'
        }
        confirmLabel={pendingAction?.kind === 'revoke' ? 'Revoke key' : 'Delete key'}
        busy={actionBusy}
        onConfirm={confirmKeyAction}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
