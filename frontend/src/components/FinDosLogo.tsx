export default function FinDosLogo({ size = 'md', showTag = false }: { size?: 'sm' | 'md' | 'lg'; showTag?: boolean }) {
  const box = size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-10 w-10 rounded-xl' : 'h-9 w-9 rounded-xl';
  const text = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className={`${box} grid place-items-center bg-[#10B981] shadow-sm shadow-[#10B981]/20`}
      >
        <svg
          viewBox="0 0 64 64"
          className="h-5 w-5 text-[#052E16]"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M20 18h24v5H34.5c2.2 1.3 3.9 3.3 4.5 5.6H44v4.4h-5.2c-.9 4.7-4.7 7.9-10.3 8.4L40 50h-7L22.5 42.4V38h5.4c3.5 0 6-1.5 6.7-4.3H20v-4.4h14.5c-.8-2.3-3.1-3.7-6.4-3.7H20V18z" />
        </svg>
      </span>
      <span className={`${text} font-bold tracking-tight text-[#F8FAFC]`}>
        FinDos
      </span>
      {showTag && (
        <span className="hidden rounded-full border border-[#124E3B] bg-[#0E2E24] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#10B981] sm:inline-flex">
          Smart UPI & Expense Tracker
        </span>
      )}
    </span>
  );
}
