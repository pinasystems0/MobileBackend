const express = require('express');
const axios = require('axios');
const User = require('../models/User');
const AffiliateUser = require('../models/AffiliateUser');
const {
  generateToken,
  authenticateToken,
  generateRandomToken,
  generateVerificationTokenWithExpiry,
  generatePasswordResetTokenWithExpiry,
} = require('../utils/auth');
const { sendVerificationEmail, sendPasswordResetEmail, sendWelcomeEmail, sendProfileUpdatedEmail } =require('../utils/emailService');

const { sendInAppNotification } = require('../services/supabaseNotificationService');

const NotificationService = require('../services/NotificationService');

const { verifyGoogleToken } = require('../utils/googleAuth');



const { getRbacSnapshot } = require('../middleware/roleGate');

const { validateRegistration, validateLogin } = require('../middleware/validation');

const router = express.Router();

// Helper regex patterns for validation
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const mobileRegex = /^\+?[1-9]\d{9,14}$/; // International E.164 format, min 10 digits max 15 digits
const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/;
// at least 8 chars, 1 lowercase, 1 uppercase, 1 digit, 1 special char
const affiliateCategories = new Set([
  'Library',
  'Stationary',
  'Photo Copy & Printer',
  'School Uniform',
  'School Uniform / Bag / Bus',
]);
const affiliateCategoryAliases = {
  'school uniform / bag / bus': 'School Uniform',
};

const buildAuthUser = (user, extra = {}) => ({
  _id: user._id.toString(),
  id: user._id.toString(),
  userId: user._id.toString(),
  legacyUserId: user.userId,
  name: user.name,
  email: user.email,
  mobile: user.mobile || '',
  verified: Boolean(user.verified),
  profilePicture: user.profilePicture,
  category: user.category,
  userType: user.userType,
  ...extra
});

const buildAffiliateAuthUser = (
  affiliate,
  extra = {}
) => ({
  _id: affiliate._id.toString(),
  id: affiliate._id.toString(),
  userId: affiliate._id.toString(),
  legacyUserId: affiliate.affiliateUserId,
  name: affiliate.affiliateName,
  affiliateName: affiliate.affiliateName,
  email: affiliate.email,
  mobile: affiliate.mobile || '',
  verified: Boolean(affiliate.verified),
  profilePicture: affiliate.profilePicture,
  category: affiliate.affiliateRole,
  affiliateRole: affiliate.affiliateRole,
  userType: 'free',
  accountType: 'affiliate',
  onboarding: affiliate.onboarding,
  ...extra,
});

const buildSocialAuthUser = (user, authProvider) =>
  buildAuthUser(user, {
    verified: true,
    authProvider,
  });

const buildAffiliateSocialAuthUser = (
  affiliate,
  authProvider
) =>
  buildAffiliateAuthUser(affiliate, {
    verified: true,
    authProvider,
  });

function isAffiliateCategory(category) {
  return affiliateCategories.has(
    String(category || '').trim()
  );
}

function normalizeAffiliateCategory(category) {
  const cleaned = String(category || '').trim();
  if (!cleaned) {
    return '';
  }

  return (
    affiliateCategoryAliases[cleaned.toLowerCase()] ||
    cleaned
  );
}

function isAffiliateAccountType(accountType) {
  return (
    String(accountType || '')
      .trim()
      .toLowerCase() === 'affiliate'
  );
}

function normalizeAffiliateOnboarding(
  affiliateRole,
  onboarding = {}
) {
  const libraryProfileCompleted =
    onboarding.libraryProfileCompleted === true ||
    affiliateRole !== 'Library';
  const finalProfileCompleted =
    onboarding.finalProfileCompleted === true;

  return {
    step1Completed: true,
    libraryProfileCompleted,
    finalProfileCompleted,
    fullyCompleted:
      onboarding.fullyCompleted === true ||
      (libraryProfileCompleted &&
        finalProfileCompleted),
  };
}

function applyAffiliateSocialUpdates(
  affiliate,
  {
    name,
    normalizedEmail,
    profilePicture,
    mobile,
    affiliateRole,
  }
) {
  affiliate.affiliateName =
    affiliate.affiliateName || name;
  affiliate.email = normalizedEmail;
  affiliate.profilePicture =
    profilePicture ||
    affiliate.profilePicture;

  if (mobile && !affiliate.mobile) {
    affiliate.mobile = mobile;
  }

  affiliate.affiliateRole =
    affiliate.affiliateRole ||
    affiliateRole;
  // IMPORTANT: Affiliate email verification is the ONLY source of truth.
  // Do not auto-set affiliate.verified here.
  affiliate.status =
    affiliate.status || 'active';
  affiliate.termsAccepted = true;
  affiliate.onboarding =
    normalizeAffiliateOnboarding(
      affiliate.affiliateRole,
      affiliate.onboarding || {}
    );
}

function buildAffiliateSocialResponse(
  affiliate,
  authProvider
) {
  return {
    success: true,
    token: generateToken(affiliate),
    user: buildAffiliateSocialAuthUser(
      affiliate,
      authProvider
    ),
    onboarding: affiliate.onboarding,
  };
}

async function resolveAuthenticatedAccount(userId) {
  const user = await User.findById(userId);
  if (user) {
    return { kind: 'user', record: user };
  }

  const affiliate =
    await AffiliateUser.findById(userId);
  if (affiliate) {
    return {
      kind: 'affiliate',
      record: affiliate,
    };
  }

  return null;
}



