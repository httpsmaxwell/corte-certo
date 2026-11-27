import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { doc, getDoc, onSnapshot, serverTimestamp, writeBatch } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { auth, db } from './firebase.js';
import { availability, requestBooking } from './booking-api.js';

const params = new URLSearchParams(location.search);
const demo = params.get('demo') === '1';
const slug = params.get('slug');
const preview = params.get('preview') === '1';
const sample = {
  shopId: null,
  slug: 'estudio-norte',
  status: 'published',
  name: 'Norte Barber',
  location: 'BARBEARIA · MANAUS',
  description: 'Um bom corte muda o dia. Apareça para tomar um café e sair de visual novo.',
  address: 'Manaus, AM',
  hours: 'Segunda a sábado · 09h às 19h',
  tagline: 'Seu estilo. Sem complicação.',
  barbers: ['Rafael', 'Lucas', 'Gabriel'].map((name, index) => ({ id: `barber-${index}`, name })),
  services: [
    { id: 'classic', name: 'Corte clássico', description: 'Corte personalizado com acabamento na régua.', price: 45 },
    { id: 'beard', name: 'Barba completa', description: 'Toalha quente, cuidado e acabamento.', price: 35 },
    { id: 'combo', name: 'Corte + barba', description: 'O combo completo para renovar o visual.', price: 70 },
    { id: 'kids', name: 'Corte infantil', description: 'Cuidado e paciência para os pequenos.', price: 35 },
  ],
  serviceIds: ['classic', 'beard', 'combo', 'kids'],
  barberIds: ['barber-0', 'barber-1', 'barber-2'],
};

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const errorBox = document.querySelector('#site-load-error');
const banner = document.querySelector('#demo-banner');
const bannerTitle = document.querySelector('#banner-title');
const bannerMessage = document.querySelector('#banner-message');
const publishButton = document.querySelector('#publish-site');
const form = document.querySelector('#booking-form');
const serviceSelect = document.querySelector('#booking-service');
const barberSelect = document.querySelector('#booking-barber');
const dateInput = document.querySelector('#booking-date');
const timeOptions = document.querySelector('#time-options');
const timeInput = document.querySelector('#booking-time');
const timeError = document.querySelector('#time-error');
const successBox = document.querySelector('#booking-success');
const nameInput = document.querySelector('#customer-name');
const phoneInput = document.querySelector('#customer-phone');
let shop = null;

function showLoadError(text) {
  errorBox.textContent = text;
  errorBox.hidden = false;
  document.querySelector('main').hidden = true;
  document.querySelector('.public-header').hidden = true;
  document.querySelector('.public-footer').hidden = true;
}

function renderShop(profile) {
  shop = profile;
  const safeName = escapeHtml(profile.name);
  if (profile.accent) document.documentElement.style.setProperty('--accent', profile.accent);
  if (['classico','clean','urbano'].includes(profile.theme)) document.body.dataset.shopTheme=profile.theme;
  document.title = `${profile.name} — ${demo ? 'demonstração CorteCerto' : 'Barbearia'}`;
  document.querySelector('#public-brand').innerHTML = `${safeName}<span>BARBEARIA</span>`;
  document.querySelector('#footer-brand').innerHTML = `${safeName}<span>BARBEARIA</span>`;
  document.querySelector('#public-location').textContent = profile.location || `BARBEARIA · ${(profile.city || 'MANAUS').toLocaleUpperCase('pt-BR')}`;
  document.querySelector('#public-title').textContent = profile.tagline || `${profile.name}. Do seu jeito.`;
  document.querySelector('#public-description').textContent = profile.description || 'Atendimento próximo e cuidado em cada detalhe.';
  document.querySelector('#about-copy').textContent = profile.description || 'Atendimento próximo e cuidado em cada detalhe.';
  document.querySelector('#public-address').textContent = profile.address || [profile.neighborhood, profile.city].filter(Boolean).join(', ') || 'Manaus, AM';
  document.querySelector('#hours-copy').textContent = profile.hours || 'Segunda a sábado · 09h às 19h';
  const accountLink = document.querySelector('#client-login-link');
  accountLink.textContent = auth.currentUser && !demo ? 'Meus pedidos' : 'Entrar';
  accountLink.href = demo ? 'cliente-login.html?demo=1' : auth.currentUser
    ? 'cliente-area.html' : `cliente-login.html?return=shop&slug=${encodeURIComponent(profile.slug)}`;

  renderServices(profile);

  const barbers = [{ id: 'any', name: 'Sem preferência' }, ...(profile.barbers || []).filter(({id}) => id !== 'any')];
  for (const barber of barbers) {
    const option = document.createElement('option');
    option.value = barber.id;
    option.textContent = barber.name;
    barberSelect.append(option);
  }
  barberSelect.value = 'any';
  document.querySelector('#booking-legal').textContent = demo
    ? 'Demonstração: nenhum pedido será salvo.'
    : 'A barbearia precisa confirmar o horário. Você pode avisá-la pelo WhatsApp após enviar.';
  document.querySelector('main').hidden = false;
  document.querySelector('.public-header').hidden = false;
  document.querySelector('.public-footer').hidden = false;
}

