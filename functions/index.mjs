import { cert, initializeApp } from 'firebase-admin/app';
import { createHash, randomUUID } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { normalizeAgenda, listSlots, todayInManaus, overlaps, hasCapacity } from './agenda.mjs';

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
const singleRef = (shop) => shop.collection('bookingSettings').doc('agenda-unica');
const teamEnabled = (site) => site.config?.recursos?.escolherBarbeiro === true;

async function settings(tx, shop, site) {
  const team = teamEnabled(site);
  const preferred = (await tx.get(team ? agendaRef(shop) : singleRef(shop))).data();
  const previous = preferred || (!team && (await tx.get(agendaRef(shop))).data());
  const agenda = previous ? JSON.parse(previous.json) : null;
  if (team || !agenda) return agenda;
  const first = agenda.barbers.find(({id}) => id === 'solo') ?? agenda.barbers[0];
  return { ...agenda, barbers: first ? [{ ...first, id:'solo', name:'Agenda da barbearia',
    serviceIds:agenda.services.map(({id}) => id) }] : [] };
}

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

async function schedule(tx, shop, date, agenda) {
  const lock = shop.collection('bookingDays').doc(date);
  const bookings = (await tx.get(lock)).data()?.bookings ?? [];
  return { agenda, lock, bookings };
}

function slotsFor(state, input, site) {
  if (!state.agenda) return [];
  if (!site.services?.some(({id,active}) => id === input.serviceId && active !== false)) return [];
  const enabled = teamEnabled(site);
  const team = new Set((site.barbers ?? []).map(({id}) => id).filter((id) => id !== 'any'));
  try {
    const bookings = state.bookings.map((entry) => enabled ? entry : { ...entry, barberId:'solo' });
    const slots = listSlots(state.agenda, { ...input, barberId: enabled ? input.barberId : 'solo', bookings: enabled ? bookings : [] });
    if (!enabled) return slots.filter(({start,end})=>hasCapacity(start,end,bookings,state.agenda.capacity));
    const singleBookings = bookings.filter(({barberId}) => barberId === 'solo' && team.size);
    return slots.filter((slot) => (team.size ? team.has(slot.barberId) : slot.barberId === 'solo')
      && !singleBookings.some(({start,end}) => overlaps(slot.start,slot.end,start,end)));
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
  const agenda = await settings(tx, shop, site);
  const dates = data.dates ?? [input.date];
  if (!Array.isArray(dates) || dates.length < 1 || dates.length > 7) fail('invalid-argument','Escolha até sete dias.');
  const results = {};
  const dayStates = {};
  for (const date of new Set(dates.map(day))) {
    const state = await schedule(tx, shop, date, agenda);
    const times = [...new Set(slotsFor(state, { ...input,date }, site).map(({time}) => time))].sort();
    results[date] = times.map((time) => ({time}));
    const weekday=new Date(date+'T12:00:00Z').getUTCDay();
    const open=agenda?.barbers.some((entry)=>(entry.exceptions[date] ?? entry.weekly[weekday] ?? []).length);
    dayStates[date]=times.length?'free':open?'unavailable':'closed';
  }
  const service = agenda?.services.find(({id}) => id === input.serviceId);
  return { slots:results[input.date] ?? [], days:results, dayStates, duration:service?.duration ?? null };
}, { readOnly: true }));

