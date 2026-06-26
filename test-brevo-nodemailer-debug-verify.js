/*
Nodemailer debug verify for Brevo SMTP.

Goals:
- Enable nodemailer debug + logger.
- Call transporter.verify().
- Never print full password (only masked/passLen).
- Print which auth method Nodemailer appears to select (best-effort).

Usage:
  node backend/test-brevo-nodemailer-debug-verify.js

Env vars (recommended):
  SMTP_HOST (default: smtp-relay.brevo.com)
  SMTP_PORT (default: 587)
  SMTP_USER
  SMTP_PASS
  SMTP_FROM (optional)
*/

require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });

const nodemailer = require('nodemailer');

const SMTP_HOST = process.env.SMTP_HOST || 'smtp-relay.brevo.com';
const SMTP_PORT = Number(process.env.SMTP_PORT) || 587;
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const SMTP_FROM = process.env.SMTP_FROM || SMTP_USER;

if (!SMTP_USER || !SMTP_PASS) {
  console.error('Missing SMTP_USER or SMTP_PASS in .env');
  process.exit(2);
}

function maskPass(pass) {
  const len = String(pass).length;
  return `<masked len=${len}>`;
}

console.log('[nodemailer-debug-verify] host:', SMTP_HOST);
console.log('[nodemailer-debug-verify] port:', SMTP_PORT);
console.log('[nodemailer-debug-verify] user:', SMTP_USER);
console.log('[nodemailer-debug-verify] passLen:', String(SMTP_PASS).length);
console.log('[nodemailer-debug-verify] passPreview:', maskPass(SMTP_PASS));

const transporter = nodemailer.createTransport({
  host: SMTP_HOST,
  port: SMTP_PORT,
  secure: false, // 587 => STARTTLS
  auth: {
    user: SMTP_USER,
    pass: SMTP_PASS,
  },
  logger: true,
  debug: true,
  connectionTimeout: 20000,
  socketTimeout: 20000,
  tls: {
    // Keep strict false to avoid confusing TLS trust issues with SMTP auth failures.
    // We are isolating auth first; STARTTLS mechanics will still be shown in debug logs.
    rejectUnauthorized: false,
  },
  // Note: nodemailer will choose auth mechanisms based on server capabilities.
});

(async () => {
  try {
    // Best-effort: nodemailer doesn't expose the exact auth mechanism before connection.
    // Debug output will typically show 'AUTH LOGIN' or 'AUTH PLAIN' attempts.
    console.log('\n[nodemailer-debug-verify] transporter.verify() ...');
    await transporter.verify();
    console.log('✅ verify() OK');

    console.log('\n[nodemailer-debug-verify] sendMail() (sanity) ...');
    const info = await transporter.sendMail({
      from: SMTP_FROM,
      to: process.env.TEST_RECIPIENT || 'anjalivish06@gmail.com',
      subject: 'Brevo SMTP debug verify (Nodemailer)',
      text: 'If you can read this, SMTP auth + STARTTLS worked.',
    });
    console.log('✅ sendMail OK:', info.messageId);
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    console.error('❌ verify()/sendMail FAILED:', msg);
    process.exit(1);
  }
})();

