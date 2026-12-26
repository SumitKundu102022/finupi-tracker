'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseNotification, categorize, sanitizeText } = require('../src/services/parser');

const RX = '2026-12-08T12:04:09.000Z'; // 17:34:09 IST
const p = (app_package, title, body) => parseNotification({ app_package, title, body, received_at: RX }, 'Asia/Kolkata');

test('Google Pay debit to merchant', () => {
  const r = p('com.google.android.apps.nbu.paisa.user', 'Paid ₹250.00 to Swiggy', 'Payment successful via Google Pay');
  assert.equal(r.ok, true);
  assert.equal(r.amount, '250.00');
  assert.equal(r.transaction_type, 'DEBITED');
  assert.equal(r.description, 'Swiggy');
  assert.equal(r.category, 'Food');
  assert.equal(r.date, '2026-12-08');
  assert.equal(r.time, '17:34:09');
  assert.equal(r.source_app, 'Google Pay');
});

test('Google Pay credit from individual defaults to Transfers (not Income)', () => {
  const r = p('com.google.android.apps.nbu.paisa.user', 'Rahul Sharma paid you ₹1,500', 'Tap to view');
  assert.equal(r.ok, true);
  assert.equal(r.transaction_type, 'CREDITED');
  assert.equal(r.amount, '1500.00');
  assert.equal(r.description, 'Rahul Sharma');
  assert.equal(r.category, 'Transfers');
});

test('PhonePe sent money to person via VPA', () => {
  const r = p('com.phonepe.app', 'Sent ₹500 to priya@okhdfcbank', 'Transaction successful');
  assert.equal(r.transaction_type, 'DEBITED');
  assert.equal(r.description, 'priya@okhdfcbank');
  assert.equal(r.category, 'Transfers');
});

test('Paytm received money from', () => {
  const r = p('net.one97.paytm', 'Money received', '₹2,000 received from Amit Verma');
  assert.equal(r.transaction_type, 'CREDITED');
  assert.equal(r.amount, '2000.00');
  assert.equal(r.description, 'Amit Verma');
});

test('SuperPay payment', () => {
  const r = p('com.superpay.app', 'Payment successful', 'You paid ₹89 to Uber India');
  assert.equal(r.ok, true);
  assert.equal(r.transaction_type, 'DEBITED');
  assert.equal(r.description, 'Uber India');
  assert.equal(r.category, 'Travel');
  assert.equal(r.source_app, 'SuperPay');
});

test('bank SMS debit ignores available balance', () => {
  const r = p('com.google.android.apps.messaging', 'HDFCBK',
    'Rs.350.00 debited from A/c XX1234 on 08-12-26 to VPA zomato@icici. UPI Ref 6123. Avl Bal Rs.12,400.50');
  assert.equal(r.ok, true);
  assert.equal(r.amount, '350.00');
  assert.equal(r.transaction_type, 'DEBITED');
  assert.equal(r.description, 'zomato@icici');
  assert.equal(r.category, 'Food');
  assert.equal(r.source_app, 'SMS');
});

test('bank SMS credit', () => {
  const r = p('com.android.mms', 'SBIINB', 'INR 5,000.00 credited to your A/c XX9876 on 08-Dec-26 from VPA mom@oksbi (UPI Ref 998).');
  assert.equal(r.transaction_type, 'CREDITED');
  assert.equal(r.amount, '5000.00');
});

test('bank SMS with UPI/DR info line', () => {
  const r = p('com.android.mms', 'AXISBK', 'Rs 120 debited from A/c XX1111. Info: UPI/DR/123456789012/RAMESH TEA STALL/AXIS. Bal Rs 900');
  assert.equal(r.transaction_type, 'DEBITED');
  assert.equal(r.amount, '120.00');
  assert.equal(r.description, 'RAMESH TEA STALL');
});

