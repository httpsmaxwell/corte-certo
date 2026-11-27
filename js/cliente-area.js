import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collectionGroup, doc, getDoc, onSnapshot, query, where } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { auth, db } from './firebase.js';
import { isPlatformAdmin } from './platform-access.js';

const demo = new URLSearchParams(location.search).get('demo') === '1';
const teamAccess = new Map();
function teamVisible(slug) {
  if(!teamAccess.has(slug)) teamAccess.set(slug,getDoc(doc(db,'publicSites',slug))
    .then((snapshot)=>snapshot.data()?.config?.recursos?.escolherBarbeiro === true).catch(()=>false));
  return teamAccess.get(slug);
}
const banner = document.querySelector('#area-banner');
const header = document.querySelector('#customer-header');
const content = document.querySelector('#customer-content');
const userChip = document.querySelector('#area-user');
const stats = document.querySelector('#customer-stats');
const appointments = document.querySelector('#customer-appointment');
const note = document.querySelector('#booking-demo-note');
const signOutLink = document.querySelector('#customer-sign-out');

function displayShell(user) {
  banner.hidden = false;
  header.hidden = false;
  content.hidden = false;
  userChip.textContent = user?.email || (demo ? 'Demonstração' : 'Conta do cliente');
}

function requestState(request) {
  if (request.status === 'pending' && request.requestedAt?.toMillis() <= Date.now()) return 'expired';
  return ({ confirmed: 'approved', canceled: 'cancelled' })[request.status] || request.status;
}

const requestLabels = {
  pending: 'Aguardando aprovação',
  contacted: 'Em contato',
  approved: 'Confirmado',
  declined: 'Recusado',
  cancelled: 'Cancelado',
  expired: 'Expirado',
};

function renderEmpty(title, description) {
  const empty = document.createElement('div');
  empty.className = 'empty-state';
  const heading = document.createElement('h3'); heading.textContent = title;
  const paragraph = document.createElement('p'); paragraph.textContent = description;
  empty.append(heading, paragraph);
  appointments.replaceChildren(empty);
}

