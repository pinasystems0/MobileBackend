const express = require("express");
const router = express.Router();
const User = require("../models/User");
const AffiliateUser = require("../models/AffiliateUser");
// ❌ REMOVED: EducationalInstituteProfile import - no longer needed here
const { generateToken } = require("../utils/auth");
const {
  generateVerificationToken,
  sendVerificationEmail,
  sendProfileUpdatedEmail,
  sendWelcomeEmail,
} = require("../utils/emailService");

// (registration success push notification is triggered by a dedicated endpoint)

// ✅ FIXED: Properly capitalizes each word (e.g., "educational institute" -> "Educational Institute")

const normalizeCategory = (category) => {
  if (!category) return category;

  // Preserve known acronyms exactly
  const trimmed = String(category).trim();
  if (trimmed === "HR Placement Agency") return "HR Placement Agency";

  return trimmed
    .split(" ")
    .map(
      (word) =>
        word.charAt(0).toUpperCase() +
        word.slice(1).toLowerCase()
    )
    .join(" ");
};

/*
=====================================================
 STEP 1 : BASIC REGISTRATION (SUBMIT / NEXT)
=====================================================
*/
router.post("/step1", async (req, res) => {
  try {
    const {
      name,
      email,
      mobile,
      password,
      profilePicture,
      category,
      accountType,
      action,
      isEdit = false,
      referralCode,
      couponCode,
      termsAccepted,
      isEducationalInstitute,
    } = req.body;

    if (!name || !email || !mobile) {
      return res.status(400).json({
        success: false,
        toastMessage: "Required fields missing"
      });
    }

    if (name.length < 2) {
      return res.status(400).json({
        success: false,
        toastMessage: "Name must be at least 2 characters long"
      });
    }

    const normalizedEmail = email.toLowerCase();

    const existingAffiliate = await AffiliateUser.findOne({
      email: normalizedEmail,
    }).select("_id email");

    if (existingAffiliate) {
      return res.status(409).json({
        success: false,
        toastMessage:
          "This email is already registered as an affiliate account. Please use another email."
      });
    }

    let user = await User.findOne({ email: normalizedEmail });
    
    if (user && !isEdit) {
      return res.status(409).json({
        success: false,
        toastMessage:
          "This email was already used earlier. Please try with another email."
      });
    }
    
    // ===============================
    // 1️⃣ CREATE NEW USER (FIRST TIME REGISTRATION)
    // ===============================
    if (!user) {
      user = new User({
        name,
        email: normalizedEmail,
        mobile,
        password: password || undefined,
        profilePicture: profilePicture || null,
        category: normalizeCategory(category) || "Student",
        accountType: accountType
          ? accountType.toLowerCase()
          : "private",
        referralCode: referralCode && referralCode.trim() !== "" ? referralCode.trim() : undefined,
        couponCode: couponCode && couponCode.trim() !== "" ? couponCode.trim() : undefined,
        termsAccepted: termsAccepted === true,
        userType: "free",
        status: "active",  // ✅ Already active on create
        createdVia: "manual",
        isEducationalInstitute: isEducationalInstitute === true,
        verified: false,  // ✅ Not verified until email verification
        registration: {
          submittedStep1: true,
          completedStep1: action === "next",
          completedStep2: false,
          completedStep3: false
        }
      });

      await user.save();

      // Generate email verification token
      const verificationToken = generateVerificationToken();
      
      user.verificationToken = verificationToken;
      user.verificationExpires = Date.now() + 24 * 60 * 60 * 1000;

      await user.save();

      await sendVerificationEmail(user.email, user.name, verificationToken);
      const token = generateToken(user);



      return res.status(201).json({

        success: true,
        toastMessage:
          action === "next"
            ? "Step 1 completed"
            : "Basic details saved",
        nextStep: action === "next" ? 2 : null,
        token: token,
        userId: user._id.toString(),
        legacyUserId: user.userId,
        user: {
          _id: user._id.toString(),
          userId: user._id.toString(),
          name: user.name,
          email: user.email,
          mobile: user.mobile,
          category: user.category,
          accountType: user.accountType
        },
        category: user.category
      });
    }

    // ===============================
    // 2️⃣ UPDATE EXISTING USER (EDIT MODE)
    // ===============================
    if (isEdit) {
      const passwordProvided =
        typeof password === 'string' && password.trim() !== "";

      const changedFields = [];
      if (String(user.name || '') !== String(name || '')) {
        changedFields.push('Full Name');
      }
      if (String(user.profilePicture || '') !== String(profilePicture || '')) {
        // Only count as change when caller actually provided a picture
        if (profilePicture) changedFields.push('Profile Picture');
      }
      if (passwordProvided) {
        // DB stores hashed password, so equality check isn't possible.
        // If a non-empty password was provided, we treat it as updated.
        changedFields.push('Password');
      }

      user.name = name;
      user.mobile = mobile;
      user.termsAccepted = termsAccepted === true;
      if (passwordProvided) {
        user.password = password;
      }
      if (profilePicture) user.profilePicture = profilePicture;
      if (category) user.category = normalizeCategory(category);
      
      if (referralCode && referralCode.trim() !== "") {
        user.referralCode = referralCode.trim();
      }
      if (couponCode && couponCode.trim() !== "") {
        user.couponCode = couponCode.trim();
      }
      
      if (isEducationalInstitute !== undefined) {
        user.isEducationalInstitute = isEducationalInstitute === true;
      }
      
      await user.save();

      if (changedFields.length) {
        try {
          await sendProfileUpdatedEmail(user.email, user.name, changedFields);
        } catch (emailErr) {
          console.error(
            '[PROFILE_EMAIL] sendProfileUpdatedEmail failed (non-blocking):',
            emailErr?.message || emailErr
          );
        }
      }
      
      const token = generateToken(user);

      return res.json({
        success: true,
        toastMessage: "Profile updated successfully",
        token: token,
        userId: user._id.toString(),
        legacyUserId: user.userId,
        user: {
          _id: user._id.toString(),
          userId: user._id.toString(),
          name: user.name,
          email: user.email,
          mobile: user.mobile,
          category: user.category,
          accountType: user.accountType
        },
        category: user.category
      });
    }


    // ===============================
    // 3️⃣ UPDATE EXISTING USER (NORMAL REGISTRATION FLOW)
    // ===============================
    user.name = name;
    user.mobile = mobile;
    if (profilePicture) user.profilePicture = profilePicture;
    if (category) user.category = normalizeCategory(category);
    
    if (referralCode && referralCode.trim() !== "") {
      user.referralCode = referralCode.trim();
    }
    if (couponCode && couponCode.trim() !== "") {
      user.couponCode = couponCode.trim();
    }
    
    if (isEducationalInstitute !== undefined) {
      user.isEducationalInstitute = isEducationalInstitute === true;
    }

    user.registration.submittedStep1 = true;
    if (action === "next") {
      user.registration.completedStep1 = true;
    }

    await user.save();

    const token = generateToken(user);

    res.json({
      success: true,
      toastMessage:
        action === "next"
          ? "Step 1 completed"
          : "Details updated",
      nextStep: action === "next" ? 2 : null,
      token: token,
      userId: user._id.toString(),
      legacyUserId: user.userId,
      user: {
        _id: user._id.toString(),
        userId: user._id.toString(),
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        category: user.category,
        accountType: user.accountType
      },
      category: user.category
    });

  } catch (error) {
    console.error("STEP 1 ERROR:", error);
    res.status(500).json({
      success: false,
      toastMessage: "Server error during step 1"
    });
  }
});

