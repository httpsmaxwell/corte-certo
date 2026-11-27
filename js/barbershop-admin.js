import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { auth, db } from './firebase.js';

const params = new URLSearchParams(location.search);
const demo = params.get('demo') === '1';
const shopId = params.get('shopId');
const banner = document.querySelector('#shop-banner');
const header = document.querySelector('#shop-header');
const main = document.querySelector('#shop-content');
const accessError = document.querySelector('#shop-access-error');
const accessMessage = document.querySelector('#shop-access-message');

function textNode(tag, text, className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function showError(message) {
  accessMessage.textContent = message;
  accessError.hidden = false;
}

function statusText(status) {
  return ({ pending: 'Pendente', contacted: 'Em contato', declined: 'Recusado' })[status] || status;
}

function makeAppointmentRow(snapshot, shopSlug) {
  const data = snapshot.data();
  const row = document.createElement('article');
  row.className = 'schedule-row';
  row.append(textNode('time', `${data.requestedDate || ''} · ${data.requestedTime || ''}`));
  const person = document.createElement('div');
  person.className = 'schedule-person';
  person.append(textNode('b', data.customerName || 'Cliente'), textNode('span', `${data.customerPhone || ''} · ${data.barberSnapshot?.name || 'Sem preferência'} · ${data.serviceSnapshot?.name || 'Serviço'}`));
  row.append(person, textNode('span', statusText(data.status), `status-pill ${data.status === 'pending' ? 'pending' : 'confirmed'}`));
  if (data.status === 'pending') {
    const actions = document.createElement('div');
    actions.className = 'request-actions';
    const contacted = textNode('button', 'Marcar contato', 'button button-outline button-small');
    contacted.type = 'button';
    contacted.addEventListener('click', () => updateRequest(snapshot.ref, 'contacted', contacted));
    const decline = textNode('button', 'Recusar pedido', 'button button-outline button-small');
    decline.type = 'button';
    decline.addEventListener('click', () => updateRequest(snapshot.ref, 'declined', decline));
    actions.append(contacted, decline);
    row.append(actions);
  }
  return row;
}

async function updateRequest(reference, status, button) {
  button.disabled = true;
  try {
    await updateDoc(reference, { status, updatedAt: serverTimestamp() });
    await loadShop();
  } catch {
    button.disabled = false;
    document.querySelector('#shop-appointment-note').textContent = 'Não foi possível atualizar o pedido. Confira as regras do Firestore.';
  }
}

async function loadShop() {
  const [shopSnapshot, membership] = await Promise.all([
    getDoc(doc(db, 'barbershops', shopId)),
    getDoc(doc(db, 'barbershops', shopId, 'members', auth.currentUser.uid)),
  ]);
  if (!shopSnapshot.exists() || !membership.exists() || membership.data().active !== true) {
    showError('Esta conta não tem permissão para ver esta barbearia.');
    return;
  }
  const shop = shopSnapshot.data();
  const publicSnapshot = await getDoc(doc(db, 'publicSites', shop.slug));
  const profile = publicSnapshot.exists() ? publicSnapshot.data() : {};
  const requests = await getDocs(query(collection(db, 'barbershops', shopId, 'appointments'), orderBy('createdAt', 'desc'), limit(100)));
  const appointments = requests.docs.sort((a, b) => `${a.data().requestedDate}${a.data().requestedTime}`.localeCompare(`${b.data().requestedDate}${b.data().requestedTime}`));

  banner.hidden = false;
  header.hidden = false;
  main.hidden = false;
  document.querySelector('#shop-banner-title').textContent = shop.status === 'published' ? 'BARBEARIA PUBLICADA' : 'RASCUNHO DA BARBEARIA';
  document.querySelector('#shop-banner-message').textContent = shop.status === 'published' ? 'Seu site está no ar.' : 'Seu site ainda não foi publicado.';
  document.querySelector('#shop-heading').textContent = profile.name || 'Sua barbearia';
  document.querySelector('#shop-name-chip').textContent = profile.name || shop.slug;
  document.querySelector('#shop-site-link').href = shop.status === 'published' ? `site.html?slug=${encodeURIComponent(shop.slug)}` : `site.html?slug=${encodeURIComponent(shop.slug)}&preview=1`;
  document.querySelector('#edit-shop-link').href = `configurar-negocio.html?shopId=${encodeURIComponent(shopId)}`;
  document.querySelector('#shop-stats').innerHTML = `<article><span>Pedidos recentes</span><b>${appointments.length}</b><small>Até 100; ${appointments.filter((item) => item.data().status === 'pending').length} pendentes</small></article><article><span>Equipe</span><b>${(profile.barbers || []).length}</b><small>Profissionais exibidos no site</small></article><article><span>Site</span><b>${shop.status === 'published' ? 'Publicado' : 'Rascunho'}</b><small>${escapeHtml(shop.slug)}</small></article>`;
  const requestList = document.querySelector('#shop-appointments');
  requestList.replaceChildren();
  if (!appointments.length) requestList.append(textNode('p', 'Ainda não há pedidos de horário.', 'empty-state'));
  else appointments.forEach((appointment) => requestList.append(makeAppointmentRow(appointment, shop.slug)));
  document.querySelector('#shop-appointment-note').textContent = 'Mostrando até 100 pedidos recentes. Os pedidos continuam pendentes até a confirmação feita fora deste painel.';

  const team = document.querySelector('#shop-team');
  team.replaceChildren();
  (profile.barbers || []).forEach((barber) => {
    const entry = document.createElement('div');
    entry.append(textNode('span', barber.name.slice(0, 1).toUpperCase(), 'staff-avatar'), textNode('span', barber.name));
    team.append(entry);
  });
  if (!team.childElementCount) team.append(textNode('p', 'Nenhum profissional cadastrado.', 'empty-state'));

  const serviceList = document.querySelector('#shop-services');
  serviceList.replaceChildren();
  (profile.services || []).forEach((service) => {
    const entry = document.createElement('div');
    entry.append(textNode('span', service.name));
    entry.append(textNode('small', Number(service.price).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })));
    serviceList.append(entry);
  });
  if (!serviceList.childElementCount) serviceList.append(textNode('p', 'Nenhum serviço cadastrado.', 'empty-state'));
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