// Register endpoint
router.post('/register', async (req, res) => {
  try {
    // Destructure new fields: userType, accountType
    const { name, email, mobile, password, profilePicture, userType, accountType } = req.body;

    // Validation
    if (!name || !email || !mobile || !password) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required',
        toastMessage: 'Please fill all the required fields'
      });
    }

    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email format',
        toastMessage: 'Please enter a valid email address'
      });
    }

    if (!mobileRegex.test(mobile)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid mobile number format',
        toastMessage: 'Please enter a valid mobile number'
      });
    }

    if (!passwordRegex.test(password)) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long and include uppercase, lowercase, number, and special character',
        toastMessage: 'Password is too weak'
      });
    }

    const existingAffiliate = await AffiliateUser.findOne({
      email: email.toLowerCase()
    }).select('_id email');

    if (existingAffiliate) {
      return res.status(409).json({
        success: false,
        message: 'Email already registered as an affiliate account',
        toastMessage: 'Email is already registered as an affiliate account'
      });
    }

    // Check if user already exists by email or mobile (case insensitive email)
    const existingUser = await User.findOne({
      $or: [
        { email: email.toLowerCase() },
        { mobile }
      ]
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: existingUser.email.toLowerCase() === email.toLowerCase() ? 'Email already registered' : 'Mobile number already registered',
        toastMessage: existingUser.email.toLowerCase() === email.toLowerCase() ? 'Email is already registered' : 'Mobile number is already registered'
      });
    }

    const { token, expires } = generateVerificationTokenWithExpiry();

    // Create user with new fields
    const user = new User({
      name,
      email: email.toLowerCase(),
      mobile,
      password,
      profilePicture: profilePicture,
      verificationToken: token,
      verificationExpires: expires,
      userType: userType || 'free',
      accountType: accountType || 'private',
      status: 'active',
      balance: 0,
      tokens: 0
    });

    console.log('[REGISTER] Created user (before verification email):', {
      email: user.email,
      _id: user._id?.toString?.(),
      verificationToken: user.verificationToken,
      verificationExpires: user.verificationExpires,
      verified: user.verified,
    });

    console.log('[REGISTER] Sending verification email now...');
    const emailResult = await sendVerificationEmail(
      user.email,
      user.name,
      user.verificationToken
    );

    console.log('[REGISTER] sendVerificationEmail result:', emailResult);

    let welcomeEmailResult = { success: false, error: null, messageId: null };
    try {
      console.log('[REGISTER] Sending welcome email now...');
      welcomeEmailResult = await sendWelcomeEmail(user.email, user.name);
      console.log('[REGISTER] sendWelcomeEmail result:', welcomeEmailResult);
    } catch (welcomeError) {
      console.error('[REGISTER] Welcome email failed (non-blocking):', welcomeError?.message || welcomeError);
    }



    res.status(201).json({
      success: true,
      message: 'User registered successfully. A verification email will be sent shortly.',
      toastMessage: 'Registration successful! Check your email to verify.',
      _id: user._id.toString(),
      id: user._id.toString(),
      userId: user._id.toString(),
      legacyUserId: user.userId,
      verificationEmail: {
        requested: true,
        sent: Boolean(emailResult?.success),
        messageId: emailResult?.messageId || null,
        error: emailResult?.error || null,
      },
      welcomeEmail: {
        requested: true,
        sent: Boolean(welcomeEmailResult?.success),
        messageId: welcomeEmailResult?.messageId || null,
        error: welcomeEmailResult?.error || null,
      }
    });


  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error during registration',
      toastMessage: 'Something went wrong. Please try again later.'
    });
  }
});