function renderRequest(snapshot) {
  const request = snapshot.data();
  const row = document.createElement('article'); row.className = 'appointment-row';
  const date = document.createElement('div'); date.className = 'appointment-date';
  const [, month, day] = (request.requestedDate || '').split('-');
  const dayNode = document.createElement('b'); dayNode.textContent = day || '—';
  const monthNode = document.createElement('span');
  monthNode.textContent = ({ '01': 'JAN', '02': 'FEV', '03': 'MAR', '04': 'ABR', '05': 'MAI', '06': 'JUN', '07': 'JUL', '08': 'AGO', '09': 'SET', '10': 'OUT', '11': 'NOV', '12': 'DEZ' })[month] || '';
  date.append(dayNode, monthNode);

  const info = document.createElement('div'); info.className = 'appointment-info';
  const service = document.createElement('b'); service.textContent = request.serviceSnapshot?.name || 'Pedido de horário';
  const shop = document.createElement('a');
  shop.href = demo ? 'site.html?demo=1' : `site.html?slug=${encodeURIComponent(request.slug)}`;
  shop.textContent = request.shopName || request.slug?.replace(/[-_]+/g, ' ').replace(/(?:^|\s)\p{L}/gu, (letter) => letter.toLocaleUpperCase('pt-BR')) || 'Barbearia';
  info.append(service, shop);

  const time = document.createElement('div'); time.className = 'appointment-time';
  const timeText = document.createElement('b'); timeText.textContent = request.requestedTime || '';
  time.append(timeText);
  if (!demo && request.slug && request.barberSnapshot?.name) {
    void teamVisible(request.slug).then((visible)=>{
      if(!visible)return;
      const barber=document.createElement('span');
      barber.textContent=request.barberSnapshot.name;
      time.append(barber);
    });
  }

  const status = document.createElement('span');
  const state = requestState(request);
  status.className = `status-pill ${state === 'approved' ? 'confirmed' : state === 'pending' ? 'pending' : 'status-' + (requestLabels[state] ? state : 'expired')}`;
  status.textContent = requestLabels[state] || 'Estado indisponível';
  row.append(date, info, time, status);
  return row;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function loadRequests(uid) {
  return onSnapshot(query(collectionGroup(db, 'appointments'), where('clientUid', '==', uid)), (snapshot) => {
    const now = Date.now();
    const requests = snapshot.docs.sort((a, b) => {
      const timeA = a.data().requestedAt?.toMillis() ?? 0;
      const timeB = b.data().requestedAt?.toMillis() ?? 0;
      if ((timeA >= now) !== (timeB >= now)) return timeA >= now ? -1 : 1;
      return timeA >= now ? timeA - timeB : timeB - timeA;
    });
    stats.innerHTML = `<article><span>Pedidos</span><b>${requests.length}</b><small>Em todas as barbearias</small></article><article><span>Aguardando resposta</span><b>${requests.filter((item) => requestState(item.data()) === 'pending').length}</b><small>Solicitações pendentes</small></article><article><span>Conta</span><b>Ativa</b><small>${escapeHtml(userChip.textContent)}</small></article>`;
    if (!requests.length) renderEmpty('Você ainda não tem pedidos', 'Quando pedir um horário a uma barbearia, ele aparecerá aqui.');
    else appointments.replaceChildren(...requests.map(renderRequest));
    note.textContent = 'Acompanhe aqui quando a barbearia confirmar ou recusar seu pedido.';
  }, () => {
    stats.innerHTML = '<article><span>Conta</span><b>Ativa</b><small>Login conectado</small></article>';
    renderEmpty('Não foi possível carregar seus pedidos', 'Confira a conexão ou tente novamente mais tarde.');
  });
}

if (demo) {
  displayShell(null);
  document.querySelector('#area-banner-title').textContent = 'ÁREA DO CLIENTE · DEMONSTRAÇÃO';
  document.querySelector('#area-banner-text').textContent = 'Dados de exemplo; nenhum pedido real foi consultado.';
  document.querySelector('#find-services-link').hidden = false;
  stats.innerHTML = '<article><span>Pedidos de horário</span><b>1</b><small>Exemplo demonstrativo</small></article><article><span>Última barbearia</span><b>Norte Barber</b><small>Perfil de demonstração</small></article><article><span>Status da conta</span><b>Prévia</b><small>Modo de demonstração</small></article>';
  const example = {service:'Corte clássico',shop:'Norte Barber',barber:'Rafael',date:'2026-12-12',time:'15:30'};
  note.textContent = 'Este cartão ilustra como um pedido poderá aparecer. Não corresponde a um registro salvo.';
  signOutLink.hidden = true;
  try {
    const request = JSON.parse(localStorage.getItem('cortecerto.booking.demo.v1') || 'null');
    if (request?.demo) Object.assign(example, request);
  } catch { /* Mantém o conteúdo de demonstração. */ }
  appointments.replaceChildren(renderRequest({ data: () => ({
    serviceSnapshot: { name: example.service }, barberSnapshot: { name: example.barber },
    shopName: example.shop, requestedDate: example.date, requestedTime: example.time, status: 'pending',
  }) }));
} else {
  document.querySelector('#area-banner-title').textContent = 'ÁREA DO CLIENTE';
  document.querySelector('#area-banner-text').textContent = 'Seus pedidos ficarão associados à sua conta.';
  document.querySelector('#find-services-link').hidden = true;
  signOutLink.hidden = false;
  signOutLink.addEventListener('click', async (event) => {
    event.preventDefault();
    await signOut(auth);
    location.replace('cliente-login.html');
  });
  let unsubscribeRequests;
  onAuthStateChanged(auth, async (user) => {
    unsubscribeRequests?.();
    appointments.replaceChildren();
    if (!user) {
      location.replace('cliente-login.html?return=cliente-area');
      return;
    }
    try {
      if (await isPlatformAdmin(user)) {
        location.replace('admin-cortecerto.html');
        return;
      }
    } catch {
      displayShell(user);
      renderEmpty('Não foi possível conferir seu acesso', 'Atualize a página para tentar novamente.');
      return;
    }
    if (auth.currentUser?.uid !== user.uid) return;
    displayShell(user);
    unsubscribeRequests = loadRequests(user.uid);
  });
}