test('discards OTP, promos, reminders, failures, requests', () => {
  const cases = [
    ['OTP', 'Your OTP is 482913 for ₹500 payment. Do not share.'],
    ['promo', 'Get up to ₹100 cashback on your next recharge! Offer ends soon'],
    ['promo', 'You won a scratch card worth ₹50'],
    ['promo', 'Refer a friend and get ₹100 credited when they pay'],
    ['promo', 'Use code PAY50 and earn ₹50 cashback when you paid ₹200'],
    ['reminder', 'Reminder: your electricity bill of ₹1,240 is due on 10 Dec'],
    ['failed', 'Payment of ₹300 to Shop failed. Money will be refunded if debited.'],
    ['request', 'Rohit requested ₹200 from you'],
  ];
  for (const [label, body] of cases) {
    const r = p('com.google.android.apps.nbu.paisa.user', 'Notification', body);
    assert.equal(r.ok, false, `${label} should be discarded: ${body}`);
  }
});

test('discards notification without amount', () => {
  assert.equal(p('com.phonepe.app', 'Welcome', 'Check out new features').ok, false);
});

test('received_at as epoch ms and date rollover in IST', () => {
  // 2026-12-31T19:00:00Z == 2027-01-01 00:30 IST
  const r = parseNotification({ app_package: 'com.phonepe.app', title: 'Paid ₹10 to Chai Point', body: '', received_at: Date.UTC(2026, 11, 31, 19, 0, 0) }, 'Asia/Kolkata');
  assert.equal(r.date, '2027-01-01');
  assert.equal(r.month_year, '2027-01');
  assert.equal(r.time, '00:30:00');
});

test('recognizes OEM SMS packages and Indian UPI apps', () => {
  assert.equal(p('com.oplus.mms', 'ICICIB', 'Rs 200 debited from A/c XX1234 to VPA chai@ybl').source_app, 'SMS');
  assert.equal(p('com.miui.mms', 'HDFCBK', 'Rs 200 debited from A/c XX1234 to VPA chai@ybl').source_app, 'SMS');
  assert.equal(p('com.truecaller', 'AXISBK', 'Rs 200 debited from A/c XX1234 to VPA chai@ybl').source_app, 'SMS');
  assert.equal(p('com.dreamplug.androidapp', 'Paid ₹499 to Blue Tokai', 'via CRED UPI').source_app, 'CRED');
  assert.equal(p('in.amazon.mShop.android.shopping', 'Paid ₹999 to Amazon', 'Amazon Pay UPI').source_app, 'Amazon Pay');
  assert.equal(p('money.super.payments', 'Paid ₹50 to Tea Stall', 'Payment successful').source_app, 'SuperPay');
});

test('SBI UPI debit SMS without Rs. prefix (Sample 1: SUMANAKUNDU KUN)', () => {
  const sms = 'Dear UPI user A/C X6340 debited by 1001.00 on date 11Dec26 trf to SUMANAKUNDU KUN Refno 634522033402 If not u? call-1800111109 for other services-18001234-SBI';
  const r = p('com.google.android.apps.messaging', 'AD-SBIUPI-S', sms);
  assert.equal(r.ok, true);
  assert.equal(r.amount, '1001.00');
  assert.equal(r.transaction_type, 'DEBITED');
  assert.equal(r.description, 'SUMANAKUNDU KUN');
  assert.equal(r.category, 'Transfers');
  assert.equal(r.date, '2026-12-11');
  assert.equal(r.month_year, '2026-12');
  assert.equal(r.ref_no, '634522033402');
  assert.equal(r.source_app, 'SMS');
});

