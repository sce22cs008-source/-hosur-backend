/**
 * Quick face detection test — run: node scripts/testFaceDetection.js [image-path]
 */
const fs = require('fs');
const path = require('path');
const { loadModels, getFaceDescriptor } = require('../utils/faceRecognition');

async function main() {
  const imgPath = process.argv[2];
  if (!imgPath || !fs.existsSync(imgPath)) {
    console.error('Usage: node scripts/testFaceDetection.js <path-to-jpg-or-png>');
    process.exit(1);
  }

  const buffer = fs.readFileSync(imgPath);
  const ext = path.extname(imgPath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
  const base64 = `data:${mime};base64,${buffer.toString('base64')}`;

  await loadModels();
  const descriptor = await getFaceDescriptor(base64);
  console.log('SUCCESS: Face detected. Descriptor length:', descriptor.length);
}

main().catch((e) => {
  console.error('FAILED:', e.message);
  process.exit(1);
});
