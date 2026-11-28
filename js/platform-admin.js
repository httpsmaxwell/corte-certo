import { GoogleAuthProvider, getRedirectResult, onAuthStateChanged, signInWithEmailAndPassword, signInWithRedirect, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, startAfter } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { auth, db } from './firebase.js';
import {isTrackingToken, stages, statusEndpoint, trackingUrl} from './briefing-tracking.js';
import {whatsappLink} from './briefing-whatsapp.js';

const login = document.querySelector('#platform-login');
const content = document.querySelector('#platform-content');
const message = document.querySelector('#platform-auth-message');
const signout = document.querySelector('#platform-signout');
let loadingUid = '';

function showMessage(text) {
  message.textContent = text;
  message.hidden = false;
}

const paletteNames = {
  green:'Verde garrafa e marfim', ivory:'Grafite e marfim', gold:'Preto e ouro fosco', mono:'Chumbo e prata', later:'A definir',
};
const reais = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'});

function briefingText(data) {
  const lines = [];
  const add = (label, value) => {
    if (typeof value === 'string' && value.trim()) lines.push(`${label}: ${value.trim()}`);
  };
  add('Barbearia', data.shopName);
  add('Nome desejado para o link', data.preferredSlug);
  add('Frase de apresentação', data.slogan);
  add('Paleta do site', paletteNames[data.theme] ?? data.theme);
  add('Responsável', data.ownerName);
  add('WhatsApp', data.whatsapp);
  add('Instagram', data.instagram);
  add('Endereço', data.address);
  add('Google Maps', data.mapsLink);
  const hours = (data.hours ?? []).map(({day,open,close}) => `- ${day}: ${open} às ${close}`);
  if (hours.length) lines.push('', 'Horários de atendimento', ...hours);
  if (data.lunch) add('Intervalo para almoço', `${data.lunch.start} às ${data.lunch.end}`);
  add('Confirmação de agendamentos', {manual:'A barbearia aprova cada pedido',auto:'Automática nos horários livres'}[data.approval]);
  const services = (data.services ?? []).map(({name,price,duration}) =>
    `- ${name} · ${reais.format(price)} · ${duration} min`);
  if (services.length) lines.push('', 'Serviços', ...services, '');
  add('Equipe', data.barbers);
  add('Comodidades', data.amenities?.join(', '));
  add('Observações', data.extras);
  if (data.hasLogo) lines.push('Logo: informada na prévia. Solicitar o arquivo pelo WhatsApp.');
  if (data.photoCount) lines.push(`Fotos: ${data.photoCount} na prévia. Solicitar os arquivos pelo WhatsApp.`);
  return lines.join('\n').trim();
}

async function loadBriefings(after) {
  const status = document.querySelector('#platform-briefing-status');
  const list = document.querySelector('#platform-briefings');
  const more = document.querySelector('#platform-briefing-more');
  more.disabled = true;
  status.textContent = 'Carregando cadastros…';
  try {
    const page = query(collection(db, 'briefings'), orderBy('createdAt', 'desc'), ...(after ? [startAfter(after)] : []), limit(51));
    const snapshot = await getDocs(page);
    if (!after) list.replaceChildren();
    const records = snapshot.docs.slice(0, 50);
    for (const record of records) {
      const data = record.data();
      const {createdAt, trackingToken, status:currentStatus, siteUrl} = data;
      const card = document.createElement('details');
      card.className = 'platform-briefing';
      const title = document.createElement('summary');
      title.textContent = [data.shopName, createdAt?.toDate().toLocaleDateString('pt-BR', {timeZone:'America/Manaus'})].filter(Boolean).join(' · ');
      const briefing = document.createElement('textarea');
      briefing.readOnly = true;
      briefing.rows = 10;
      briefing.setAttribute('aria-label', 'Ficha da barbearia');
      briefing.value = briefingText(data);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button button-primary';
      button.textContent = 'Copiar ficha';
      const copyFeedback = document.createElement('p');
      copyFeedback.className = 'platform-feedback';
      copyFeedback.setAttribute('role','status');
      copyFeedback.hidden = true;
      button.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(briefing.value);
          copyFeedback.textContent = 'Ficha copiada.';
        } catch {
          briefing.focus();
          briefing.select();
          copyFeedback.textContent = 'O texto foi selecionado. Use a opção Copiar do seu aparelho.';
        }
        copyFeedback.hidden = false;
      });
      const delivery = document.createElement('details');
      delivery.className = 'platform-delivery';
      const deliveryTitle = document.createElement('summary');
      deliveryTitle.textContent = 'Andamento e entrega';
      delivery.append(deliveryTitle, trackingControls(record.id, data, {trackingToken, currentStatus, siteUrl}));
      const body = document.createElement('div');
      body.className = 'platform-briefing-body';
      body.append(briefing, button, copyFeedback, delivery, deletionControl(record.id, data.shopName, card));
      card.append(title, body);
      list.append(card);
    }
    more.hidden = snapshot.size <= 50;
    more.onclick = () => loadBriefings(records.at(-1));
    status.textContent = list.childElementCount ? '' : 'Nenhum cadastro recebido ainda.';
  } catch {
    status.textContent = 'Não foi possível carregar os cadastros. Atualize a página para tentar de novo.';
  } finally {
    more.disabled = false;
  }
}

