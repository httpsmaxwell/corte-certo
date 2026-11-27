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
const documentRoot = 'projects/' + project + '/databases/(default)/documents';
const firestoreUrl = 'http://' + firestore + '/v1/' + documentRoot;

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
  const shopId = randomUUID();
  const shop = 'barbershops/' + shopId;
  const site = 'publicSites/' + slug;
  const draft = {status:'draft'};
  async function commit(writes) {
    const result = await post(firestoreUrl + ':commit', {writes}, user.idToken);
    assert.equal(result.writeResults?.length, writes.length, JSON.stringify(result.error));
  }
  function write(path, data, times, update = false) {
    return {
      update: {name: documentRoot + '/' + path, fields: fields(data)},
      updateTransforms: times.map((fieldPath) => ({fieldPath,setToServerValue:'REQUEST_TIME'})),
      ...(update ? { updateMask: {fieldPaths:['status']}, currentDocument:{exists:true} } : {}),
    };
  }
  await commit([
    write(shop,{slug,ownerUid:user.localId,...draft},['createdAt','updatedAt']),
    write(shop+'/members/'+user.localId,{role:'owner',active:true},['createdAt']),
    write(site,{shopId,slug,name:'Barbearia fictícia',...draft,
      services:[{id:'cut',name:'Corte'}],barbers:[{id:'any',name:'Sem preferência'}]},['updatedAt']),
  ]);
  assert.equal((await fetch(firestoreUrl+'/'+site)).status,403);
  const published = {status:'published'};
  await commit([write(shop,published,['updatedAt'],true),write(site,published,['updatedAt'],true)]);
  const publicResponse = await fetch(firestoreUrl+'/'+site);
  assert.equal(publicResponse.status,200);
  assert.equal((await publicResponse.json()).fields.status.stringValue,'published');
  const saved = await call('SaveAgenda',{shopId,agenda},user);
  assert.equal(saved.result?.agenda.services[0].duration,30,JSON.stringify(saved.error));
  return {slug, shopId};
}

function fields(data) {
  return Object.fromEntries(Object.entries(data).map(([key,value]) => [key,field(value)]));
}

function field(value) {
  if (typeof value === 'string') return {stringValue:value};
  if (typeof value === 'boolean') return {booleanValue:value};
  if (Array.isArray(value)) return {arrayValue:{values:value.map(field)}};
  return {mapValue:{fields:fields(value)}};
}

const [a,b] = await Promise.all([seed('shop-a',ownerA),seed('shop-b',ownerB)]);
console.log('Duas contas de dono criaram rascunhos privados e publicaram vitrines pelas regras do Firestore.');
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
const requestsUrl = (shop) => firestoreUrl + '/barbershops/' + shop.shopId + '/appointments';
const url = requestsUrl(a) + '/' + winner;
const headers = (user) => ({Authorization:'Bearer ' + user.idToken});
const read = await fetch(url,{headers:headers(winnerClient)});
assert.equal(read.status,200);
assert.equal((await read.json()).fields.status.stringValue,'approved');
assert.equal((await fetch(url,{headers:headers(loserClient)})).status,403);
for (const [shop, appointmentId, shopOwner, otherOwner] of [
  [a, winner, ownerA, ownerB],
  [b, other, ownerB, ownerA],
]) {
  const collectionUrl = requestsUrl(shop);
  for (const path of [collectionUrl, collectionUrl + '/' + appointmentId]) {
    assert.equal((await fetch(path,{headers:headers(shopOwner)})).status,200);
    assert.equal((await fetch(path,{headers:headers(otherOwner)})).status,403);
  }
}
console.log('Os dois donos leram e listaram os próprios pedidos; acesso cruzado retornou 403.');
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

