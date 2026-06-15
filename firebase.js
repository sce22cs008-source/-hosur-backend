const PROJECT_ID = "hosur-infratech-pagarbook";
const BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

function parseValue(valueObj) {
  if (!valueObj) return null;
  if ('stringValue' in valueObj) return valueObj.stringValue;
  if ('integerValue' in valueObj) return parseInt(valueObj.integerValue, 10);
  if ('doubleValue' in valueObj) return parseFloat(valueObj.doubleValue);
  if ('booleanValue' in valueObj) return valueObj.booleanValue;
  if ('arrayValue' in valueObj) return (valueObj.arrayValue.values || []).map(parseValue);
  if ('mapValue' in valueObj) {
    const map = {};
    for (const k in valueObj.mapValue.fields) map[k] = parseValue(valueObj.mapValue.fields[k]);
    return map;
  }
  return null;
}

function parseDocument(doc) {
  const data = {};
  if (doc.fields) {
    for (const k in doc.fields) data[k] = parseValue(doc.fields[k]);
  }
  const id = doc.name.split('/').pop();
  return { id, ...data };
}

function toValue(val) {
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'number') return Number.isInteger(val) ? { integerValue: val.toString() } : { doubleValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toValue) } };
  if (typeof val === 'object' && val !== null) {
    const fields = {};
    for (const k in val) fields[k] = toValue(val[k]);
    return { mapValue: { fields } };
  }
  return { nullValue: null };
}

function toFields(data) {
  const fields = {};
  for (const k in data) {
    if (data[k] !== undefined) fields[k] = toValue(data[k]);
  }
  return fields;
}

const collection = (db, path) => path;
const doc = (db, path, id) => `${path}/${id}`;

async function getDocs(collectionPath) {
  try {
    const res = await fetch(`${BASE_URL}/${collectionPath}?pageSize=1000`);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const json = await res.json();
    const docs = (json.documents || []).map(d => {
      const parsed = parseDocument(d);
      return { id: parsed.id, data: () => parsed };
    });
    return { docs };
  } catch (err) {
    console.error(`Firebase REST getDocs error on ${collectionPath}:`, err);
    return { docs: [] };
  }
}

async function setDoc(docPath, data, options) {
  try {
    const fields = toFields(data);
    let url = `${BASE_URL}/${docPath}`;
    if (options && options.merge) {
      const updateMask = Object.keys(fields).map(k => `updateMask.fieldPaths=${k}`).join('&');
      url += `?${updateMask}`;
    }
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields })
    });
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
  } catch (err) {
    console.error(`Firebase REST setDoc error on ${docPath}:`, err);
  }
}

async function addDoc(collectionPath, data) {
  try {
    const fields = toFields(data);
    const res = await fetch(`${BASE_URL}/${collectionPath}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields })
    });
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const json = await res.json();
    return { id: json.name.split('/').pop() };
  } catch (err) {
    console.error(`Firebase REST addDoc error on ${collectionPath}:`, err);
    return { id: null };
  }
}

module.exports = { db: {}, collection, doc, getDocs, setDoc, addDoc };