function deletionControl(id, shopName, card) {
  const actions = document.createElement('div');
  actions.className = 'platform-delete';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button button-outline';
  button.textContent = 'Excluir solicitação';
  const feedback = document.createElement('p');
  feedback.className = 'platform-feedback';
  feedback.setAttribute('role','status');
  button.onclick = async () => {
    if (!window.confirm(`Excluir a solicitação de ${shopName}? Os dados serão apagados e o link de acompanhamento deixará de funcionar.`)) return;
    button.disabled = true;
    feedback.textContent = 'Excluindo…';
    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch(statusEndpoint, {
        method:'DELETE',
        headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
        body:JSON.stringify({id}),
      });
      if (!response.ok && response.status !== 404) throw new Error('Falha ao excluir');
      const next = card.nextElementSibling ?? card.previousElementSibling;
      card.remove();
      const status = document.querySelector('#platform-briefing-status');
      status.textContent = 'Solicitação excluída.';
      status.tabIndex = -1;
      (next?.querySelector('summary') ?? status).focus();
    } catch {
      feedback.textContent = 'Não foi possível excluir a solicitação. Tente de novo.';
    } finally {
      button.disabled = false;
    }
  };
  actions.append(button, feedback);
  return actions;
}

function trackingControls(id, {shopName, whatsapp}, {trackingToken, currentStatus, siteUrl}) {
  const form = document.createElement('form');
  form.className = 'platform-tracking';
  const stageLabel = document.createElement('label');
  stageLabel.textContent = 'Andamento do site';
  const stage = document.createElement('select');
  for (const [key, name] of Object.entries(stages)) stage.add(new Option(name, key));
  stage.value = Object.hasOwn(stages, currentStatus) ? currentStatus : 'received';
  stageLabel.append(stage);
  const urlLabel = document.createElement('label');
  urlLabel.textContent = 'Endereço do site publicado';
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
  save.textContent = 'Salvar andamento';
  const feedback = document.createElement('p');
  feedback.setAttribute('role', 'status');
  const resend = document.createElement('a');
  resend.className = 'button button-outline';
  resend.target = '_blank';
  resend.rel = 'noopener noreferrer';
  const setWhatsApp = (token, publishedUrl) => {
    resend.hidden = !isTrackingToken(token) || !/^\d{10,11}$/.test(whatsapp);
    if (!resend.hidden) {
      resend.textContent = publishedUrl ? 'Abrir mensagem de entrega no WhatsApp' : 'Abrir mensagem de acompanhamento no WhatsApp';
      resend.href = whatsappLink('55' + whatsapp, {
        greeting: publishedUrl ? 'Olá! Terminei de montar seu site.' : 'Olá! Separei o endereço para você acompanhar seu pedido.',
        details: [['Seu site', [['Barbearia', shopName]]]],
        links: [['Site pronto', publishedUrl], ['Acompanhar pedido', trackingUrl(token)]],
        closing: 'Se tiver alguma dúvida, me chama por aqui.',
      });
    }
  };
  setWhatsApp(trackingToken, currentStatus === 'ready' ? siteUrl : '');
  if (resend.hidden && !trackingToken) feedback.textContent = 'Salve o andamento para gerar o endereço de acompanhamento.';
  form.onsubmit = async (event) => {
    event.preventDefault();
    save.disabled = true;
    feedback.textContent = 'Salvando…';
    try {
      const token = await auth.currentUser.getIdToken();
      const currentStage = stage.value;
      const publishedUrl = currentStage === 'ready' ? url.value.trim() : '';
      const response = await fetch(statusEndpoint, {
        method:'PATCH',
        headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
        body:JSON.stringify({id, status:currentStage, siteUrl:publishedUrl}),
      });
      if (response.status === 400) {
        feedback.textContent = 'Para marcar como pronto, informe o endereço completo do site.';
        return;
      }
      if (!response.ok) throw new Error('Falha ao salvar');
      setWhatsApp((await response.json()).token, publishedUrl);
      feedback.textContent = 'Andamento salvo.';
    } catch {
      feedback.textContent = 'Não foi possível salvar o andamento. Tente novamente.';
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
      showMessage('Esta conta não tem acesso administrativo.');
      document.querySelector('#platform-signout-login').hidden = false;
      return;
    }
    login.hidden = true;
    content.hidden = false;
    signout.hidden = false;
    await loadBriefings();
  } catch (error) {
    loadingUid = '';
    showMessage('Não foi possível verificar o acesso. Atualize a página para tentar de novo.');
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

signout.addEventListener('click', async () => {
  await signOut(auth);
  location.reload();
});

document.querySelector('#platform-signout-login').addEventListener('click', async () => {
  await signOut(auth);
  location.reload();
});