test('SBI UPI LITE Top-up SMS (Sample 2 & Rs.200.00 case)', () => {
  const sms = 'Dear User UPI LITE Top-up on SBI Rs.30.00 is successful. Ref No 671169844751. If not done by u, call 18001234 -SBI';
  const r = p('com.google.android.apps.messaging', 'AD-SBIUPI-S', sms);
  assert.equal(r.ok, true);
  assert.equal(r.amount, '30.00');
  assert.equal(r.transaction_type, 'DEBITED');
  assert.equal(r.description, 'UPI LITE Top-up');
  assert.equal(r.category, 'Transfers');
  assert.equal(r.ref_no, '671169844751');
  assert.equal(r.source_app, 'SMS');

  const sms200 = 'Dear User UPI LITE Top-up on SBI Rs.200.00 is successful. Ref No 671338182580. If not done by u, call 18001234 -SBI';
  const r200 = p('com.google.android.apps.messaging', 'SBIINB', sms200);
  assert.equal(r200.ok, true);
  assert.equal(r200.amount, '200.00');
  assert.equal(r200.transaction_type, 'DEBITED');
  assert.equal(r200.description, 'UPI LITE Top-up');
  assert.equal(r200.category, 'Transfers');
  assert.equal(r200.ref_no, '671338182580');

  const san200 = p('com.google.android.apps.messaging', 'UPI LITE Top-up', 'Rs.200.00 debited trf to UPI LITE Top-up on date 2026-12-13 Refno 671338182580');
  assert.equal(san200.ok, true);
  assert.equal(san200.amount, '200.00');
  assert.equal(san200.transaction_type, 'DEBITED');
  assert.equal(san200.description, 'UPI LITE Top-up');
  assert.equal(san200.category, 'Transfers');
  assert.equal(san200.date, '2026-12-13');
  assert.equal(san200.ref_no, '671338182580');
});

test('SBI UPI debit SMS without Rs. prefix (Sample 3: UMESH SUBHASH KE)', () => {
  const sms = 'Dear UPI user A/C X5330 debited by 10.00 on date 12Dec26 trf to UMESH SUBHASH KE Refno 634238308985 If not u? call-1800111109 for other services-18001234-SBI';
  const r = p('com.samsung.android.messaging', 'SBIINB', sms);
  assert.equal(r.ok, true);
  assert.equal(r.amount, '10.00');
  assert.equal(r.transaction_type, 'DEBITED');
  assert.equal(r.description, 'UMESH SUBHASH KE');
  assert.equal(r.category, 'Transfers');
  assert.equal(r.date, '2026-12-12');
  assert.equal(r.month_year, '2026-12');
  assert.equal(r.ref_no, '634238308985');
  assert.equal(r.source_app, 'SMS');
});

test('parses Android sanitized forward payloads identically and supports currency-less credits', () => {
  const san1 = p('com.google.android.apps.messaging', 'UPI Debit', 'Rs.1001.00 debited trf to SUMANAKUNDU KUN on date 2026-12-11 Refno 634522033402');
  assert.equal(san1.ok, true);
  assert.equal(san1.amount, '1001.00');
  assert.equal(san1.transaction_type, 'DEBITED');
  assert.equal(san1.description, 'SUMANAKUNDU KUN');
  assert.equal(san1.category, 'Transfers');
  assert.equal(san1.date, '2026-12-11');

  const san2 = p('com.google.android.apps.messaging', 'UPI LITE Top-up', 'UPI LITE Top-up Rs.30.00 is successful on date 2026-12-12 Refno 671169844751');
  assert.equal(san2.ok, true);
  assert.equal(san2.amount, '30.00');
  assert.equal(san2.transaction_type, 'DEBITED');
  assert.equal(san2.description, 'UPI LITE Top-up');
  assert.equal(san2.category, 'Transfers');

  const cr = p('com.android.mms', 'SBIINB', 'Dear UPI user A/C X6340 credited by 2500.50 on date 12Dec26 from RAHUL VERMA Refno 112233445566');
  assert.equal(cr.ok, true);
  assert.equal(cr.amount, '2500.50');
  assert.equal(cr.transaction_type, 'CREDITED');
  assert.equal(cr.description, 'RAHUL VERMA');
  assert.equal(cr.category, 'Transfers');
  assert.equal(cr.date, '2026-12-12');
});

