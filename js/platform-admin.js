import { GoogleAuthProvider, getRedirectResult, onAuthStateChanged, signInWithEmailAndPassword, signInWithRedirect, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collection, collectionGroup, doc, getDoc, getDocs, limit, orderBy, query } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { auth, db } from './firebase.js';
import {isTrackingToken, stages, statusEndpoint, trackingUrl} from './briefing-tracking.js';

const login = document.querySelector('#platform-login');
const content = document.querySelector('#platform-content');
const message = document.querySelector('#platform-auth-message');
const bannerMessage = document.querySelector('#platform-message');
const shopsBox = document.querySelector('#platform-shops');
const appointmentsBox = document.querySelector('#platform-appointments');
let loadingUid = '';

function showMessage(text) {
  message.textContent = text;
  message.hidden = false;
  bannerMessage.textContent = text;
}

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

const states = {
  published: ['Publicado', 'positive'],
  draft: ['Rascunho', 'neutral'],
  approved: ['Confirmado', 'positive'],
  pending: ['Aguardando aprovação', 'pending'],
  declined: ['Recusado', 'negative'],
  cancelled: ['Cancelado', 'negative'],
  expired: ['Expirado', 'neutral'],
  contacted: ['Em contato', 'pending'],
};

function badge(status) {
  const [label, tone] = Object.hasOwn(states, status) ? states[status] : ['Sem situação', 'neutral'];
  return `<span class="status-pill platform-state-${tone}">${label}</span>`;
}

function searchable(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function pagedList({ prefix, box, items, fields, status, render, empty }) {
  const search = document.querySelector(`#platform-${prefix}-search`);
  const filter = document.querySelector(`#platform-${prefix}-status`);
  const pager = document.querySelector(`#platform-${prefix}-pager`);
  const previous = document.createElement('button');
  const next = document.createElement('button');
  const summary = document.createElement('span');
  const size = 10;
  let page = 0;
  for (const [button, label] of [[previous, 'Anterior'], [next, 'Próxima']]) {
    button.type = 'button';
    button.className = 'button button-outline button-small';
    button.textContent = label;
  }
  summary.setAttribute('role', 'status');
  pager.replaceChildren(previous, summary, next);
  function draw() {
    const needle = searchable(search.value.trim());
    const matching = items.filter((item) => (!filter.value || status(item) === filter.value)
      && (!needle || fields(item).some((value) => searchable(value).includes(needle))));
    const start = page * size;
    box.innerHTML = matching.length ? matching.slice(start, start + size).map(render).join('') : `<p class="empty-state">${items.length ? 'Nenhum resultado para estes filtros.' : empty}</p>`;
    summary.textContent = matching.length ? `${start + 1}–${Math.min(start + size, matching.length)} de ${matching.length}` : '0 resultados';
    previous.disabled = page === 0;
    next.disabled = start + size >= matching.length;
  }
  search.oninput = filter.onchange = () => { page = 0; draw(); };
  previous.onclick = () => { if (page > 0) page -= 1; draw(); };
  next.onclick = () => { page += 1; draw(); };
  draw();
}

function appointmentStatus(appointment) {
  return appointment.status === 'pending' && appointment.requestedAt?.toMillis?.() <= Date.now()
    ? 'expired' : appointment.status;
}

async function loadBriefings() {
  const status = document.querySelector('#platform-briefing-status');
  const list = document.querySelector('#platform-briefings');
  status.textContent = 'Carregando cadastros…';
  try {
    const snapshot = await getDocs(query(collection(db, 'briefings'), orderBy('createdAt', 'desc'), limit(50)));
    list.replaceChildren();
    for (const record of snapshot.docs) {
      const {createdAt, updatedAt, trackingToken, status:currentStatus, siteUrl, ...data} = record.data();
      const card = document.createElement('details');
      card.className = 'platform-briefing';
      const title = document.createElement('summary');
      title.textContent = [data.shopName, createdAt?.toDate().toLocaleDateString('pt-BR', {timeZone:'America/Manaus'})].filter(Boolean).join(' · ');
      const briefing = document.createElement('textarea');
      briefing.readOnly = true;
      briefing.rows = 10;
      briefing.setAttribute('aria-label', 'Dados para o prompt');
      briefing.value = JSON.stringify(data, null, 2);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button button-outline';
      button.textContent = 'Copiar dados para o prompt';
      button.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(briefing.value);
          button.textContent = 'Dados copiados';
        } catch {
          briefing.focus();
          briefing.select();
        }
      });
      card.append(title, trackingControls(record.id, data, {trackingToken, currentStatus, siteUrl}), briefing, button);
      list.append(card);
    }
    status.textContent = snapshot.empty ? 'Nenhum cadastro recebido ainda.' : 'Até 50 cadastros mais recentes.';
  } catch {
    status.textContent = 'Não foi possível carregar os cadastros. Atualize a página para tentar de novo.';
  }
}

