const nodemailer = require('nodemailer');
const crypto = require('crypto');

// Email configuration - TEMP TESTING with Brevo
const createTransporter = () => {
  console.log("SMTP_USER_RUNTIME:", process.env.SMTP_USER);

  console.log(
    "SMTP_PASS_LEN_RUNTIME:",
    (process.env.SMTP_PASS || "").length
  );

  return nodemailer.createTransport({
    host: "smtp-relay.brevo.com",
    port: 587,
    secure: false,
    auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
    }
  });
};

// Generate verification token
const generateVerificationToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

// Send verification email
const sendVerificationEmail = async (email, name, verificationToken) => {
  try {
    console.log('Attempting to send verification email to:', email);
    const transporter = createTransporter();
    
    const verificationUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/verify-email?token=${verificationToken}`;

    console.log('[EMAIL_SERVICE] sendVerificationEmail called:', {
      email,
      name,
      verificationToken,
      verificationUrl,
    });
    
    const mailOptions = {
      from: `"${process.env.APP_NAME || 'Arthum AI'}" <${process.env.SMTP_FROM}>`,
      to: email,
      subject: 'Verify Your Email Address',
      html: `
        <div style="max-width: 600px; margin: 0 auto; font-family: Arial, sans-serif; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.1);">
          <!-- Header Section -->
          <div style="background:#0f172a;padding:25px;text-align:center;">
            <img
              src="https://mobile-api.arthumai.com/public/arthum_logo"
              alt="Arthum AI"
              style="height:70px;margin-bottom:10px;"
            />
            <h1 style="color:#ffffff;margin:0;">
              Arthum AI
            </h1>
            <p style="color:#cbd5e1;margin-top:8px;">
              AI Powered Learning Platform
            </p>
          </div>

          <!-- Body Section -->
          <div style="padding:30px;background:#ffffff;">
            <h2 style="color:#1e293b;">
              Welcome ${name}! 👋
            </h2>

            <p style="color:#475569;line-height:1.6;">
              Thank you for registering with Arthum AI.
              Please verify your email address to activate your account.
            </p>

            <div style="text-align:center;margin:35px 0;">
              <a href="${verificationUrl}"
                 style="
                   background:#2563eb;
                   color:#ffffff;
                   padding:14px 30px;
                   border-radius:8px;
                   text-decoration:none;
                   font-weight:bold;
                   display:inline-block;
                 ">
                Verify Email Address
              </a>
            </div>

            <p style="color:#64748b;">
              Or copy and paste this link into your browser:
            </p>

            <p style="word-break:break-all;color:#2563eb;">
              ${verificationUrl}
            </p>
            
            <p style="color:#666; font-size: 14px; margin-top: 25px;">
              This link will expire in 24 hours. If you didn't create an account, please ignore this email.
            </p>
          </div>

          <!-- Footer Section -->
          <div style="
            background:#f8fafc;
            padding:20px;
            text-align:center;
            border-top:1px solid #e2e8f0;
          ">
            <p style="margin:0;color:#64748b;font-size:13px;">
              © 2026 Arthum AI. All Rights Reserved.
            </p>

            <p style="margin-top:8px;color:#64748b;font-size:13px;">
              Support: support@arthumai.com
            </p>

            <p style="margin-top:8px;color:#94a3b8;font-size:12px;">
              This is an automated email from Arthum AI.
            </p>
          </div>
        </div>
      `
    };

    console.log('[EMAIL_SERVICE] verificationUrl:', verificationUrl);
    const result = await transporter.sendMail(mailOptions);
    console.log('[EMAIL_SERVICE] ✅ Verification email sent successfully:', {
      messageId: result?.messageId,
    });
    return { success: true, messageId: result.messageId };
  } catch (error) {
    console.error('❌ Error sending verification email:', error.message);
    return { success: false, error: error.message };
  }
};

// Send password reset email
const sendPasswordResetEmail = async (email, name, resetToken) => {
  try {
    const transporter = createTransporter();
    
    const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/reset-password?token=${resetToken}`;
    
    const mailOptions = {
      from: `"${process.env.APP_NAME || 'Arthum AI'}" <${process.env.SMTP_FROM}>`,
      to: email,
      subject: 'Reset Your Password',
      html: `
        <div style="max-width: 600px; margin: 0 auto; font-family: Arial, sans-serif; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.1);">
          <!-- Header Section -->
          <div style="background:#0f172a;padding:25px;text-align:center;">
            <img
              src="https://www.arthumai.com/logo-a.png"
              alt="Arthum AI"
              style="height:70px;margin-bottom:10px;"
            />
            <h1 style="color:#ffffff;margin:0;">
              Arthum AI
            </h1>
            <p style="color:#cbd5e1;margin-top:8px;">
              AI Powered Learning Platform
            </p>
          </div>

          <!-- Body Section -->
          <div style="padding:30px;background:#ffffff;">
            <h2 style="color:#1e293b;">
              Password Reset Request 🔐
            </h2>

            <p style="color:#475569;line-height:1.6;">
              Hello ${name},
            </p>
            
            <p style="color:#475569;line-height:1.6;">
              You requested to reset your password. Click the button below to reset it:
            </p>

            <div style="text-align:center;margin:35px 0;">
              <a href="${resetUrl}"
                 style="
                   background:#2563eb;
                   color:#ffffff;
                   padding:14px 30px;
                   border-radius:8px;
                   text-decoration:none;
                   font-weight:bold;
                   display:inline-block;
                 ">
                Reset Password
              </a>
            </div>

            <p style="color:#64748b;">
              Or copy and paste this link into your browser:
            </p>

            <p style="word-break:break-all;color:#2563eb;">
              ${resetUrl}
            </p>
            
          </div>

          <!-- Footer Section -->
          <div style="
            background:#f8fafc;
            padding:20px;
            text-align:center;
            border-top:1px solid #e2e8f0;
          ">
            <p style="margin:0;color:#64748b;font-size:13px;">
              © 2026 Arthum AI. All Rights Reserved.
            </p>

            <p style="margin-top:8px;color:#64748b;font-size:13px;">
              Support: support@arthumai.com
            </p>

            <p style="margin-top:8px;color:#94a3b8;font-size:12px;">
              This is an automated email from Arthum AI.
            </p>
          </div>
        </div>
      `
    };

    const result = await transporter.sendMail(mailOptions);
    console.log('Password reset email sent:', result.messageId);
    return { success: true, messageId: result.messageId };
  } catch (error) {
    console.error('Error sending password reset email:', error);
    return { success: false, error: error.message };
  }
};

