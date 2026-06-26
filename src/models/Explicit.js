const mongoose = require('mongoose');

const ExplicitSchema = new mongoose.Schema({
  safeId: {
    type: Number,
    unique: true,
    index: true,
    required: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  sourceType: {
    type: String,
    enum: ['file', 'url'],
    required: true
  },
  sourceUrl: {
    type: String,
    default: ''
  },
  sourceFilename: {
    type: String,
    default: ''
  },
  mediaData: {
    type: Buffer
  },
  contentType: {
    type: String
  },
  safePercent: {
    type: Number,
    required: true
  },
  partialPercent: {
    type: Number,
    required: true
  },
  rawPercent: {
    type: Number,
    required: true
  }
}, {
  timestamps: true,
  collection: 'explicit_scans'
});

module.exports = mongoose.model('Explicit', ExplicitSchema);