export const bookingGetAgenda = endpoint(({data, auth}) => db.runTransaction(async (tx) => {
  const shop = shopRef(data?.shopId);
  const record = await owner(tx, shop, auth);
  const site = (await tx.get(db.collection('publicSites').doc(record.slug))).data();
  if (site?.shopId !== shop.id) fail('failed-precondition','Confira o cadastro da barbearia.');
  const agenda = await settings(tx, shop, site);
  const date = day(data.date ?? todayInManaus());
  const state = await schedule(tx, shop, date, agenda);
  const weekday = new Date(date+'T12:00:00Z').getUTCDay();
  const step = agenda?.stepMinutes ?? 15;
  const grid = new Map();
  const minute = (v) => Number(v.slice(0,2))*60+Number(v.slice(3));
  const label = (m) => String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  const mark = (periods,state) => periods.forEach(([from,to]) => {
    for(let m=minute(from);m+step<=minute(to);m+=step) grid.set(label(m),state);
  });
  for (const entry of agenda?.barbers ?? []) mark(entry.weekly[weekday] ?? [],'blocked');
  for (const entry of agenda?.barbers ?? []) mark(entry.exceptions[date] ?? entry.weekly[weekday] ?? [],'free');
  const midnight = Date.parse(date+'T04:00:00Z');
  for (const entry of state.bookings) if(!grid.has(entry.time))grid.set(entry.time,'blocked');
  for(const [time,status] of grid) {
    const start=midnight+minute(time)*60000;
    const end=start+step*60000;
    if(state.bookings.some(entry=>overlaps(start,end,entry.start,entry.end))) {
      grid.set(time,!teamEnabled(site)&&status==='free'&&hasCapacity(start,end,state.bookings,agenda?.capacity)?'partial':'occupied');
    }
  }
  return { agenda, date, slots:[...grid].sort(([a],[b])=>a.localeCompare(b)).map(([time,status])=>({time,status})) };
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
  const enabled = teamEnabled(site);
  let catalog = site.services ?? [];
  if (data.services !== undefined) {
    if (!Array.isArray(data.services) || data.services.length > 8) fail('invalid-argument','Cadastre até oito serviços.');
    catalog = data.services.map((service) => {
      if (typeof service?.price !== 'number' || !Number.isFinite(service.price) || service.price < 0 || service.price > 9999) fail('invalid-argument','Confira o preço.');
      return {id:id(service.id),name:string(service.name,60),price:service.price,
        description:typeof service.description==='string' ? service.description.slice(0,100) : '',active:service.active!==false};
    });
  }
  const serviceIds = new Set(catalog.map(({id}) => id));
  const barberIds = new Set((site.barbers ?? []).map(({id}) => id).filter((id) => id !== 'any'));
  if (agenda.services.some(({id}) => !serviceIds.has(id)) ||
      agenda.barbers.some(({id}) => enabled && barberIds.size ? !barberIds.has(id) : id !== 'solo')) {
    fail('invalid-argument', 'Use os serviços e profissionais cadastrados no site.');
  }
  const json = JSON.stringify(agenda);
  if (Buffer.byteLength(json) > 200_000) fail('invalid-argument', 'A configuração ficou muito extensa.');
  let setup;
  if(data.onboarding !== undefined) {
    const {ownerPhone,whatsappAgendamento,theme}=data.onboarding;
    if(!/^55\d{10,11}$/.test(ownerPhone ?? '')||!/^55\d{10,11}$/.test(whatsappAgendamento ?? '')||
       !['classico','clean','urbano'].includes(theme)) fail('invalid-argument','Confira os contatos e o estilo.');
    setup={ownerPhone,whatsappAgendamento,theme};
  }
  tx.set(enabled ? agendaRef(shop) : singleRef(shop), { json });
  if(setup) tx.set(shop.collection('bookingSettings').doc('contato'),{ownerPhone:setup.ownerPhone});
  if (data.services !== undefined) {
    const services = catalog.map((service)=>({...service,duration:agenda.services.find(({id})=>id===service.id)?.duration ?? 30}));
    tx.update(db.collection('publicSites').doc(record.slug),{services,serviceIds:[...serviceIds],updatedAt:FieldValue.serverTimestamp(),
      ...(setup ? {phone:setup.whatsappAgendamento,whatsappAgendamento:setup.whatsappAgendamento,theme:setup.theme} : {})});
  }
  return { agenda };
}));