if (demo) {
  banner.hidden = false;
  header.hidden = false;
  main.hidden = false;
  document.querySelector('#shop-banner-title').textContent = 'PAINEL ADMINISTRATIVO · DEMONSTRAÇÃO';
  document.querySelector('#shop-banner-message').textContent = 'Agenda e números são dados fictícios; nenhuma ação será salva.';
  document.querySelector('#shop-name-chip').textContent = 'Norte Barber · Demo';
  document.querySelector('#shop-signout').href = 'admin-login.html';
  document.querySelector('#shop-signout').textContent = 'Sair';
  document.querySelector('#shop-site-link').href = 'site.html?demo=1';
  document.querySelector('#edit-shop-link').href = 'configurar-negocio.html?demo=1';
  document.querySelector('#shop-stats').innerHTML = '<article><span>Pedidos para hoje</span><b>8</b><small>2 aguardando contato</small></article><article><span>Equipe cadastrada</span><b>3 barbeiros</b><small>Perfis demonstrativos</small></article><article><span>Próximo pedido</span><b>09:30</b><small>Exemplo de agenda</small></article>';
  document.querySelector('#shop-appointments').innerHTML = '<article class="schedule-row"><time>09:30</time><div class="schedule-person"><b>João Silva</b><span>Rafael · Corte clássico</span></div><span class="status-pill confirmed">Em contato</span></article><article class="schedule-row"><time>10:30</time><div class="schedule-person"><b>Marcos Lima</b><span>Lucas · Barba completa</span></div><span class="status-pill pending">Pendente</span></article><article class="schedule-row"><time>11:00</time><div class="schedule-person"><b>Pedro Souza</b><span>Rafael · Corte + barba</span></div><span class="status-pill pending">Pendente</span></article>';
  document.querySelector('#shop-appointment-note').textContent = 'Lista ilustrativa. Nenhuma ação é salva nesta demonstração.';
  document.querySelector('#shop-team').innerHTML = '<div><span class="staff-avatar">R</span><span><b>Rafael</b><small>3 pedidos hoje</small></span></div><div><span class="staff-avatar">L</span><span><b>Lucas</b><small>2 pedidos hoje</small></span></div><div><span class="staff-avatar">G</span><span><b>Gabriel</b><small>3 pedidos hoje</small></span></div>';
  document.querySelector('#shop-services').innerHTML = '<div><span><b>Corte clássico</b><small>30 min · R$ 45</small></span></div><div><span><b>Barba completa</b><small>30 min · R$ 35</small></span></div><div><span><b>Corte + barba</b><small>60 min · R$ 70</small></span></div>';
} else {
  document.querySelector('#shop-signout').addEventListener('click', async (event) => {
    event.preventDefault();
    await signOut(auth);
    location.replace('admin-login.html');
  });
  if (!shopId) {
    location.replace('admin-login.html');
  } else {
    onAuthStateChanged(auth, async (user) => {
      if (!user) {
        location.replace(`admin-login.html?shopId=${encodeURIComponent(shopId)}`);
        return;
      }
      try { await loadShop(); }
      catch (error) {
        showError(error.code === 'permission-denied'
          ? 'O Firestore ainda não recebeu as regras de acesso do CorteCerto.'
          : 'Não foi possível carregar a barbearia. Verifique o link e tente novamente.');
      }
    });
  }
}