// Send welcome email
const sendWelcomeEmail = async (email, name) => {
  try {
    const transporter = createTransporter();

    const appUrl = process.env.FRONTEND_URL || 'https://arthumai.com';

    const mailOptions = {
      from: `"${process.env.APP_NAME || 'Arthum AI'}" <${process.env.SMTP_FROM}>`,
      to: email,
      subject: 'Welcome to Arthum AI 🚀',
      html: `
        <div style="max-width: 600px; margin: 0 auto; font-family: Arial, sans-serif; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.1);">
          <!-- Header Section -->
          <div style="background:#0f172a;padding:25px;text-align:center;">
            <img
              src="https://www.arthumai.com/logo-a.png"
              alt="Arthum AI"
              style="height:70px;margin-bottom:10px;"
            />
            <h1 style="color:#ffffff;margin:0;">Arthum AI</h1>
            <p style="color:#cbd5e1;margin-top:8px;">AI Powered Learning Platform</p>
          </div>

          <!-- Body Section -->
          <div style="padding:30px;background:#ffffff;">
            <h2 style="color:#1e293b; margin:0 0 14px 0;">Welcome to Arthum AI, ${name}!</h2>

            <p style="color:#475569;line-height:1.6;margin:0 0 16px 0;">
              We’re excited to have you join the Arthum AI community.
            </p>

            <p style="color:#475569;line-height:1.6;margin:0 0 18px 0;">
              Your account has been successfully created and you are now ready to explore powerful AI-driven tools, smart learning experiences, and productivity-enhancing features designed to help you achieve more.
            </p>

            <p style="color:#475569;line-height:1.6;margin:0 0 22px 0;">
              Arthum AI is built to support your learning and daily workflow with thoughtful, personalized capabilities.
            </p>

            <div style="margin:26px 0 20px 0; padding:18px; border-radius:12px; border:1px solid #e2e8f0; background:#f8fafc;">
              <h3 style="color:#0f172a; margin:0 0 12px 0; font-size:16px;">What You Can Explore</h3>
              <ul style="list-style:none; padding:0; margin:0; color:#475569; line-height:1.8;">
                <li style="margin:0 0 8px 0;">
                  <span style="display:inline-block; width:22px; color:#16a34a; font-weight:bold;">✓</span>
                  AI-Powered Learning Tools
                </li>
                <li style="margin:0 0 8px 0;">
                  <span style="display:inline-block; width:22px; color:#16a34a; font-weight:bold;">✓</span>
                  Smart Productivity Features
                </li>
                <li style="margin:0 0 8px 0;">
                  <span style="display:inline-block; width:22px; color:#16a34a; font-weight:bold;">✓</span>
                  Personalized User Experience
                </li>
                <li style="margin:0 0 8px 0;">
                  <span style="display:inline-block; width:22px; color:#16a34a; font-weight:bold;">✓</span>
                  Educational Resources
                </li>
                <li style="margin:0;">
                  <span style="display:inline-block; width:22px; color:#16a34a; font-weight:bold;">✓</span>
                  Future Feature Updates
                </li>
              </ul>
            </div>

            <div style="text-align:center;margin:30px 0 8px 0;">
              <a href="${appUrl}" style="background:#2563eb; color:#ffffff; padding:14px 30px; border-radius:8px; text-decoration:none; font-weight:bold; display:inline-block;">
                Explore Arthum AI
              </a>
            </div>

            <p style="color:#64748b; margin:18px 0 0 0; font-size:13px; text-align:center;">
              This message was sent automatically. You can safely ignore it if you didn’t request this account.
            </p>
          </div>

          <!-- Footer Section -->
          <div style="background:#f8fafc; padding:20px; text-align:center; border-top:1px solid #e2e8f0;">
            <p style="margin:0;color:#64748b;font-size:13px;">© 2026 Arthum AI. All Rights Reserved.</p>
            <p style="margin-top:8px;color:#64748b;font-size:13px;">
              Support: <a href="mailto:support@arthumai.com" style="color:#2563eb; text-decoration:none;">support@arthumai.com</a>
            </p>
            <p style="margin-top:8px;color:#94a3b8;font-size:12px;">This is an automated email from Arthum AI.</p>
          </div>
        </div>
      `,
    };

    const result = await transporter.sendMail(mailOptions);

    console.log('[EMAIL_SERVICE] ✅ Welcome email sent successfully:', {
      messageId: result?.messageId,
    });

    return { success: true, messageId: result.messageId };
  } catch (error) {
    console.error('❌ Error sending welcome email:', error.message);
    return { success: false, error: error.message };
  }
};

