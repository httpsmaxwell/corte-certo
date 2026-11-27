import { cert, initializeApp } from 'firebase-admin/app';
import { createHash, randomUUID } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { normalizeAgenda, listSlots } from './agenda.mjs';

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
export const verifyBookingToken = (token) => getAuth().verifyIdToken(token);
export class BookingError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const endpoint = (handler) => handler;
const fail = (code, message) => { throw new BookingError(code, message); };

function string(value, max, pattern) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || (pattern && !pattern.test(value))) {
    fail('invalid-argument', 'Confira os dados informados.');
  }
  return value.trim();
}

const id = (value) => string(value, 100, /^[a-zA-Z0-9_-]+$/);
const day = (value) => string(value, 10, /^\d{4}-\d{2}-\d{2}$/);
const shopRef = (value) => db.collection('barbershops').doc(id(value));
const agendaRef = (shop) => shop.collection('bookingSettings').doc('agenda');

async function owner(tx, shop, auth) {
  if (!auth) fail('unauthenticated', 'Entre na sua conta.');
  const record = (await tx.get(shop)).data();
  const member = (await tx.get(shop.collection('members').doc(auth.uid))).data();
  if (record?.ownerUid !== auth.uid || member?.active !== true || member.role !== 'owner') {
    fail('permission-denied', 'Apenas o dono pode gerenciar esta agenda.');
  }
  return record;
}

async function publicShop(tx, slug) {
  const site = (await tx.get(db.collection('publicSites').doc(id(slug)))).data();
  if (site?.status !== 'published') fail('not-found', 'Barbearia indisponível.');
  const shop = shopRef(site.shopId);
  const record = (await tx.get(shop)).data();
  if (record?.status !== 'published' || record.slug !== slug) fail('not-found', 'Barbearia indisponível.');
  return { shop, site };
}

async function schedule(tx, shop, date) {
  const record = (await tx.get(agendaRef(shop))).data();
  const lock = shop.collection('bookingDays').doc(date);
  const bookings = (await tx.get(lock)).data()?.bookings ?? [];
  return { agenda: record ? JSON.parse(record.json) : null, lock, bookings };
}

function slotsFor(state, input, site) {
  if (!state.agenda) return [];
  if (!site.services?.some(({id}) => id === input.serviceId)) return [];
  const team = new Set((site.barbers ?? []).map(({id}) => id).filter((id) => id !== 'any'));
  try {
    return listSlots(state.agenda, { ...input, bookings: state.bookings })
      .filter(({barberId}) => team.size ? team.has(barberId) : barberId === 'solo');
  } catch {
    fail('invalid-argument', 'Confira a data e as opções da agenda.');
  }
}

function selection(data) {
  return { date: day(data.date), serviceId: id(data.serviceId), barberId: id(data.barberId ?? 'any') };
}

export const bookingAvailability = endpoint(({data}) => db.runTransaction(async (tx) => {
  const input = selection(data ?? {});
  const { shop, site } = await publicShop(tx, data.slug);
  const state = await schedule(tx, shop, input.date);
  const times = [...new Set(slotsFor(state, input, site).map(({time}) => time))].sort();
  return { slots: times.map((time) => ({time})) };
}, { readOnly: true }));

export const bookingGetAgenda = endpoint(({data, auth}) => db.runTransaction(async (tx) => {
  const shop = shopRef(data?.shopId);
  await owner(tx, shop, auth);
  const record = (await tx.get(agendaRef(shop))).data();
  return { agenda: record ? JSON.parse(record.json) : null };
}, { readOnly: true }));

export const bookingSaveAgenda = endpoint(({data, auth}) => db.runTransaction(async (tx) => {
  const shop = shopRef(data?.shopId);
  const record = await owner(tx, shop, auth);
  const site = (await tx.get(db.collection('publicSites').doc(record.slug))).data();
  if (site?.shopId !== shop.id) fail('failed-precondition', 'Confira o cadastro da barbearia.');
  let agenda;
  try {
    agenda = normalizeAgenda(data.agenda);
  } catch (error) {
    fail('invalid-argument', error.message);
  }
  const serviceIds = new Set((site.services ?? []).map(({id}) => id));
  const barberIds = new Set((site.barbers ?? []).map(({id}) => id).filter((id) => id !== 'any'));
  if (agenda.services.some(({id}) => !serviceIds.has(id)) ||
      agenda.barbers.some(({id}) => barberIds.size ? !barberIds.has(id) : id !== 'solo')) {
    fail('invalid-argument', 'Use os serviços e profissionais cadastrados no site.');
  }
  const json = JSON.stringify(agenda);
  if (Buffer.byteLength(json) > 200_000) fail('invalid-argument', 'A configuração ficou muito extensa.');
  tx.set(agendaRef(shop), { json });
  return { agenda };
}));