function trackingControls(id, {shopName, whatsapp}, {trackingToken, currentStatus, siteUrl}) {
  const form = document.createElement('form');
  form.className = 'platform-tracking';
  const stageLabel = document.createElement('label');
  stageLabel.textContent = 'Status do site';
  const stage = document.createElement('select');
  for (const [key, name] of Object.entries(stages)) stage.add(new Option(name, key));
  stage.value = Object.hasOwn(stages, currentStatus) ? currentStatus : 'received';
  stageLabel.append(stage);
  const urlLabel = document.createElement('label');
  urlLabel.textContent = 'Link do site publicado (HTTPS)';
  const url = document.createElement('input');
  url.type = 'url';
  url.maxLength = 500;
  url.value = siteUrl || '';
  url.placeholder = 'https://sua-barbearia.netlify.app';
  urlLabel.append(url);
  const toggleUrl = () => {
    urlLabel.hidden = stage.value !== 'ready';
    url.required = !urlLabel.hidden;
    url.disabled = urlLabel.hidden;
  };
  stage.onchange = toggleUrl;
  toggleUrl();
  const save = document.createElement('button');
  save.className = 'button button-primary';
  save.textContent = 'Salvar status';
  const feedback = document.createElement('p');
  feedback.setAttribute('role', 'status');
  const resend = document.createElement('a');
  resend.className = 'button button-outline';
  resend.textContent = 'Reenviar link pelo WhatsApp';
  resend.target = '_blank';
  resend.rel = 'noopener noreferrer';
  const setWhatsApp = (token) => {
    resend.hidden = !isTrackingToken(token) || !/^\d{10,11}$/.test(whatsapp);
    if (!resend.hidden) {
      const message = `Olá! Acompanhe a montagem do site da ${shopName} neste link privado: ${trackingUrl(token)}`;
      resend.href = 'https://wa.me/55' + whatsapp + '?text=' + encodeURIComponent(message);
    }
  };
  setWhatsApp(trackingToken);
  if (resend.hidden && !trackingToken) feedback.textContent = 'Salve o status para gerar o link deste cadastro.';
  form.onsubmit = async (event) => {
    event.preventDefault();
    save.disabled = true;
    feedback.textContent = 'Salvando…';
    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch(statusEndpoint, {
        method:'PATCH',
        headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
        body:JSON.stringify({id, status:stage.value, siteUrl:url.value}),
      });
      if (response.status === 400) {
        feedback.textContent = 'Para marcar como pronto, informe o link publicado começando com https://.';
        return;
      }
      if (!response.ok) throw new Error('Falha ao salvar');
      setWhatsApp((await response.json()).token);
      feedback.textContent = 'Status salvo.';
    } catch {
      feedback.textContent = 'Não foi possível salvar o status. Tente novamente.';
    } finally {
      save.disabled = false;
    }
  };
  const actions = document.createElement('div');
  actions.className = 'platform-tracking-actions';
  actions.append(save, resend);
  form.append(stageLabel, urlLabel, actions, feedback);
  return form;
}

