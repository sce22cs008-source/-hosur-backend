const express = require('express');
const router = express.Router();
const { db, collection, getDocs, doc, getDoc, setDoc, deleteDoc } = require('../firebase');
const { getFaceDescriptor, findBestMatch } = require('../utils/faceRecognition');
const config = require('../config');

function faceErrorResponse(res, error) {
  const msg = error?.message || '';
  if (msg === 'NO_FACE') {
    return res.status(400).json({ error: 'No face detected. Use a clear front-facing photo with good lighting.' });
  }
  if (msg === 'INVALID_IMAGE') {
    return res.status(400).json({ error: 'Invalid photo. Please retake the image.' });
  }
  return null;
}

// Generate face descriptors for any staff in Firebase that doesn't have one
async function ensureFaceDescriptors() {
  const staffRef = collection(db, 'staff');
  const snapshot = await getDocs(staffRef);
  let updatedCount = 0;
  
  for (const docSnap of snapshot.docs) {
    const data = docSnap.data();
    // If they have a photo but no faceDescriptor, generate it!
    if (data.photo && (!data.faceDescriptor || data.faceDescriptor.length === 0)) {
      try {
        const descriptor = await getFaceDescriptor(data.photo);
        await setDoc(doc(db, 'staff', docSnap.id), { faceDescriptor: descriptor }, { merge: true });
        updatedCount++;
      } catch (err) {
        console.error(`Could not generate descriptor for staff ${data.name}:`, err.message);
      }
    }
  }
  if (updatedCount > 0) console.log(`Generated face descriptors for ${updatedCount} staff members.`);
}

router.post('/verify-face', async (req, res) => {
  try {
    const { imageBase64 } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ error: 'imageBase64 required' });
    }

    let descriptor;
    try {
      descriptor = await getFaceDescriptor(imageBase64);
    } catch (faceErr) {
      const handled = faceErrorResponse(res, faceErr);
      if (handled) return handled;
      throw faceErr;
    }

    // Ensure all staff in Firebase have descriptors before matching
    await ensureFaceDescriptors();

    const snapshot = await getDocs(collection(db, 'staff'));
    const allStaff = snapshot.docs.map(d => ({ id: d.id, employeeId: d.id, ...d.data() }));
    
    const match = findBestMatch(descriptor, allStaff, config.FACE_MATCH_THRESHOLD);

    if (!match) {
      return res.json({ matched: false, message: 'Face not recognized' });
    }

    res.json({
      matched: true,
      employeeId: match.staff.id,
      name: match.staff.name,
      distance: match.distance,
      department: match.staff.dept || match.staff.department || 'General'
    });
  } catch (error) {
    console.error('Verify face error:', error);
    res.status(500).json({ error: error.message || 'Verification failed' });
  }
});

// Other routes can be ignored because Admin app uses Firebase directly.
// But we'll keep /all just in case.
router.get('/all', async (req, res) => {
  try {
    const snapshot = await getDocs(collection(db, 'staff'));
    const staff = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json(staff);
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to list staff' });
  }
});

module.exports = router;