/*
=====================================================
 STEP 2 : ACCOUNT PREFERENCES
=====================================================
*/
router.post("/step2", async (req, res) => {
  try {
    const { 
      email, 
      userType, 
      accountType, 
      category, 
      isEducationalInstitute
    } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        toastMessage: "Email required"
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(404).json({
        success: false,
        toastMessage: "User not found"
      });
    }

    user.userType = userType || user.userType;
    user.accountType = accountType
      ? accountType.toLowerCase()
      : user.accountType;
    user.category = normalizeCategory(category) || user.category;
    
    if (isEducationalInstitute !== undefined) {
      user.isEducationalInstitute = isEducationalInstitute === true;
    }

    user.registration.completedStep2 = true;
    await user.save();

    let nextStep;

    if (user.category === "Student") {
      nextStep = 3;
    } 
    else if (user.category === "Teacher") {
      nextStep = 3;
    } 
    else if (user.category === "Employee") {
      nextStep = 3;
    } 
    else if (user.category === "Educational Institute") {
      nextStep = 3;
    } 
    else if (user.category === "HR Placement Agency") {
      nextStep = 3;
    }
    else if (user.category === "Professional") {
      nextStep = 3;
    }
    else {
      nextStep = 4;
    }

    res.json({
      success: true,
      toastMessage: "Step 2 completed",
      nextStep: nextStep,
      isEducationalInstitute: user.isEducationalInstitute,
      user: {
        category: user.category,
        accountType: user.accountType
      }
    });

  } catch (error) {
    console.error("STEP 2 ERROR:", error);
    res.status(500).json({
      success: false,
      toastMessage: "Server error during step 2"
    });
  }
});

