import { motion } from 'framer-motion';
import { staggerContainer, staggerItem } from '../lib/motion';

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden bg-[#18212E] ${className}`}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-[#2A394D]/45 to-transparent"
        initial={{ x: '-100%' }}
        animate={{ x: '100%' }}
        transition={{ repeat: Infinity, duration: 1.35, ease: 'linear' }}
      />
    </div>
  );
}

export function KpiCardsSkeleton() {
  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      aria-label="Loading financial summary"
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {[0, 1, 2, 3].map((idx) => (
        <motion.div
          key={idx}
          variants={staggerItem}
          className="card-dark flex flex-col justify-between gap-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
              <div className="space-y-1.5">
                <Skeleton className="h-3 w-20 rounded-md" />
                <Skeleton className="h-3 w-14 rounded-md" />
              </div>
            </div>
            <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
          </div>

          <div>
            <div className="flex items-baseline gap-2">
              <Skeleton className="h-8 w-36 rounded-lg" />
              <Skeleton className="h-4 w-16 rounded-full" />
            </div>
            {idx === 3 && <Skeleton className="mt-2.5 h-2 w-full rounded-full" />}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="space-y-1">
              <Skeleton className="h-3 w-28 rounded-md" />
              {idx === 3 && <Skeleton className="h-2.5 w-24 rounded-md" />}
            </div>
            <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
          </div>
        </motion.div>
      ))}
    </motion.div>
  );
}

