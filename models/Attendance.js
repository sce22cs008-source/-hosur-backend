const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema({
  employeeId: { type: String, required: true },
  employeeName: { type: String, required: true },
  time: { type: String, required: true },
  type: { type: String, enum: ['checkin', 'checkout'], required: true },
  status: { type: String, enum: ['Present', 'Late', 'Absent', 'Half Day'], required: true },
  approvalStatus: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Approved' },
  category: { type: String, enum: ['regular', 'late_entry', 'overtime'], default: 'regular' },
  workedHours: { type: Number, default: null },
  otMinutes: { type: Number, default: null },
  date: { type: Date, default: Date.now },
}, { timestamps: true });

module.exports = mongoose.model('Attendance', attendanceSchema);
