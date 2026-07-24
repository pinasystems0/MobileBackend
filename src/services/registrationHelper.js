const User = require("../models/User");

/**
 * Complete registration for a user (assigns balance, marks step3 complete).
 *
 * This is the SINGLE source of truth for registration completion logic.
 * Shared between POST /api/registration/done and company profile routes.
 *
 * @param {string} email - The user's email (case-insensitive)
 * @returns {Promise<{success: boolean, toastMessage?: string, user?: object}>}
 */
async function completeRegistration(email) {
  try {
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return { success: false, toastMessage: "User not found" };
    }

    // Email must be verified
    if (!user.verified) {
      return {
        success: false,
        toastMessage: "Please verify your email first",
      };
    }

    // Mark step3 as completed
    user.registration.completedStep3 = true;

    // Assign balance if not already assigned
    if (user.balance === 0) {
      switch (user.category) {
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
        case "Travel Agency":
          user.balance = 1000;
          break;
        case "Hotels & Lodging":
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

    return {
      success: true,
      toastMessage: "Registration completed successfully! Welcome to PINA.",
      user: {
        category: user.category,
        accountType: user.accountType,
        balance: user.balance,
        isEducationalInstitute: user.isEducationalInstitute,
      },
    };
  } catch (error) {
    console.error("[registrationHelper] completeRegistration error:", error);
    return { success: false, toastMessage: "Registration completion failed" };
  }
}

module.exports = { completeRegistration };

