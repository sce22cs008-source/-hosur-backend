const path = require('path');
const fs = require('fs');
const faceapi = require('@vladmandic/face-api');
const { Canvas, Image, ImageData, loadImage } = require('@napi-rs/canvas');

faceapi.env.monkeyPatch({
  Canvas,
  Image,
  ImageData,
  createCanvasElement: () => new Canvas(1, 1),
  createImageElement: () => new Image(),
});

let modelsLoaded = false;

async function loadModels() {
  if (modelsLoaded) return;
  const modelsPath = path.join(__dirname, '..', 'node_modules', '@vladmandic', 'face-api', 'model');
  console.log('Loading Face-API models from:', modelsPath);

  await faceapi.nets.tinyFaceDetector.loadFromDisk(modelsPath);
  await faceapi.nets.faceLandmark68Net.loadFromDisk(modelsPath);
  await faceapi.nets.faceRecognitionNet.loadFromDisk(modelsPath);

  modelsLoaded = true;
  console.log('Face-API models loaded successfully.');
}

function base64ToBuffer(base64String) {
  let b64Data = base64String;
  const dataUrlMatch = base64String.match(/^data:[^;]+;base64,(.+)$/);
  if (dataUrlMatch) {
    b64Data = dataUrlMatch[1];
  } else if (base64String.includes(',')) {
    b64Data = base64String.split(',')[1];
  }
  b64Data = b64Data.replace(/\s/g, '');
  return Buffer.from(b64Data, 'base64');
}

async function loadImageFromBase64(base64String) {
  const buffer = base64ToBuffer(base64String);
  if (!buffer.length) {
    throw new Error('INVALID_IMAGE');
  }
  try {
    return await loadImage(buffer);
  } catch (err) {
    console.error('loadImage failed:', err.message);
    throw new Error('INVALID_IMAGE');
  }
}

async function detectBestFace(input) {
  const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.3 });
  
  // Single fast pass
  const single = await faceapi
    .detectSingleFace(input, options)
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (single) return single;

  // Fallback if multiple faces
  const all = await faceapi
    .detectAllFaces(input, options)
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (!all || all.length === 0) return null;

  return all.reduce((best, current) => {
    const bestBox = best.detection?.box || best.box;
    const curBox = current.detection?.box || current.box;
    const bestArea = (bestBox?.width || 0) * (bestBox?.height || 0);
    const curArea = (curBox?.width || 0) * (curBox?.height || 0);
    return curArea > bestArea ? current : best;
  });
}

async function getFaceDescriptor(base64String) {
  await loadModels();
  const img = await loadImageFromBase64(base64String);
  const detection = await detectBestFace(img);

  if (!detection) {
    throw new Error('NO_FACE');
  }

  const desc = detection.descriptor || (detection.descriptors && detection.descriptors[0]);
  if (!desc) {
    throw new Error('NO_FACE');
  }

  return Array.from(desc);
}

function findBestMatch(scannedDescriptorArray, staffList, threshold = 0.52) {
  if (!staffList || staffList.length === 0) return null;

  const scannedDescriptor = new Float32Array(scannedDescriptorArray);
  let bestMatch = null;
  let minDistance = 1.0;

  for (const staff of staffList) {
    if (!staff.faceDescriptor || staff.faceDescriptor.length !== 128) continue;
    const dbDescriptor = new Float32Array(staff.faceDescriptor);
    const distance = faceapi.euclideanDistance(scannedDescriptor, dbDescriptor);
    if (distance < minDistance) {
      minDistance = distance;
      bestMatch = staff;
    }
  }

  if (minDistance <= threshold && bestMatch) {
    return { staff: bestMatch, distance: minDistance };
  }
  return null;
}

module.exports = {
  loadModels,
  getFaceDescriptor,
  findBestMatch,
  loadImageFromBase64,
  detectBestFace,
};