export const bookingRequest = endpoint(({data, auth}) => {
  const input = selection(data ?? {});
  const time = string(data.time, 5, /^\d{2}:\d{2}$/);
  const customerName = string(data.customerName, 80);
  const customerPhone = string(data.customerPhone, 24);
  if (!auth && !/^\d{10,13}$/.test(customerPhone.replace(/\D/g,''))) fail('invalid-argument','Informe um WhatsApp válido.');
  if (!auth && !/^[a-f0-9-]{36}$/i.test(data.requestId ?? '')) fail('invalid-argument','Recarregue a página e tente novamente.');
  const requestId = data.requestId === undefined ? randomUUID() : id(data.requestId);
  return db.runTransaction(async (tx) => {
    const { shop, site } = await publicShop(tx, data.slug);
    const key = createHash('sha256').update(JSON.stringify([auth?.uid ?? null, requestId])).digest('hex');
    const ref = shop.collection('appointments').doc(key);
    const previous = await tx.get(ref);
    if (previous.exists) return { appointmentId: ref.id, status: previous.data().status };
    const state = await schedule(tx, shop, input.date, await settings(tx,shop,site));
    const slot = slotsFor(state, input, site).find((candidate) => candidate.time === time);
    if (!slot) fail('failed-precondition', 'Horário indisponível. Escolha outro.');
    const service = state.agenda.services.find(({id}) => id === input.serviceId);
    const barber = state.agenda.barbers.find(({id}) => id === input.barberId);
    tx.create(ref, {
      shopId: shop.id, slug: site.slug, ...(auth ? {clientUid:auth.uid} : {}), customerName, customerPhone,
      serviceSnapshot: { ...service, price:site.services.find(({id})=>id===service.id)?.price ?? 0 },
      ...(teamEnabled(site) ? {barberSnapshot:barber ? {id:barber.id,name:barber.name} : {id:'any',name:'Sem preferência'}} : {}),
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
  if (!['approved', 'declined', 'cancelled','reschedule','suggest'].includes(decision)) fail('invalid-argument', 'Ação inválida.');
  const ref = shop.collection('appointments').doc(id(data.appointmentId));
  const request = (await tx.get(ref)).data();
  if (!request) fail('not-found', 'Pedido não encontrado.');
  if (request.status === decision) return { status: decision };
  const patch = { status: decision, updatedAt: FieldValue.serverTimestamp() };
  const publicRef=db.collection('publicSites').doc(record.slug);
  if (decision === 'cancelled' && request.status === 'approved') {
    const state = await schedule(tx, shop, day(request.requestedDate));
    const site=(await tx.get(publicRef)).data();
    tx.set(state.lock, { bookings: state.bookings.filter(({appointmentId}) => appointmentId !== ref.id) });
    if(site?.shopId===shop.id) tx.update(publicRef,{updatedAt:FieldValue.serverTimestamp()});
  } else if (decision === 'suggest' || decision === 'reschedule') {
    const reschedule = decision === 'reschedule';
    if (request.status !== (reschedule ? 'approved' : 'pending')) fail('failed-precondition','Este pedido mudou.');
    const date = day(data.date);
    const time = string(data.time,5,/^\d{2}:\d{2}$/);
    const {site} = await publicShop(tx,record.slug);
    const agenda = await settings(tx,shop,site);
    const state = await schedule(tx,shop,date,agenda);
    const sameDay = date === request.requestedDate;
    const old = reschedule && !sameDay ? await schedule(tx,shop,day(request.requestedDate)) : null;
    state.bookings = state.bookings.filter(({appointmentId})=>appointmentId!==ref.id);
    const slot = slotsFor(state,{date,serviceId:request.serviceSnapshot.id,barberId:request.barberSnapshot?.id},site).find((entry)=>entry.time===time);
    if (!slot) fail('failed-precondition','O horário escolhido está indisponível.');
    patch.status = request.status;
    if (reschedule) {
      Object.assign(patch,{requestedDate:date,requestedTime:time,requestedAt:Timestamp.fromMillis(slot.start),suggestedSlot:FieldValue.delete()});
      const currentService=agenda.services.find(({id})=>id===request.serviceSnapshot.id);
      patch.serviceSnapshot={...request.serviceSnapshot,duration:currentService.duration};
      tx.set(state.lock,{bookings:[...state.bookings,{...slot,appointmentId:ref.id}]});
      if(old) tx.set(old.lock,{bookings:old.bookings.filter(({appointmentId})=>appointmentId!==ref.id)});
      tx.update(publicRef,{updatedAt:FieldValue.serverTimestamp()});
    } else {
      patch.suggestedSlot = {date,time};
    }
  } else if (request.status !== 'pending' || decision === 'cancelled') {
    fail('failed-precondition', 'Este pedido já foi tratado.');
  } else if (decision === 'approved') {
    if (record.status !== 'published' || request.bookingVersion !== 1) {
      fail('failed-precondition', 'Aprovação disponível apenas para pedidos novos de uma agenda publicada.');
    }
    const { site } = await publicShop(tx, record.slug);
    const chosen = data.useSuggestion === true ? request.suggestedSlot : { date:request.requestedDate,time:request.requestedTime };
    if (!chosen) fail('failed-precondition','Este pedido ainda não tem horário sugerido.');
    const date = day(chosen.date);
    const state = await schedule(tx, shop, date, await settings(tx,shop,site));
    const slot = slotsFor(state, {
      date, serviceId: request.serviceSnapshot.id, barberId: request.barberSnapshot?.id,
    }, site).find(({time}) => time === chosen.time);
    if (!slot) fail('failed-precondition', 'O horário passou ou ficou indisponível. Recuse o pedido e oriente o cliente a escolher outro.');
    const service = state.agenda.services.find(({id}) => id === request.serviceSnapshot.id);
    if (service.duration !== request.serviceSnapshot.duration) {
      fail('failed-precondition', 'A duração do serviço mudou. Solicite um novo pedido.');
    }
    const barber = state.agenda.barbers.find(({id}) => id === slot.barberId);
    if (teamEnabled(site)) patch.barberSnapshot = { id: barber.id, name: barber.name };
    if(data.useSuggestion === true) Object.assign(patch,{requestedDate:date,requestedTime:slot.time,requestedAt:Timestamp.fromMillis(slot.start)});
    if(request.suggestedSlot) patch.suggestedSlot=FieldValue.delete();
    tx.set(state.lock, { bookings: [...state.bookings, { ...slot, appointmentId: ref.id }] });
    tx.update(publicRef,{updatedAt:FieldValue.serverTimestamp()});
  }
  tx.update(ref, patch);
  return { status: patch.status };
}));
