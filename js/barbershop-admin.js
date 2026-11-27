import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { decideBooking, getAgenda, saveAgenda } from './booking-api.js';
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
  return ({ pending: 'Aguardando aprovação', approved: 'Aprovado', contacted: 'Em contato', declined: 'Recusado', cancelled: 'Cancelado', expired: 'Expirado' })[status] || status;
}

function approvalStatus(data) {
  if (data.status === 'pending' && data.requestedAt?.toMillis?.() <= Date.now()) return 'expired';
  return data.status;
}

function makeAppointmentRow(snapshot, isOwner) {
  const data = snapshot.data();
  const row = document.createElement('article');
  row.className = 'schedule-row';
  row.append(textNode('time', `${data.requestedDate || ''} · ${data.requestedTime || ''}`));
  const person = document.createElement('div');
  person.className = 'schedule-person';
  person.append(textNode('b', data.customerName || 'Cliente'), textNode('span', `${data.customerPhone || ''} · ${data.barberSnapshot?.name || 'Sem preferência'} · ${data.serviceSnapshot?.name || 'Serviço'}`));
  const status = approvalStatus(data);
  row.append(person, textNode('span', statusText(status), `status-pill ${status === 'approved' ? 'confirmed' : 'pending'}`));
  if (data.status === 'pending' && isOwner) {
    const actions = document.createElement('div');
    actions.className = 'request-actions';
    const contacted = textNode('button', 'Aprovar pedido', 'button button-outline button-small');
    contacted.type = 'button';
    contacted.addEventListener('click', () => updateRequest(snapshot.id, 'approved', actions));
    const decline = textNode('button', 'Recusar pedido', 'button button-outline button-small');
    decline.type = 'button';
    decline.addEventListener('click', () => updateRequest(snapshot.id, 'declined', actions));
    if (data.bookingVersion === 1 && status === 'pending') actions.append(contacted);
    else if (status === 'pending') actions.append(textNode('span', 'Pedido anterior à agenda. Solicite um novo horário ao cliente antes de aprovar.'));
    actions.append(decline);
    row.append(actions);
  }
  if (status === 'approved' && isOwner) {
    const actions = document.createElement('div');
    actions.className = 'request-actions';
    const cancel = textNode('button', 'Cancelar reserva', 'button button-outline button-small');
    cancel.type = 'button';
    cancel.addEventListener('click', () => {
      if (window.confirm('Cancelar a reserva e liberar o horário?')) updateRequest(snapshot.id, 'cancelled', actions);
    });
    actions.append(cancel);
    row.append(actions);
  }
  return row;
}

async function updateRequest(appointmentId, decision, actions) {
  const buttons = [...actions.querySelectorAll('button')];
  buttons.forEach((button) => { button.disabled = true; });
  const note = document.querySelector('#shop-appointment-note');
  try {
    await decideBooking({ shopId, appointmentId, decision });
  } catch (error) {
    note.textContent = error.code?.endsWith('failed-precondition')
      ? 'O pedido mudou ou o horário ficou indisponível. Revise a agenda.'
      : 'Não foi possível atualizar a solicitação agora.';
    buttons.forEach((button) => { button.disabled = false; });
  }
}

let stopRequests;

function agendaField(parent, title, type = 'text') {
  const label = textNode('label', title);
  const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
  if (type !== 'textarea') input.type = type;
  label.append(document.createElement('br'), input);
  const row = document.createElement('p');
  row.append(label);
  parent.append(row);
  return input;
}

function parseIntervals(value) {
  return value.trim() ? value.trim().split(/\s*,\s*/).map((pair) => pair.split(/\s*-\s*/)) : [];
}

function formatIntervals(value = []) {
  return value.map((pair) => pair.join('-')).join(', ');
}

