import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { addDoc, collection, doc, getDoc, serverTimestamp, writeBatch } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { auth, db } from './firebase.js';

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
  document.title = `${profile.name} — ${demo ? 'demonstração CorteCerto' : 'Barbearia'}`;
  document.querySelector('#public-brand').innerHTML = `${safeName}<span>BARBEARIA</span>`;
  document.querySelector('#footer-brand').innerHTML = `${safeName}<span>BARBEARIA</span>`;
  document.querySelector('#public-location').textContent = profile.location || `BARBEARIA · ${(profile.city || 'MANAUS').toLocaleUpperCase('pt-BR')}`;
  document.querySelector('#public-title').textContent = profile.tagline || `${profile.name}. Do seu jeito.`;
  document.querySelector('#public-description').textContent = profile.description || 'Atendimento próximo e cuidado em cada detalhe.';
  document.querySelector('#about-copy').textContent = profile.description || 'Atendimento próximo e cuidado em cada detalhe.';
  document.querySelector('#public-address').textContent = profile.address || [profile.neighborhood, profile.city].filter(Boolean).join(', ') || 'Manaus, AM';
  document.querySelector('#hours-copy').textContent = profile.hours || 'Segunda a sábado · 09h às 19h';
  document.querySelector('#client-login-link').href = demo ? 'cliente-login.html?demo=1' : `cliente-login.html?return=shop&slug=${encodeURIComponent(profile.slug)}`;

  for (const service of profile.services || []) {
    const item = document.createElement('article');
    item.className = 'service-item';
    item.innerHTML = `<div><h3>${escapeHtml(service.name)}</h3><p>${escapeHtml(service.description)}</p></div><strong>${Number(service.price).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong>`;
    document.querySelector('#service-list').append(item);
    const option = document.createElement('option');
    option.value = service.id;
    option.textContent = service.name;
    serviceSelect.append(option);
  }

  const barbers = profile.barbers?.length ? profile.barbers : [{ id: 'any', name: 'Sem preferência' }];
  for (const barber of barbers) {
    const option = document.createElement('option');
    option.value = barber.id;
    option.textContent = barber.name;
    barberSelect.append(option);
  }
  document.querySelector('#booking-legal').textContent = demo
    ? 'Demonstração: nenhum pedido será salvo.'
    : 'O pedido fica pendente até a barbearia confirmar. Este site ainda não calcula horários disponíveis.';
  document.querySelector('main').hidden = false;
  document.querySelector('.public-header').hidden = false;
  document.querySelector('.public-footer').hidden = false;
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
      bannerTitle.textContent = 'PRÉVIA DO SEU SITE';
      bannerMessage.textContent = 'Este rascunho só fica visível para a equipe da barbearia.';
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

function addTimes() {
  ['09:00', '09:30', '10:30', '11:00', '14:00', '15:30'].forEach((time) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'time-option';
    button.textContent = time;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      timeOptions.querySelectorAll('.time-option').forEach((option) => {
        option.classList.remove('selected');
        option.setAttribute('aria-pressed', 'false');
      });
      button.classList.add('selected');
      button.setAttribute('aria-pressed', 'true');
      timeInput.value = time;
      timeError.hidden = true;
    });
    timeOptions.append(button);
  });
}

async function sendBooking(payload) {
  const service = shop.services.find((item) => item.id === payload.serviceId);
  const barber = (shop.barbers || []).find((item) => item.id === payload.barberId);
  const bookingDate = new Date(`${payload.date}T${payload.time}:00`);
  await addDoc(collection(db, 'barbershops', shop.shopId, 'appointments'), {
    shopId: shop.shopId,
    slug: shop.slug,
    clientUid: auth.currentUser.uid,
    customerName: payload.customerName,
    customerPhone: payload.customerPhone,
    serviceSnapshot: service,
    barberSnapshot: barber || { id: 'any', name: 'Sem preferência' },
    requestedDate: payload.date,
    requestedTime: payload.time,
    requestedAt: bookingDate,
    status: 'pending',
    createdAt: serverTimestamp(),
  });
  sessionStorage.removeItem('cortecerto.pending.booking');
  successBox.textContent = 'Pedido enviado para a barbearia. Ele continua pendente até a confirmação.';
  successBox.hidden = false;
}

document.querySelector('#booking-date').min = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
publishButton.addEventListener('click', publishShop);
addTimes();

await new Promise((resolve) => {
  const unsubscribe = onAuthStateChanged(auth, (user) => { unsubscribe(); resolve(user); });
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!timeInput.value) {
    timeError.hidden = false;
    timeOptions.querySelector('.time-option')?.focus();
    return;
  }
  if (!serviceSelect.value || !dateInput.value || !nameInput.value.trim() || !phoneInput.value.trim()) return;
  const payload = {
    slug: shop.slug,
    serviceId: serviceSelect.value,
    barberId: barberSelect.value,
    date: dateInput.value,
    time: timeInput.value,
    customerName: nameInput.value.trim(),
    customerPhone: phoneInput.value.trim(),
  };
  if (demo) {
    localStorage.setItem('cortecerto.booking.demo.v1', JSON.stringify({ ...payload, service: serviceSelect.selectedOptions[0].textContent, barber: barberSelect.selectedOptions[0].textContent, shop: shop.name, demo: true }));
    location.href = 'cliente-login.html?demo=1';
    return;
  }
  const user = auth.currentUser;
  if (!user) {
    sessionStorage.setItem('cortecerto.pending.booking', JSON.stringify(payload));
    location.href = 'cliente-login.html?return=booking';
    return;
  }
  const button = document.querySelector('#booking-submit');
  button.disabled = true;
  successBox.hidden = true;
  try {
    await sendBooking(payload);
  } catch (error) {
    successBox.textContent = error.code === 'permission-denied'
      ? 'O pedido ainda não foi liberado pelas regras do Firebase. Tente novamente mais tarde.'
      : 'Não foi possível enviar o pedido. Confira os dados e tente novamente.';
    successBox.hidden = false;
  } finally {
    button.disabled = false;
  }
});

await readShop();

if (!demo && params.get('continue') === 'booking') {
  try {
    const pending = JSON.parse(sessionStorage.getItem('cortecerto.pending.booking') || 'null');
    if (pending && pending.slug === slug && auth.currentUser) {
      dateInput.value = pending.date;
      serviceSelect.value = pending.serviceId;
      barberSelect.value = pending.barberId;
      nameInput.value = pending.customerName;
      phoneInput.value = pending.customerPhone;
      timeInput.value = pending.time;
      timeOptions.querySelectorAll('.time-option').forEach((button) => {
        if (button.textContent === pending.time) { button.classList.add('selected'); button.setAttribute('aria-pressed', 'true'); }
      });
      await sendBooking(pending);
      document.querySelector('#pedido').scrollIntoView({ behavior: 'smooth' });
    }
  } catch {
    successBox.textContent = 'Não foi possível concluir o pedido após o login. Confira a barbearia e tente novamente.';
    successBox.hidden = false;
  }
}