function renderServices(profile) {
  const selected=serviceSelect.value;
  const list=document.querySelector('#service-list');
  list.replaceChildren();
  serviceSelect.replaceChildren(new Option('Selecione um serviço',''));
  for (const service of (profile.services || []).filter(({active}) => active !== false)) {
    const item = document.createElement('article');
    item.className = 'service-item';
    item.innerHTML = `<div><h3>${escapeHtml(service.name)}</h3><p>${escapeHtml(service.description)}</p></div><strong>${Number(service.price).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong>`;
    list.append(item);
    const option = document.createElement('option');
    option.value = service.id;
    option.textContent = service.name;
    serviceSelect.append(option);
  }

  serviceSelect.value = [...serviceSelect.options].some(option=>option.value===selected)?selected:'';
}

async function readShop() {
  if (demo) {
    let localDraft = null;
    try { localDraft = JSON.parse(localStorage.getItem('cortecerto.demo.v1') || 'null'); } catch { /* Ignora rascunho inválido. */ }
    const profile = localDraft?.shop ? { ...sample, ...localDraft.shop } : sample;
    profile.barbers = (profile.barbers || sample.barbers).map((barber, index) => typeof barber === 'string' ? ({ id: `barber-${index}`, name: barber }) : barber);
    renderShop(profile);
    bannerTitle.textContent = 'PRÉVIA DE DEMONSTRAÇÃO';
    bannerMessage.textContent = 'Esta página mostra dados de exemplo; não está publicada.';
    document.querySelector('#preview-edit-link').href = 'configurar-negocio.html?demo=1';
    banner.hidden = false;
    return;
  }
  if (!slug) {
    showLoadError('Este link não identifica uma barbearia. Use o link compartilhado pela própria barbearia.');
    return;
  }
  try {
    const siteSnapshot = await getDoc(doc(db, 'publicSites', slug));
    if (!siteSnapshot.exists()) {
      showLoadError('Não encontramos esse site. Confira o link ou fale com a barbearia.');
      return;
    }
    const profile = siteSnapshot.data();
    shop = profile;
    renderShop(profile);
    if (preview && profile.status !== 'published') {
      bannerTitle.textContent = 'ETAPA 4 DE 4 · PRÉVIA DO SEU SITE';
      bannerMessage.textContent = 'Este rascunho só fica visível para a equipe da barbearia.';
      document.querySelector('#preview-edit-link').href = `configurar-negocio.html?shopId=${encodeURIComponent(profile.shopId)}`;
      publishButton.hidden = false;
      banner.hidden = false;
      document.querySelector('#pedido').hidden = true;
      document.querySelectorAll('a[href="#pedido"]').forEach((link) => { link.hidden = true; });
    }
  } catch (error) {
    showLoadError(error.code === 'permission-denied'
      ? 'Este site está como rascunho ou as regras do Firestore ainda não foram publicadas.'
      : 'Não foi possível carregar o site da barbearia. Tente novamente.');
  }
}

