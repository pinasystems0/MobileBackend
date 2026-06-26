const mongoose = require('mongoose');

// ==================== FINANCIAL SUMMARY SCHEMA ====================
const financialSummarySchema = new mongoose.Schema({
userId: { type: String, required: true },
  functionality: {
    type: String,
    required: true,
    lowercase: true,
  },
  
  // Personal Information
  fullName: { type: String, required: true },
  passportNumber: { type: String, required: true },
  phone: { type: String, required: true },
  email: { type: String, required: true },
  address: { type: String, required: true },
  
  // Course & University
  courseName: { type: String, required: true },
  universityName: { type: String, required: true },
  
  // Financial Details
  blockedAmount: { type: String },
  sponsorName: { type: String },
  relationship: { type: String },
  additionalSavings: { type: String },
  yearlyCost: { type: String, default: '11904' },
  
  // Generated Letter
  generatedLetter: { type: String, required: true },
  
  type: { type: String, default: 'financial-summary' },
  createdAt: { type: Date, default: Date.now },
});

// ==================== SPONSORSHIP SCHEMA ====================
const sponsorshipSchema = new mongoose.Schema({
userId: { type: String, required: true },
  functionality: {
    type: String,
    required: true,
    lowercase: true,
  },
  
  // Student Details
  studentName: { type: String, required: true },
  courseName: { type: String, required: true },
  universityName: { type: String, required: true },
  
  // Sponsor Details
  sponsorFullName: { type: String, required: true },
  sponsorPassport: { type: String },
  relationship: { type: String, required: true },
  
  // Financial Details
  occupation: { type: String },
  monthlyIncome: { type: String },
  bankBalance: { type: String },
  blockedFunds: { type: String },
  yearlyCost: { type: String, default: '11904' },
  
  // Contact Details
  phone: { type: String, required: true },
  email: { type: String, required: true },
  address: { type: String, required: true },
  
  // Generated Letter
  generatedLetter: { type: String, required: true },
  
  type: { type: String, default: 'sponsorship' },
  createdAt: { type: Date, default: Date.now },
});

// ==================== COLLECTION METHODS ====================
class GermanyFinancialProof {
  
  // ===== FINANCIAL SUMMARY METHODS =====
  static async saveFinancialSummary(data) {
    const collection = mongoose.connection.db.collection('germany_financial_proofs');
    
    // Add type to distinguish
    const dataWithType = {
      ...data,
      type: 'financial-summary',
      createdAt: new Date(),
    };
    
    const result = await collection.insertOne(dataWithType);
    return result;
  }

  static async getFinancialSummaryByUserId(userId) {
    const collection = mongoose.connection.db.collection('germany_financial_proofs');
    const result = await collection.findOne(
      { userId, type: 'financial-summary' }, 
      { sort: { createdAt: -1 } }
    );
    return result;
  }

  static async getAllFinancialSummariesByUserId(userId) {
    const collection = mongoose.connection.db.collection('germany_financial_proofs');
    const results = await collection
      .find({ userId, type: 'financial-summary' })
      .sort({ createdAt: -1 })
      .toArray();
    return results;
  }

  // ===== SPONSORSHIP METHODS =====
  static async saveSponsorship(data) {
    const collection = mongoose.connection.db.collection('germany_financial_proofs');
    
    // Add type to distinguish
    const dataWithType = {
      ...data,
      type: 'sponsorship',
      createdAt: new Date(),
    };
    
    const result = await collection.insertOne(dataWithType);
    return result;
  }

  static async getSponsorshipByUserId(userId) {
    const collection = mongoose.connection.db.collection('germany_financial_proofs');
    const result = await collection.findOne(
      { userId, type: 'sponsorship' }, 
      { sort: { createdAt: -1 } }
    );
    return result;
  }

  static async getAllSponsorshipsByUserId(userId) {
    const collection = mongoose.connection.db.collection('germany_financial_proofs');
    const results = await collection
      .find({ userId, type: 'sponsorship' })
      .sort({ createdAt: -1 })
      .toArray();
    return results;
  }

  // ===== COMMON METHODS =====
  static async getAllByUserId(userId) {
    const collection = mongoose.connection.db.collection('germany_financial_proofs');
    const results = await collection
      .find({ userId })
      .sort({ createdAt: -1 })
      .toArray();
    return results;
  }

  static async getById(id) {
    const collection = mongoose.connection.db.collection('germany_financial_proofs');
    const result = await collection.findOne({ _id: new mongoose.Types.ObjectId(id) });
    return result;
  }
}

module.exports = GermanyFinancialProof;