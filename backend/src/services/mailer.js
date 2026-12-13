'use strict';
const config = require('../config');

let nodemailer = null;
try {
  nodemailer = require('nodemailer');
} catch {
  nodemailer = null;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildResetEmailHtml({ name, resetUrl, ttlMinutes }) {
  const safeName = escapeHtml(name || 'there');
  const safeUrl = escapeHtml(resetUrl);
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background-color:#0B1018;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#F8FAFC;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:#131A24;border:1px solid #1F2A38;border-radius:20px;padding:28px;">
      <tr>
        <td>
          <div style="display:inline-block;padding:6px 12px;border-radius:999px;background-color:#0E2E24;border:1px solid #124E3B;color:#10B981;font-size:12px;font-weight:700;letter-spacing:0.04em;">
            FinDos
          </div>
          <h1 style="margin:18px 0 8px;font-size:22px;font-weight:700;color:#10B981;">
            Reset your password
          </h1>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#94A3B8;">
            Hi ${safeName}, we received a request to reset the password for your FinDos account. Click the button below to choose a new password.
          </p>
          <p style="margin:24px 0;">
            <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background-color:#10B981;color:#052E16;text-decoration:none;border-radius:12px;font-size:14px;font-weight:700;">
              Reset Password
            </a>
          </p>
          <p style="margin:0 0 12px;font-size:12px;line-height:1.5;color:#94A3B8;">
            This link expires in <strong style="color:#F8FAFC;">${ttlMinutes} minutes</strong> and can only be used once. If you didn&apos;t request a password reset, you can safely ignore this email.
          </p>
          <p style="margin:16px 0 0;padding-top:16px;border-top:1px solid #1F2A38;font-size:11px;line-height:1.5;color:#64748B;word-break:break-all;">
            Or copy and paste this link into your browser:<br />
            <a href="${safeUrl}" style="color:#10B981;text-decoration:underline;">${safeUrl}</a>
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function getTransporter(smtp = config.smtp) {
  if (!nodemailer || !smtp?.host) return null;
  const auth = smtp.user && smtp.pass
    ? { user: smtp.user, pass: smtp.pass }
    : undefined;
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    ...(auth ? { auth } : {}),
  });
}

async function sendViaBrevo({ brevo, to, name, subject, html, text, fetchImpl = globalThis.fetch }) {
  if (!brevo?.senderEmail) {
    throw new Error('BREVO_API_KEY is set, but BREVO_SENDER_EMAIL is missing.');
  }
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(10_000)
    : undefined;

  const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': brevo.apiKey,
    },
    body: JSON.stringify({
      sender: {
        name: brevo.senderName || 'FinDos',
        email: brevo.senderEmail,
      },
      to: [{ email: to, ...(name ? { name } : {}) }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
    ...(signal ? { signal } : {}),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Brevo API error (${res.status}): ${detail || res.statusText}`);
  }
  return { sent: true, mode: 'brevo' };
}

async function sendPasswordResetEmail(
  { to, name, resetUrl },
  { mailerConfig = config, fetchImpl = globalThis.fetch, transporter: injectedTransporter } = {}
) {
  const ttlMinutes = mailerConfig.resetTokenTtlMinutes;
  const subject = 'Reset your FinDos password';
  const text = `Hi ${name || 'there'},\n\nReset your FinDos password using this link (valid for ${ttlMinutes} minutes):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`;
  const html = buildResetEmailHtml({ name, resetUrl, ttlMinutes });

  if (mailerConfig.brevo?.apiKey) {
    return sendViaBrevo({
      brevo: mailerConfig.brevo,
      to,
      name,
      subject,
      html,
      text,
      fetchImpl,
    });
  }

  const transporter = injectedTransporter ?? getTransporter(mailerConfig.smtp);
  if (!transporter) {
    console.log(`[FinDos Mailer] Email provider not configured. Password reset link for ${to}: ${resetUrl}`);
    return { sent: false, mode: 'console' };
  }

  await transporter.sendMail({
    from: mailerConfig.smtp.from,
    to,
    subject,
    text,
    html,
  });
  return { sent: true, mode: 'smtp' };
}

module.exports = {
  buildResetEmailHtml,
  sendViaBrevo,
  sendPasswordResetEmail,
};