async function publishShop() {
  if (!shop?.shopId || !slug || !auth.currentUser) return;
  publishButton.disabled = true;
  publishButton.textContent = 'Publicando…';
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'barbershops', shop.shopId), { status: 'published', updatedAt: serverTimestamp() });
    batch.update(doc(db, 'publicSites', slug), { status: 'published', updatedAt: serverTimestamp() });
    await batch.commit();
    location.replace(`site.html?slug=${encodeURIComponent(slug)}`);
  } catch {
    publishButton.disabled = false;
    publishButton.textContent = 'Publicar meu site →';
    bannerMessage.textContent = 'Não foi possível publicar. Confirme seu acesso e as regras do Firestore.';
  }
}



const slotMessage = document.querySelector('#slot-message');
const review = document.querySelector('#booking-review');
const submit = document.querySelector('#booking-submit');
const confirm = document.querySelector('#booking-confirm');
const fields = [serviceSelect, barberSelect, dateInput, nameInput, phoneInput];
const draftKey = 'cortecerto.pending.booking';
const schedule = document.querySelector('#booking-schedule');
const contact = document.querySelector('#booking-contact');
const barberField = document.querySelector('#booking-barber-field');
let slotQuery = 0;
let pendingReview = null;
let weekOffset = 0;
let availableDays = {};
let dayStates = {};
const daysBox = document.querySelector('#booking-days');
const previousDays = document.querySelector('#booking-dates-prev');
const nextDays = document.querySelector('#booking-dates-next');
const teamEnabled = () => shop?.config?.recursos?.escolherBarbeiro === true;
const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});

function selectedLabel(input) {
  return input.selectedOptions[0]?.textContent || '';
}

function selectedTime() {
  if (!dateInput.value) return 'A escolher';
  const date = dateInput.value.split('-').reverse().join('/');
  return timeInput.value ? `${date} às ${timeInput.value}` : date;
}

function updateBookingSteps() {
  const serviceChosen = Boolean(serviceSelect.value);
  barberField.hidden = !teamEnabled() || !serviceChosen || barberSelect.options.length <= 2;
  schedule.hidden = !serviceChosen;
  contact.hidden = !timeInput.value;
  submit.hidden = contact.hidden || Boolean(pendingReview);
  for (const id of ['#summary-barber','#review-barber']) document.querySelector(id).parentElement.hidden = !teamEnabled();
  nameInput.required = !contact.hidden;
  phoneInput.required = !contact.hidden;
  document.querySelector('#summary-service').textContent = serviceChosen ? selectedLabel(serviceSelect) : 'A escolher';
  document.querySelector('#summary-barber').textContent = selectedLabel(barberSelect) || 'Sem preferência';
  document.querySelector('#summary-time').textContent = selectedTime();
}

function closeReview() {
  pendingReview = null;
  review.hidden = true;
  updateBookingSteps();
}

