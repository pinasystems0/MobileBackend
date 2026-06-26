const mongoose = require('mongoose');

const germanySopSchema = new mongoose.Schema({
  functionality: {
    type: String,
    required: true,
    lowercase: true,
  },
  userId: { type: String, required: true },
  
  // Personal Information
  fullName: { type: String, required: true },
  email: { type: String, required: true },
  phone: { type: String, required: true },
  applicationId: { type: String },
  
  // Program & University
  programName: { type: String, required: true },
  universityName: { type: String, required: true },
  
  // Academic Background
  previousQualification: { type: String, required: true },
  specificArea: { type: String, required: true },
  relevantSubject1: { type: String, required: true },
  relevantSubject2: { type: String },
  relevantSubject3: { type: String },
  projectTitle: { type: String },
  methodConcept: { type: String },
  
  // Professional Experience
  internshipTraining: { type: String },
  keyResponsibilities: { type: String },
  technicalSkillSoftware: { type: String },
  
  // Course Details
  curriculumFocus: { type: String, required: true },
  module1: { type: String, required: true },
  module2: { type: String },
  opportunity: { type: String },
  
  // Why Germany
  fieldName: { type: String, required: true },
  
  // Career Goals
  specificAreaFocus: { type: String, required: true },
  technicalResearchSkill: { type: String, required: true },
  longTermAspiration: { type: String, required: true },
  
  // Skills
  skill1: { type: String, required: true },
  skill2: { type: String, required: true },
  skill3: { type: String },
  
  // Generated SOP
  generatedSOP: { type: String, required: true },
  
  createdAt: { type: Date, default: Date.now },
});

class GermanySOP {
  static async saveSOP(data) {
    const collection = mongoose.connection.db.collection('germany_sops');
    const dataWithMeta = {
      ...data,
      createdAt: new Date(),
    };
    
    const result = await collection.insertOne(dataWithMeta);
    return result;
  }

  static async getByUserId(userId) {
    const collection = mongoose.connection.db.collection('germany_sops');
    const result = await collection.findOne({ userId }, { sort: { createdAt: -1 } });
    return result;
  }

  static async getAllByUserId(userId) {
    const collection = mongoose.connection.db.collection('germany_sops');
    const results = await collection.find({ userId }).sort({ createdAt: -1 }).toArray();
    return results;
  }
}

module.exports = GermanySOP;