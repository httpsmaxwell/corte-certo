(() => {
  const STORAGE_KEY = 'cortecerto.demo.v1';
  const params = new URLSearchParams(window.location.search);
  const demo = params.get('demo') === '1';
  const saved = localStorage.getItem(STORAGE_KEY);
  let account = null;
  try { account = saved ? JSON.parse(saved) : null; } catch { account = null; }

  const sample = {
    shop: {
      name: 'Norte Barber',
      location: 'BARBEARIA · MANAUS',
      description: 'Um bom corte muda o dia. Apareça para tomar um café e sair de visual novo.',
      address: 'Manaus, AM',
      hours: 'Segunda a sábado · 09h às 19h',
      barbers: ['Rafael', 'Lucas', 'Gabriel'],
      services: [
        { name: 'Corte clássico', description: 'Corte personalizado com acabamento na régua.', price: 45 },
        { name: 'Barba completa', description: 'Toalha quente, cuidado e acabamento.', price: 35 },
        { name: 'Corte + barba', description: 'O combo completo para renovar o visual.', price: 70 },
        { name: 'Corte infantil', description: 'Cuidado e paciência para os pequenos.', price: 35 },
      ],
    },
  };
  const shop = demo && account?.shop ? account.shop : sample.shop;
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const safeName = escapeHtml(shop.name);
  if (shop.accent) document.documentElement.style.setProperty('--accent', shop.accent);
  document.title = `${shop.name} — site demonstrativo CorteCerto`;
  document.querySelector('#public-brand').innerHTML = `${safeName}<span>BARBEARIA</span>`;
  document.querySelector('#footer-brand').innerHTML = `${safeName}<span>BARBEARIA</span>`;
  document.querySelector('#public-location').textContent = shop.location || 'BARBEARIA · MANAUS';
  const publicTitle = document.querySelector('#public-title');
  if (shop.tagline) publicTitle.textContent = shop.tagline;
  else publicTitle.innerHTML = `${safeName}.<br><em>Do seu jeito.</em>`;
  document.querySelector('#public-description').textContent = shop.description;
  document.querySelector('#about-copy').textContent = shop.description;
  document.querySelector('#public-address').textContent = shop.address || [shop.neighborhood, shop.city].filter(Boolean).join(', ') || 'Manaus, AM';
  document.querySelector('#hours-copy').textContent = shop.hours || 'Segunda a sábado · 09h às 19h';
  if (demo) document.querySelector('#demo-banner').hidden = false;

  const serviceList = document.querySelector('#service-list');
  const select = document.querySelector('#booking-service');
  (shop.services || []).forEach((service) => {
    const item = document.createElement('article');
    item.className = 'service-item';
    item.innerHTML = `<div><h3>${escapeHtml(service.name)}</h3><p>${escapeHtml(service.description)}</p></div><strong>${Number(service.price).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong>`;
    serviceList.append(item);
    const option = document.createElement('option');
    option.value = service.name;
    option.textContent = service.name;
    select.append(option);
  });

  const barberSelect = document.querySelector('#booking-barber');
  (shop.barbers || ['Rafael', 'Lucas', 'Gabriel']).forEach((barber) => {
    const option = document.createElement('option');
    option.value = barber;
    option.textContent = barber;
    barberSelect.append(option);
  });

  const timeOptions = document.querySelector('#time-options');
  const timeInput = document.querySelector('#booking-time');
  const timeError = document.querySelector('#time-error');
  ['09:00', '09:30', '10:30', '11:00', '14:00', '15:30'].forEach((time, index) => {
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
    // Demo schedule only: the slots are illustrative and are not checked against a live agenda.
    if (index === 2) button.dataset.example = 'popular';
    timeOptions.append(button);
  });

  const dateInput = document.querySelector('#booking-date');
  const today = new Date();
  dateInput.min = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  document.querySelector('#booking-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!timeInput.value) {
      timeError.hidden = false;
      timeOptions.querySelector('.time-option')?.focus();
      return;
    }
    const request = {
      service: select.value,
      barber: barberSelect.value,
      date: dateInput.value,
      time: timeInput.value,
      shop: shop.name,
      demo: true,
    };
    try { localStorage.setItem('cortecerto.booking.demo.v1', JSON.stringify(request)); } catch { /* The login screen still explains that auth is not active. */ }
    window.location.href = 'cliente-login.html?demo=1';
  });
})();