async function loadTimes(previousTime, refresh = true) {
  const queryId = ++slotQuery;
  closeReview();
  timeError.hidden = true;
  timeInput.value = '';
  timeOptions.replaceChildren();
  updateBookingSteps();
  if (!shop || !serviceSelect.value) {
    daysBox.replaceChildren();
    document.querySelector('#booking-service-meta').textContent = '';
    slotMessage.textContent = 'Selecione um serviço.';
    return;
  }
  slotMessage.textContent = 'Consultando horários…';
  try {
    const service = shop.services.find(({id})=>id===serviceSelect.value);
    const dates = Array.from({length:7},(_,i)=>weekOffset+i).filter(i=>i<=90)
      .map(i=>new Date(Date.parse(today+'T00:00:00Z')+i*86400000).toISOString().slice(0,10));
    if (refresh) daysBox.replaceChildren();
    const criteria = { slug: shop.slug, serviceId: serviceSelect.value, ...(teamEnabled() ? {barberId:barberSelect.value} : {}), date: dates[0], dates };
    const data = !refresh ? null : demo ? {duration:30,days:Object.fromEntries(dates.map(date=>[date,[{time:'09:00'},{time:'10:30'},{time:'14:00'}]]))} : await availability(criteria);
    if (queryId !== slotQuery) return;
    if(data) {
      availableDays=data.days;
      dayStates=data.dayStates ?? {};
      document.querySelector('#booking-service-meta').textContent = [data.duration ? data.duration+' min' : '',money.format(service.price ?? 0)].filter(Boolean).join(' · ');
    }
    previousDays.disabled = weekOffset===0;
    nextDays.disabled = weekOffset+7>90;
    if (!dates.includes(dateInput.value) || !availableDays[dateInput.value]?.length) dateInput.value='';
    const datesUi = new Intl.DateTimeFormat('pt-BR',{weekday:'short',day:'numeric',month:'numeric',timeZone:'UTC'});
    daysBox.replaceChildren(...dates.map(date=>{
      const button=document.createElement('button');
      button.type='button';
      button.textContent=datesUi.format(new Date(date+'T12:00:00Z'));
      button.disabled=!availableDays[date]?.length;
      button.setAttribute('aria-pressed',String(date===dateInput.value));
      if(button.disabled) {
        const reason=dayStates[date]==='closed'?'Fechado':'Sem horários';
        const note=document.createElement('small');
        note.textContent=reason;
        button.append(note);
        button.setAttribute('aria-label',button.textContent);
      }
      button.addEventListener('click',()=>{
        dateInput.value=date;
        void loadTimes(undefined,false);
        daysBox.querySelector('[aria-pressed="true"]')?.focus();
      });
      return button;
    }));
    const slots = availableDays[dateInput.value] ?? [];
    slotMessage.textContent = slots.length ? 'Escolha um horário.' : dates.some(date=>availableDays[date]?.length) ? 'Escolha um dia.' : 'Nenhum horário livre nestes dias.';
    updateBookingSteps();
    for (const { time } of slots) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'time-option';
      button.textContent = time;
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => {
        closeReview();
        for (const option of timeOptions.children) {
          option.classList.toggle('selected', option === button);
          option.setAttribute('aria-pressed', String(option === button));
        }
        timeInput.value = time;
        timeError.hidden = true;
        updateBookingSteps();
      });
      timeOptions.append(button);
      if (time === previousTime) button.click();
    }
  } catch (error) {
    if (queryId !== slotQuery) return;
    slotMessage.textContent = error.message || 'Não foi possível consultar a agenda.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'time-option';
    retry.textContent = 'Tentar novamente';
    retry.addEventListener('click', () => loadTimes());
    timeOptions.append(retry);
  }
}

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
previousDays.addEventListener('click',()=>{weekOffset=Math.max(0,weekOffset-7);void loadTimes();});
nextDays.addEventListener('click',()=>{weekOffset=Math.min(84,weekOffset+7);void loadTimes();});
publishButton.addEventListener('click', publishShop);
for (const field of fields.slice(0, 3)) field.addEventListener('change', () => loadTimes());
for (const field of fields.slice(3)) field.addEventListener('input', closeReview);
document.querySelector('#booking-edit').addEventListener('click', () => {
  closeReview();
  nameInput.focus();
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!shop || confirm.disabled) return;
  if (!timeInput.value) {
    timeError.hidden = false;
    timeOptions.querySelector('.time-option')?.focus();
    return;
  }
  const customerName = nameInput.value.trim();
  const customerPhone = phoneInput.value.trim();
  if (!customerName || !customerPhone) {
    successBox.textContent = 'Preencha seu nome e telefone.';
    successBox.hidden = false;
    return;
  }
  successBox.hidden = true;
  pendingReview = {
    slug: shop.slug, serviceId: serviceSelect.value, ...(teamEnabled() ? {barberId:barberSelect.value} : {}),
    date: dateInput.value, time: timeInput.value, customerName, customerPhone,
  };
  if (!demo) {
    let previous;
    try { previous = JSON.parse(sessionStorage.getItem(draftKey)); } catch { /* Rascunho inválido. */ }
    pendingReview.requestId = previous?.requestId && Object.keys(pendingReview).every((key) => pendingReview[key] === previous[key])
      ? previous.requestId : crypto.randomUUID();
  }
  document.querySelector('#review-service').textContent = selectedLabel(serviceSelect);
  document.querySelector('#review-barber').textContent = selectedLabel(barberSelect);
  document.querySelector('#review-time').textContent = selectedTime();
  document.querySelector('#review-contact').textContent = `${customerName} · ${customerPhone}`;
  confirm.textContent = 'Confirmar pedido';
  submit.hidden = true;
  review.hidden = false;
  document.querySelector('#booking-review-title').focus();
});