// ✅ UPDATED LOGIN - Check for inactive status
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validation
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required',
        toastMessage: 'Please enter email and password'
      });
    }

    const normalizedEmail = email.toLowerCase();

    // Find both account types by email so affiliate users can authenticate too.
    const user = await User.findOne({ email: normalizedEmail });
    const affiliate = await AffiliateUser.findOne({
      email: normalizedEmail,
    });

    if (!user && !affiliate) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
        toastMessage: 'Invalid credentials'
      });
    }

    const matches = [];

    if (user) {
      const isPasswordValid =
        user.password
          ? await user.comparePassword(password)
          : false;
      if (isPasswordValid) {
        matches.push({
          kind: 'user',
          record: user,
        });
      }
    }

    if (affiliate) {
      const isPasswordValid =
        affiliate.password
          ? await affiliate.comparePassword(password)
          : false;
      if (isPasswordValid) {
        matches.push({
          kind: 'affiliate',
          record: affiliate,
        });
      }
    }

    if (matches.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
        toastMessage: 'Invalid credentials'
      });
    }

    if (matches.length > 1) {
      return res.status(409).json({
        success: false,
        message: 'Multiple accounts matched this email. Please contact support.',
        toastMessage: 'Multiple accounts matched this email. Please contact support.'
      });
    }

    const account = matches[0];
    const accountRecord = account.record;

    if (accountRecord.status === 'inactive') {
      return res.status(403).json({
        success: false,
        message: 'This account has been deactivated',
        toastMessage: 'Account deactivated. Contact support to recover.',
        accountInactive: true
      });
    }

    console.log("========== LOGIN DEBUG ==========");
    console.log("EMAIL:", normalizedEmail);
    console.log("ACCOUNT KIND:", account.kind);
    console.log("MONGO ID:", accountRecord && accountRecord._id ? accountRecord._id.toString() : null);
    console.log("VERIFIED:", accountRecord ? accountRecord.verified : null);
    console.log("STATUS:", accountRecord ? accountRecord.status : null);
    console.log("AUTH PROVIDER:", accountRecord ? accountRecord.authProvider : null);
    console.log("=================================");

    if (
      (account.kind === 'user' || account.kind === 'affiliate') &&
      !accountRecord.verified
    ) {
      return res.status(401).json({
        success: false,
        message: 'Please verify your email before logging in',
        needsVerification: true,
        toastMessage: 'Please verify your email'
      });
    }



    const token = generateToken(accountRecord);

    // Welcome email: trigger only once, after first successful *local* login
    // - User: name
    // - Affiliate: affiliateName
    if (
      (account.kind === 'user' || account.kind === 'affiliate') &&
      accountRecord.verified === true &&
      accountRecord.welcomeEmailSent !== true
    ) {
      const welcomeName =
        account.kind === 'affiliate'
          ? accountRecord.affiliateName
          : accountRecord.name;

      // Non-blocking: do not fail login if email sending fails
      (async () => {
        try {
          await sendWelcomeEmail(accountRecord.email, welcomeName);
        } catch (e) {
          console.error('[WELCOME_EMAIL] failed (non-blocking):', e?.message || e);
        }

        try {
          accountRecord.welcomeEmailSent = true;
          await accountRecord.save();
        } catch (e) {
          console.error('[WELCOME_EMAIL] flag update failed:', e?.message || e);
        }
      })();
    }

    // ✅ One-time student welcome push (FCM)
    if (
      account.kind === 'user' &&
      accountRecord.verified === true &&
      accountRecord.category === 'Student' &&
      accountRecord.welcomeStudentPushSent !== true
    ) {
      // Non-blocking background sequence so login response is not delayed
      (async () => {
        try {
          console.log("[STUDENT PUSH] Background sequence started");

          // Wait 5-10 seconds (requirement: 10 seconds)
          console.log("[STUDENT PUSH] Waiting 10 seconds");
          await new Promise((resolve) =>
            setTimeout(resolve, 10_000)
          );

          console.log(
            "[STUDENT PUSH] Sending STUDENT_WELCOME_PUSH"
          );
          const result = await NotificationService.sendTemplate(
            'STUDENT_WELCOME_PUSH',
            accountRecord.email
          );
          console.log("[STUDENT PUSH RESULT]", result);
          console.log("[STUDENT PUSH] Success");

          console.log(
            "[STUDENT PUSH] Updating welcomeStudentPushSent"
          );
          accountRecord.welcomeStudentPushSent = true;
          await accountRecord.save();

          console.log(
            "[STUDENT PUSH] Saved successfully"
          );
        } catch (err) {
          console.error("[STUDENT PUSH ERROR]", err);
        }
      })();
    }


    res.json({
      success: true,
      message: 'Login successful',


      toastMessage: 'Login successful',
      token,
      user:
        account.kind === 'affiliate'
          ? buildAffiliateAuthUser(
              accountRecord
            )
          : buildAuthUser(accountRecord)
    });


  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error during login',
      toastMessage: 'Internal server error'
    });
  }
});


// Resend verification email
router.post('/resend-verification', async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email is required',
        toastMessage: 'Email is required'
      });
    }

    const normalizedEmail = email.toLowerCase();

    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      // Try affiliate account if user not found
      const affiliate = await AffiliateUser.findOne({
        email: normalizedEmail,
      });

      if (!affiliate) {
        return res.status(404).json({
          success: false,
          message: 'User not found',
          toastMessage: 'User not found'
        });
      }

      if (affiliate.verified) {
        return res.status(400).json({
          success: false,
          message: 'Email is already verified',
          toastMessage: 'Email already verified'
        });
      }

      // Generate new verification token
      const { token, expires } = generateVerificationTokenWithExpiry();

      affiliate.verificationToken = token;
      affiliate.verificationExpires = expires;
      await affiliate.save();

      // Send verification email
      const emailResult = await sendVerificationEmail(
        affiliate.email,
        affiliate.affiliateName,
        token
      );

      if (!emailResult.success) {
        return res.status(500).json({
          success: false,
          message: 'Failed to send verification email',
          toastMessage: 'Failed to send verification email'
        });
      }

      res.json({
        success: true,
        message: 'Verification email sent successfully',
        toastMessage: 'Verification email sent'
      });

      return;
    }

    if (user.verified) {
      return res.status(400).json({
        success: false,
        message: 'Email is already verified',
        toastMessage: 'Email already verified'
      });
    }

    // Generate new verification token
    const { token, expires } = generateVerificationTokenWithExpiry();

    user.verificationToken = token;
    user.verificationExpires = expires;
    await user.save();

    // Send verification email
    const emailResult = await sendVerificationEmail(email, user.name, token);

    if (!emailResult.success) {
      return res.status(500).json({
        success: false,
        message: 'Failed to send verification email',
        toastMessage: 'Failed to send verification email'
      });
    }

    res.json({
      success: true,
      message: 'Verification email sent successfully',
      toastMessage: 'Verification email sent'
    });

  } catch (error) {
    console.error('Resend verification error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error',
      toastMessage: 'Internal error occurred'
    });
  }
});