export const bookingRequest = endpoint(({data, auth}) => {
  if (!auth) fail('unauthenticated', 'Entre na sua conta.');
  const input = selection(data ?? {});
  const time = string(data.time, 5, /^\d{2}:\d{2}$/);
  const customerName = string(data.customerName, 80);
  const customerPhone = string(data.customerPhone, 24);
  const requestId = data.requestId === undefined ? randomUUID() : id(data.requestId);
  return db.runTransaction(async (tx) => {
    const { shop, site } = await publicShop(tx, data.slug);
    const key = createHash('sha256').update(JSON.stringify([auth.uid, requestId])).digest('hex');
    const ref = shop.collection('appointments').doc(key);
    const previous = await tx.get(ref);
    if (previous.exists) return { appointmentId: ref.id, status: previous.data().status };
    const state = await schedule(tx, shop, input.date);
    const slot = slotsFor(state, input, site).find((candidate) => candidate.time === time);
    if (!slot) fail('failed-precondition', 'Horário indisponível. Escolha outro.');
    const service = state.agenda.services.find(({id}) => id === input.serviceId);
    const barber = state.agenda.barbers.find(({id}) => id === input.barberId);
    tx.create(ref, {
      shopId: shop.id, slug: site.slug, clientUid: auth.uid, customerName, customerPhone,
      serviceSnapshot: service, barberSnapshot: barber ? {id: barber.id, name: barber.name} : {id: 'any', name: 'Sem preferência'},
      requestedDate: input.date, requestedTime: time, requestedAt: Timestamp.fromMillis(slot.start),
      status: 'pending', bookingVersion: 1, createdAt: FieldValue.serverTimestamp(),
    });
    return { appointmentId: ref.id, status: 'pending' };
  });
});

export const bookingDecide = endpoint(({data, auth}) => db.runTransaction(async (tx) => {
  const shop = shopRef(data?.shopId);
  const record = await owner(tx, shop, auth);
  const { decision } = data;
  if (!['approved', 'declined', 'cancelled'].includes(decision)) fail('invalid-argument', 'Ação inválida.');
  const ref = shop.collection('appointments').doc(id(data.appointmentId));
  const request = (await tx.get(ref)).data();
  if (!request) fail('not-found', 'Pedido não encontrado.');
  if (request.status === decision) return { status: decision };
  const patch = { status: decision, updatedAt: FieldValue.serverTimestamp() };
  if (decision === 'cancelled' && request.status === 'approved') {
    const state = await schedule(tx, shop, day(request.requestedDate));
    tx.set(state.lock, { bookings: state.bookings.filter(({appointmentId}) => appointmentId !== ref.id) });
  } else if (request.status !== 'pending' || decision === 'cancelled') {
    fail('failed-precondition', 'Este pedido já foi tratado.');
  } else if (decision === 'approved') {
    if (record.status !== 'published' || request.bookingVersion !== 1) {
      fail('failed-precondition', 'Aprovação disponível apenas para pedidos novos de uma agenda publicada.');
    }
    const { site } = await publicShop(tx, record.slug);
    const state = await schedule(tx, shop, day(request.requestedDate));
    const slot = slotsFor(state, {
      date: request.requestedDate, serviceId: request.serviceSnapshot.id, barberId: request.barberSnapshot.id,
    }, site).find(({time}) => time === request.requestedTime);
    if (!slot) fail('failed-precondition', 'O horário passou ou ficou indisponível. Recuse o pedido e oriente o cliente a escolher outro.');
    const service = state.agenda.services.find(({id}) => id === request.serviceSnapshot.id);
    if (service.duration !== request.serviceSnapshot.duration) {
      fail('failed-precondition', 'A duração do serviço mudou. Solicite um novo pedido.');
    }
    const barber = state.agenda.barbers.find(({id}) => id === slot.barberId);
    patch.barberSnapshot = { id: barber.id, name: barber.name };
    tx.set(state.lock, { bookings: [...state.bookings, { ...slot, appointmentId: ref.id }] });
  }
  tx.update(ref, patch);
  return { status: decision };
}));