confirm.addEventListener('click', async () => {
  if (!pendingReview || confirm.disabled) return;
  const payload = pendingReview;
  if (!demo) sessionStorage.setItem(draftKey, JSON.stringify(payload));
  confirm.disabled = true;
  const edit = document.querySelector('#booking-edit');
  edit.disabled = true;
  for (const field of fields) field.disabled = true;
  for (const button of timeOptions.children) button.disabled = true;
  try {
    const result = demo ? {status:'pending'} : await requestBooking(payload);
    if (!demo) sessionStorage.removeItem(draftKey);
    form.reset();
    barberSelect.value = 'any';
    await loadTimes();
    const service = shop.services.find(({id})=>id===payload.serviceId);
    const summary = service.name+' · '+payload.date.split('-').reverse().join('/')+' às '+payload.time;
    successBox.replaceChildren(summary+'. '+(demo ? 'Demonstração: pedido aguardando confirmação.' : result.status === 'pending' ? 'Pedido enviado. Aguardando confirmação. ' : result.status === 'approved' ? 'Horário confirmado. ' : 'Pedido já registrado. '));
    const phone=String(shop.phone || shop.whatsappAgendamento || '').replace(/\D/g,'');
    if (!demo && /^(?:55)?\d{10,11}$/.test(phone)) {
      const link=document.createElement('a');
      const message='Olá! Enviei um pedido pelo CorteCerto.\nCliente: '+payload.customerName
        +'\nWhatsApp: '+payload.customerPhone+'\nServiço e horário: '+summary+'.';
      link.href='https://wa.me/'+(phone.length<=11?'55':'')+phone+'?text='+encodeURIComponent(message);
      link.textContent='Avisar a barbearia pelo WhatsApp';
      successBox.append(link);
    }
  } catch {
    await loadTimes(payload.time);
    successBox.textContent = 'Não foi possível enviar a solicitação. Confira os horários atualizados e tente novamente.';
  } finally {
    confirm.disabled = false;
    edit.disabled = false;
    for (const field of fields) field.disabled = false;
    for (const button of timeOptions.children) button.disabled = false;
    successBox.hidden = false;
    successBox.focus();
  }
});

await new Promise((resolve) => {
  const unsubscribe = onAuthStateChanged(auth, (user) => { unsubscribe(); resolve(user); });
});
await readShop();
await loadTimes();
if (shop && !demo && !preview) {
  let revision=shop.updatedAt?.toMillis?.();
  onSnapshot(doc(db,'publicSites',slug),(snapshot)=>{
    const latest=snapshot.data();
    if(!latest || latest.status!=='published')return;
    const next=latest.updatedAt?.toMillis?.();
    if(next===revision)return;
    revision=next;
    const selected=timeInput.value;
    shop.services=latest.services;
    shop.config=latest.config;
    renderServices(shop);
    if(!confirm.disabled) void loadTimes(selected);
  },()=>{ /* O servidor confere a disponibilidade ao enviar. */ });
}
if (shop && !demo && params.get('continue') === 'booking' && auth.currentUser) {
  let draft;
  try { draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null'); } catch { sessionStorage.removeItem(draftKey); }
  if (draft?.slug === slug) {
    dateInput.value = draft.date;
    serviceSelect.value = draft.serviceId;
    barberSelect.value = draft.barberId || 'any';
    weekOffset = Math.max(0, Math.floor((Date.parse(draft.date)-Date.parse(today))/604800000)*7);
    nameInput.value = draft.customerName;
    phoneInput.value = draft.customerPhone;
    await loadTimes(draft.time);
    document.querySelector('#pedido').scrollIntoView();
    if (timeInput.value) form.requestSubmit();
  }
}