// Forgot password
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email is required',
        toastMessage: 'Email is required'
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() });

    let account = user;
    let accountName = user?.name;

    if (!account) {
      const affiliate = await AffiliateUser.findOne({
        email: email.toLowerCase(),
      });
      account = affiliate;
      accountName = affiliate?.affiliateName;
    }

    if (!account) {
      return res.json({
        success: true,
        message: 'If the email exists, a password reset link has been sent',
        toastMessage: 'If the email exists, a password reset link has been sent'
      });
    }

    // Generate password reset token
    const { token, expires } = generatePasswordResetTokenWithExpiry();

    account.resetPasswordToken = token;
    account.resetPasswordExpires = expires;
    await account.save();

    // Send password reset email
    await sendPasswordResetEmail(email, accountName, token);

    res.json({
      success: true,
      message: 'If the email exists, a password reset link has been sent',
      toastMessage: 'If the email exists, a password reset link has been sent'
    });


  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error',
      toastMessage: 'Internal error occurred'
    });
  }
});


// Reset password
router.post('/reset-password', async (req, res) => {
  try {
    const { token, password } = req.body;

    if (!token || !password) {
      return res.status(400).json({
        success: false,
        message: 'Token and password are required',
        toastMessage: 'Token and password are required'
      });
    }

    if (!passwordRegex.test(password)) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long and include uppercase, lowercase, number, and special character',
        toastMessage: 'Password is too weak'
      });
    }

    // Find account with valid reset token
    let account = await User.findOne({
      resetPasswordToken: token,
      resetPasswordExpires: { $gt: new Date() }
    });

    if (!account) {
      account = await AffiliateUser.findOne({
        resetPasswordToken: token,
        resetPasswordExpires: { $gt: new Date() }
      });
    }

    if (!account) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token',
        toastMessage: 'Invalid or expired reset token'
      });
    }

    // Update password
    account.password = password;
    account.resetPasswordToken = null;
    account.resetPasswordExpires = null;
    await account.save();

    res.json({
      success: true,
      message: 'Password reset successfully',
      toastMessage: 'Password reset successful'
    });


  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error',
      toastMessage: 'Internal error occurred'
    });
  }
});


// Get current user profile (protected route)
router.get('/profile', authenticateToken, async (req, res) => {
  try {
    const account =
      await resolveAuthenticatedAccount(
        req.userId
      );
    console.log("=== PROFILE DEBUG ===");
    console.log("JWT extracted userId:", req.userId);
    console.log(
      "User from DB:",
      account
        ? {
            kind: account.kind,
            name:
              account.kind === 'affiliate'
                ? account.record.affiliateName
                : account.record.name,
            email: account.record.email,
            category:
              account.kind === 'affiliate'
                ? account.record.affiliateRole
                : account.record.category,
            _id: account.record._id.toString(),
          }
        : 'NOT FOUND'
    );


    if (!account) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
        toastMessage: 'User not found'
      });
    }

    res.json({
      success: true,
      user:
        account.kind === 'affiliate'
          ? buildAffiliateAuthUser(
              account.record,
              {
                createdAt:
                  account.record.createdAt,
              }
            )
          : buildAuthUser(account.record, {
              createdAt:
                account.record.createdAt,
            }),
      rbac: getRbacSnapshot(),
      toastMessage: 'Profile loaded successfully'
    });

  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error',
      toastMessage: 'Internal error occurred'
    });
  }
});


// ✅ NEW: DELETE ACCOUNT ENDPOINT
router.delete('/delete-account', authenticateToken, async (req, res) => {
  try {
    const userId = req.userId; // From JWT token

    const account =
      await resolveAuthenticatedAccount(userId);

    if (!account) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
        toastMessage: 'User not found'
      });
    }

    const record = account.record;

    record.status = 'inactive';
    record.deletedAt = new Date();
    
    await record.save();

    console.log(`✅ Account deleted: ${record.email} (ID: ${userId})`);

    res.json({
      success: true,
      message: 'Account deactivated successfully',
      toastMessage: 'Your account has been deleted'
    });

  } catch (error) {
    console.error('Delete account error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error',
      toastMessage: 'Failed to delete account'
    });
  }
});