const guest = async (time) => {
  const response = await call('Request',{slug:a.slug,...criteria,time,
    customerName:'Visitante fictício',customerPhone:'92900000000',requestId:randomUUID()});
  assert.equal(response.result?.status,'pending',JSON.stringify(response.error));
  return response.result.appointmentId;
};
const guestRequests=await Promise.all([guest('10:00'),guest('10:00')]);
const guestData=(await appointments.doc(guestRequests[0]).get()).data();
assert.equal(guestData.clientUid,undefined);
assert.equal(guestData.barberSnapshot,undefined);
const guestDecisions=await Promise.all(guestRequests.map(id=>decide(a,id,ownerA)));
assert.equal(guestDecisions.filter(outcome=>outcome.result?.status==='approved').length,1);
const guestWinner=guestRequests[guestDecisions.findIndex(outcome=>outcome.result?.status==='approved')];
const guestLoser=guestRequests.find(id=>id!==guestWinner);
assert.equal((await call('Decide',{shopId:a.shopId,appointmentId:guestLoser,decision:'suggest',date,time:'11:00'},ownerA)).result?.status,'pending');
assert.deepEqual((await appointments.doc(guestLoser).get()).data().suggestedSlot,{date,time:'11:00'});
assert.equal((await call('Decide',{shopId:a.shopId,appointmentId:guestWinner,decision:'reschedule',date,time:'11:00'},ownerA)).result?.status,'approved');
assert.equal((await appointments.doc(guestWinner).get()).data().requestedTime,'11:00');
assert.ok((await available(a)).some(({time})=>time==='10:00'));
assert.ok(!(await available(a)).some(({time})=>time==='11:00'));
assert.equal((await call('Decide',{shopId:a.shopId,appointmentId:guestLoser,decision:'approved',useSuggestion:true},ownerA)).error?.status,'FAILED_PRECONDITION');
assert.equal((await call('Decide',{shopId:a.shopId,appointmentId:guestLoser,decision:'suggest',date,time:'11:30'},ownerA)).result?.status,'pending');
assert.equal((await call('Decide',{shopId:a.shopId,appointmentId:guestLoser,decision:'approved',useSuggestion:true},ownerA)).result?.status,'approved');
assert.equal((await appointments.doc(guestLoser).get()).data().requestedTime,'11:30');
const blockedAgenda={...agenda,stepMinutes:30,barbers:[{...agenda.barbers[0],exceptions:{[date]:[['09:00','10:00'],['11:00','12:00']]}}]};
const catalog=[{id:'cut',name:'Corte',price:40,active:true}];
const saved=await call('SaveAgenda',{shopId:a.shopId,agenda:blockedAgenda,services:catalog},ownerA);
assert.ok(saved.result,JSON.stringify(saved.error));
const dayView=await call('GetAgenda',{shopId:a.shopId,date},ownerA);
assert.equal(dayView.result?.slots.find(({time})=>time==='10:00')?.status,'blocked');
assert.equal(dayView.result?.slots.find(({time})=>time==='11:00')?.status,'occupied');
assert.ok((await available(a)).some(({time})=>time==='09:00'));
assert.ok(!(await available(a)).some(({time})=>time==='10:00'));
await call('SaveAgenda',{shopId:a.shopId,agenda:blockedAgenda,services:[{...catalog[0],active:false}]},ownerA);
assert.deepEqual(await available(a),[]);
assert.ok((await appointments.doc(guestWinner).get()).exists);
console.log('Visitantes sem login, agenda única, sugestão, reagendamento, bloqueios e serviço inativo passaram.');

const teamSite=db.collection('publicSites').doc(b.slug);
await teamSite.update({config:{recursos:{escolherBarbeiro:true}},barbers:[{id:'rafael',name:'Rafael'}]});
const teamAgenda={...agenda,barbers:[{...agenda.barbers[0],id:'rafael',name:'Rafael'}]};
assert.ok((await call('SaveAgenda',{shopId:b.shopId,agenda:teamAgenda},ownerB)).result);
const teamRequest=await call('Request',{slug:b.slug,...criteria,barberId:'rafael',time:'10:00',
  customerName:'Visitante fictício',customerPhone:'92900000000',requestId:randomUUID()});
assert.equal(teamRequest.result?.status,'pending');
assert.equal((await decide(b,teamRequest.result.appointmentId,ownerB)).result?.status,'approved');
const legacyRef=db.collection('barbershops').doc(b.shopId).collection('appointments').doc(teamRequest.result.appointmentId);
assert.equal((await legacyRef.get()).data().barberSnapshot.id,'rafael');
await teamSite.update({'config.recursos.escolherBarbeiro':false});
assert.ok(!(await available(b)).some(({time})=>time==='10:00'));
assert.equal((await legacyRef.get()).data().barberSnapshot.id,'rafael');
console.log('Escolha opcional reativada e reserva de equipe preservada na agenda única.');

const c=await seed('shop-capacity',ownerA);
const longAgenda={...agenda,capacity:2,services:[{id:'cut',name:'Corte longo',duration:45}]};
const longCatalog=[{id:'cut',name:'Corte longo',price:55,active:true}];
const onboarding={ownerPhone:'5592999990001',whatsappAgendamento:'5592999990002',theme:'clean'};
const setup=await call('SaveAgenda',{shopId:c.shopId,agenda:longAgenda,services:longCatalog,onboarding},ownerA);
assert.equal(setup.result?.agenda.capacity,2,JSON.stringify(setup.error));
const publicProfile=(await db.collection('publicSites').doc(c.slug).get()).data();
assert.equal(publicProfile.whatsappAgendamento,onboarding.whatsappAgendamento);
assert.equal(publicProfile.phone,onboarding.whatsappAgendamento);
assert.equal(publicProfile.ownerPhone,undefined);
assert.equal((await db.collection('barbershops').doc(c.shopId).collection('bookingSettings').doc('contato').get()).data().ownerPhone,onboarding.ownerPhone);
const overlapRequests=await Promise.all(['10:00','10:15','10:30'].map(async (time)=>{
  const result=await call('Request',{slug:c.slug,...criteria,time,customerName:'Visitante fictício',customerPhone:'92900000000',requestId:randomUUID()});
  assert.equal(result.result?.status,'pending',JSON.stringify(result.error));
  return result.result.appointmentId;
}));
const overlapsResult=await Promise.all(overlapRequests.map(id=>decide(c,id,ownerA)));
assert.equal(overlapsResult.filter(result=>result.result?.status==='approved').length,2);
assert.equal(overlapsResult.filter(result=>result.error?.status==='FAILED_PRECONDITION').length,1);
assert.ok(!(await available(c)).some(slot=>slot.time==='10:30'));
const lastEnd=Math.max(...(await db.collection('barbershops').doc(c.shopId).collection('bookingDays').doc(date).get()).data().bookings.map(slot=>slot.end));
const adjacent=new Intl.DateTimeFormat('sv-SE',{hour:'2-digit',minute:'2-digit',timeZone:'America/Manaus'}).format(new Date(lastEnd));
assert.ok((await available(c)).some(slot=>slot.time===adjacent));
console.log('Capacidade 2 respeitou sobreposição de 45 minutos, sem bloquear vagas adjacentes; número privado ficou separado.');

