const express = require('express');
const router = express.Router();
const { db, collection, getDocs, doc, addDoc } = require('../firebase');
const { getFaceDescriptor, findBestMatch } = require('../utils/faceRecognition');
const {
  getDayBounds,
  computeWorkedHours,
  getCurrentTimeStr,
  getNowMinutes,
  classifyCheckIn,
  classifyCheckOut,
  formatTime12,
  RULES,
} = require('../utils/attendanceHelpers');
const config = require('../config');

// Re-use ensureFaceDescriptors logic here
async function ensureFaceDescriptors() {
  const staffRef = collection(db, 'staff');
  const snapshot = await getDocs(staffRef);
  let updatedCount = 0;
  
  for (const docSnap of snapshot.docs) {
    const data = docSnap.data();
    if (data.photo && (!data.faceDescriptor || data.faceDescriptor.length === 0)) {
      try {
        const descriptor = await getFaceDescriptor(data.photo);
        await require('../firebase').setDoc(doc(db, 'staff', docSnap.id), { faceDescriptor: descriptor }, { merge: true });
        updatedCount++;
      } catch (err) {}
    }
  }
}

async function getTodayRecords(employeeId) {
  const { startOfDay, endOfDay } = getDayBounds();
  const startStr = startOfDay.toISOString();
  const endStr = endOfDay.toISOString();
  
  const snapshot = await getDocs(collection(db, 'attendance'));
  const records = snapshot.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .filter(r => r.employeeId === employeeId && r.dateIso >= startStr && r.dateIso <= endStr)
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  const checkIn = records.find((r) => r.type === 'checkin');
  const checkOut = records.find((r) => r.type === 'checkout');
  return { checkIn, checkOut, records };
}

function buildStaffPayload(staff, distance) {
  return {
    employeeId: staff.id,
    name: staff.name,
    department: staff.dept || staff.department || 'General',
    confidence: distance != null ? Number((1 - distance).toFixed(2)) : null,
  };
}

function buildResponse(res, payload) {
  const status = payload.httpStatus || 200;
  delete payload.httpStatus;
  return res.status(status).json(payload);
}

router.post('/verify-and-mark', async (req, res) => {
  try {
    const { imageBase64 } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ error: 'Missing imageBase64', action: 'UNKNOWN_FACE' });
    }

    let liveDescriptor;
    try {
      liveDescriptor = await getFaceDescriptor(imageBase64);
    } catch (err) {
      if (err.message === 'NO_FACE') return res.status(400).json({ error: 'No face detected', action: 'UNKNOWN_FACE' });
      return res.status(500).json({ error: 'Failed to process image', action: 'UNKNOWN_FACE' });
    }

    await ensureFaceDescriptors();

    const snapshot = await getDocs(collection(db, 'staff'));
    const staffList = snapshot.docs.map(d => ({ id: d.id, employeeId: d.id, ...d.data() }));

    const matchResult = findBestMatch(liveDescriptor, staffList, config.FACE_MATCH_THRESHOLD);
    if (!matchResult) {
      return res.status(401).json({ error: 'Face not recognized', action: 'UNKNOWN_FACE', message: 'INVALID — Unknown person' });
    }

    const { staff, distance } = matchResult;
    const staffPayload = buildStaffPayload(staff, distance);
    const time = getCurrentTimeStr();
    const nowMin = getNowMinutes();
    const { checkIn, checkOut } = await getTodayRecords(staff.id);

    // ── Both done today ──
    if (checkIn && checkOut) {
      return buildResponse(res, {
        success: true,
        action: 'ALREADY_COMPLETED',
        alreadyMarked: true,
        staff: staffPayload,
        checkInTime: checkIn.time,
        checkOutTime: checkOut.time,
        message: `${staff.name}, today's attendance is complete.`,
      });
    }

    // ── Already checked in — handle duplicate login or checkout ──
    if (checkIn && !checkOut) {
      const checkoutClass = classifyCheckOut(nowMin);

      if (nowMin < RULES.LOGOUT_START) {
        return buildResponse(res, {
          success: true,
          action: 'ALREADY_LOGGED_IN',
          staff: staffPayload,
          checkInTime: checkIn.time,
          logoutOpensAt: formatTime12(RULES.LOGOUT_START),
          message: `${staff.name}, you already logged in at ${checkIn.time}. Logout opens at ${formatTime12(RULES.LOGOUT_START)}.`,
        });
      }

      if (!checkoutClass.allowed) {
        return buildResponse(res, {
          success: true,
          action: 'TOO_EARLY_LOGOUT',
          staff: staffPayload,
          checkInTime: checkIn.time,
          logoutOpensAt: checkoutClass.logoutOpensAt,
          message: `${staff.name}, ${checkoutClass.message}`,
        });
      }

      const workedHours = computeWorkedHours(checkIn.time, time);
      const otMinutes = checkoutClass.isOT ? nowMin - RULES.LOGOUT_NORMAL_END : null;

      const finalStatus = (checkIn.status === 'Late' || checkIn.status === 'Late / Present') ? 'Late / Present' : checkoutClass.status;

      const recordData = {
        employeeId: staff.id,
        employeeName: staff.name,
        time,
        dateIso: new Date().toISOString(),
        type: 'checkout',
        status: finalStatus,
        approvalStatus: checkoutClass.approvalStatus,
        category: checkoutClass.category,
        workedHours,
        otMinutes,
      };
      
      await addDoc(collection(db, 'attendance'), recordData);

      // Also update the staff document with latest out time
      await require('../firebase').setDoc(doc(db, 'staff', staff.id), { out: time, status: finalStatus }, { merge: true });

      const action = checkoutClass.isOT ? 'OT_CHECKOUT' : 'CHECK_OUT';
      const msg = checkoutClass.isOT ? `OT Logout — ${staff.name}\nSent for admin approval` : `Goodbye ${staff.name}\nWorked ${workedHours} hrs`;

      return buildResponse(res, {
        success: true, action, staff: staffPayload, workedHours,
        pendingApproval: checkoutClass.approvalStatus === 'Pending',
        message: msg, attendance: recordData,
      });
    }

    // ── Check-in flow ──
    const checkinClass = classifyCheckIn(nowMin);

    if (!checkinClass.allowed) {
      return buildResponse(res, {
        success: true,
        action: 'TOO_EARLY_LOGIN',
        staff: staffPayload,
        loginOpensAt: formatTime12(RULES.LOGIN_START),
        message: `${staff.name}, ${checkinClass.message}`,
      });
    }

    const recordData = {
      employeeId: staff.id,
      employeeName: staff.name,
      time,
      dateIso: new Date().toISOString(),
      type: 'checkin',
      status: checkinClass.status,
      approvalStatus: checkinClass.approvalStatus,
      category: checkinClass.category,
    };
    
    await addDoc(collection(db, 'attendance'), recordData);

    // Also update the staff document with latest in time
    await require('../firebase').setDoc(doc(db, 'staff', staff.id), { in: time, status: checkinClass.status }, { merge: true });

    const action = checkinClass.isLate ? 'LATE_ENTRY' : 'CHECK_IN';
    const msg = checkinClass.isLate ? `Late Entry — ${staff.name}\nSent for admin approval` : `Welcome ${staff.name}`;

    return buildResponse(res, {
      success: true, action, staff: staffPayload,
      pendingApproval: checkinClass.approvalStatus === 'Pending',
      message: msg, attendance: recordData,
    });
  } catch (error) {
    console.error('verify-and-mark error:', error);
    res.status(500).json({ error: 'Internal Server Error', action: 'UNKNOWN_FACE' });
  }
});

module.exports = router;
