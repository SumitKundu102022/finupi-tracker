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
const VERB_AMOUNT_RE =
  /\b(?:debited|credited|deducted|withdrawn|deposited|transferred|loaded)\s+(?:by|of|for|with)\s+(?:₹|\bRs\.?|\bINR)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]{1,7}(?:\.[0-9]{1,2})?)\b/i;
const DECIMAL_BEFORE_VERB_RE =
  /\b([0-9][0-9,]{0,6}\.[0-9]{1,2})\s+(?:has\s+been\s+)?(?:debited|credited|deducted|withdrawn|deposited)\b/i;
const BALANCE_FRAG_RE =
  /\b(?:avl\.?|available|avail\.?|a\/c\s+bal(?:ance)?|bal(?:ance)?|total\s+bal(?:ance)?)\b(?:\s*(?:is|as\s+on|:|=))?\s*(?:₹|\bRs\.?|\bINR)?\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?/gi;

const TXN_VERBS = 'paid|sent|received|debited|credited|spent|withdrawn|deposited|transferred|deducted';
const STRONG_TXN_RE = new RegExp(
  `(?:\\b(?:${TXN_VERBS})\\b[^.\\n]{0,60}?(?:₹|\\bRs\\.?|\\bINR))|(?:(?:₹|\\bRs\\.?|\\bINR)\\s*[0-9][0-9,.]*[^.\\n]{0,60}?\\b(?:${TXN_VERBS})\\b)`,
  'i'
);
const UPI_LITE_TOPUP_RE = /\b(?:upi\s+lite\s+top[- ]?up|upi\s+lite\b[^.\n]{0,30}?\btop[- ]?up|top[- ]?up\b[^.\n]{0,30}?\bupi\s+lite)\b/i;
const TOPUP_SUCCESS_RE = /\b(?:successful|completed|done|debited|deducted|processed)\b/i;

const SENSITIVE_RE =
  /\b(?:otp|one[- ]time\s+(?:password|pin|passcode|code)|verification\s+(?:code|pin)|security\s+code|secret\s+code|auth(?:entication)?\s+code|login\s+(?:otp|code|pin)|2fa|upi\s*pin|atm\s*pin|card\s*pin|debit\s*pin|credit\s*pin|m?pin|t?pin|e-?pin|password|passcode|cvv2?|cvc2?|do\s+not\s+share|never\s+share|confidential)\b|\bpin\b(?!\s*code\b)/i;