// Google OAuth registration/login endpoint
router.post('/google-auth', async (req, res) => {
  try {
    const {
      idToken,
      category,
      mobile,
      accountType,
    } = req.body;

    if (!idToken) {
      return res.status(400).json({
        success: false,
        message: 'Google ID token is required'
      });
    }

    console.log('🔐 Processing Google OAuth request (DEV mode - no verification)...');
    console.log('📋 Category received:', category);

    try {
      const base64Url = idToken.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = Buffer.from(base64, 'base64').toString('utf8');

      const payload = JSON.parse(jsonPayload);
      console.log('📋 Decoded payload:', { email: payload.email, name: payload.name });

      const { sub: googleId, email, name, picture: profilePicture, email_verified: emailVerified } = payload;
      const normalizedEmail = email.toLowerCase();
      const normalizedAffiliateRole =
        normalizeAffiliateCategory(category);
      const explicitAccountType = String(
        accountType || ''
      ).trim();
      const hasExplicitAccountType =
        explicitAccountType.length > 0;
      const affiliateFlowRequested =
        isAffiliateAccountType(
          explicitAccountType
        ) ||
        isAffiliateCategory(
          normalizedAffiliateRole
        );
      const normalizedMobile = String(
        mobile || ''
      ).trim();

      // Check if user already exists with this Google ID
      let user = await User.findOne({ googleId });
      const existingUser =
        user ||
        await User.findOne({
          email: normalizedEmail,
        });
      let affiliate =
        await AffiliateUser.findOne({
          email: normalizedEmail,
        });

      if (affiliateFlowRequested) {
        if (
          !normalizedAffiliateRole ||
          !isAffiliateCategory(
            normalizedAffiliateRole
          )
        ) {
          return res.status(400).json({
            success: false,
            message:
              'Affiliate role is required for social sign-up.',
            toastMessage:
              'Please select an affiliate role.',
          });
        }

        if (existingUser) {
          return res.status(409).json({
            success: false,
            message:
              'This email is already registered in a personal or company account.',
            toastMessage:
              'This email is already registered in another account type.',
          });
        }

        if (!affiliate && !normalizedMobile) {
          return res.status(400).json({
            success: false,
            message:
              'Mobile number is required for affiliate social sign-up.',
            toastMessage:
              'Please enter your mobile number.',
          });
        }

        if (affiliate) {
          if (affiliate.status === 'inactive') {
            return res.status(403).json({
              success: false,
              message: 'This account has been deactivated',
              toastMessage:
                'Account deactivated. Contact support to recover.',
              accountInactive: true
            });
          }

          applyAffiliateSocialUpdates(
            affiliate,
            {
              name,
              normalizedEmail,
              profilePicture,
              mobile: normalizedMobile,
              affiliateRole:
                normalizedAffiliateRole,
            }
          );
          await affiliate.save();

          return res.json({
            ...buildAffiliateSocialResponse(
              affiliate,
              'google'
            ),
            message: 'Google login successful',
          });
        }

        affiliate = new AffiliateUser({
          affiliateName: name,
          email: normalizedEmail,
          mobile: normalizedMobile,
          password: generateRandomToken(),
          profilePicture,
          affiliateRole:
            normalizedAffiliateRole,
          termsAccepted: true,
          // Affiliate email verification is the ONLY source of truth.
          // Do not bypass via Google login.
          verified: false,
          status: 'active',
          onboarding:
            normalizeAffiliateOnboarding(
              normalizedAffiliateRole
            ),
        });

        await affiliate.save();

        return res.status(201).json({
          ...buildAffiliateSocialResponse(
            affiliate,
            'google'
          ),
          message:
            'Google registration successful',
        });
      }


      if (user) {
        // ✅ Check if Google user account is inactive
        if (user.status === 'inactive') {
          return res.status(403).json({
            success: false,
            message: 'This account has been deactivated',
            toastMessage: 'Account deactivated. Contact support to recover.',
            accountInactive: true
          });
        }

        // ✅ Update/ensure fields for existing Google user - /google-auth
        user.name = user.name || name;
        user.email = normalizedEmail;
        user.category = category || user.category || 'Student';
        user.profilePicture = profilePicture || user.profilePicture;
        user.isEducationalInstitute = user.category === 'Educational Institute';
        await user.save();
        console.log('✅ Updated existing Google user /google-auth:', {email: user.email, category: user.category, googleId});


        const token = generateToken(user);

        return res.json({
          success: true,
          message: 'Google login successful',
          token,
          user: buildSocialAuthUser(user, 'google')
        });

      }

      if (hasExplicitAccountType && affiliate) {
        return res.status(409).json({
          success: false,
          message:
            'This email is already registered as an affiliate account.',
          toastMessage:
            'This email is already registered as an affiliate account.'
        });
      }

      if (affiliate) {
        if (affiliate.status === 'inactive') {
          return res.status(403).json({
            success: false,
            message: 'This account has been deactivated',
            toastMessage:
              'Account deactivated. Contact support to recover.',
            accountInactive: true
          });
        }

        applyAffiliateSocialUpdates(
          affiliate,
          {
            name,
            normalizedEmail,
            profilePicture,
            mobile: normalizedMobile,
            affiliateRole:
              normalizeAffiliateCategory(
                affiliate.affiliateRole
              ),
          }
        );
        await affiliate.save();

        return res.json({
          ...buildAffiliateSocialResponse(
            affiliate,
            'google'
          ),
          message: 'Google login successful',
        });
      }

      if (existingUser) {
        if (existingUser.status === 'inactive') {
          return res.status(403).json({
            success: false,
            message: 'This account has been deactivated',
            toastMessage:
              'Account deactivated. Contact support to recover.',
            accountInactive: true
          });
        }

        if (existingUser.authProvider === 'local') {
          return res.status(409).json({
            success: false,
            message: 'An account with this email already exists. Please login with your password or use forgot password.',
            conflict: 'email_exists_local'
          });
        }

        existingUser.name =
          existingUser.name || name;
        existingUser.email = normalizedEmail;
        existingUser.googleId = googleId;
        existingUser.googleEmail =
          normalizedEmail;
        existingUser.profilePicture =
          profilePicture ||
          existingUser.profilePicture;
        existingUser.authProvider =
          'google';
        existingUser.verified =
          emailVerified || true;
        existingUser.category =
          category ||
          existingUser.category ||
          'Student';
        existingUser.isEducationalInstitute =
          existingUser.category === 'Educational Institute';
        await existingUser.save();

        return res.json({
          success: true,
          message: 'Google login successful',
          token: generateToken(existingUser),
          user: buildSocialAuthUser(
            existingUser,
            'google'
          )
        });
      }

      // Create new Google user with category
      user = new User({
        name,
        email: normalizedEmail,
        googleId,
        googleEmail: normalizedEmail,
        profilePicture,
        authProvider: 'google',
        verified: emailVerified || true,
        category: category || 'Student'
      });


      await user.save();
      console.log(`✅ Created new Google user ${user.email} with category: ${user.category}`);

      const token = generateToken(user);

      res.status(201).json({
        success: true,
        message: 'Google registration successful',
        token,
        user: buildSocialAuthUser(user, 'google')
      });


    } catch (decodeError) {
      console.error('❌ Token decode error:', decodeError);
      return res.status(400).json({
        success: false,
        message: 'Invalid token format',
        error: decodeError.message
      });
    }

  } catch (error) {
    console.error('Google auth error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error during Google authentication'
    });
  }
});


