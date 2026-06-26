// models/roleMaster.js
const mongoose = require('mongoose')

const RoleMasterSchema = new mongoose.Schema(
  {
    role_master_id:  { type: Number, required: true, unique: true },
    role_name:       { type: String, required: true, unique: true, trim: true },
    role_code:       { type: String, required: true, unique: true, trim: true, uppercase: true },
    description:     { type: String, default: '' },
    status:          { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
    modifier_id:     { type: mongoose.Schema.Types.Mixed, default: null },
    modifier_timestamp: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'role_master' }
)

module.exports = mongoose.model('RoleMaster', RoleMasterSchema)