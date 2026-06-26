require('dotenv').config({
  path: require('path').resolve(__dirname, '.env')
});

const nodemailer = require('nodemailer');

const {
  SMTP_HOST,
  SMTP_PORT,
  SMTP_USER,
  SMTP_PASS,
  SMTP_FROM
} = process.env;

(async () => {

  console.log('[smtp-auth-test] host:', SMTP_HOST);
  console.log('[smtp-auth-test] port:', SMTP_PORT);
  console.log('[smtp-auth-test] user:', SMTP_USER);
  console.log('[smtp-auth-test] passLen:', (SMTP_PASS || '').length);

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 587,
    secure: false,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });

  try {
    console.log('[smtp-auth-test] transporter.verify()...');
    await transporter.verify();
    console.log('✅ verify() OK');
  } catch (e) {
    console.error('❌ verify() FAILED:', e && e.message ? e.message : e);
    process.exit(1);
  }

  try {
    console.log('[smtp-auth-test] sendMail()...');
    const info = await transporter.sendMail({
      from: SMTP_FROM || SMTP_USER,
      to: 'anjalivish06@gmail.com',
      subject: 'Brevo SMTP auth verify',
      text: 'SMTP working.',
    });

    console.log('✅ sendMail OK:', info.messageId);

  } catch (e) {
    console.error('❌ sendMail FAILED:', e && e.message ? e.message : e);
    process.exit(1);
  }

})();