// Facebook OAuth registration/login endpoint
router.post('/facebook-auth', async (req, res) => {
  try {
    const {
      accessToken,
      category,
      mobile,
      accountType,
    } = req.body;

    if (!accessToken) {
      return res.status(400).json({
        success: false,
        message: 'Facebook access token is required'
      });
    }

    console.log('🔐 Processing Facebook OAuth request...');
    console.log('📋 Category received:', category);

    const graphResponse = await axios.get('https://graph.facebook.com/me', {
      params: {
        fields: 'id,name,email,picture.type(large)',
        access_token: accessToken
      },
      timeout: 10000
    });

    const payload = graphResponse.data || {};
    console.log('📋 Facebook payload:', {
      id: payload.id,
      email: payload.email,
      name: payload.name
    });

    const { id: facebookId, email, name } = payload;
    const profilePicture = payload.picture?.data?.url || null;

    if (!facebookId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid Facebook token payload'
      });
    }

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Facebook account email is required'
      });
    }

    const normalizedEmail = email.toLowerCase();
    const normalizedAffiliateRole =
      normalizeAffiliateCategory(category);
    const explicitAccountType = String(
      accountType || ''
    ).trim();
    const hasExplicitAccountType =
      explicitAccountType.length > 0;
    const affiliateFlowRequested =
      isAffiliateAccountType(
        explicitAccountType
      ) ||
      isAffiliateCategory(
        normalizedAffiliateRole
      );
    const normalizedMobile = String(
      mobile || ''
    ).trim();
    let user = await User.findOne({ facebookId });
    const existingUser =
      user ||
      await User.findOne({
        email: normalizedEmail,
      });
    let affiliate =
      await AffiliateUser.findOne({
        email: normalizedEmail,
      });

    if (affiliateFlowRequested) {
      if (
        !normalizedAffiliateRole ||
        !isAffiliateCategory(
          normalizedAffiliateRole
        )
      ) {
        return res.status(400).json({
          success: false,
          message:
            'Affiliate role is required for social sign-up.',
          toastMessage:
            'Please select an affiliate role.',
        });
      }

      if (existingUser) {
        return res.status(409).json({
          success: false,
          message:
            'This email is already registered in a personal or company account.',
          toastMessage:
            'This email is already registered in another account type.',
        });
      }

      if (!affiliate && !normalizedMobile) {
        return res.status(400).json({
          success: false,
          message:
            'Mobile number is required for affiliate social sign-up.',
          toastMessage:
            'Please enter your mobile number.',
        });
      }

      if (affiliate) {
        if (affiliate.status === 'inactive') {
          return res.status(403).json({
            success: false,
            message: 'This account has been deactivated',
            toastMessage:
              'Account deactivated. Contact support to recover.',
            accountInactive: true
          });
        }

        applyAffiliateSocialUpdates(
          affiliate,
          {
            name,
            normalizedEmail,
            profilePicture,
            mobile: normalizedMobile,
            affiliateRole:
              normalizedAffiliateRole,
          }
        );
        await affiliate.save();

        return res.json({
          ...buildAffiliateSocialResponse(
            affiliate,
            'facebook'
          ),
          message: 'Facebook login successful',
        });
      }

      affiliate = new AffiliateUser({
        affiliateName: name,
        email: normalizedEmail,
        mobile: normalizedMobile,
        password: generateRandomToken(),
        profilePicture,
        affiliateRole:
          normalizedAffiliateRole,
        termsAccepted: true,
        verified: false,
        status: 'active',
        onboarding:
          normalizeAffiliateOnboarding(
            normalizedAffiliateRole
          ),
      });

      await affiliate.save();

      return res.status(201).json({
        ...buildAffiliateSocialResponse(
          affiliate,
          'facebook'
        ),
        message:
          'Facebook registration successful',
      });
    }

    if (user) {
      if (user.status === 'inactive') {
        return res.status(403).json({
          success: false,
          message: 'This account has been deactivated',
          toastMessage: 'Account deactivated. Contact support to recover.',
          accountInactive: true
        });
      }

      user.name = user.name || name;
      user.email = normalizedEmail;
      user.facebookId = facebookId;
      user.profilePicture = profilePicture || user.profilePicture;
      user.category = category || user.category || 'Student';
      user.authProvider = 'facebook';
      user.createdVia = 'facebook';
      user.verified = true;
      user.isEducationalInstitute =
        user.category === 'Educational Institute';
      await user.save();

      console.log('✅ Updated existing Facebook user /facebook-auth:', {
        email: user.email,
        category: user.category,
        facebookId
      });

      const token = generateToken(user);

      return res.json({
        success: true,
        message: 'Facebook login successful',
        token,
        user: buildSocialAuthUser(user, 'facebook')
      });
    }

    if (hasExplicitAccountType && affiliate) {
      return res.status(409).json({
        success: false,
        message:
          'This email is already registered as an affiliate account.',
        toastMessage:
          'This email is already registered as an affiliate account.'
      });
    }

    if (affiliate) {
      if (affiliate.status === 'inactive') {
        return res.status(403).json({
          success: false,
          message: 'This account has been deactivated',
          toastMessage:
            'Account deactivated. Contact support to recover.',
          accountInactive: true
        });
      }

      applyAffiliateSocialUpdates(
        affiliate,
        {
          name,
          normalizedEmail,
          profilePicture,
          mobile: normalizedMobile,
          affiliateRole:
            normalizeAffiliateCategory(
              affiliate.affiliateRole
            ),
        }
      );
      await affiliate.save();

      return res.json({
        ...buildAffiliateSocialResponse(
          affiliate,
          'facebook'
        ),
        message: 'Facebook login successful',
      });
    }

    if (existingUser) {
      if (existingUser.status === 'inactive') {
        return res.status(403).json({
          success: false,
          message: 'This account has been deactivated',
          toastMessage:
            'Account deactivated. Contact support to recover.',
          accountInactive: true
        });
      }

      if (existingUser.authProvider === 'local') {
        return res.status(409).json({
          success: false,
          message: 'An account with this email already exists. Please login with your password or use forgot password.',
          conflict: 'email_exists_local'
        });
      }

      existingUser.name =
        existingUser.name || name;
      existingUser.email = normalizedEmail;
      existingUser.facebookId = facebookId;
      existingUser.profilePicture =
        profilePicture ||
        existingUser.profilePicture;
      existingUser.authProvider =
        'facebook';
      existingUser.createdVia =
        existingUser.createdVia ||
        'facebook';
      existingUser.verified = true;
      existingUser.category =
        category ||
        existingUser.category ||
        'Student';
      await existingUser.save();

      return res.json({
        success: true,
        message: 'Facebook login successful',
        token: generateToken(existingUser),
        user: buildSocialAuthUser(
          existingUser,
          'facebook'
        )
      });
    }

    user = new User({
      name,
      email: normalizedEmail,
      facebookId,
      profilePicture,
      authProvider: 'facebook',
      createdVia: 'facebook',
      verified: true,
      category: category || 'Student'
    });

    await user.save();
    console.log(`✅ Created new Facebook user ${user.email} with category: ${user.category}`);

    const token = generateToken(user);

    return res.status(201).json({
      success: true,
      message: 'Facebook registration successful',
      token,
      user: buildSocialAuthUser(user, 'facebook')
    });
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error('Facebook Graph API error:', error.response?.data || error.message);

      const statusCode =
        error.response?.status && error.response.status >= 400 && error.response.status < 500
          ? 400
          : 502;

      return res.status(statusCode).json({
        success: false,
        message:
          statusCode == 400
            ? 'Invalid Facebook access token'
            : 'Unable to verify Facebook access token',
        error: error.response?.data?.error?.message || error.message
      });
    }

    console.error('Facebook auth error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during Facebook authentication'
    });
  }
});