async function renderPlatform(user) {
  if (!user || loadingUid === user.uid) return;
  loadingUid = user.uid;
  try {
    const access = await getDoc(doc(db, 'platformAdmins', user.uid));
    if (!access.exists() || access.data().active !== true) {
      showMessage(`Esta conta ainda não é administradora da plataforma. UID para cadastro pelo Console Firebase: ${user.uid}`);
      document.querySelector('#platform-signout-login').hidden = false;
      return;
    }
    login.hidden = true;
    content.hidden = false;
    document.querySelector('#platform-user').textContent = user.email || 'Administração';
    bannerMessage.textContent = 'Acesso interno autorizado.';
    void loadBriefings();

    const [shopsSnapshot, appointmentsSnapshot] = await Promise.all([
      getDocs(collection(db, 'barbershops')),
      getDocs(query(collectionGroup(db, 'appointments'), orderBy('createdAt', 'desc'), limit(50))),
    ]);
    const shops = await Promise.all(shopsSnapshot.docs.map(async (item) => {
      const shop = { id: item.id, ...item.data() };
      const profile = await getDoc(doc(db, 'publicSites', shop.slug));
      return { ...shop, name: profile.data()?.name ?? shop.slug, chooseBarber:profile.data()?.config?.recursos?.escolherBarbeiro === true };
    }));
    const recentAppointments = appointmentsSnapshot.docs;
    const appointmentCount = recentAppointments.length;
    document.querySelector('#platform-stats').innerHTML = `<article><span>Barbearias</span><b>${shops.length}</b><small>Contas cadastradas</small></article><article><span>Pedidos recentes</span><b>${appointmentCount}</b><small>Até 50 pedidos de todas as barbearias</small></article><article><span>Sites publicados</span><b>${shops.filter((shop) => shop.status === 'published').length}</b><small>Vitrines públicas</small></article>`;
    const shopNames = new Map(shops.map((shop) => [shop.slug, shop.name]));
    const teamShops = new Set(shops.filter(({chooseBarber})=>chooseBarber).map(({slug})=>slug));
    pagedList({
      prefix: 'shop', box: shopsBox, items: shops, fields: (shop) => [shop.name, shop.slug],
      status: (shop) => shop.status, empty: 'Nenhuma barbearia cadastrada ainda.',
      render: (shop) => `<article class="platform-item"><div><b>${escape(shop.name)}</b><p>${escape(shop.slug)}</p></div>${badge(shop.status)}<details><summary>Detalhes</summary><p>Identificador do responsável: ${escape(shop.ownerUid)}</p></details><a class="text-link" href="site.html?slug=${escape(encodeURIComponent(shop.slug))}${shop.status === 'published' ? '' : '&amp;preview=1'}">${shop.status === 'published' ? 'Abrir site' : 'Ver prévia'}</a></article>`,
    });
    pagedList({
      prefix: 'request', box: appointmentsBox, items: recentAppointments.map((item) => item.data()),
      fields: (item) => [item.customerName, item.slug, shopNames.get(item.slug), item.serviceSnapshot?.name],
      status: appointmentStatus, empty: 'Ainda não há pedidos de horário.',
      render: (item) => {
        const date = item.requestedDate?.split('-').reverse().join('/');
        const description = [shopNames.get(item.slug) || item.slug, item.serviceSnapshot?.name, teamShops.has(item.slug) ? item.barberSnapshot?.name : ''].filter(Boolean).join(' · ');
        return `<article class="platform-item"><div><b>${escape(item.customerName)}</b><p>${escape(description)}</p><time>${escape([date, item.requestedTime].filter(Boolean).join(' às '))}</time></div>${badge(appointmentStatus(item))}<details><summary>Ver contato</summary><p>${escape(item.customerPhone || 'Telefone indisponível')}</p></details></article>`;
      },
    });
  } catch (error) {
    loadingUid = '';
    showMessage(error.code === 'permission-denied'
      ? 'A conta está autorizada, mas as regras do Firestore precisam ser publicadas.'
      : 'Não foi possível carregar a administração. Tente novamente.');
  }
}

try {
  const result = await getRedirectResult(auth);
  if (result?.user) await renderPlatform(result.user);
} catch {
  showMessage('Falha ao concluir o login. Tente novamente.');
}

onAuthStateChanged(auth, renderPlatform);

document.querySelector('#platform-google').addEventListener('click', async () => {
  try {
    await signInWithRedirect(auth, new GoogleAuthProvider());
  } catch {
    showMessage('Não foi possível iniciar o login. Confira os domínios autorizados do Firebase.');
  }
});

document.querySelector('#platform-email-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await signInWithEmailAndPassword(auth, document.querySelector('#platform-email').value.trim(), document.querySelector('#platform-password').value);
  } catch {
    button.disabled = false;
    showMessage('Não foi possível entrar. Confira o e-mail e a senha.');
  }
});

document.querySelector('#platform-signout').addEventListener('click', async () => {
  await signOut(auth);
  location.reload();
});

document.querySelector('#platform-signout-login').addEventListener('click', async () => {
  await signOut(auth);
  location.reload();
});
