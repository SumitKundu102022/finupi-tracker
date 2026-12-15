import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { AnimatePresence, motion } from 'framer-motion';
import { API_ORIGIN, api, del, post } from '../lib/api';
import { fadeInUp, fastStaggerContainer, skeletonCrossfade, staggerItem, tactileProps } from '../lib/motion';
import type { DeviceKey } from '../lib/types';
import ConfirmModal from './ConfirmModal';
import { DeviceKeysSkeleton } from './Skeleton';

interface Props {
  refreshKey?: number;
  onKeysChanged?: (keys: DeviceKey[]) => void;
  showIngestEndpoint?: boolean;
}

export default function DeviceKeysPanel({ refreshKey, onKeysChanged, showIngestEndpoint = false }: Props) {
  const [keys, setKeys] = useState<DeviceKey[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(true);
  const [label, setLabel] = useState('');
  const [secret, setSecret] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);
  const [pairingCode, setPairingCode] = useState<{ code: string; expiresAt: number; email: string } | null>(null);
  const [pairSuccess, setPairSuccess] = useState(false);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const pairingSeqRef = useRef(0);
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ kind: 'revoke' | 'grant' | 'delete'; key: DeviceKey } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const serverBase = (import.meta.env.VITE_PUBLIC_API_URL || API_ORIGIN || window.location.origin).replace(/\/+$/, '');
  const apkUrl = (import.meta.env.VITE_ANDROID_APK_URL || '').trim();
  const endpoint = `${serverBase}/api/transactions/ingest-notification`;
  const pairUri = secret
    ? `findos://pair?url=${encodeURIComponent(serverBase)}&key=${encodeURIComponent(secret)}`
    : null;

  const load = useCallback(() => {
    const seqAtStart = pairingSeqRef.current;
    api<{ keys: DeviceKey[]; active_pairing_expires_at?: string | null }>('/device-keys')
      .then((d) => {
        setKeys(d.keys);
        onKeysChanged?.(d.keys);
        setError(null);
        if (pairingSeqRef.current === seqAtStart && d.active_pairing_expires_at === null) {
          setPairingCode((prev) => {
            if (prev) setPairSuccess(true);
            return null;
          });
        }
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingKeys(false));
  }, [onKeysChanged]);
  useEffect(() => {
    load();
  }, [load, refreshKey]);

  // Fast poll while waiting for a 6-char pairing code so it disappears immediately once claimed.
  useEffect(() => {
    if (!pairingCode) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 2500);
    return () => clearInterval(id);
  }, [pairingCode, load]);

  useEffect(() => {
    if (!pairSuccess) return;
    const id = setTimeout(() => setPairSuccess(false), 4500);
    return () => clearTimeout(id);
  }, [pairSuccess]);

  useEffect(() => {
    if (!pairUri) { setQrUrl(null); return; }
    let cancelled = false;
    QRCode.toDataURL(pairUri, { width: 280, margin: 3, errorCorrectionLevel: 'M' })
      .then((url) => { if (!cancelled) setQrUrl(url); })
      .catch(() => { if (!cancelled) setQrUrl(null); });
    return () => { cancelled = true; };
  }, [pairUri]);

  useEffect(() => {
    if (!pairingCode) { setSecondsLeft(0); return; }
    const update = () => {
      const rem = Math.max(0, Math.ceil((pairingCode.expiresAt - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem === 0) setPairingCode(null);
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [pairingCode]);

  async function generatePairingCode() {
    const reqSeq = ++pairingSeqRef.current;
    setError(null);
    setPairSuccess(false);
    setCopiedCode(false);
    setPairingBusy(true);
    try {
      const r = await post<{ code: string; expires_at: string; email: string }>('/auth/device-pairing-code');
      if (pairingSeqRef.current === reqSeq) {
        setPairingCode({ code: r.code, expiresAt: new Date(r.expires_at).getTime(), email: r.email });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPairingBusy(false);
    }
  }

  async function copyPairingCode() {
    if (!pairingCode) return;
    await navigator.clipboard.writeText(pairingCode.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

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
      } else if (pendingAction.kind === 'grant') {
        await post(`/device-keys/${pendingAction.key.id}/grant`);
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
    <div className="card-dark space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold text-[#F8FAFC]">Phone sync keys</h2>
            <span className="rounded-full border border-[#243142] bg-[#18212E] px-2.5 py-0.5 text-xs font-medium text-[#94A3B8] tabular-nums">
              {activeCount} active
            </span>
          </div>
          <p className="mt-0.5 text-sm text-[#94A3B8]">
            Create a key per Android phone and pair it via QR code or one-tap link.
          </p>
        </div>

        {apkUrl ? (
          <motion.a
            href={apkUrl}
            target="_blank"
            rel="noreferrer"
            {...tactileProps()}
            className="inline-flex h-10 w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#10B981] px-4 text-sm font-semibold text-[#052E16] shadow-sm shadow-[#10B981]/20 transition-colors hover:bg-[#34D399] sm:w-auto"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
              <path d="M10.75 2.75a.75.75 0 00-1.5 0v8.614L6.295 8.235a.75.75 0 10-1.09 1.03l4.25 4.5a.75.75 0 001.09 0l4.25-4.5a.75.75 0 00-1.09-1.03l-2.955 3.129V2.75z" />
              <path d="M3.5 12.75a.75.75 0 00-1.5 0v2.5A2.75 2.75 0 004.75 18h10.5A2.75 2.75 0 0018 15.25v-2.5a.75.75 0 00-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5z" />
            </svg>
            Download FinDos APK
          </motion.a>
        ) : (
          <span className="self-start rounded-xl border border-[#243142] bg-[#0F1620] px-3 py-1.5 text-xs font-medium text-[#94A3B8]">
            APK source in <code>android/</code>
          </span>
        )}
      </div>

      {/* Setup Steps */}
      <ol className="space-y-1.5 rounded-2xl border border-[#1F2A38] bg-[#0F1620] p-3.5 text-xs text-[#94A3B8]">
        <li className="flex items-start gap-2">
          <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border border-[#124E3B] bg-[#0E2E24] text-[10px] font-bold text-[#10B981]">1</span>
          <span>Install the <strong className="text-[#F8FAFC]">FinDos</strong> Android app and tap <strong className="text-[#F8FAFC]">Grant notification access</strong>.</span>
        </li>
        <li className="flex items-start gap-2">
          <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border border-[#124E3B] bg-[#0E2E24] text-[10px] font-bold text-[#10B981]">2</span>
          <span>Create a key below for your phone.</span>
        </li>
        <li className="flex items-start gap-2">
          <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border border-[#124E3B] bg-[#0E2E24] text-[10px] font-bold text-[#10B981]">3</span>
          <span>Open <strong className="text-[#F8FAFC]">FinDos</strong> on Android and sign in with your FinDos email &amp; password, generate a <strong className="text-[#F8FAFC]">6-char pairing code</strong>, or scan a key QR below.</span>
        </li>
      </ol>

      {/* Quick One-Time Pairing Code Card (Approach A) */}
      <div className="rounded-2xl border border-[#1F2A38] bg-[#0F1620] p-3.5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">Quick 6-char Pairing Code</p>
            <p className="mt-0.5 text-xs text-[#64748B]">Link Android without typing your password — single-use, expires in 5 minutes.</p>
          </div>
          <motion.button
            type="button"
            disabled={pairingBusy}
            onClick={generatePairingCode}
            {...tactileProps(pairingBusy)}
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl border border-[#124E3B] bg-[#0E2E24] px-3.5 text-xs font-semibold text-[#10B981] transition-colors hover:bg-[#133D2F] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pairingBusy ? 'Generating…' : pairingCode ? 'Regenerate code' : 'Generate Pairing Code'}
          </motion.button>
        </div>

        <AnimatePresence mode="wait">
          {pairingCode && secondsLeft > 0 ? (
            <motion.div
              key="pairing-code-box"
              variants={fadeInUp}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#124E3B] bg-[#0E2E24]/50 px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <code className="font-mono text-lg font-bold tracking-[0.25em] text-[#10B981]">{pairingCode.code}</code>
                  <span className="rounded-full border border-[#124E3B] bg-[#0F1620] px-2 py-0.5 text-[11px] font-medium text-[#94A3B8] tabular-nums">
                    {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                  Enter <span className="font-medium text-[#F8FAFC]">{pairingCode.email}</span> and this code in FinDos on Android.
                </p>
              </div>
              <motion.button
                type="button"
                onClick={copyPairingCode}
                {...tactileProps()}
                className="inline-flex h-8 shrink-0 items-center rounded-lg border border-[#243142] bg-[#161E29] px-3 text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-[#1E293B]"
              >
                {copiedCode ? 'Copied!' : 'Copy code'}
              </motion.button>
            </motion.div>
          ) : pairSuccess ? (
            <motion.div
              key="pairing-success-box"
              variants={fadeInUp}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="mt-3 flex items-center gap-2 rounded-xl border border-[#124E3B] bg-[#0E2E24]/50 px-3.5 py-2.5 text-xs font-medium text-[#10B981]"
            >
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              <span>Phone connected! Pairing code cleared automatically.</span>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {/* Create Key Toolbar */}
      <form onSubmit={create} className="rounded-2xl border border-[#1F2A38] bg-[#0F1620] p-3">
        <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
          Device label
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <svg viewBox="0 0 20 20" fill="currentColor" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" aria-hidden="true">
              <path d="M8 16.25a.75.75 0 01.75-.75h2.5a.75.75 0 010 1.5h-2.5a.75.75 0 01-.75-.75z" />
              <path fillRule="evenodd" d="M4 4a3 3 0 013-3h6a3 3 0 013 3v12a3 3 0 01-3 3H7a3 3 0 01-3-3V4zm4-1.5v.75c0 .414.336.75.75.75h2.5a.75.75 0 00.75-.75V2.5h1A1.5 1.5 0 0114.5 4v12a1.5 1.5 0 01-1.5 1.5H7A1.5 1.5 0 015.5 16V4A1.5 1.5 0 017 2.5h1z" clipRule="evenodd" />
            </svg>
            <input
              className="h-10 w-full rounded-xl border border-[#243142] bg-[#131A24] pl-9 pr-3 text-sm text-[#F8FAFC] outline-none transition placeholder:text-[#64748B] hover:border-[#334155] focus:border-[#10B981] focus:ring-4 focus:ring-[#10B981]/15"
              placeholder="e.g. Pixel 8, OnePlus 12…"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
              maxLength={60}
            />
          </div>
          <motion.button
            type="submit"
            disabled={busy || !label.trim()}
            {...tactileProps(busy || !label.trim())}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#10B981] px-4 text-sm font-semibold text-[#052E16] shadow-sm shadow-[#10B981]/20 transition-colors hover:bg-[#34D399] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>+</span>
            <span>{busy ? 'Creating…' : 'Create key'}</span>
          </motion.button>
        </div>
      </form>

      {error && <p role="alert" className="rounded-xl border border-[#4C1D24] bg-[#2A161B] px-3.5 py-2.5 text-sm text-[#F87171]">{error}</p>}

      {/* QR Pairing Reveal Box */}
      <AnimatePresence>
        {secret && pairUri && (
          <motion.div
            key="pair-reveal"
            variants={fadeInUp}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="rounded-2xl border border-[#124E3B] bg-[#0E2E24]/50 p-4 text-sm"
          >
            <p className="font-semibold text-[#F8FAFC]">Pair FinDos now — this key won&apos;t be shown again.</p>
            <div className="mt-3 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              {qrUrl && (
                <div className="shrink-0 rounded-xl border border-[#1F2A38] bg-white p-2.5 shadow-sm">
                  <img src={qrUrl} alt="FinDos pairing QR code" className="h-40 w-40" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-2.5">
                <p className="text-xs text-[#CBD5E1]">
                  Open <strong className="text-[#F8FAFC]">FinDos</strong> on your phone and tap <strong className="text-[#F8FAFC]">Scan QR Code</strong>, or copy the key manually:
                </p>
                <code className="block break-all rounded-xl border border-[#1F2A38] bg-[#0F1620] px-3 py-2 font-mono text-xs text-[#10B981]">{secret}</code>
                <div className="flex flex-wrap gap-2">
                  <motion.a
                    href={pairUri}
                    {...tactileProps()}
                    className="inline-flex h-9 items-center justify-center rounded-xl bg-[#10B981] px-3.5 text-xs font-semibold text-[#052E16] shadow-sm transition-colors hover:bg-[#34D399]"
                  >
                    Open in FinDos
                  </motion.a>
                  <motion.button
                    type="button"
                    onClick={() => copyKey(secret)}
                    {...tactileProps()}
                    className="inline-flex h-9 items-center justify-center rounded-xl border border-[#243142] bg-[#161E29] px-3.5 text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-[#1E293B]"
                  >
                    {copied ? 'Copied!' : 'Copy key'}
                  </motion.button>
                  <button
                    type="button"
                    onClick={() => setSecret(null)}
                    className="inline-flex h-9 items-center justify-center rounded-xl border border-transparent px-3 text-xs font-medium text-[#94A3B8] transition hover:bg-[#18212E] hover:text-[#F8FAFC]"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Ingest Endpoint: visible only when Super Admin Developer Mode is enabled */}
      <AnimatePresence>
        {showIngestEndpoint && (
          <motion.div
            key="ingest-endpoint"
            variants={fadeInUp}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#523C14] bg-[#282112]/60 px-3.5 py-2.5 text-xs"
          >
            <div className="min-w-0 flex-1">
              <span className="mr-2 rounded border border-[#523C14] bg-[#282112] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#F59E0B]">
                Dev
              </span>
              <span className="font-medium text-[#94A3B8]">Ingest endpoint: </span>
              <code className="break-all font-mono text-[#F8FAFC]">{endpoint}</code>
            </div>
            <motion.button
              type="button"
              onClick={copyEndpoint}
              {...tactileProps()}
              className="shrink-0 rounded-lg border border-[#523C14] bg-[#18212E] px-2.5 py-1 text-[11px] font-medium text-[#F59E0B] transition-colors hover:bg-[#282112]"
            >
              {copiedEndpoint ? 'Copied!' : 'Copy URL'}
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Keys List */}
      <AnimatePresence mode="wait">
        {loadingKeys ? (
          <motion.div key="keys-skeleton" variants={skeletonCrossfade} initial="hidden" animate="visible" exit="exit">
            <DeviceKeysSkeleton />
          </motion.div>
        ) : (
          <motion.div
            key="keys-content"
            variants={fadeInUp}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="overflow-hidden rounded-2xl border border-[#1F2A38] bg-[#0F1620]"
          >
            <motion.ul variants={fastStaggerContainer} initial="hidden" animate="visible" className="divide-y divide-[#1F2A38] text-sm">
              {keys.map((k) => {
                const isRevoked = Boolean(k.revoked_at);
                const state = k.sync_state ?? (k.last_used_at ? 'active' : 'waiting');
                const dotClass = isRevoked
                  ? 'bg-[#64748B]'
                  : state === 'active'
                  ? 'bg-[#10B981]'
                  : state === 'disconnected'
                  ? 'bg-[#EF4444]'
                  : 'bg-[#F59E0B]';
                const statusPill = isRevoked
                  ? { label: 'Revoked', cls: 'border-[#243142] bg-[#18212E] text-[#94A3B8]' }
                  : state === 'active'
                  ? { label: 'Active', cls: 'border-[#124E3B] bg-[#0E2E24] text-[#10B981]' }
                  : state === 'paused'
                  ? { label: 'Paused', cls: 'border-[#523C14] bg-[#282112] text-[#F59E0B]' }
                  : state === 'disconnected'
                  ? { label: 'Disconnected', cls: 'border-[#4C1D24] bg-[#2A161B] text-[#F87171]' }
                  : { label: 'Waiting', cls: 'border-[#523C14] bg-[#282112] text-[#F59E0B]' };
                const subText = isRevoked
                  ? `Revoked on ${new Date(k.revoked_at!).toLocaleDateString('en-IN')}`
                  : state === 'disconnected'
                  ? `Disconnected from phone${k.sync_state_at ? ` · ${new Date(k.sync_state_at).toLocaleString('en-IN')}` : ''}`
                  : state === 'paused'
                  ? `Notifications paused on phone${k.sync_state_at ? ` · ${new Date(k.sync_state_at).toLocaleString('en-IN')}` : ''}`
                  : k.last_used_at
                  ? `Last used ${new Date(k.last_used_at).toLocaleString('en-IN')}`
                  : 'Never used';
                return (
                  <motion.li
                    key={k.id}
                    layout="position"
                    variants={staggerItem}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#18212E]/70"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-medium text-[#F8FAFC]">{k.label}</p>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusPill.cls}`}>
                            {statusPill.label}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#64748B]">
                          {subText}
                        </p>
                      </div>
                    </div>
                    {isRevoked ? (
                      <div className="flex shrink-0 items-center gap-2">
                        <motion.button
                          type="button"
                          onClick={() => setPendingAction({ kind: 'grant', key: k })}
                          {...tactileProps()}
                          className="inline-flex h-8 shrink-0 items-center rounded-xl border border-[#124E3B] bg-[#0E2E24] px-3 text-xs font-medium text-[#10B981] transition-colors hover:bg-[#133D2F]"
                        >
                          Grant Access
                        </motion.button>
                        <motion.button
                          type="button"
                          onClick={() => setPendingAction({ kind: 'delete', key: k })}
                          {...tactileProps()}
                          className="inline-flex h-8 shrink-0 items-center rounded-xl border border-[#4C1D24] bg-[#2A161B] px-3 text-xs font-medium text-[#F87171] transition-colors hover:bg-[#3A1C23]"
                        >
                          Delete
                        </motion.button>
                      </div>
                    ) : (
                      <motion.button
                        type="button"
                        onClick={() => setPendingAction({ kind: 'revoke', key: k })}
                        {...tactileProps()}
                        className="inline-flex h-8 shrink-0 items-center rounded-xl border border-[#523C14] bg-[#282112] px-3 text-xs font-medium text-[#F59E0B] transition-colors hover:bg-[#382E18]"
                      >
                        Revoke
                      </motion.button>
                    )}
                  </motion.li>
                );
              })}
              {keys.length === 0 && (
                <li className="px-4 py-8 text-center">
                  <p className="text-sm font-medium text-[#CBD5E1]">No key has been created yet.</p>
                  <p className="mt-1 text-xs text-[#64748B]">Enter your phone name above and click Create key to generate a pairing QR code.</p>
                </li>
              )}
            </motion.ul>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmModal
        open={Boolean(pendingAction)}
        tone={pendingAction?.kind === 'revoke' ? 'warning' : pendingAction?.kind === 'grant' ? 'primary' : 'danger'}
        title={
          pendingAction?.kind === 'revoke'
            ? 'Revoke phone sync key?'
            : pendingAction?.kind === 'grant'
            ? 'Grant access to phone sync key?'
            : 'Delete revoked key?'
        }
        message={
          pendingAction?.kind === 'revoke'
            ? 'The phone using this key will immediately stop syncing new UPI and bank SMS notifications.'
            : pendingAction?.kind === 'grant'
            ? 'This reactivates the key so the paired FinDos app can resume syncing UPI and bank notifications.'
            : 'This permanently removes the revoked key from your Phone sync keys list. Existing transactions are kept.'
        }
        confirmLabel={
          pendingAction?.kind === 'revoke'
            ? 'Revoke key'
            : pendingAction?.kind === 'grant'
            ? 'Grant Access'
            : 'Delete key'
        }
        busy={actionBusy}
        onConfirm={confirmKeyAction}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
