import { motion } from 'framer-motion';
import { tactileProps } from '../lib/motion';
import AnimatedModal from './AnimatedModal';

export default function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <AnimatedModal onClose={onClose} panelClassName="card-dark max-h-[85vh] w-full max-w-lg space-y-4 overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#F8FAFC]">FinDos Help &amp; Setup Guide</h2>
            <p className="text-sm text-[#94A3B8]">How automatic notification tracking works and quick troubleshooting.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[#94A3B8] hover:bg-[#18212E] hover:text-[#F8FAFC]" aria-label="Close">✕</button>
        </div>

        <div className="space-y-3 text-sm text-[#CBD5E1]">
          <div className="rounded-xl border border-[#1F2A38] bg-[#0F1620] p-3.5">
            <h3 className="font-semibold text-[#F8FAFC]">1. Pair your Android phone</h3>
            <ol className="mt-1.5 list-inside list-decimal space-y-1 text-xs">
              <li>Download and install the <strong className="text-[#F8FAFC]">FinDos</strong> Android APK.</li>
              <li>Open FinDos and tap <strong className="text-[#F8FAFC]">Grant notification access</strong>.</li>
              <li>Under <strong className="text-[#F8FAFC]">Phone sync keys (FinDos)</strong> on this dashboard, create a key and scan its QR code (or tap <strong className="text-[#F8FAFC]">Open in FinDos</strong>).</li>
              <li>Tap <strong className="text-[#F8FAFC]">Test connection</strong> in FinDos to verify your key.</li>
            </ol>
          </div>

          <div className="rounded-xl border border-[#1F2A38] bg-[#0F1620] p-3.5">
            <h3 className="font-semibold text-[#F8FAFC]">2. Duplicate &amp; privacy rules</h3>
            <ul className="mt-1.5 space-y-1 text-xs">
              <li>• <strong className="text-[#F8FAFC]">OTPs never leave your phone:</strong> OTP/PIN alerts are filtered inside the FinDos app and again on the server.</li>
              <li>• <strong className="text-[#F8FAFC]">No double-counting:</strong> If both your UPI app (GPay/PhonePe) and your bank SMS fire within 2 minutes for the same amount, only one entry is kept.</li>
            </ul>
          </div>

          <div className="rounded-xl border border-[#1F2A38] bg-[#0F1620] p-3.5">
            <h3 className="font-semibold text-[#F8FAFC]">3. Missing a payment?</h3>
            <ul className="mt-1.5 space-y-1 text-xs">
              <li>• Check the top <strong className="text-[#F8FAFC]">Auto-Sync Status Pill</strong> to see when your phone last pinged.</li>
              <li>• Disable Battery Optimization for FinDos in Android Settings so background sync isn’t paused.</li>
              <li>• If your bank uses unusual wording, use <strong className="text-[#F8FAFC]">Send feedback</strong> in your profile menu with a masked sample (hide account numbers!).</li>
            </ul>
          </div>
        </div>

        <div className="flex justify-end">
          <motion.button type="button" onClick={onClose} className="btn-primary" {...tactileProps()}>Got it</motion.button>
        </div>
    </AnimatedModal>
  );
}
