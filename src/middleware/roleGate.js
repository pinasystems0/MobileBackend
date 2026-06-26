const { getFreeConversionKeys } = require('../utils/conversionAccess');

const ALL_RBAC_CATEGORIES = Object.freeze([
  'Student',
  'Teacher',
  'Employee',
  'Professional',
]);

const ROLE_ACCESS = Object.freeze({
  PAID_CONVERSION_BLOCKED_ROLES: ['Student'],
  EXPLICIT_CONTENT_CHECK: ['Teacher', 'Employee', 'Professional'],
  GDPR_SCAN: ['Employee', 'Professional'],
  PLAGIARISM_DETECTION: ['Student', 'Teacher'],
  IP_VIOLATION_CHECK: ['Teacher', 'Employee', 'Professional'],
  DEEPFAKE_CHECK: ['Teacher', 'Employee', 'Professional'],
  AI_TEXT_DETECTION: ['Student', 'Teacher'],
  LEGAL_DEPOSITION: ['Professional'],
  MEDICAL_DOCUMENTATION: ['Professional'],
  STUDY_ABROAD: ['Student'],
});

const PAID_CONVERSION_ALLOWED_ROLES = Object.freeze(
  ALL_RBAC_CATEGORIES.filter(
    (role) => !ROLE_ACCESS.PAID_CONVERSION_BLOCKED_ROLES.includes(role),
  ),
);

const getFeaturePermissions = () => ({
  CONVERSION: [...PAID_CONVERSION_ALLOWED_ROLES],
  EXPLICIT: [...ROLE_ACCESS.EXPLICIT_CONTENT_CHECK],
  GDPR: [...ROLE_ACCESS.GDPR_SCAN],
  DEEPFAKE: [...ROLE_ACCESS.DEEPFAKE_CHECK],
  IP_VIOLATION: [...ROLE_ACCESS.IP_VIOLATION_CHECK],
  PLAGIARISM: [...ROLE_ACCESS.PLAGIARISM_DETECTION],
  AI_TEXT: [...ROLE_ACCESS.AI_TEXT_DETECTION],
  STUDY_ABROAD: [...ROLE_ACCESS.STUDY_ABROAD],
  LEGAL_DEPOSITION: [...ROLE_ACCESS.LEGAL_DEPOSITION],
  MEDICAL_DOCUMENTATION: [...ROLE_ACCESS.MEDICAL_DOCUMENTATION],
});

const getRbacSnapshot = () => ({
  featurePermissions: getFeaturePermissions(),
  freeConversionKeys: getFreeConversionKeys(),
  paidConversionAllowedRoles: [...PAID_CONVERSION_ALLOWED_ROLES],
  paidConversionBlockedRoles: [...ROLE_ACCESS.PAID_CONVERSION_BLOCKED_ROLES],
});

const getUserCategory = (req) => req.appUser?.category;

const requireFeature = (featureName) => {
  return (req, res, next) => {
    try {
      if (!req.appUser) {
        return res
          .status(500)
          .json({ success: false, error: 'User role not loaded' });
      }

      const featurePermissions = getFeaturePermissions();
      const allowedCategories = featurePermissions[featureName];
      if (!allowedCategories) {
        return res.status(500).json({
          success: false,
          error: `Invalid feature: ${featureName}`,
        });
      }

      const userCategory = getUserCategory(req);

      if (!allowedCategories.includes(userCategory)) {
        return res.status(403).json({
          success: false,
          error: `Access denied for ${featureName}`,
          yourCategory: userCategory,
          allowed: allowedCategories,
        });
      }

      next();
    } catch (error) {
      console.error('roleGate error:', error);
      res.status(500).json({ success: false, error: 'Role check failed' });
    }
  };
};

const requirePaidConversion = () => {
  return (req, res, next) => {
    try {
      if (!req.appUser) {
        return res
          .status(500)
          .json({ success: false, error: 'User role not loaded' });
      }

      const userCategory = getUserCategory(req);

      if (!PAID_CONVERSION_ALLOWED_ROLES.includes(userCategory)) {
        return res.status(403).json({
          success: false,
          error: 'Access denied for paid conversions',
          yourCategory: userCategory,
          allowed: PAID_CONVERSION_ALLOWED_ROLES,
          blocked: ROLE_ACCESS.PAID_CONVERSION_BLOCKED_ROLES,
        });
      }

      if (req.appUser.userType !== 'paid') {
        return res.status(403).json({
          success: false,
          error: 'Upgrade required for paid conversions',
          yourCategory: userCategory,
          yourUserType: req.appUser.userType,
        });
      }

      next();
    } catch (error) {
      console.error('requirePaidConversion error:', error);
      res.status(500).json({ success: false, error: 'Role check failed' });
    }
  };
};

module.exports = {
  ROLE_ACCESS,
  getFeaturePermissions,
  getRbacSnapshot,
  requireFeature,
  requirePaidConversion,
};