async function configureAgenda(profile) {
  document.querySelector('#shop-agenda-settings').hidden = false;
  const form = document.querySelector('#shop-agenda-form');
  const fields = document.querySelector('#shop-agenda-fields');
  const feedback = document.querySelector('#shop-agenda-message');
  const button = form.querySelector('button');
  feedback.textContent = 'Carregando disponibilidade…';
  let agenda;
  try {
    ({ agenda } = await getAgenda({ shopId }));
  } catch {
    feedback.textContent = 'Não foi possível carregar a disponibilidade. Atualize a página para tentar de novo.';
    return;
  }
  fields.replaceChildren();
  const services = (profile.services || []).map(({ id, name }) => {
    const input = agendaField(fields, name + ' · duração em minutos', 'number');
    Object.assign(input, { min: '5', max: '480', required: true });
    input.value = agenda?.services?.find((entry) => entry.id === id)?.duration ?? '';
    return { id, name, input };
  });
  const team = (profile.barbers || []).filter(({ id }) => id !== 'any');
  const staff = team.length ? team : [{ id: 'solo', name: 'Atendimento da barbearia' }];
  const days = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const editors = staff.map(({ id, name }) => {
    const previous = agenda?.barbers?.find((entry) => entry.id === id);
    const group = document.createElement('fieldset');
    group.append(textNode('legend', name));
    fields.append(group);
    const assigned = services.map((service) => {
      const input = agendaField(group, 'Atende ' + service.name, 'checkbox');
      input.checked = previous ? previous.serviceIds.includes(service.id) : true;
      return { id: service.id, input };
    });
    const weekly = days.map((day, index) => {
      const input = agendaField(group, day);
      input.value = formatIntervals(previous?.weekly?.[index]);
      return input;
    });
    const exceptions = agendaField(group, 'Exceções · uma data AAAA-MM-DD por linha, seguida dos horários. Somente a data indica folga.', 'textarea');
    exceptions.placeholder = '2026-12-25\n2026-12-31 09:00-12:00';
    exceptions.value = Object.entries(previous?.exceptions || {}).map(([date, pairs]) => (date + ' ' + formatIntervals(pairs)).trim()).join('\n');
    return { id, name, assigned, weekly, exceptions };
  });
  feedback.textContent = services.length ? '' : 'Cadastre um serviço primeiro.';
  button.disabled = !services.length;
  form.onsubmit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    feedback.textContent = 'Salvando disponibilidade…';
    try {
      const barbers = editors.map(({ id, name, assigned, weekly, exceptions }) => {
        const specialDays = {};
        for (const line of exceptions.value.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)) {
          const match = /^(\d{4}-\d{2}-\d{2})(?:\s+(.+))?$/.exec(line);
          if (!match || Object.hasOwn(specialDays, match[1])) throw new Error('Revise as datas de exceção. Use uma data por linha, sem repetição.');
          specialDays[match[1]] = parseIntervals(match[2] || '');
        }
        return {
          id, name, serviceIds: assigned.filter(({ input }) => input.checked).map((entry) => entry.id),
          weekly: Object.fromEntries(weekly.map((input, day) => [day, parseIntervals(input.value)])),
          exceptions: specialDays,
        };
      });
      await saveAgenda({ shopId, agenda: {
        stepMinutes: agenda?.stepMinutes ?? 15,
        services: services.map(({ id, name, input }) => ({ id, name, duration: input.valueAsNumber })),
        barbers,
      } });
      feedback.textContent = 'Disponibilidade salva.';
    } catch (error) {
      feedback.textContent = error.message || 'Não foi possível salvar. Revise os horários.';
    } finally {
      button.disabled = false;
    }
  };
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
  banner.hidden = false;
  header.hidden = false;
  main.hidden = false;
  document.querySelector('#shop-banner-title').textContent = shop.status === 'published' ? 'BARBEARIA PUBLICADA' : 'RASCUNHO DA BARBEARIA';
  document.querySelector('#shop-banner-message').textContent = shop.status === 'published' ? 'Seu site está no ar.' : 'Seu site ainda não foi publicado.';
  document.querySelector('#shop-heading').textContent = profile.name || 'Sua barbearia';
  document.querySelector('#shop-name-chip').textContent = profile.name || shop.slug;
  document.querySelector('#shop-site-link').href = shop.status === 'published' ? `site.html?slug=${encodeURIComponent(shop.slug)}` : `site.html?slug=${encodeURIComponent(shop.slug)}&preview=1`;
  document.querySelector('#edit-shop-link').href = `configurar-negocio.html?shopId=${encodeURIComponent(shopId)}`;
  const isOwner = membership.data().role === 'owner' && shop.ownerUid === auth.currentUser.uid;
  stopRequests?.();
  stopRequests = onSnapshot(query(collection(db, 'barbershops', shopId, 'appointments'), orderBy('createdAt', 'desc'), limit(100)), (snapshot) => {
    const appointments = [...snapshot.docs].sort((a, b) => Number(approvalStatus(b.data()) === 'pending') - Number(approvalStatus(a.data()) === 'pending'));
    document.querySelector('#shop-stats').innerHTML = `<article><span>Aguardando aprovação</span><b>${appointments.filter((item) => approvalStatus(item.data()) === 'pending').length}</b><small>Nos 100 pedidos mais recentes</small></article><article><span>Equipe</span><b>${(profile.barbers || []).length}</b><small>Profissionais exibidos no site</small></article><article><span>Site</span><b>${shop.status === 'published' ? 'Publicado' : 'Rascunho'}</b><small>${escapeHtml(shop.slug)}</small></article>`;
    const requestList = document.querySelector('#shop-appointments');
    requestList.replaceChildren();
    if (!appointments.length) requestList.append(textNode('p', 'Ainda não há pedidos de horário.', 'empty-state'));
    else appointments.forEach((appointment) => requestList.append(makeAppointmentRow(appointment, isOwner)));
    document.querySelector('#shop-appointment-note').textContent = appointments.filter((item) => approvalStatus(item.data()) === 'pending').length + ' aguardando aprovação nos 100 pedidos mais recentes.';

  }, () => {
    document.querySelector('#shop-appointment-note').textContent = 'Não foi possível acompanhar os pedidos.';
  });
  if (isOwner) await configureAgenda(profile);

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
        stopRequests?.();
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
