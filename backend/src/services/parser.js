'use strict';
/**
 * Notification parser engine (pure functions, no I/O).
 *
 * parseNotification({ app_package, title, body, received_at }, tz) =>
 *   { ok: true,  amount, transaction_type, description, category, date, time, txn_at, source_app }
 *   { ok: false, reason }
 */
const { parseReceivedAt, tzParts } = require('../lib/time');

const AMOUNT_RE = /(?:₹|\bRs\.?|\bINR)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
const AMOUNT_RE_G = new RegExp(AMOUNT_RE.source, 'gi');

const TXN_VERBS = 'paid|sent|received|debited|credited|spent|withdrawn|deposited|transferred|deducted';
const STRONG_TXN_RE = new RegExp(
  `(?:\\b(?:${TXN_VERBS})\\b[^.\\n]{0,60}?(?:₹|\\bRs\\.?|\\bINR))|(?:(?:₹|\\bRs\\.?|\\bINR)\\s*[0-9][0-9,.]*[^.\\n]{0,60}?\\b(?:${TXN_VERBS})\\b)`,
  'i'
);

const OTP_RE = /\b(otp|one[- ]time (?:password|pin)|verification code|do not share|never share)\b/i;
const FAILED_RE = /\b(failed|declined|unsuccessful|could not|couldn't|not successful|reversed|pending|in progress|processing)\b/i;
const REMINDER_RE =
  /\b(reminder|is due|due (?:on|by|date)|overdue|pay now|requested|requesting|payment request|collect request|will be debited|scheduled|upcoming|mandate|autopay)\b/i;
const PROMO_RE =
  /\b(cashback|reward|scratch card|coupon|offer|win|earn(?:ed)?|referral|refer (?:a )?friend|invite|discount|use code|promo)\b|\b(?:get|upto|up to)\s+(?:₹|rs\.?|inr)/i;

// Earliest keyword in the text decides the direction (bank SMS often contain both words).
const CREDIT_KEYWORDS = [
  /\b(?:paid|sent)\s+you\b/i,
  /\breceived\b/i,
  /\bcredited\b/i,
  /\bdeposited\b/i,
  /\badded to\b/i,
  /\brefund(?:ed)?\b/i,
];
const DEBIT_KEYWORDS = [
  /\bdebited\b/i,
  /\bspent\b/i,
  /\bwithdrawn\b/i,
  /\bdeducted\b/i,
  /\b(?:paid|sent|transferred)\b(?!\s+you\b)/i,
];

function earliest(text, regexes) {
  let best = Infinity;
  for (const re of regexes) {
    const m = re.exec(text);
    if (m && m.index < best) best = m.index;
  }
  return best;
}

const STANDARD_CATEGORIES = ['Food', 'Travel', 'Bills', 'Shopping', 'Transfers', 'Income', 'Other'];

const CATEGORY_RULES = [
  ['Food', /\b(swiggy|zomato|restaurant|cafe|caf[eé]|dominos?|domino'?s|mcdonald'?s?|kfc|pizza|burger|bakery|starbucks|chai|tea|biryani|eatery|dhaba|food|zepto|blinkit|bigbasket|grofers|dmart|grocer(?:y|ies)|kirana|barbeque|sweets?)\b/i],
  ['Travel', /\b(uber|ola|rapido|irctc|redbus|abhibus|makemytrip|goibibo|ixigo|metro|fastag|petrol|diesel|fuel|hpcl|bpcl|iocl|indian ?oil|shell|indigo|air ?india|vistara|akasa|railway|cab|taxi|parking|toll)\b/i],
  ['Bills', /\b(electricity|bescom|mseb|mahadiscom|msedcl|tata ?power|adani electricity|jio|airtel|vodafone|vi prepaid|bsnl|recharge|broadband|postpaid|dth|tata ?(?:sky|play)|gas|piped gas|mahanagar gas|water ?bill|insurance|lic\b|premium|netflix|spotify|hotstar|prime video|youtube|subscription|bill ?pay|bbps|rent|emi|loan)\b/i],
  ['Shopping', /\b(amazon|flipkart|myntra|ajio|meesho|nykaa|decathlon|croma|reliance (?:retail|digital|smart)|lifestyle|shoppers stop|westside|pantaloons|tata ?cliq|store|mart|mall|supermarket|apparel|fashion|electronics)\b/i],
  ['Income', /\b(salary|payroll|interest|dividend|refund|reversal|cashback|bonus|stipend)\b/i],
];

const PERSONAL_VPA_HANDLES = /@(?:ybl|ibl|axl|okhdfcbank|okicici|oksbi|okaxis|paytm|apl|upi|sbi|hdfcbank|icici|axisbank|fbl|jupiteraxis|freecharge)\b/i;

function categorize(description, type, rawText) {
  for (const [cat, re] of CATEGORY_RULES) {
    if (cat === 'Income') continue;
    if (re.test(description)) return cat;
  }
  if (type === 'CREDITED') return 'Income';
  const incomeRule = CATEGORY_RULES.find(([c]) => c === 'Income')[1];
  if (incomeRule.test(description)) return 'Income';
  if (PERSONAL_VPA_HANDLES.test(description) || /\b(?:trf|transfer)\b/i.test(rawText)) return 'Transfers';
  return 'Other';
}

function sourceLabel(pkg = '') {
  const p = String(pkg).toLowerCase();
  if (p.includes('nbu.paisa') || p.includes('googlepay') || p.includes('gpay')) return 'Google Pay';
  if (p.includes('superpay') || p.includes('money.super.payments')) return 'SuperPay';
  if (p.includes('phonepe')) return 'PhonePe';
  if (p.includes('paytm')) return 'Paytm';
  if (p.includes('npci') || p.includes('bhim')) return 'BHIM';
  if (p.includes('dreamplug')) return 'CRED';
  if (p.includes('amazon')) return 'Amazon Pay';
  if (p.includes('mobikwik')) return 'MobiKwik';
  if (p.includes('freecharge')) return 'Freecharge';
  if (p.includes('jupiter')) return 'Jupiter';
  if (p.includes('epifi')) return 'Fi';
  if (p.includes('indwin') || p.includes('slice')) return 'Slice';
  if (p.includes('naviapp')) return 'Navi';
  if (p.includes('fampay')) return 'FamPay';
  if (p.includes('samsung.android.spay')) return 'Samsung Pay';
  if (p.includes('hdfc') || p.includes('payzapp')) return 'HDFC';
  if (p.includes('icici')) return 'ICICI';
  if (p.includes('sbi')) return 'SBI';
  if (p.includes('axis')) return 'Axis';
  if (p.includes('kotak')) return 'Kotak';
  if (p.includes('idfc')) return 'IDFC';
  if (/(messag|\bmms\b|\.sms|sms|truecaller|smsorganizer)/.test(p)) return 'SMS';
  return pkg || 'unknown';
}

function cleanParty(s) {
  if (!s) return '';
  let out = s
    .replace(/\s+/g, ' ')
    .replace(/\b(?:via|using|through|on)\s+(?:google ?pay|gpay|phonepe|paytm|superpay|upi|bhim).*$/i, '')
    .replace(/[\s.,;:!-]+$/g, '')
    .replace(/^(?:VPA|UPI ID|a\/c)\s+/i, '')
    .trim();
  if (out.length > 80) out = out.slice(0, 80).trim();
  return out;
}

// Stops a captured party name before the next sentence fragment.
const PARTY_STOP =
  '(?=\\s+(?:on|via|using|through|from|ref|upi|txn|transaction|a\\/c|ac|account|at|with|for|towards|dated|bank|utr)\\b|[.,;(\\n\\r]|$)';

function extractParty(title, body, type) {
  const text = `${title}\n${body}`.replace(/[ \t]+/g, ' ');

  // Bank SMS: "UPI/DR/123456789012/RAHUL KUMAR/HDFC" or "UPI/CR/…/NAME/…"
  const upiInfo = /\bUPI\/(?:DR|CR|P2A|P2M)\/\d+\/([^\/\n]+?)(?:\/|\n|$)/i.exec(text);
  if (upiInfo && upiInfo[1].trim()) return cleanParty(upiInfo[1]);

  if (type === 'CREDITED') {
    const m1 = /(?:^|\n)\s*([^\n₹]{2,60}?)\s+(?:paid|sent)\s+you\b/i.exec(text);
    if (m1) return cleanParty(m1[1]);
    const m2 = new RegExp(`\\bfrom\\s+(?:VPA\\s+)?(.+?)${PARTY_STOP}`, 'i').exec(text);
    if (m2) return cleanParty(m2[1]);
    const m3 = new RegExp(`\\bby\\s+(.+?)${PARTY_STOP}`, 'i').exec(text);
    if (m3) return cleanParty(m3[1]);
  } else {
    const m1 = new RegExp(`\\bto\\s+(?:VPA\\s+)?(.+?)${PARTY_STOP}`, 'i').exec(text);
    if (m1) return cleanParty(m1[1]);
    const m2 = new RegExp(`\\bat\\s+(.+?)${PARTY_STOP}`, 'i').exec(text);
    if (m2) return cleanParty(m2[1]);
    const m3 = /\bpaid\s+(?!you\b)([A-Za-z][A-Za-z0-9 &'._-]{1,50}?)\s+(?:₹|rs\.?|inr)/i.exec(text);
    if (m3) return cleanParty(m3[1]);
  }
  const fromTitle = cleanParty(title || '');
  if (fromTitle && !/(payment|transaction|successful|received|debited|credited|paid|sent|money|upi|alert)/i.test(fromTitle)) {
    return fromTitle;
  }
  return 'UPI transaction';
}

function pickAmount(text) {
  // Remove "available balance" fragments so they are not mistaken for the transaction amount.
  const withoutBalance = text.replace(
    /\b(?:avl\.?|available|avail\.?|a\/c bal(?:ance)?|bal(?:ance)?|total bal(?:ance)?)\b[^\n]*?(?:₹|\bRs\.?|\bINR)\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?/gi,
    ' '
  );
  const m = AMOUNT_RE.exec(withoutBalance);
  if (!m) return null;
  const value = Number(m[1].replace(/,/g, ''));
  if (!isFinite(value) || value <= 0) return null;
  return value.toFixed(2);
}

function parseNotification(payload, tz = 'Asia/Kolkata') {
  const title = String(payload?.title ?? '').trim();
  const body = String(payload?.body ?? '').trim();
  const text = `${title}\n${body}`.trim();
  if (!text) return { ok: false, reason: 'empty' };

  if (OTP_RE.test(text)) return { ok: false, reason: 'otp' };
  if (!AMOUNT_RE.test(text)) return { ok: false, reason: 'no_amount' };
  if (FAILED_RE.test(text)) return { ok: false, reason: 'failed_or_pending' };
  if (REMINDER_RE.test(text)) return { ok: false, reason: 'reminder_or_request' };

  const strong = STRONG_TXN_RE.test(text);
  if (!strong) return { ok: false, reason: 'not_transactional' };
  const isFormalAccountCredit = /\ba\/c\b/i.test(text) && /\bcredited\b/i.test(text);
  if (PROMO_RE.test(text) && !isFormalAccountCredit && (
    /\b(?:offer|coupon|discount|use code|promo|scratch card|referral|refer (?:a )?friend|invite)\b|\b(?:get|upto|up to)\s+(?:₹|rs\.?|inr)/i.test(text) ||
    !/\b(?:paid|sent|debited|credited|received|spent|withdrawn)\b/i.test(text)
  )) {
    return { ok: false, reason: 'promo' };
  }

  const creditPos = earliest(text, CREDIT_KEYWORDS);
  const debitPos = earliest(text, DEBIT_KEYWORDS);
  if (creditPos === Infinity && debitPos === Infinity) return { ok: false, reason: 'unknown_direction' };
  const transaction_type = creditPos < debitPos ? 'CREDITED' : 'DEBITED';

  const amount = pickAmount(text);
  if (!amount) return { ok: false, reason: 'no_amount' };

  const description = extractParty(title, body, transaction_type);
  const category = categorize(description, transaction_type, text);

  const at = parseReceivedAt(payload?.received_at);
  const parts = tzParts(at, tz);

  return {
    ok: true,
    amount,
    transaction_type,
    description,
    category,
    date: parts.date,
    time: parts.time,
    month_year: parts.monthYear,
    txn_at: at.toISOString(),
    source_app: sourceLabel(payload?.app_package),
  };
}

module.exports = { parseNotification, categorize, sourceLabel, STANDARD_CATEGORIES };
