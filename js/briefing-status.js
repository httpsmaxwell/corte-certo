import {isTrackingToken, stages, statusEndpoint, trackingUrl} from './briefing-tracking.js';
import {briefingGroups, renderBriefingSummary} from './briefing-summary.js';
import {corteCertoPhone, whatsappLink} from './briefing-whatsapp.js';

const message = document.querySelector('#tracking-message');
const details = document.querySelector('#tracking-details');
const site = document.querySelector('#tracking-site');
const retry = document.querySelector('#tracking-retry');
const briefing = document.querySelector('#tracking-briefing');
const summary = document.querySelector('#tracking-summary');
let latestRequest = 0;

async function loadStatus() {
  const token = location.hash.slice(1);
  const request = ++latestRequest;
  const outdated = () => request !== latestRequest || location.hash.slice(1) !== token;
  details.hidden = retry.hidden = briefing.hidden = true;
  summary.replaceChildren();
  message.hidden = false;
  message.textContent = 'Buscando seu pedido…';
  try {
    const response = isTrackingToken(token) && await fetch(statusEndpoint, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({token, includeBriefing:true}),
    });
    if (outdated()) return;
    if (!response || response.status === 404) {
      message.textContent = 'Não encontrei seu pedido. Confira o endereço que recebeu ou fale comigo pelo WhatsApp.';
      return;
    }
    if (!response.ok) throw new Error('Falha no acompanhamento');
    const data = await response.json();
    if (outdated()) return;
    document.querySelector('#tracking-shop').textContent = data.shopName;
    const steps = Object.entries(stages).map(([key, label]) => {
      const item = document.createElement('li');
      item.textContent = label;
      if (key === data.status) item.setAttribute('aria-current', 'step');
      return item;
    });
    document.querySelector('#tracking-stages').replaceChildren(...steps);
    document.querySelector('#tracking-updated').textContent = data.updatedAt ? 'Atualizado em ' + new Intl.DateTimeFormat('pt-BR', {
      dateStyle:'short', timeStyle:'short', timeZone:'America/Manaus',
    }).format(new Date(data.updatedAt)) : '';
    site.hidden = data.status !== 'ready' || !data.siteUrl;
    if (site.hidden) site.removeAttribute('href');
    else site.href = data.siteUrl;
    const submitted = {...data.briefing, shopName:data.shopName};
    const waReminder = document.querySelector('#tracking-whatsapp-reminder');
    if (waReminder) {
      waReminder.href = whatsappLink(corteCertoPhone, {
        greeting: 'Olá! Tenho uma dúvida sobre o site que pedi.',
        details: briefingGroups(submitted).map(([,title,rows]) => [title, rows]),
        links: [['Acompanhar pedido', trackingUrl(token)]],
        closing: 'Pode me ajudar? Obrigado!',
      });
      waReminder.hidden = false;
    }
    if (data.briefing) {
      renderBriefingSummary(summary, submitted);
      briefing.hidden = !summary.childElementCount;
    }
    details.hidden = false;
    message.hidden = true;
  } catch {
    if (outdated()) return;
    message.textContent = 'Não consegui buscar o andamento agora. Tente novamente.';
    retry.hidden = false;
  }
}

retry.onclick = loadStatus;
window.addEventListener('hashchange', loadStatus);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void loadStatus(); });
window.addEventListener('pageshow', (event) => { if (event.persisted) void loadStatus(); });
void loadStatus();
