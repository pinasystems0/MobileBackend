const mongoose = require('mongoose');

const WidgetSchema = new mongoose.Schema({
    visitId: { type: Number, required: true, unique: true },
    visitCategory: { type: String, required: true },
    visitName: { type: String, required: true },
    widgetName: { type: String, required: true },
    type: { type: String, enum: ['tool', 'study'], default: 'tool' },
    screenType: { type: String, default: '' },
    widgetVendor: { type: String },
    widgetPaidOrFree: { type: String, enum: ['paid', 'free'], required: true },
    visitCostPerUnit: { type: Number, default: 0 },
    visitUnit: { type: String, default: null },
    visitAgeLimit: { type: Number, default: 0 },
    visitStatus: { type: String, enum: ['active', 'inactive'], default: 'active' },
    action: { type: String, default: '' },
    apiEndpoint: { type: String, default: '' },
    inputType: { type: String, default: '' },
    outputRenderer: { type: String, default: '' },
    outputTemplate: { type: String, default: '' },
    inputLabel: { type: String, default: '' },
    heading: { type: String, default: '' },
    description: { type: String, default: '' },
    outputTitle: { type: String, default: '' },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    studyConfig: { type: mongoose.Schema.Types.Mixed, default: {} },
    uiConfig: { type: mongoose.Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now }
  });
  
module.exports = mongoose.model('Widget', WidgetSchema);