// Google Login endpoint (for existing users)
router.post('/google-login', async (req, res) => {
  try {
    const { idToken } = req.body;

    if (!idToken) {
      return res.status(400).json({
        success: false,
        message: 'ID token is required'
      });
    }

    console.log('🔐 Processing Google Login request...');

    try {
      const base64Url = idToken.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = Buffer.from(base64, 'base64').toString('utf8');

      const payload = JSON.parse(jsonPayload);
      console.log('📋 Decoded payload for login:', { email: payload.email, name: payload.name });

      const { sub: googleId, email, name, picture: profilePicture } = payload;
      const normalizedEmail = email.toLowerCase();

      let user = await User.findOne({ googleId });


      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found. Please register first.',
          action: 'register_required'
        });
      }

      // ✅ Update/ensure fields for existing Google user - /google-login  
      user.name = user.name || name;
      user.email = normalizedEmail;
      user.profilePicture = profilePicture || user.profilePicture;
      // category fallback handled at app level for login
      await user.save();
      console.log('✅ Updated existing Google user /google-login:', {email: user.email, googleId});


      // ✅ Check if account is inactive
      if (user.status === 'inactive') {
        return res.status(403).json({
          success: false,
          message: 'This account has been deactivated',
          toastMessage: 'Account deactivated. Contact support to recover.',
          accountInactive: true
        });
      }

      const token = generateToken(user);


      return res.json({
        success: true,
        message: 'Google login successful',
        token,
        user: buildSocialAuthUser(
          user,
          'google'
        )

      });

    } catch (decodeError) {
      console.error('❌ Token decode error:', decodeError);
      return res.status(400).json({
        success: false,
        message: 'Invalid token format',
        error: decodeError.message
      });
    }

  } catch (error) {
    console.error('Google login error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error during Google login'
    });
  }
});


