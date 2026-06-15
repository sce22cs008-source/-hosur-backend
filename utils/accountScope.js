const Staff = require('../models/Staff');

function getOwnerPhone(req) {
  const raw =
    req.headers['x-owner-phone'] ||
    req.body?.ownerPhone ||
    req.query?.ownerPhone ||
    '';
  return String(raw).trim();
}

async function getEmployeeIdsForOwner(ownerPhone) {
  if (!ownerPhone) return null;
  const rows = await Staff.find({ ownerPhone, isActive: true }).select('employeeId');
  return rows.map((r) => r.employeeId);
}

module.exports = { getOwnerPhone, getEmployeeIdsForOwner };
