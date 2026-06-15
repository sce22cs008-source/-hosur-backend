const mongoose = require('mongoose');

const staffSchema = new mongoose.Schema({
  ownerPhone: { type: String, required: true, index: true },
  employeeId: { type: String, required: true },
  name: { type: String, required: true },
  phone: { type: String, default: '' },
  department: { type: String, default: 'General' },
  monthlySalary: { type: Number, default: 15000 },
  photoBase64: { type: String, default: '' },
  faceDescriptor: {
    type: [Number],
    required: true,
  },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
});

staffSchema.index({ ownerPhone: 1, employeeId: 1 }, { unique: true });

module.exports = mongoose.model('Staff', staffSchema);