/*
=====================================================
 STEP 3 : MARK DETAILS COMPLETED
=====================================================
*/
router.post("/step3/complete", async (req, res) => {
  try {
    const { email } = req.body;

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(404).json({
        success: false,
        toastMessage: "User not found"
      });
    }

    // Educational Institute users should use educationalInstituteRoutes
    if (user.category === "Educational Institute" && user.isEducationalInstitute === true) {
      return res.status(400).json({
        success: false,
        toastMessage: "Educational Institute users must use educationalInstituteRoutes instead."
      });
    }

    user.registration.completedStep3 = true;
    await user.save();

    res.json({
      success: true,
      toastMessage: `${user.category} details saved`,
      nextStep: 4
    });

  } catch (error) {
    console.error("STEP 3 ERROR:", error);
    res.status(500).json({
      success: false,
      toastMessage: "Server error during step 3"
    });
  }
});

/*
=====================================================
 VERIFY EMAIL
=====================================================
*/
router.post("/verify-email", async (req, res) => {
  try {
    const { token } = req.body;
    console.log('[REG_STEPS verify-email] hit. token preview:', token ? String(token).slice(0,12)+'...' : token);
    console.log('[REG_STEPS verify-email] body keys:', Object.keys(req.body || {}));

    if (!token) {
      return res.status(400).json({
        success: false,
        toastMessage: "Verification token required"
      });
    }

    const normalizedToken = decodeURIComponent(
      String(token || '').trim()
    );

    const user = await User.findOne({
      verificationToken: normalizedToken,
      verificationExpires: { $gt: new Date() }
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        toastMessage: "Invalid or expired token"
      });
    }

    console.log('[REG_STEPS verify-email] user found, updating to verified. token exists:', Boolean(user.verificationToken));
    user.verified = true;
    user.verificationToken = undefined;
    user.verificationExpires = undefined;

    await user.save();

    res.json({
      success: true,
      toastMessage: "Email verified successfully"
    });

  } catch (error) {
    console.error("VERIFY EMAIL ERROR:", error);
    res.status(500).json({
      success: false,
      toastMessage: "Server error"
    });
  }
});

/*
=====================================================
 STEP 4 : DONE / ACTIVATE ACCOUNT
=====================================================
*/
router.post("/done", async (req, res) => {
  try {
    const { email } = req.body;

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(404).json({
        success: false,
        toastMessage: "User not found"
      });
    }

    // ✅ FIX 3: Check if email is verified
    if (!user.verified) {
      return res.status(403).json({
        success: false,
        toastMessage: "Please verify your email first"
      });
    }

    // ✅ FIX 1: Remove user.status = "active" - already active from creation

    if (user.balance === 0) {
      switch(user.category) {
        case "Student":
          user.balance = 99;
          break;
        case "Teacher":
          user.balance = 150;
          break;
        case "Employee":
          user.balance = 120;
          break;
        case "Educational Institute":
          user.balance = 1000;
          break;
        case "HR Placement Agency":
          user.balance = 1000;
          break;
        case "Professional":
          user.balance = 200;
          break;
        default:
          user.balance = 50;
      }
    }

    await user.save();

    res.json({
      success: true,
      toastMessage: "Registration completed successfully! Welcome to PINA.",
      redirect: "HOME",
      user: {
        category: user.category,
        accountType: user.accountType,
        balance: user.balance,
        isEducationalInstitute: user.isEducationalInstitute
      }
    });

  } catch (error) {
    console.error("STEP 4 ERROR:", error);
    res.status(500).json({
      success: false,
      toastMessage: "Activation failed"
    });
  }
});

/*
=====================================================
 CHECK REGISTRATION STATUS (AFTER LOGIN)
=====================================================
*/
router.post("/status", async (req, res) => {
  try {
    const { email } = req.body;

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(404).json({ success: false });
    }

   const needsStep3 =
 !user.registration.completedStep3;

    res.json({
      success: true,
      status: user.status,
      category: user.category,
      accountType: user.accountType,
      registration: user.registration,
      needsStep3: needsStep3,
      isEducationalInstitute: user.isEducationalInstitute,
      verified: user.verified  // ✅ Include verification status in response
    });

  } catch (error) {
    res.status(500).json({ success: false });
  }
});

module.exports = router;