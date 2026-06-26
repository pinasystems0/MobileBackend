const User = require('../models/User');
const AffiliateUser = require('../models/AffiliateUser');

const fetchUserRole = async (req, res, next) => {
  try {
    if (!req.userId) {
      return res.status(401).json({ success: false, error: 'No user ID found. Please login again.' });
    }

    let user = await User.findById(req.userId).select('category userType verified status');
    let category = user?.category;
    let userType = user?.userType;

    if (!user) {
      user = await AffiliateUser.findById(req.userId).select('affiliateRole verified status');
      category = user?.affiliateRole;
      userType = user ? 'free' : null;
    }

    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    if (!user.verified || user.status !== 'active') {
      return res.status(403).json({ success: false, error: 'Account not verified or inactive. Please verify your account.' });
    }

    req.appUser = {
      category,
      userType,
      verified: user.verified,
      status: user.status
    };

    next();
  } catch (error) {
    console.error('fetchUserRole error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch user role' });
  }
};

module.exports = fetchUserRole;

