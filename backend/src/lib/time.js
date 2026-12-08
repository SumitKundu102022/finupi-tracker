'use strict';

/** Parse received_at (ISO string, epoch ms or epoch seconds) into a Date; falls back to now. */
function parseReceivedAt(value) {
  if (value instanceof Date && !isNaN(value)) return value;
  if (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim()))) {
    const n = Number(value);
    return new Date(n < 1e12 ? n * 1000 : n);
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    if (!isNaN(d)) return d;
  }
  return new Date();
}

/** Wall-clock parts of an instant in a given IANA timezone. */
function tzParts(date, timeZone) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}:${p.second}`,
    monthYear: `${p.year}-${p.month}`,
  };
}

const currentMonthYear = (tz) => tzParts(new Date(), tz).monthYear;
const todayInTz = (tz) => tzParts(new Date(), tz).date;

module.exports = { parseReceivedAt, tzParts, currentMonthYear, todayInTz };
