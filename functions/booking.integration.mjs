import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { getFirestore } from 'firebase-admin/firestore';
import { todayInManaus } from './agenda.mjs';

const project = 'demo-cortecerto';
const firestore = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.match(firestore ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(authHost ?? '', /^127\.0\.0\.1:\d+$/);
const { default: booking } = await import('../netlify/functions/booking.mjs');
const db = getFirestore();
const nonce = Date.now();

async function post(url, data, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(data) });
  return response.json();
}

async function account(name) {
  const result = await post('http://' + authHost + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo', {
    email: name + nonce + '@example.test', password: 'test-only-password', returnSecureToken: true,
  });
  assert.ok(result.idToken, JSON.stringify(result.error));
  return result;
}

const [ownerA, ownerB, clientA, clientB] = await Promise.all(['owner-a', 'owner-b', 'client-a', 'client-b'].map(account));
const tomorrow = new Date(Date.parse(todayInManaus() + 'T00:00:00Z') + 86400000);
const date = tomorrow.toISOString().slice(0, 10);
const agenda = {
  services: [{id:'cut',name:'Corte',duration:30}],
  barbers: [{id:'solo',name:'Atendimento',serviceIds:['cut'],weekly:{[tomorrow.getUTCDay()]:[['09:00','12:00']]}}],
};

async function call(name, data, user) {
  const request = new Request('http://127.0.0.1/.netlify/functions/booking', {
    method:'POST', headers: user ? {authorization:'Bearer ' + user.idToken} : {},
    body:JSON.stringify({operation:'booking' + name,data}),
  });
  return (await booking(request)).json();
}

async function seed(suffix, user) {
  const slug = suffix + '-' + nonce;
  const shop = db.collection('barbershops').doc(slug);
  const site = db.collection('publicSites').doc(slug);
  const batch = db.batch();
  batch.set(shop, {slug, ownerUid:user.localId, status:'published'});
  batch.set(shop.collection('members').doc(user.localId), {role:'owner',active:true});
  batch.set(site, {shopId:shop.id,slug,status:'published',services:agenda.services,barbers:[{id:'any',name:'Sem preferência'}]});
  await batch.commit();
  const saved = await call('SaveAgenda',{shopId:shop.id,agenda},user);
  assert.equal(saved.result?.agenda.services[0].duration,30,JSON.stringify(saved.error));
  return {slug, shopId:shop.id};
}

const [a,b] = await Promise.all([seed('shop-a',ownerA),seed('shop-b',ownerB)]);
const criteria = {date,serviceId:'cut',barberId:'any'};
const available = async (shop) => (await call('Availability',{slug:shop.slug,...criteria})).result?.slots;
const request = async (shop,user,requestId = randomUUID()) => {
  const response = await call('Request',{slug:shop.slug,...criteria,time:'09:00',customerName:'Cliente fictício',customerPhone:'92000000000',requestId},user);
  assert.equal(response.result?.status,'pending',JSON.stringify(response.error));
  return response.result.appointmentId;
};
const decide = (shop,appointmentId,user,decision='approved') => call('Decide',{shopId:shop.shopId,appointmentId,decision},user);
assert.ok((await available(a)).some(({time}) => time === '09:00'));
const retryId = randomUUID();
const [first,retry,second,other] = await Promise.all([request(a,clientA,retryId),request(a,clientA,retryId),request(a,clientB),request(b,clientB)]);
assert.equal(retry,first);
assert.equal((await db.collection('barbershops').doc(a.shopId).collection('appointments').get()).size,2);
assert.equal((await decide(a,first,ownerB)).error?.status,'PERMISSION_DENIED');
const outcomes = await Promise.all([decide(a,first,ownerA),decide(a,second,ownerA)]);
assert.equal(outcomes.filter(({result}) => result?.status === 'approved').length,1);
assert.equal(outcomes.filter(({error}) => error?.status === 'FAILED_PRECONDITION').length,1);
assert.ok(!(await available(a)).some(({time}) => time === '09:00'));
assert.equal((await decide(b,other,ownerB)).result?.status,'approved');
const winner = outcomes[0].result ? first : second;
const loser = winner === first ? second : first;
const winnerClient = winner === first ? clientA : clientB;
const loserClient = winner === first ? clientB : clientA;
const url = 'http://' + firestore + '/v1/projects/' + project + '/databases/(default)/documents/barbershops/' + a.shopId + '/appointments/' + winner;
const headers = (user) => ({Authorization:'Bearer ' + user.idToken});
const read = await fetch(url,{headers:headers(winnerClient)});
assert.equal(read.status,200);
assert.equal((await read.json()).fields.status.stringValue,'approved');
assert.equal((await fetch(url,{headers:headers(loserClient)})).status,403);
assert.equal((await decide(a,loser,ownerA,'declined')).result?.status,'declined');
assert.equal((await decide(a,winner,ownerA,'cancelled')).result?.status,'cancelled');
assert.ok((await available(a)).some(({time}) => time === '09:00'));
const oldPending = await request(a,clientA);
const appointments = db.collection('barbershops').doc(a.shopId).collection('appointments');
const historyBatch = db.batch();
for (let index = 0; index < 105; index += 1) {
  historyBatch.set(appointments.doc('history-' + index), {
    status:'declined', createdAt:new Date(Date.now() + 1000 + index),
  });
}
await historyBatch.commit();
const queue = await appointments.where('status','==','pending').get();
assert.ok(queue.docs.some((doc) => doc.id === oldPending));
const history = appointments.where('status','in',['approved','declined','cancelled','contacted']).orderBy('createdAt','desc');
const firstPage = await history.limit(20).get();
const secondPage = await history.startAfter(firstPage.docs.at(-1)).limit(20).get();
assert.equal(firstPage.size,20);
assert.equal(secondPage.size,20);
assert.ok(secondPage.docs.every((doc) => !firstPage.docs.some((firstDoc) => firstDoc.id === doc.id)));
console.log('Pedido antigo permaneceu na fila e as duas páginas do histórico não repetiram registros.');
console.log('Duas barbearias, aprovação concorrente, isolamento, recusa e liberação por cancelamento passaram.');