test('categorize enforces Credit != Income rule across organizations, individuals, refunds, and all 7 categories', () => {
  // Credits that MUST be Income
  assert.equal(categorize('ACME TECH PVT LTD', 'CREDITED', 'Salary credited'), 'Income');
  assert.equal(categorize('INFOSYS LTD', 'CREDITED', 'Dividend payout'), 'Income');
  assert.equal(categorize('ALPHA CONSULTING LLP', 'CREDITED', 'Client payout'), 'Income');
  assert.equal(categorize('IIT DELHI', 'CREDITED', 'Internship Stipend credited'), 'Income');
  assert.equal(categorize('DELHI UNIVERSITY', 'CREDITED', 'Research grant credited'), 'Income');
  assert.equal(categorize('SBI BANK INTEREST', 'CREDITED', 'Quarterly interest credited'), 'Income');
  assert.equal(categorize('GLOBAL CORP', 'CREDITED', 'Payroll credit'), 'Income');

  // Credits that MUST be Transfers (individuals, self, refunds/cashbacks/reversals)
  assert.equal(categorize('Rahul Sharma', 'CREDITED', 'Rahul Sharma paid you ₹1,500'), 'Transfers');
  assert.equal(categorize('Amit Verma', 'CREDITED', '₹2,000 received from Amit Verma'), 'Transfers');
  assert.equal(categorize('SUMIT KUNDU', 'CREDITED', 'Credited from SUMIT KUNDU'), 'Transfers');
  assert.equal(categorize('mom@oksbi', 'CREDITED', 'Credited from VPA mom@oksbi'), 'Transfers');
  assert.equal(categorize('Own Account', 'CREDITED', 'Self transfer from A/c XX1234'), 'Transfers');
  assert.equal(categorize('Swiggy', 'CREDITED', 'Refund of Rs.450 from Swiggy'), 'Transfers');
  assert.equal(categorize('Amazon', 'CREDITED', 'Cashback reversal of Rs.50 credited to A/c XX1234'), 'Transfers');

  // Food (delivery, quick commerce, bakeries, supermarkets)
  assert.equal(categorize('Blinkit', 'DEBITED'), 'Food');
  assert.equal(categorize('Zepto', 'DEBITED'), 'Food');
  assert.equal(categorize('Swiggy Instamart', 'DEBITED'), 'Food');
  assert.equal(categorize('DMart Supermarket', 'DEBITED'), 'Food');
  assert.equal(categorize('Theobroma Bakery', 'DEBITED'), 'Food');

  // Travel (cabs, trains, airlines, fuel, tolls, hotels)
  assert.equal(categorize('IRCTC', 'DEBITED'), 'Travel');
  assert.equal(categorize('IndiGo Airlines', 'DEBITED'), 'Travel');
  assert.equal(categorize('Indian Oil Petrol Pump', 'DEBITED'), 'Travel');
  assert.equal(categorize('NHAI FASTag Toll', 'DEBITED'), 'Travel');
  assert.equal(categorize('OYO Hotel', 'DEBITED'), 'Travel');

  // Bills (rent, utilities, telecom, OTT/SaaS, insurance, EMIs)
  assert.equal(categorize('House Rent', 'DEBITED'), 'Bills');
  assert.equal(categorize('BESCOM Electricity', 'DEBITED'), 'Bills');
  assert.equal(categorize('Airtel Postpaid', 'DEBITED'), 'Bills');
  assert.equal(categorize('Netflix India', 'DEBITED'), 'Bills');
  assert.equal(categorize('HDFC Loan EMI', 'DEBITED'), 'Bills');

  // Shopping (e-commerce tie-breaker & retail)
  assert.equal(categorize('Amazon', 'DEBITED'), 'Shopping');
  assert.equal(categorize('Flipkart', 'DEBITED'), 'Shopping');
  assert.equal(categorize('Myntra', 'DEBITED'), 'Shopping');
  assert.equal(categorize('Croma Electronics', 'DEBITED'), 'Shopping');

  // Transfers (P2P personal names tie-breaker)
  assert.equal(categorize('Neha Gupta', 'DEBITED'), 'Transfers');
  assert.equal(categorize('UPI LITE Top-up', 'DEBITED', 'Rs.200 debited trf to UPI LITE Top-up'), 'Transfers');

  // Other (medical, salon, education fees, donations, ATM, vague merchants)
  assert.equal(categorize('Apollo Pharmacy', 'DEBITED'), 'Other');
  assert.equal(categorize('Looks Salon', 'DEBITED'), 'Other');
  assert.equal(categorize('St Xavier College Fee', 'DEBITED'), 'Other');
  assert.equal(categorize('GiveIndia Charity Donation', 'DEBITED'), 'Other');
  assert.equal(categorize('SBI ATM', 'DEBITED', 'Rs.2,000 withdrawn at SBI ATM'), 'Other');
  assert.equal(categorize('M/S Balaji Traders', 'DEBITED'), 'Other');
  assert.equal(categorize('UPI transaction', 'DEBITED'), 'Other');
});

