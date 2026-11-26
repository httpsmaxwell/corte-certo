(() => {
  const KEY = 'cortecerto.demo.v1';
  const read = () => {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
  };
  const write = (draft) => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...draft, version: 1, mode: 'local-demo', updatedAt: new Date().toISOString() }));
      return true;
    } catch {
      const error = document.querySelector('#setup-error');
      if (error) { error.textContent = 'Não foi possível salvar neste navegador. Verifique o espaço disponível e tente novamente.'; error.hidden = false; }
      return false;
    }
  };
  const slugify = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 45);
  const draft = read();
  const businessForm = document.querySelector('#business-form');
  const servicesForm = document.querySelector('#services-form');
  const appearanceForm = document.querySelector('#appearance-form');

  if (businessForm) {
    const shop = draft.shop || {};
    for (const [id, value] of Object.entries({ 'shop-name': shop.name, description: shop.description, city: shop.city || 'Manaus', neighborhood: shop.neighborhood, address: shop.address, phone: shop.phone })) {
      const input = document.getElementById(id); if (input && value) input.value = value;
    }
    businessForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const data = new FormData(businessForm);
      const name = String(data.get('shopName') || '').trim();
      const city = String(data.get('city') || '').trim();
      if (slugify(name).length < 3 || !city) return;
      draft.shop = { ...(draft.shop || {}), name, slug: slugify(name), description: String(data.get('description') || '').trim() || 'Atendimento próximo e cuidado em cada detalhe.', city, neighborhood: String(data.get('neighborhood') || '').trim(), location: `BARBEARIA · ${city.toLocaleUpperCase('pt-BR')}`, address: [String(data.get('address') || '').trim(), city].filter(Boolean).join(', '), phone: String(data.get('phone') || '').trim() };
      if (write(draft)) window.location.href = 'configurar-servicos.html';
    });
  }

  if (servicesForm) {
    const editor = document.querySelector('#service-editor');
    const seed = [
      { name: 'Corte clássico', description: 'Corte personalizado com acabamento.', price: 45 },
      { name: 'Barba completa', description: 'Cuidado e acabamento com toalha quente.', price: 35 },
      { name: 'Corte + barba', description: 'O combo completo para renovar o visual.', price: 70 },
    ];
    const services = Array.isArray(draft.shop?.services) && draft.shop.services.length ? draft.shop.services : seed;
    const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
    const render = () => {
      editor.innerHTML = services.map((service, index) => `<fieldset class="service-edit-row"><legend>Serviço ${index + 1}</legend><button class="remove-service" type="button" data-remove="${index}" aria-label="Remover serviço ${index + 1}">×</button><div class="service-edit-fields"><label>Nome<input data-field="name" data-index="${index}" value="${esc(service.name)}" maxlength="60" required></label><label>Preço (R$)<input data-field="price" data-index="${index}" type="number" min="0" max="9999" step="0.01" value="${Number(service.price) || 0}" required></label><label class="service-description">Descrição<input data-field="description" data-index="${index}" value="${esc(service.description)}" maxlength="100" placeholder="Uma descrição curta"></label></div></fieldset>`).join('');
    };
    render();
    editor.addEventListener('input', (event) => {
      const input = event.target.closest('[data-field]'); if (!input) return;
      const service = services[Number(input.dataset.index)];
      service[input.dataset.field] = input.dataset.field === 'price' ? Number(input.value) : input.value;
    });
    editor.addEventListener('click', (event) => {
      const button = event.target.closest('[data-remove]'); if (!button || services.length <= 1) return;
      services.splice(Number(button.dataset.remove), 1); render();
    });
    document.querySelector('#add-service').addEventListener('click', () => {
      if (services.length >= 8) { const error = document.querySelector('#setup-error'); error.textContent = 'Na demonstração, você pode adicionar até 8 serviços.'; error.hidden = false; return; }
      services.push({ name: '', description: '', price: 0 }); render();
      editor.querySelector('.service-edit-row:last-of-type input').focus();
    });
    servicesForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (services.some((service) => !String(service.name).trim() || !Number.isFinite(Number(service.price)))) {
        const error = document.querySelector('#setup-error'); error.textContent = 'Preencha o nome e o preço de cada serviço.'; error.hidden = false; return;
      }
      draft.shop = { ...(draft.shop || {}), services: services.map((service) => ({ ...service, name: String(service.name).trim(), description: String(service.description || '').trim(), price: Number(service.price) })) };
      if (write(draft)) window.location.href = 'configurar-aparencia.html';
    });
  }

  if (appearanceForm) {
    const shop = draft.shop || {};
    const tagline = document.querySelector('#tagline');
    tagline.value = shop.tagline || '';
    const selectedAccent = shop.accent || '#d1ff62';
    const radio = appearanceForm.querySelector(`input[name="accent"][value="${selectedAccent}"]`);
    if (radio) radio.checked = true;
    appearanceForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const data = new FormData(appearanceForm);
      draft.shop = { ...shop, accent: String(data.get('accent') || '#d1ff62'), tagline: String(data.get('tagline') || '').trim() || 'Corte no capricho. Do seu jeito.' };
      if (write(draft)) window.location.href = `site.html?demo=1&b=${encodeURIComponent(draft.shop.slug || 'minha-barbearia')}`;
    });
  }
})();