const OTP_REASON_RE = /\b(otp|one[- ]time|verification)\b/i;
const FAILED_RE = /\b(failed|declined|unsuccessful|could\s+not|couldn't|not\s+successful|reversed|pending|in\s+progress|processing|cancelled|rejected|timed\s*out|expired)\b/i;
const REMINDER_RE =
  /\b(reminder|is\s+due|due\s+(?:on|by|date)|overdue|pay\s+now|requested|requesting|payment\s+request|collect\s+request|will\s+be\s+debited|would\s+be\s+debited|may\s+be\s+debited|scheduled|upcoming|mandate|autopay)\b/i;
const PROMO_RE =
  /\b(cashback|reward|scratch\s*card|coupon|offer|win|earn(?:ed)?|referral|refer\s+(?:a\s+)?friend|invite|discount|use\s+code|promo)\b|\b(?:get|upto|up\s+to)\s+(?:₹|rs\.?|inr)/i;

// Earliest keyword in the text decides the direction (bank SMS often contain both words).
const CREDIT_KEYWORDS = [
  /\b(?:paid|sent)\s+you\b/i,
  /\breceived\b/i,
  /\bcredited\b/i,
  /\bdeposited\b/i,
  /\badded\s+to\b/i,
  /\brefund(?:ed)?\b/i,
];
const DEBIT_KEYWORDS = [
  /\bdebited\b/i,
  /\bspent\b/i,
  /\bwithdrawn\b/i,
  /\bdeducted\b/i,
  /\b(?:paid|sent|transferred)\b(?!\s+you\b)/i,
  /\b(?:upi\s+lite\s+)?top[- ]?up\b/i,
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

const EXPLICIT_OTHER_RE =
  /\b(?:pharmacy|pharmacist|chemist|medical|medplus|apollo(?:\s+(?:pharmacy|clinic|hospital))?|1mg|pharmeasy|netmeds|hospital|clinic|doctor|dr\.?\s+[a-z]+|dental|diagnostic|pathology|healthcare|salon|saloon|parlour|parlor|barber|haircut|spa|grooming|tuition|coaching|education|(?:school|college|university|exam)\s+fees?|fees?|udemy|coursera|unacademy|byjus|donation|donate|charity|ngo|relief\s+fund|temple|church|mosque|ketto|milaap|atm|cash\s+withdrawal|nfs\/cash)\b/i;

const FOOD_RE =
  /\b(?:swiggy|zomato|eatsure|restaurant|restro|cafe|caf[eé]|coffee|blue\s*tokai|third\s*wave|costa|starbucks|dominos?|domino'?s|pizza\s*hut|mcdonald'?s?|kfc|burger\s*king|subway|pizza|burger|bakery|bakers|cake|pastry|chai|tea|biryani|eatery|dhaba|tiffin|mess|canteen|kitchen|bistro|food|zepto|blinkit|instamart|bigbasket|grofers|dmart|d-?mart|supermarket|hypermarket|grocer(?:y|ies)|kirana|fruits?|vegetables?|dairy|milk|barbeque|sweets?|mithai|haldiram|bikanervala)\b/i;

const TRAVEL_RE =
  /\b(?:uber|ola|rapido|blusmart|namma\s*yatri|irctc|redbus|abhibus|makemytrip|goibibo|ixigo|easemytrip|cleartrip|yatra|metro|dmrc|fastag|nhai|petrol|diesel|fuel|cng|hpcl|bpcl|iocl|indian\s*oil|bharat\s*petroleum|hindustan\s*petroleum|nayara|shell|filling\s*station|pump|indigo|air\s*india|vistara|akasa|spicejet|flight|airline|railway|train|bus|cab|taxi|auto|parking|toll|oyo|treebo|fabhotels|airbnb|hotel|resort|lodge)\b/i;

const BILLS_RE =
  /\b(?:rent|house\s*rent|maintenance|electricity|bescom|mseb|mahadiscom|msedcl|tata\s*power|adani\s*electricity|torrent\s*power|cesc|bses|uppcl|jio|airtel|vodafone|vi\s*(?:prepaid|postpaid)?|bsnl|act\s*fibernet|hathway|excitel|broadband|wifi|wi-fi|recharge|postpaid|prepaid|dth|tata\s*(?:sky|play)|dish\s*tv|sun\s*direct|gas|piped\s*gas|indane|bharatgas|hp\s*gas|mahanagar\s*gas|igl|water\s*bill|municipal|insurance|lic\b|acko|policybazaar|premium|netflix|spotify|hotstar|jiohotstar|disney|prime\s*video|youtube|apple\s*music|icloud|google\s*one|chatgpt|openai|github|notion|canva|adobe|subscription|saas|bill\s*pay|bbps|emi|(?:home|car|personal|auto|education|gold|bank)\s*loan|loan\s*emi|credit\s*card|card\s*bill|cred)\b/i;

const SHOPPING_RE =
  /\b(?:amazon|flipkart|myntra|ajio|meesho|nykaa|snapdeal|firstcry|decathlon|croma|vijay\s*sales|reliance\s*(?:retail|digital|trends)|ikea|pepperfry|urban\s*ladder|home\s*centre|lifestyle|shoppers\s*stop|westside|pantaloons|zudio|max\s*fashion|miniso|tata\s*cliq|bata|nike|adidas|puma|skechers|footwear|shoes?|clothing|apparel|garments?|fashion|boutique|electronics|furniture|home\s*decor|retail|store|mart|mall|shopping)\b/i;

const REFUND_REVERSAL_RE = /\b(?:refund(?:ed)?|reversal|reversed|cashback|chargeback)\b/i;

const INCOME_FORMAL_RE =
  /\b(?:salary|payroll|stipend|dividend|interest|scholarship|grant|fellowship|pension|honorarium|bonus|commission|wages|freelance|payout|reimbursement)\b/i;

const INCOME_ORG_RE =
  /\b(?:pvt\.?\s*ltd\.?|private\s+limited|limited|ltd\.?|llp|corp\.?|corporation|inc\.?|llc|technologies|technology|solutions|systems|services|consulting|consultancy|associates|studios|labs|foundation|institute|university|college|academy|trust|council|holdings|ventures|enterprises|agency|epfo|iit|nit|iiit|aiims)\b/i;

const PERSONAL_VPA_HANDLES = /@(?:ybl|ibl|axl|okhdfcbank|okicici|oksbi|okaxis|paytm|apl|upi|sbi|hdfcbank|icici|axisbank|fbl|jupiteraxis|freecharge)\b/i;

const COMMERCIAL_OR_VAGUE_RE =
  /\b(?:pvt|ltd|llp|corp|inc|llc|co|traders?|trading|enterprise|enterprises|agencies|agency|associates|solutions|services|industries|exports|imports|distributors|wholesalers|hardware|electronics|pharma|medical|clinic|hospital|salon|school|college|academy|trust|ngo|hotel|restaurant|cafe|bakery|mart|store|shop|mall|pos|merchant|vendor|unknown|upi|transaction|payment|atm|bank|m\/s)\b/i;

function isLikelyPersonalName(desc) {
  const s = String(desc || '').trim();
  if (!s || /\d/.test(s) || s.includes('@') || s.includes('/')) return false;
  if (COMMERCIAL_OR_VAGUE_RE.test(s)) return false;
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > 4) return false;
  return words.every((w) => /^[A-Za-z][A-Za-z'.-]{0,24}$/.test(w));
}

function categorize(description, type, rawText = '') {
  const desc = String(description || '').trim();
  const context = `${desc} ${rawText}`;

  if (type === 'CREDITED') {
    if (REFUND_REVERSAL_RE.test(context)) return 'Transfers';
    if (INCOME_FORMAL_RE.test(context) || INCOME_ORG_RE.test(desc)) return 'Income';
    if (
      PERSONAL_VPA_HANDLES.test(desc) ||
      isLikelyPersonalName(desc) ||
      /\b(?:trf|transfer|self|own\s*a\/c|own\s*account)\b/i.test(context)
    ) {
      return 'Transfers';
    }
    return 'Other';
  }

  // DEBITED categorization: explicit Other intents first, then specific merchant domains, then Transfers tie-breaker.
  if (EXPLICIT_OTHER_RE.test(desc) || /\b(?:atm|cash\s+withdrawal|withdrawn\s+at)\b/i.test(rawText)) {
    return 'Other';
  }
  if (FOOD_RE.test(desc)) return 'Food';
  if (TRAVEL_RE.test(desc)) return 'Travel';
  if (BILLS_RE.test(desc)) return 'Bills';
  if (SHOPPING_RE.test(desc)) return 'Shopping';

  if (
    PERSONAL_VPA_HANDLES.test(desc) ||
    /\b(?:trf|transfer|upi\s+lite|top[- ]?up|self|own\s*a\/c|own\s*account)\b/i.test(context) ||
    isLikelyPersonalName(desc)
  ) {
    return 'Transfers';
  }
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
  '(?=\\s+(?:on|via|using|through|from|ref|refno|reference|upi|txn|transaction|a\\/c|ac|account|at|with|for|towards|dated|bank|utr|if\\s+not|call)\\b|[.,;(\\n\\r]|$)';

function extractParty(title, body, type, isUpiLite = false) {
  const text = `${title}\n${body}`.replace(/[ \t]+/g, ' ');

  if (isUpiLite) return 'UPI LITE Top-up';

  // Bank SMS: "UPI/DR/123456789012/RAHUL KUMAR/HDFC" or "UPI/CR/…/NAME/…"
  const upiInfo = /\bUPI\/(?:DR|CR|P2A|P2M)\/\d+\/([^\/\n]+?)(?:\/|\n|$)/i.exec(text);
  if (upiInfo && upiInfo[1].trim()) return cleanParty(upiInfo[1]);

  if (type === 'CREDITED') {
    const m1 = /(?:^|\n)\s*([^\n₹]{2,60}?)\s+(?:paid|sent)\s+you\b/i.exec(text);
    if (m1) return cleanParty(m1[1]);
    const m2 = new RegExp(`\\bfrom\\s+(?:VPA\\s+)?(.+?)${PARTY_STOP}`, 'i').exec(text);
    if (m2) return cleanParty(m2[1]);
    const m3 = new RegExp(`\\bby\\s+(.+?)${PARTY_STOP}`, 'i').exec(text);
    if (m3 && !/^(?:₹|rs\.?|inr)?\s*[0-9,]+(?:\.[0-9]+)?$/i.test(m3[1].trim())) return cleanParty(m3[1]);
  } else {
    const m1 = new RegExp(`\\bto\\s+(?:VPA\\s+)?(.+?)${PARTY_STOP}`, 'i').exec(text);
    if (m1) return cleanParty(m1[1]);
    const m2 = new RegExp(`\\bat\\s+(.+?)${PARTY_STOP}`, 'i').exec(text);
    if (m2) return cleanParty(m2[1]);
    const m2b = new RegExp(`\\btowards\\s+(.+?)${PARTY_STOP}`, 'i').exec(text);
    if (m2b) return cleanParty(m2b[1]);
    const m3 = /\bpaid\s+(?!you\b)([A-Za-z][A-Za-z0-9 &'._-]{1,50}?)\s+(?:₹|rs\.?|inr)/i.exec(text);
    if (m3) return cleanParty(m3[1]);
  }
  const fromTitle = cleanParty(title || '');
  if (
    fromTitle &&
    !/(payment|transaction|successful|received|debited|credited|paid|sent|money|upi|alert|notification|messages?|bank\s*sms|\bsbi(?:inb)?\b|\bhdfc(?:bk)?\b|\bicici\b|\baxis(?:bk)?\b|\bkotak\b|\bidfc\b)/i.test(fromTitle) &&
    !/^[A-Z]{2}-[A-Z0-9]{4,}(?:-[STP])?$/.test(fromTitle)
  ) {
    return fromTitle;
  }
  return 'UPI transaction';
}

const MONTH_MAP = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function isValidCalendarDate(year, month, day) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function extractSmsDate(text) {
  const iso = /\b(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/.exec(text);
  if (iso) return iso[0];

  const monMatch = /\b(\d{1,2})[-\s/]?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[,\s/-]*(\d{2,4})\b/i.exec(text);
  if (monMatch) {
    const day = Number(monMatch[1]);
    const mon = MONTH_MAP[monMatch[2].slice(0, 3).toLowerCase()];
    const rawYear = Number(monMatch[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (mon && isValidCalendarDate(year, mon, day)) {
      return `${String(year).padStart(4, '0')}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const mdyMatch = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})[,\s/-]+(\d{2,4})\b/i.exec(text);
  if (mdyMatch) {
    const mon = MONTH_MAP[mdyMatch[1].slice(0, 3).toLowerCase()];
    const day = Number(mdyMatch[2]);
    const rawYear = Number(mdyMatch[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (mon && isValidCalendarDate(year, mon, day)) {
      return `${String(year).padStart(4, '0')}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const numMatch = /\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/.exec(text);
  if (numMatch) {
    const day = Number(numMatch[1]);
    const mon = Number(numMatch[2]);
    const rawYear = Number(numMatch[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (isValidCalendarDate(year, mon, day)) {
      return `${String(year).padStart(4, '0')}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

function normalizeExternalRef(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (cleaned.length < 6 || cleaned.length > 64 || !/\d/.test(cleaned)) return null;
  return cleaned;
}

function extractRefNo(text) {
  const upiSlash = /\bUPI\/(?:DR|CR|P2A|P2M)\/(\d{4,24})\//i.exec(text);
  if (upiSlash) return upiSlash[1];

  const m = /\b(?:upi\s*)?(?:transaction\s*(?:id|no\.?|number)|txn\s*(?:id|no\.?|number)|ref(?:erence)?\s*(?:no\.?|number|id)|refno|upi\s*ref|ref|utr)\s*(?:[:#-]|is)?\s*([A-Z0-9]{6,32})\b/i.exec(text);
  if (m && /\d/.test(m[1])) return m[1];
  return null;
}

function sanitizeText(raw) {
  let out = String(raw ?? '');
  // Mask account numbers to last 4 digits so full account numbers are never stored or echoed
  out = out.replace(
    /\b(a\/c(?:\s*no\.?)?|acct?(?:\s*no\.?)?|account(?:\s*no\.?)?)\s*[:#-]?\s*[x*]*(\d{5,})\b/gi,
    (_, label, digits) => `${label} X${digits.slice(-4)}`
  );
  // Strip toll-free / fraud helpline footers
  out = out.replace(/\bIf\s+not\s+(?:u\??|done\s+by\s+u\b).*$/i, '');
  return out.replace(/\s+/g, ' ').trim();
}

function pickAmount(text) {
  // Remove "available balance" fragments so they are not mistaken for the transaction amount.
  const withoutBalance = text.replace(BALANCE_FRAG_RE, ' ');
  const m = AMOUNT_RE.exec(withoutBalance)
    || VERB_AMOUNT_RE.exec(withoutBalance)
    || DECIMAL_BEFORE_VERB_RE.exec(withoutBalance);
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

  if (SENSITIVE_RE.test(text)) {
    return { ok: false, reason: OTP_REASON_RE.test(text) ? 'otp' : 'sensitive' };
  }
  if (FAILED_RE.test(text)) return { ok: false, reason: 'failed_or_pending' };
  if (REMINDER_RE.test(text)) return { ok: false, reason: 'reminder_or_request' };

  const amount = pickAmount(text);
  if (!amount) return { ok: false, reason: 'no_amount' };

  const isUpiLite = UPI_LITE_TOPUP_RE.test(text) && TOPUP_SUCCESS_RE.test(text);
  const strong =
    STRONG_TXN_RE.test(text) ||
    VERB_AMOUNT_RE.test(text) ||
    DECIMAL_BEFORE_VERB_RE.test(text) ||
    isUpiLite;
  if (!strong) return { ok: false, reason: 'not_transactional' };

  const isFormalAccountCredit = /\ba\/c\b/i.test(text) && /\bcredited\b/i.test(text);
  if (PROMO_RE.test(text) && !isFormalAccountCredit && (
    /\b(?:offer|coupon|discount|use\s+code|promo|scratch\s*card|referral|refer\s+(?:a\s+)?friend|invite)\b|\b(?:get|upto|up\s+to)\s+(?:₹|rs\.?|inr)/i.test(text) ||
    !/\b(?:paid|sent|debited|credited|received|spent|withdrawn)\b/i.test(text)
  )) {
    return { ok: false, reason: 'promo' };
  }

  const creditPos = earliest(text, CREDIT_KEYWORDS);
  const debitPos = earliest(text, DEBIT_KEYWORDS);
  if (creditPos === Infinity && debitPos === Infinity) return { ok: false, reason: 'unknown_direction' };
  const transaction_type = isUpiLite && !/\brefund(?:ed)?\b/i.test(text)
    ? 'DEBITED'
    : creditPos < debitPos ? 'CREDITED' : 'DEBITED';

  const description = sanitizeText(extractParty(title, body, transaction_type, isUpiLite)) ||
    (isUpiLite ? 'UPI LITE Top-up' : 'UPI transaction');
  const category = categorize(description, transaction_type, text);
  const ref_no = extractRefNo(text);
  const external_ref = normalizeExternalRef(payload?.external_ref) || normalizeExternalRef(ref_no);

  let at = parseReceivedAt(payload?.received_at);
  let parts = tzParts(at, tz);
  const smsDate = extractSmsDate(text);
  if (smsDate && smsDate !== parts.date) {
    const dayShiftMs = Date.parse(`${smsDate}T00:00:00Z`) - Date.parse(`${parts.date}T00:00:00Z`);
    if (Number.isFinite(dayShiftMs)) {
      at = new Date(at.getTime() + dayShiftMs);
      parts = tzParts(at, tz);
    }
  }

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
    ...(ref_no ? { ref_no } : {}),
    ...(external_ref ? { external_ref } : {}),
  };
}

module.exports = { parseNotification, categorize, sourceLabel, sanitizeText, normalizeExternalRef, STANDARD_CATEGORIES };
