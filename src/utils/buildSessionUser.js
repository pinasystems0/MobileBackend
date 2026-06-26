function buildSessionUser(user) {
    if (!user) return null;
  
    return {
      id: user._id?.toString?.() || user.id || '',
      name: user.name || '',
      email: user.email || '',
      mobile: user.mobile || '',
      verified: Boolean(user.verified),
      category: user.category || '',
      userType: user.userType || '',
      accountType: user.accountType || '',
      status: user.status || '',
      tokens: Number(user.tokens || 0),
      balance: Number(user.balance || 0),
    };
  }
  
  module.exports = buildSessionUser;
