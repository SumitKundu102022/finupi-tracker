const nf = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const inr = (n: number) => `${n < 0 ? '-' : ''}₹${nf.format(Math.abs(n))}`;
export const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
};
export const time12h = (hhmmss: string) => {
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(hhmmss.trim());
  if (!m) return hhmmss;
  const h24 = Number(m[1]);
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${m[2]}${m[3] ? `:${m[3]}` : ''} ${period}`;
};
