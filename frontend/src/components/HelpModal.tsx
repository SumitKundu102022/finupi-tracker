export default function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 px-4" role="dialog" aria-modal="true" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="card max-h-[85vh] w-full max-w-lg space-y-4 overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">FinDos Help &amp; Setup Guide</h2>
            <p className="text-sm text-slate-500">How automatic notification tracking works and quick troubleshooting.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close">✕</button>
        </div>

        <div className="space-y-3 text-sm text-slate-600">
          <div className="rounded-xl bg-slate-50 p-3.5">
            <h3 className="font-semibold text-slate-900">1. Pair your Android phone</h3>
            <ol className="mt-1.5 list-inside list-decimal space-y-1 text-xs">
              <li>Download and install the <strong>FinDos</strong> Android APK.</li>
              <li>Open FinDos and tap <strong>Grant notification access</strong>.</li>
              <li>Under <strong>Phone sync keys (FinDos)</strong> on this dashboard, create a key and scan its QR code (or tap <strong>Open in FinDos</strong>).</li>
              <li>Tap <strong>Test connection</strong> in FinDos to verify your key.</li>
            </ol>
          </div>

          <div className="rounded-xl bg-slate-50 p-3.5">
            <h3 className="font-semibold text-slate-900">2. Duplicate &amp; privacy rules</h3>
            <ul className="mt-1.5 space-y-1 text-xs">
              <li>• <strong>OTPs never leave your phone:</strong> OTP/PIN alerts are filtered inside the FinDos app and again on the server.</li>
              <li>• <strong>No double-counting:</strong> If both your UPI app (GPay/PhonePe) and your bank SMS fire within 2 minutes for the same amount, only one entry is kept.</li>
            </ul>
          </div>

          <div className="rounded-xl bg-slate-50 p-3.5">
            <h3 className="font-semibold text-slate-900">3. Missing a payment?</h3>
            <ul className="mt-1.5 space-y-1 text-xs">
              <li>• Check the top <strong>Auto-Sync Status Pill</strong> to see when your phone last pinged.</li>
              <li>• Disable Battery Optimization for FinDos in Android Settings so background sync isn’t paused.</li>
              <li>• If your bank uses unusual wording, use <strong>Send feedback</strong> in your profile menu with a masked sample (hide account numbers!).</li>
            </ul>
          </div>
        </div>

        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="btn-primary">Got it</button>
        </div>
      </div>
    </div>
  );
}
