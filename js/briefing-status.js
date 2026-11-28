import {isTrackingToken, stages, statusEndpoint} from './briefing-tracking.js';
import {renderBriefingSummary} from './briefing-summary.js';

const message = document.querySelector('#tracking-message');
const details = document.querySelector('#tracking-details');
const site = document.querySelector('#tracking-site');
const retry = document.querySelector('#tracking-retry');
const briefing = document.querySelector('#tracking-briefing');
const summary = document.querySelector('#tracking-summary');

async function loadStatus() {
  const token = location.hash.slice(1);
  details.hidden = retry.hidden = briefing.hidden = true;
  summary.replaceChildren();
  message.hidden = false;
  message.textContent = 'Buscando seu pedido…';
  try {
    const response = isTrackingToken(token) && await fetch(statusEndpoint, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({token, includeBriefing:true}),
    });
    if (location.hash.slice(1) !== token) return;
    if (!response || response.status === 404) {
      message.textContent = 'Pedido não encontrado. Confira o link recebido ou peça um novo pelo WhatsApp.';
      return;
    }
    if (!response.ok) throw new Error('Falha no acompanhamento');
    const data = await response.json();
    if (location.hash.slice(1) !== token) return;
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
    const waReminder = document.querySelector('#tracking-whatsapp-reminder');
    if (waReminder) {
      const shop = data.shopName || 'Minha Barbearia';
      const owner = data.briefing?.ownerName || 'Responsável';
      const url = location.href;
      const msg = `Olá, CorteCerto! Estou acompanhando o pedido do site da minha barbearia.\n\n💈 *Barbearia:* ${shop}\n👤 *Responsável:* ${owner}\n📋 *Link:* ${url}\n\nPode me dar uma previsão de quando fica pronto?`;
      waReminder.href = `https://wa.me/5592995252646?text=${encodeURIComponent(msg)}`;
      waReminder.hidden = false;
    }
    if (data.briefing) {
      renderBriefingSummary(summary, {...data.briefing, shopName:data.shopName});
      briefing.hidden = !summary.childElementCount;
    }
    details.hidden = false;
    message.hidden = true;
  } catch {
    if (location.hash.slice(1) !== token) return;
    message.textContent = 'Não foi possível carregar o status agora.';
    retry.hidden = false;
  }
}

retry.onclick = loadStatus;
window.addEventListener('hashchange', loadStatus);
window.addEventListener('pageshow', (event) => { if (event.persisted) void loadStatus(); });
void loadStatus();