const bundleShop=await seed('shop-bundle',ownerA);
const bundleCatalog=[{id:'cut',name:'Corte',price:45},{id:'beard',name:'Barba',price:30}];
const bundleServices=[{id:'cut',name:'Corte',duration:30},{id:'beard',name:'Barba',duration:45}];
const bundleAgenda={...agenda,capacity:2,services:bundleServices,barbers:[{...agenda.barbers[0],serviceIds:['cut','beard'],
  weekly:{[tomorrow.getUTCDay()]:[['09:00','11:00'],['13:00','17:00']]}}]};
assert.ok((await call('SaveAgenda',{shopId:bundleShop.shopId,agenda:bundleAgenda,services:bundleCatalog},ownerA)).result);
const publicConfig=await call('Profile',{slug:bundleShop.slug});
assert.deepEqual(publicConfig.result.services.map(s=>s.duration),[30,45]);
assert.deepEqual(publicConfig.result.nextSlot,{date,time:'09:00',serviceId:'cut'});
const bundleInput={slug:bundleShop.slug,date,serviceIds:['cut','beard']};
const bundleAvailability=async()=> (await call('Availability',bundleInput)).result;
const beforeBundle=await bundleAvailability();
assert.equal(beforeBundle.duration,75);
assert.equal(beforeBundle.price,75);
assert.ok(beforeBundle.slots.some(slot=>slot.time==='09:45'));
assert.ok(!beforeBundle.slots.some(slot=>slot.time==='10:00'||slot.time==='16:00'));
const guestBundle=(time)=>call('Request',{...bundleInput,time,customerName:'Visitante fictício',customerPhone:'92900000000',requestId:randomUUID(),quote:{duration:75,price:75}});
const held=await Promise.all([guestBundle('09:00'),guestBundle('09:15'),guestBundle('09:30')]);
const active=held.filter(item=>item.result?.status==='pending').map(item=>item.result);
assert.equal(active.length,2);
assert.equal(held.filter(item=>item.error?.status==='FAILED_PRECONDITION').length,1);
assert.ok(active.every(item=>item.holdUntil>Date.now()));
assert.ok(!(await bundleAvailability()).slots.some(slot=>slot.time==='09:30'));
const busyProfile=(await call('Profile',{slug:bundleShop.slug})).result;
const availableCuts=(await call('Availability',{slug:bundleShop.slug,date,serviceIds:['cut']})).result.slots;
assert.deepEqual(busyProfile.nextSlot,{date,time:availableCuts[0].time,serviceId:'cut'});
assert.ok(!/customerName|customerPhone|appointmentId|holdUntil/.test(JSON.stringify(busyProfile)));
assert.equal((await decide(bundleShop,active[0].appointmentId,ownerA)).result?.status,'approved');
assert.equal((await decide(bundleShop,active[1].appointmentId,ownerA,'declined')).result?.status,'declined');
assert.ok((await bundleAvailability()).slots.some(slot=>slot.time==='09:30'));
const bundleDocs=db.collection('barbershops').doc(bundleShop.shopId);
const confirmed=(await bundleDocs.collection('appointments').doc(active[0].appointmentId).get()).data();
assert.deepEqual(confirmed.servicesSnapshot.map(s=>s.id),['cut','beard']);
assert.equal(confirmed.holdUntil,undefined);
const nextHold=(await guestBundle('09:30')).result;
assert.ok(nextHold.holdUntil>Date.now());
const ledger=bundleDocs.collection('bookingDays').doc(date);
const ledgerData=(await ledger.get()).data();
await ledger.update({bookings:ledgerData.bookings.map(b=>b.appointmentId===nextHold.appointmentId?{...b,holdUntil:Date.now()-1000}:b)});
assert.ok((await bundleAvailability()).slots.some(slot=>slot.time==='09:30'));
console.log('Múltiplos serviços, pausa, fechamento, preço, lotação concorrente, aprovação, recusa e expiração da vaga passaram.');