test('sanitizeText redacts full account numbers and helpline footers', () => {
  const raw = 'Dear UPI user A/C 309876543210 debited by 1001.00 on date 11Dec26 trf to SUMANAKUNDU KUN Refno 634522033402 If not u? call-1800111109 for other services-18001234-SBI';
  const clean = sanitizeText(raw);
  assert.equal(clean.includes('309876543210'), false);
  assert.equal(clean.includes('1800111109'), false);
  assert.equal(clean.includes('A/C X3210'), true);
  assert.equal(clean.includes('Refno 634522033402'), true);
});

test('strictly blocks OTPs, PINs, CVVs, passwords, failed top-ups, and non-transaction bank alerts', () => {
  const sensitiveAndInvalid = [
    ['OTP with debited amount', '482913 is your OTP for A/C X6340 debited by 1001.00 on date 11Dec26. Do not share.'],
    ['OTP on UPI LITE Top-up', 'OTP 992104 for UPI LITE Top-up Rs.30.00 on SBI. Never share with anyone.'],
    ['UPI PIN reset', 'Your UPI PIN for A/C X6340 has been set successfully. Txn limit Rs.100000.'],
    ['MPIN alert', 'Dear User, 4812 is your MPIN for SBI mobile banking login.'],
    ['ATM PIN / CVV / password', 'CVV 419 and ATM PIN 8821 for your card Rs.500.00 verification password test'],
    ['Passcode login', 'Your passcode is 771290 to authorize Rs.1,001.00 transfer.'],
    ['Failed UPI debit', 'Dear UPI user A/C X6340 debit by 1001.00 trf to SUMANAKUNDU KUN failed.'],
    ['Failed UPI LITE Top-up', 'Dear User UPI LITE Top-up on SBI Rs.30.00 is unsuccessful. Call 18001234 -SBI'],
    ['Collect request with PIN', 'Collect request for Rs.1001.00 from SUMANAKUNDU KUN. Enter UPI PIN to approve.'],
    ['Scheduled future debit', 'Rs.1001.00 will be debited from A/C X6340 on 15Dec26 for EMI mandate.'],
    ['Balance-only SMS', 'Available balance in A/C X6340 as on 11Dec26 is Rs.12,400.50 -SBI'],
    ['KYC / Non-txn alert', 'Dear Customer, complete KYC for A/C 309876543210 or call 1800111109 -SBI'],
    ['UPI LITE Top-up promo', 'Get up to Rs.50 cashback on your first UPI LITE Top-up of Rs.200!'],
  ];
  for (const [label, body] of sensitiveAndInvalid) {
    const r = p('com.google.android.apps.messaging', 'SBI', body);
    assert.equal(r.ok, false, `${label} must be blocked: ${body}`);
  }
});

test('extracts comma-formatted dates and UPI reference numbers cleanly', () => {
  const r = p(
    'com.google.android.apps.nbu.paisa.user',
    'UPI Debit',
    'Rs.399.00 paid to OpenAI LLC on 06 Nov, 2026 UPI reference number: 645245457092',
    '2026-12-26T06:00:00Z'
  );
  assert.equal(r.ok, true);
  assert.equal(r.date, '2026-11-06');
  assert.equal(r.external_ref, '645245457092');
});
