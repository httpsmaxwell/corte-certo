import { cert, initializeApp } from 'firebase-admin/app';
import { randomBytes } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const local = Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST);
if (local) {
  initializeApp({ projectId: 'demo-cortecerto' });
} else {
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Invalid emulator configuration');
  const credentials = JSON.parse(process.env.CORTE_CERTO_FIREBASE_SERVICE_ACCOUNT || '{}');
  if (credentials.project_id !== 'corte-certo-d9b2e') throw new Error('Invalid Firebase project');
  initializeApp({ credential: cert(credentials), projectId: credentials.project_id });
}
const db = getFirestore();
const briefings = db.collection('briefings');
const trackingToken = () => randomBytes(32).toString('base64url');
export async function createBriefing(briefing) {
  const token = trackingToken();
  await briefings.add({
    ...briefing, trackingToken: token, status: 'received',
    createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  });
  return token;
}

const submittedFields = ['slogan','theme','ownerName','whatsapp','instagram','address','mapsLink','approval','barbers','amenities','extras','preferredSlug','hours','lunch','services','hasLogo','photoCount'];
export async function getBriefingStatus(token, includeBriefing = false) {
  const snapshot = await briefings.where('trackingToken', '==', token).limit(1).get();
  const data = snapshot.docs[0]?.data();
  if (!data) return null;
  return {
    shopName: data.shopName,
    status: data.status,
    updatedAt: data.updatedAt?.toDate().toISOString(),
    ...(data.status === 'ready' && {siteUrl: data.siteUrl}),
    ...(includeBriefing && {briefing: Object.fromEntries(submittedFields.filter(key => Object.hasOwn(data,key)).map(key => [key,data[key]]))}),
  };
}

function changeBriefing(uid, briefingId, change) {
  const access = db.collection('platformAdmins').doc(uid);
  const record = briefings.doc(briefingId);
  return db.runTransaction(async (tx) => {
    if ((await tx.get(access)).data()?.active !== true) return {forbidden: true};
    const current = (await tx.get(record)).data();
    if (!current) return null;
    return change(tx, record, current);
  });
}

export function updateBriefingStatus(uid, briefingId, status, siteUrl) {
  return changeBriefing(uid, briefingId, (tx, record, current) => {
    const token = current.trackingToken || trackingToken();
    tx.update(record, {status, siteUrl, trackingToken: token, updatedAt: FieldValue.serverTimestamp()});
    return {token};
  });
}
export function deleteBriefing(uid, briefingId) {
  return changeBriefing(uid, briefingId, (tx, record) => {
    tx.delete(record);
    return {deleted:true};
  });
}
export const verifyAdminToken = (token) => getAuth().verifyIdToken(token);