const sendProfileUpdatedEmail = async (email, name, changedFields) => {
  try {
    const transporter = createTransporter();

    const safeName = name && String(name).trim().length ? String(name).trim() : 'User';
    const safeEmail = email && String(email).trim().length ? String(email).trim() : '';

    if (!safeEmail) {
      return { success: false, error: 'Email is required' };
    }

    const dateTime = new Date();
    const currentDateTime = dateTime.toLocaleString();

    const changedItems = Array.isArray(changedFields)
      ? changedFields.filter(Boolean)
      : [];

    const changesListHtml = changedItems.length
      ? changedItems
          .map(
            (field) =>
              `<li style="margin:0 0 8px 0; display:flex; align-items:flex-start; gap:10px;">\n` +
              `  <span style="display:inline-block; width:22px; color:#16a34a; font-weight:bold;">✓</span>\n` +
              `  <span style="color:#0f172a; font-weight:600;">${String(field)}</span>\n` +
              `</li>`
          )
          .join('')
      : `<li style="margin:0; color:#64748b;">No changes were detected.</li>`;

    const mailOptions = {
      from: `"${process.env.APP_NAME || 'Arthum AI'}" <${process.env.SMTP_FROM}>`,
      to: safeEmail,
      subject: 'Profile Updated Successfully | Arthum AI',
      html: `
        <div style="max-width: 600px; margin: 0 auto; font-family: Arial, sans-serif; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.1);">
          <!-- Header Section -->
          <div style="background:#0f172a;padding:25px;text-align:center;">
            <img
              src="https://www.arthumai.com/logo-a.png"
              alt="Arthum AI"
              style="height:70px;margin-bottom:10px;"
            />
            <h1 style="color:#ffffff;margin:0;">Arthum AI</h1>
            <p style="color:#cbd5e1;margin-top:8px;">AI Powered Learning Platform</p>
          </div>

          <!-- Body Section -->
          <div style="padding:30px;background:#ffffff;">
            <h2 style="color:#1e293b; margin:0 0 14px 0;">Hello ${safeName},</h2>

            <p style="color:#475569; line-height:1.6; margin:0 0 18px 0;">
              Your Arthum AI profile was successfully updated.
            </p>

            <div style="margin:26px 0 20px 0; padding:18px; border-radius:12px; border:1px solid #e2e8f0; background:#f8fafc;">
              <h3 style="color:#0f172a; margin:0 0 12px 0; font-size:16px;">Changes made:</h3>
              <ul style="list-style:none; padding:0; margin:0; color:#475569; line-height:1.8;">
                ${changesListHtml}
              </ul>
            </div>

            <p style="color:#64748b; margin:0 0 18px 0; font-size:13px;">
              Update Time: ${currentDateTime}
            </p>

            <p style="color:#475569; line-height:1.6; margin:0 0 12px 0;">
              If you made these changes, no action is required.
            </p>

            <p style="color:#64748b; line-height:1.6; margin:0;">
              If you did NOT make these changes, please reset your password immediately and contact support.
            </p>
          </div>

          <!-- Footer Section -->
          <div style="background:#f8fafc; padding:20px; text-align:center; border-top:1px solid #e2e8f0;">
            <p style="margin:0;color:#64748b;font-size:13px;">© 2026 Arthum AI. All Rights Reserved.</p>
            <p style="margin-top:8px;color:#64748b;font-size:13px;">
              Support: support@arthumai.com
            </p>
            <p style="margin-top:8px;color:#94a3b8;font-size:12px;">
              This is an automated email from Arthum AI.
            </p>
          </div>
        </div>
      `,
    };

    const result = await transporter.sendMail(mailOptions);
    return { success: true, messageId: result?.messageId };
  } catch (error) {
    console.error('❌ Error sending profile updated email:', error?.message || error);
    return { success: false, error: error?.message || String(error) };
  }
};