// Test Google token endpoint (for testing purposes)
router.post('/test-google-token', async (req, res) => {
  try {
    const { idToken } = req.body;

    if (!idToken) {
      return res.status(400).json({
        success: false,
        message: 'Google ID token is required'
      });
    }

    const result = await verifyGoogleToken(idToken);

    res.json({
      success: result.success,
      message: result.success ? 'Google token is valid' : 'Google token is invalid',
      data: result.success ? result.user : null,
      error: result.error || null
    });

  } catch (error) {
    console.error('Test Google token error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});


// Test endpoint that bypasses token expiry (for development only)
router.post('/test-google-token-dev', async (req, res) => {
  try {
    const { idToken } = req.body;

    if (!idToken) {
      return res.status(400).json({
        success: false,
        message: 'ID token is required'
      });
    }

    console.log('🧪 Testing Google token (DEV mode - no expiry check)...');

    const base64Url = idToken.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = Buffer.from(base64, 'base64').toString('utf8');

    const payload = JSON.parse(jsonPayload);

    res.json({
      success: true,
      message: 'Google token decoded (DEV mode)',
      data: {
        email: payload.email,
        name: payload.name,
        picture: payload.picture,
        verified: payload.email_verified,
        exp: payload.exp,
        iat: payload.iat,
        currentTime: Math.floor(Date.now() / 1000),
        isExpired: payload.exp < Math.floor(Date.now() / 1000)
      }
    });
  } catch (error) {
    console.error('❌ Google token decode failed:', error.message);
    res.status(400).json({
      success: false,
      message: 'Failed to decode token',
      error: error.message
    });
  }
});


// Verify email endpoint
router.get('/verify-email', async (req, res) => {
  try {
    const { token } = req.query;
    console.log('[VERIFY_EMAIL] hit with token:', token);

    // quick sanity check: show token preview
    console.log('[VERIFY_EMAIL] token preview:', token ? String(token).slice(0, 12) + '...' : token);

    if (!token) return res.status(400).send("<h1>Error: Token is missing</h1>");

    console.log("TOKEN_FROM_URL:", token);

    const allUsers = await User.find({});

    console.log("ALL_USERS_DEBUG_COUNT:", allUsers.length);
    console.log("CURRENT_DATE:", new Date());
    console.log("DATE_NOW:", Date.now());

    // =====================
    // TEMP DEBUG: evidence of token presence + exact matching
    // =====================


    console.log(
      "TOKENS_ONLY:",
      allUsers.map((u) => ({
        email: u.email,
        token: u.verificationToken,
        verified: u.verified,
      }))
    );


    const user = allUsers.find(
      (u) =>
        String(u.verificationToken).trim() ===
        String(token).trim()
    );

    console.log("MATCHED_USER:", user);

    // Keep original DB query for completeness
    const userFromDB = await User.findOne({
      verificationToken: token,
    });

    console.log("USER_FROM_DB:", userFromDB);


    console.log('[VERIFY_EMAIL] FOUND_USER:', user);
    console.log('[VERIFY_EMAIL] user found?:', Boolean(user));
    if (user) {
      console.log('[VERIFY_EMAIL] user state before update:', {
        _id: user._id?.toString?.(),
        email: user.email,
        verified: user.verified,
        verificationToken: user.verificationToken,
        verificationExpires: user.verificationExpires,
      });
    }

    // ✅ Maintain exact current behavior for User verification.
    // If User matched, verify and respond exactly as before.
    if (user) {
      console.log('[VERIFY_EMAIL] updating user to verified=true');
      user.verified = true;
      user.verificationToken = null;
      user.verificationExpires = null;

      await user.save();

      console.log('[VERIFY_EMAIL] user saved verified=true (post-state):', {
        _id: user._id?.toString?.(),
        verified: user.verified,
        verificationToken: user.verificationToken,
        verificationExpires: user.verificationExpires,
      });

      res.send(`
        <div style="text-align:center; padding:40px; font-family:sans-serif;">
          <h1 style="color:green; font-size:30px;">✅ Email Verified!</h1>
          <p style="font-size:18px; color:#555;">Your account is now active.</p>
          <p style="font-size:18px;">Please return to the app and login.</p>
        </div>
      `);

      return;
    }

    // =====================
    // Affiliate verification (fallback when User is not found)
    // =====================

    const now = new Date();

    const affiliate = await AffiliateUser.findOne({
      verificationToken: token,
      verificationExpires: { $gt: now },
    });

    console.log('[VERIFY_EMAIL] affiliate match found?:', Boolean(affiliate));

    if (!affiliate) {
      return res.status(400).send("<h1 style='color:red'>Link is Invalid or Expired</h1>");
    }

    console.log('[VERIFY_EMAIL] updating affiliate to verified=true');
    affiliate.verified = true;
    affiliate.verificationToken = null;
    affiliate.verificationExpires = null;

    await affiliate.save();

    res.send(`
      <div style="text-align:center; padding:40px; font-family:sans-serif;">
        <h1 style="color:green; font-size:30px;">✅ Email Verified!</h1>
        <p style="font-size:18px; color:#555;">Your account is now active.</p>
        <p style="font-size:18px;">Please return to the app and login.</p>
      </div>
    `);

  } catch (error) {
    console.error('Email verification error:', error);
    res.status(500).send("<h1>Server Error</h1>");
  }
});



// Check user status endpoint
router.post('/check-user-status', async (req, res) => {
  try {
    const { userEmail } = req.body;

    if (!userEmail) {
      return res.status(400).json({ error: "User email is required" });
    }

    const user = await User.findOne({ email: userEmail.toLowerCase() });

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    // ✅ Check if account is inactive
    if (!user.status || user.status.toLowerCase() !== "active") {
      return res.status(403).json({ error: "Account is not active." });
    }

    const currentTokens = user.tokens || 0;
    if (currentTokens <= 100) {
      return res.json({
        success: true,
        warning: "Low tokens",
        tokens: currentTokens
      });
    }

    return res.json({ success: true, message: "User is eligible" });

  } catch (error) {
    console.error("Check Status Error:", error);
    res.status(500).json({ error: "Server verification failed" });
  }
});

// NOTE: profile update email trigger for update-profile-picture must be added
// in the POST /api/auth/update-profile-picture endpoint.

module.exports = router;

