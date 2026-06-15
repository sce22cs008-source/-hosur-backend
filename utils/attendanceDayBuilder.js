const { computeWorkedHours } = require('./attendanceHelpers');

function dayNameFromDateStr(dateStr) {
  try {
    const d = new Date(`${dateStr}T12:00:00`);
    return d.toLocaleDateString('en-IN', { weekday: 'long' });
  } catch {
    return '—';
  }
}

function emptyDay(dateKey) {
  return {
    date: dateKey,
    dayName: dayNameFromDateStr(dateKey),
    checkIn: null,
    lateEntry: null,
    checkOut: null,
    ot: null,
    workedHours: 0,
    status: 'Absent',
  };
}

function applyRecordToDay(day, record) {
  if (record.type === 'checkin') {
    if (record.category === 'late_entry') {
      day.lateEntry = record.time;
      day.status = record.status || 'Late';
    } else {
      day.checkIn = record.time;
      day.status = record.status || 'Present';
    }
  }
  if (record.type === 'checkout') {
    if (record.category === 'overtime') {
      day.ot = record.time;
    } else {
      day.checkOut = record.time;
    }
    day.workedHours = record.workedHours || computeWorkedHours(day.checkIn || day.lateEntry, record.time);
  }
}

function buildDaysFromRecords(records) {
  const dayMap = {};
  for (const r of records) {
    const dayKey = new Date(r.date).toISOString().slice(0, 10);
    if (!dayMap[dayKey]) dayMap[dayKey] = emptyDay(dayKey);
    applyRecordToDay(dayMap[dayKey], r);
  }
  return Object.values(dayMap).sort((a, b) => a.date.localeCompare(b.date));
}

function buildEmployeeDaysFromRecords(records) {
  const byEmployee = {};
  for (const r of records) {
    if (!byEmployee[r.employeeId]) {
      byEmployee[r.employeeId] = { employeeId: r.employeeId, employeeName: r.employeeName, days: [] };
    }
    const dayKey = new Date(r.date).toISOString().slice(0, 10);
    let day = byEmployee[r.employeeId].days.find((d) => d.date === dayKey);
    if (!day) {
      day = emptyDay(dayKey);
      byEmployee[r.employeeId].days.push(day);
    }
    applyRecordToDay(day, r);
  }
  return byEmployee;
}

module.exports = { emptyDay, applyRecordToDay, buildDaysFromRecords, buildEmployeeDaysFromRecords, dayNameFromDateStr };
