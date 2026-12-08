'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseNotification } = require('../src/services/parser');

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

test('Google Pay credit: "X paid you"', () => {
  const r = p('com.google.android.apps.nbu.paisa.user', 'Rahul Sharma paid you ₹1,500', 'Tap to view');
  assert.equal(r.ok, true);
  assert.equal(r.transaction_type, 'CREDITED');
  assert.equal(r.amount, '1500.00');
  assert.equal(r.description, 'Rahul Sharma');
  assert.equal(r.category, 'Income');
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