const sendGenerationCompletedEmail = async ({
  email,
  userName,
  contentType,
  subject,
  chapter,
  inputTokens,
  outputTokens,
  totalTokens,
  remainingBalance,
  createdAt,
}) => {
  try {
    if (!email || !String(email).trim()) {
      throw new Error('Email is required');
    }

    const transporter = createTransporter();

    const safeUserName = userName && String(userName).trim().length ? String(userName).trim() : 'User';
    const safeContentType = contentType && String(contentType).trim().length ? String(contentType).trim() : '';
    const safeSubject = subject && String(subject).trim().length ? String(subject).trim() : '';
    const safeChapter = chapter && String(chapter).trim().length ? String(chapter).trim() : '';

    // Token and balance values are intentionally omitted from the email template.
    const generatedOn = createdAt ? new Date(createdAt).toLocaleString() : new Date().toLocaleString();

    const mailOptions = {

      from: `"${process.env.APP_NAME || 'Arthum AI'}" <${process.env.SMTP_FROM}>`,
      to: email,
      subject: 'Generation Completed Successfully | Arthum AI',
      html: `
        <div style="max-width: 600px; margin: 0 auto; font-family: Arial, sans-serif; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.1);">
          <!-- Header Section -->
          <div style="background:#0f172a;padding:25px;text-align:center;">
            <img
              src="https://www.arthumai.com/logo-a.png"
              alt="Arthum AI"
              style="height:70px;margin-bottom:10px;"
            />
            <h1 style="color:#ffffff;margin:0;">Arthum AI</h1>
            <p style="color:#cbd5e1;margin-top:8px;">AI Powered Learning Platform</p>
          </div>

          <!-- Body Section -->
          <div style="padding:30px;background:#ffffff;">
            <h2 style="color:#1e293b; margin:0 0 18px 0;">Hello ${safeUserName}</h2>

            <p style="color:#475569; line-height:1.6; margin:0 0 18px 0;">
              Your content generation request has been completed successfully.
            </p>

            <div style="margin:26px 0; padding:18px; border-radius:12px; border:1px solid #e2e8f0; background:#f8fafc;">
              <h3 style="color:#0f172a; margin:0 0 12px 0; font-size:16px;">Generation Details</h3>

              <p style="color:#475569; margin:0 0 8px 0;"><b>Content Type:</b> ${safeContentType}</p>
              <p style="color:#475569; margin:0 0 8px 0;"><b>Subject:</b> ${safeSubject}</p>
              <p style="color:#475569; margin:0 0 8px 0;"><b>Chapter:</b> ${safeChapter}</p>

              <p style="color:#475569; margin:0 0 8px 0;"><b>Generation Status:</b> Completed</p>
              <p style="color:#475569; margin:0;"><b>Generated On:</b> ${generatedOn}</p>

              <div style="height:1px;background:#e2e8f0;margin:18px 0;"></div>

              <p style="color:#475569; margin:0;">Your generated content is ready to access in Arthum AI.</p>



            </div>

            <div style="text-align:center;margin:28px 0 10px 0;">
              <a href="${process.env.FRONTEND_URL || 'https://arthumai.com'}" 
                 style="background:#2563eb; color:#ffffff; padding:14px 30px; border-radius:8px; text-decoration:none; font-weight:bold; display:inline-block;">
                View Generated Content
              </a>
            </div>
          </div>

          <!-- Footer Section -->
          <div style="background:#f8fafc; padding:20px; text-align:center; border-top:1px solid #e2e8f0;">
            <p style="margin:0;color:#64748b;font-size:13px;">Arthum AI</p>
            <p style="margin-top:8px;color:#64748b;font-size:13px;">
              Support: <a href="mailto:support@arthumai.com" style="color:#2563eb; text-decoration:none;">support@arthumai.com</a>
            </p>
            <p style="margin-top:8px;color:#94a3b8;font-size:12px;">© 2026 Arthum AI. All Rights Reserved.</p>
            <p style="margin-top:8px;color:#94a3b8;font-size:11px;">Automated email: please do not reply.</p>
          </div>
        </div>
      `,
    };

    await transporter.sendMail(mailOptions);

    console.log('[GENERATE_EMAIL] Email sent successfully');
    return { success: true };
  } catch (error) {
    console.error('[GENERATE_EMAIL] Email failed:', error?.message || error);
    return { success: false, error: error?.message || String(error) };
  }
};

module.exports = {
  generateVerificationToken,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendProfileUpdatedEmail,
  sendGenerationCompletedEmail,
};