export function ChartsSkeleton() {
  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      aria-label="Loading analytics charts"
      className="grid gap-4 lg:grid-cols-3"
    >
      {/* 1. Category Share Skeleton */}
      <motion.div variants={staggerItem} className="card-dark flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-4 w-28 rounded-md" />
            <Skeleton className="h-8 w-16 rounded-lg" />
            <Skeleton className="h-3 w-28 rounded-md" />
          </div>
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center justify-end gap-2">
                <Skeleton className="h-2.5 w-2.5 rounded-full" />
                <Skeleton className="h-3 w-14 rounded-md" />
                <Skeleton className="h-3 w-8 rounded-md" />
              </div>
            ))}
          </div>
        </div>
        <div className="grid h-44 grid-cols-3 items-end gap-2.5 pt-2">
          <Skeleton className="h-[84%] rounded-2xl" />
          <Skeleton className="h-[58%] rounded-2xl" />
          <Skeleton className="h-[42%] rounded-2xl" />
        </div>
      </motion.div>

      {/* 2. Spending Status Skeleton */}
      <motion.div variants={staggerItem} className="card-dark flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-4 w-28 rounded-md" />
          <Skeleton className="h-7 w-16 rounded-full" />
        </div>
        <div className="mx-auto grid h-40 w-44 place-items-center">
          <div className="relative grid h-36 w-36 place-items-center rounded-full border-[14px] border-[#18212E]">
            <div className="flex flex-col items-center gap-1.5">
              <Skeleton className="h-4 w-16 rounded-md" />
              <Skeleton className="h-2.5 w-12 rounded-md" />
            </div>
          </div>
        </div>
        <div className="space-y-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-1">
              <div className="flex items-center justify-between">
                <Skeleton className="h-3 w-16 rounded-md" />
                <Skeleton className="h-3 w-14 rounded-md" />
              </div>
              <Skeleton className="h-2.5 w-full rounded-full" />
            </div>
          ))}
        </div>
      </motion.div>

      {/* 3. Cashflow Trend Skeleton */}
      <motion.div variants={staggerItem} className="card-dark flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-4 w-28 rounded-md" />
          <Skeleton className="h-7 w-14 rounded-full" />
        </div>
        <div className="rounded-2xl border border-[#1F2A38] bg-[#0F1620] p-3">
          <div className="mb-2 flex items-center justify-center gap-2">
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <div className="relative flex h-36 items-end overflow-hidden rounded-xl">
            <svg viewBox="0 0 280 96" className="h-full w-full text-[#18212E]" fill="none" aria-hidden="true">
              <path
                d="M8 72 C 42 52, 72 68, 108 38 S 184 54, 218 28 S 254 44, 272 22"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <path
                d="M8 82 C 52 74, 88 58, 128 66 S 196 36, 232 54 S 258 64, 272 48"
                stroke="#1F2A38"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 pt-1">
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-20 rounded-md" />
            <Skeleton className="h-5 w-24 rounded-md" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-20 rounded-md" />
            <Skeleton className="h-5 w-24 rounded-md" />
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function TransactionsSkeleton({ rowCount = 10 }: { rowCount?: number }) {
  return (
    <div className="card-dark space-y-4" aria-label="Loading transactions">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-5 w-28 rounded-md" />
          <Skeleton className="h-5 w-24 rounded-full" />
        </div>
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>

      {/* Filter Toolbar Skeleton */}
      <div className="rounded-2xl border border-[#1F2A38] bg-[#0F1620] p-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="space-y-1 lg:col-span-4">
            <Skeleton className="h-3 w-12 rounded-md" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
          {[0, 1, 2].map((col) => (
            <div key={col} className="space-y-1 lg:col-span-2">
              <Skeleton className="h-3 w-16 rounded-md" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ))}
          <div className="flex items-end gap-2 lg:col-span-2">
            <div className="flex-1 space-y-1">
              <Skeleton className="h-3 w-10 rounded-md" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
            <Skeleton className="h-10 w-16 shrink-0 rounded-xl" />
          </div>
        </div>
      </div>

      {/* Table Rows Skeleton */}
      <div className="overflow-x-auto rounded-2xl border border-[#1F2A38]">
        <table className="w-full min-w-[740px] text-left text-sm">
          <thead className="border-b border-[#1F2A38] bg-[#0F1620]">
            <tr>
              <th className="py-3 pl-4 pr-3"><Skeleton className="h-3 w-10 rounded-md" /></th>
              <th className="py-3 pr-3"><Skeleton className="h-3 w-10 rounded-md" /></th>
              <th className="py-3 pr-4"><Skeleton className="h-3 w-24 rounded-md" /></th>
              <th className="py-3 pr-4"><Skeleton className="h-3 w-16 rounded-md" /></th>
              <th className="py-3 pr-4 text-right"><Skeleton className="ml-auto h-3 w-14 rounded-md" /></th>
              <th className="py-3 pl-2 pr-4 text-right"><Skeleton className="ml-auto h-3 w-14 rounded-md" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1F2A38] bg-[#131A24]">
            {Array.from({ length: rowCount }).map((_, idx) => (
              <tr key={idx}>
                <td className="py-3.5 pl-4 pr-3"><Skeleton className="h-4 w-20 rounded-md" /></td>
                <td className="py-3.5 pr-3"><Skeleton className="h-3.5 w-14 rounded-md" /></td>
                <td className="py-3 pr-4">
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-40 rounded-md" />
                    <Skeleton className="h-4 w-20 rounded-md" />
                  </div>
                </td>
                <td className="py-3 pr-4">
                  <Skeleton className="h-6 w-24 rounded-full" />
                </td>
                <td className="py-3 pr-4 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Skeleton className="h-4 w-16 rounded-md" />
                    <Skeleton className="h-5 w-14 rounded-full" />
                  </div>
                </td>
                <td className="py-3 pl-2 pr-4 text-right">
                  <div className="inline-flex items-center gap-2">
                    <Skeleton className="h-6 w-10 rounded-lg" />
                    <Skeleton className="h-6 w-12 rounded-lg" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer Skeleton */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Skeleton className="h-4 w-28 rounded-md" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-20 rounded-lg" />
          <Skeleton className="h-7 w-24 rounded-lg" />
          <Skeleton className="h-8 w-16 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

export function DeviceKeysSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-[#1F2A38] bg-[#0F1620]" aria-label="Loading phone sync keys">
      <ul className="divide-y divide-[#1F2A38]">
        {[0, 1].map((idx) => (
          <li key={idx} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <Skeleton className="h-2.5 w-2.5 shrink-0 rounded-full" />
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-4 w-28 rounded-md" />
                  <Skeleton className="h-4 w-16 rounded-md" />
                </div>
                <Skeleton className="h-3 w-36 rounded-md" />
              </div>
            </div>
            <Skeleton className="h-8 w-16 shrink-0 rounded-xl" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FooterSkeleton() {
  return (
    <footer className="mt-auto border-t border-[#1F2A38] bg-[#0B1018]" aria-label="Loading footer">
      <div className="mx-auto flex max-w-6xl flex-col gap-3.5 px-4 py-5 md:flex-row md:items-center md:justify-between md:py-6">
        <div className="flex w-full items-center justify-between gap-3 md:w-auto md:justify-start">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-4 w-14 rounded-md" />
          </div>
          <Skeleton className="h-3.5 w-36 rounded-md" />
        </div>
        <div className="flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-2 md:w-auto md:justify-end md:gap-x-5">
          <Skeleton className="h-4 w-12 rounded-md" />
          <Skeleton className="h-4 w-14 rounded-md" />
          <Skeleton className="h-4 w-24 rounded-md" />
          <Skeleton className="h-4 w-28 rounded-md" />
        </div>
      </div>
    </footer>
  );
}

export function LandingHeaderSkeleton() {
  return (
    <header className="sticky top-0 z-30 border-b border-[#1F2A38] bg-[#0B1018]/90 backdrop-blur" aria-hidden="true">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-9 w-9 rounded-xl" />
          <Skeleton className="h-5 w-16 rounded-md" />
          <Skeleton className="hidden h-5 w-40 rounded-full sm:block" />
        </div>
        <div className="hidden items-center gap-6 md:flex">
          <Skeleton className="h-4 w-20 rounded-md" />
          <Skeleton className="h-4 w-24 rounded-md" />
          <Skeleton className="h-4 w-28 rounded-md" />
        </div>
        <div className="hidden items-center gap-2.5 md:flex">
          <Skeleton className="h-9 w-20 rounded-xl" />
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
        <Skeleton className="h-9 w-9 rounded-full md:hidden" />
      </div>
    </header>
  );
}

export function LandingHeroSkeleton() {
  return (
    <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 lg:grid-cols-12 lg:py-20" aria-label="Loading hero section">
      {/* Left Hero Copy Widget */}
      <motion.div variants={staggerItem} className="space-y-6 lg:col-span-6">
        <Skeleton className="h-6 w-52 rounded-full" />
        <div className="space-y-2.5">
          <Skeleton className="h-10 w-full rounded-xl sm:h-12" />
          <Skeleton className="h-10 w-5/6 rounded-xl sm:h-12" />
          <Skeleton className="h-10 w-2/3 rounded-xl sm:h-12" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-full rounded-md" />
          <Skeleton className="h-4 w-11/12 rounded-md" />
          <Skeleton className="h-4 w-3/4 rounded-md" />
        </div>
        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="grid w-full grid-cols-1 gap-3 sm:inline-grid sm:w-auto sm:auto-cols-fr sm:grid-flow-col">
            <Skeleton className="h-11 w-full rounded-xl sm:w-48" />
            <Skeleton className="h-11 w-full rounded-xl sm:w-48" />
          </div>
          <Skeleton className="h-11 w-full rounded-xl sm:w-40" />
        </div>
        <Skeleton className="h-3.5 w-4/5 rounded-md" />
      </motion.div>

      {/* Right Interactive Preview Mockup Widget */}
      <motion.div variants={staggerItem} className="lg:col-span-6">
        <div className="rounded-3xl border border-[#1F2A38] bg-[#131A24] p-5 shadow-2xl shadow-black/40">
          <div className="mb-4 flex items-center justify-between border-b border-[#1F2A38] pb-3">
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-8 rounded-lg" />
              <Skeleton className="h-4 w-28 rounded-md" />
            </div>
            <Skeleton className="h-6 w-28 rounded-full" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2 rounded-2xl border border-[#1F2A38] bg-[#0F1620] p-4">
              <Skeleton className="h-3 w-28 rounded-md" />
              <Skeleton className="h-7 w-32 rounded-lg" />
            </div>
            <div className="space-y-2 rounded-2xl border border-[#1F2A38] bg-[#0F1620] p-4">
              <div className="flex items-center justify-between">
                <Skeleton className="h-3 w-24 rounded-md" />
                <Skeleton className="h-4 w-14 rounded-full" />
              </div>
              <Skeleton className="h-7 w-28 rounded-lg" />
              <Skeleton className="h-1.5 w-full rounded-full" />
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <Skeleton className="h-3.5 w-40 rounded-md" />
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-xl border border-[#1F2A38] bg-[#0F1620] px-3 py-2.5"
              >
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-24 rounded-md" />
                  <Skeleton className="h-3 w-16 rounded-md" />
                </div>
                <div className="flex items-center gap-3">
                  <Skeleton className="h-5 w-14 rounded-full" />
                  <Skeleton className="h-4 w-16 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </motion.div>
    </section>
  );
}

export function LandingStepsSkeleton() {
  return (
    <section className="border-t border-[#1F2A38] bg-[#0F1620] py-14" aria-label="Loading setup steps">
      <div className="mx-auto max-w-6xl px-4">
        <div className="max-w-2xl space-y-2">
          <Skeleton className="h-7 w-64 rounded-lg" />
          <Skeleton className="h-4 w-80 max-w-full rounded-md" />
        </div>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {[0, 1, 2].map((step) => (
            <motion.div key={step} variants={staggerItem} className="card-dark space-y-3">
              <Skeleton className="h-6 w-16 rounded-lg" />
              <Skeleton className="h-5 w-44 rounded-md" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-full rounded-md" />
                <Skeleton className="h-3.5 w-4/5 rounded-md" />
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function LandingFeaturesSkeleton() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-14" aria-label="Loading privacy and supported apps">
      <div className="grid gap-6 lg:grid-cols-2">
        <motion.div variants={staggerItem} className="card-dark space-y-3">
          <Skeleton className="h-6 w-52 rounded-md" />
          <div className="space-y-2.5 pt-1">
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-11/12 rounded-md" />
            <Skeleton className="h-4 w-5/6 rounded-md" />
            <Skeleton className="h-4 w-4/5 rounded-md" />
          </div>
        </motion.div>

        <motion.div variants={staggerItem} className="card-dark space-y-3">
          <Skeleton className="h-6 w-60 rounded-md" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-3/4 rounded-md" />
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {[76, 68, 56, 84, 52, 82, 50, 136].map((w, idx) => (
              <div key={idx} style={{ width: w }} className="shrink-0">
                <Skeleton className="h-6 w-full rounded-full" />
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

export function LandingPageSkeleton() {
  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      aria-label="Loading FinDos landing page"
      className="min-h-viewport flex flex-col bg-[#0B1018] text-[#F8FAFC]"
    >
      <LandingHeaderSkeleton />
      <LandingHeroSkeleton />
      <LandingStepsSkeleton />
      <LandingFeaturesSkeleton />
      <FooterSkeleton />
    </motion.div>
  );
}

export function AuthFormSkeleton({ mode }: { mode: 'signin' | 'signup' }) {
  const isSignup = mode === 'signup';
  return (
    <motion.div variants={staggerItem} className="card-dark mx-auto w-full max-w-md space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-6 w-48 rounded-md" />
        <Skeleton className="h-4 w-64 max-w-full rounded-md" />
      </div>

      {isSignup && (
        <div className="space-y-1.5">
          <Skeleton className="h-3.5 w-20 rounded-md" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      )}

      <div className="space-y-1.5">
        <Skeleton className="h-3.5 w-24 rounded-md" />
        <Skeleton className="h-10 w-full rounded-xl" />
      </div>

      <div className="space-y-1.5">
        <Skeleton className="h-3.5 w-20 rounded-md" />
        <Skeleton className="h-10 w-full rounded-xl" />
      </div>

      <Skeleton className="h-10 w-full rounded-xl" />
      <Skeleton className="mx-auto h-4 w-52 rounded-md" />
    </motion.div>
  );
}

export function AuthPageSkeleton({ mode }: { mode: 'signin' | 'signup' }) {
  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      aria-label={mode === 'signup' ? 'Loading sign up page' : 'Loading sign in page'}
      className="min-h-viewport flex flex-col bg-[#0B1018] text-[#F8FAFC]"
    >
      <div className="flex flex-1 flex-col px-4 py-4 sm:py-6">
        {/* Top Auth Bar Skeleton */}
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 pb-4 sm:pb-6">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-9 w-9 rounded-xl" />
            <Skeleton className="h-5 w-16 rounded-md" />
            <Skeleton className="hidden h-5 w-40 rounded-full sm:block" />
          </div>
          <Skeleton className="h-4 w-24 rounded-md" />
        </div>

        <div className="flex flex-1 items-center justify-center py-2">
          <div className="mx-auto grid w-full max-w-5xl items-center gap-8 lg:grid-cols-2">
            {/* Left Pitch Widget Skeleton */}
            <motion.div variants={staggerItem} className="hidden space-y-5 pr-4 lg:block">
              <Skeleton className="h-6 w-40 rounded-full" />
              <div className="space-y-2">
                <Skeleton className="h-8 w-5/6 rounded-lg" />
                <Skeleton className="h-8 w-2/3 rounded-lg" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-full rounded-md" />
                <Skeleton className="h-4 w-4/5 rounded-md" />
              </div>
              <div className="grid gap-3 pt-2">
                {[0, 1].map((idx) => (
                  <div key={idx} className="space-y-2 rounded-xl border border-[#1F2A38] bg-[#131A24] p-3.5">
                    <Skeleton className="h-4 w-40 rounded-md" />
                    <Skeleton className="h-3 w-5/6 rounded-md" />
                  </div>
                ))}
              </div>
            </motion.div>

            {/* Right Sign-In / Sign-Up Form Card Skeleton */}
            <AuthFormSkeleton mode={mode} />
          </div>
        </div>
      </div>

      <FooterSkeleton />
    </motion.div>
  );
}

export function PasswordRecoverySkeleton({ showSecondInput = false }: { showSecondInput?: boolean }) {
  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      aria-label="Loading password recovery"
      className="min-h-viewport flex flex-col bg-[#0B1018] text-[#F8FAFC]"
    >
      <div className="flex flex-1 flex-col px-4 py-4 sm:py-6">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 pb-4 sm:pb-6">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-9 w-9 rounded-xl" />
            <Skeleton className="h-5 w-16 rounded-md" />
            <Skeleton className="hidden h-5 w-40 rounded-full sm:block" />
          </div>
          <Skeleton className="h-4 w-24 rounded-md" />
        </div>

        <div className="flex flex-1 items-center justify-center py-2">
          <motion.div variants={staggerItem} className="card-dark mx-auto w-full max-w-md space-y-5 px-6 py-7 sm:px-8 sm:py-8">
            <Skeleton className="mx-auto h-7 w-44 rounded-lg" />
            <Skeleton className="mx-auto h-12 w-12 rounded-2xl" />
            <Skeleton className="mx-auto h-4 w-64 max-w-full rounded-md" />
            <Skeleton className="h-10 w-full rounded-xl" />
            {showSecondInput && <Skeleton className="h-10 w-full rounded-xl" />}
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="mx-auto h-3.5 w-28 rounded-md" />
          </motion.div>
        </div>
      </div>

      <FooterSkeleton />
    </motion.div>
  );
}
