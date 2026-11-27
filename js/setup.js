import { auth, db } from './firebase.js';
import { isPlatformAdmin } from './platform-access.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collection, doc, getDoc, serverTimestamp, writeBatch } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const demoMode = new URLSearchParams(location.search).get('demo') === '1';
const currentUser = await new Promise((resolve) => {
  const unsubscribe = onAuthStateChanged(auth, (user) => { unsubscribe(); resolve(user); });
});
let platformAdmin = false;
let accessUnavailable = false;
if (currentUser && !demoMode) {
  try { platformAdmin = await isPlatformAdmin(currentUser); }
  catch { accessUnavailable = true; }
}
if (platformAdmin) {
  location.replace('admin-cortecerto.html');
} else if (accessUnavailable) {
  const form = document.querySelector('main form');
  form.removeAttribute('aria-busy');
  for (const field of form.elements) field.disabled = true;
  const error = document.createElement('p');
  error.setAttribute('role', 'alert');
  error.textContent = 'Não foi possível conferir o acesso. Atualize a página para tentar novamente.';
  form.before(error);
} else if (!currentUser && !demoMode) {
  location.replace('admin-login.html?mode=signup');
} else {
  const editingShopId = new URLSearchParams(location.search).get('shopId');
  const KEY = demoMode ? 'cortecerto.demo.v1' : `cortecerto.owner.draft.${currentUser?.uid || 'unknown'}${editingShopId ? '.' + editingShopId : ''}`;
  const nextStep = (page) => page + (editingShopId ? '?shopId=' + encodeURIComponent(editingShopId) : demoMode ? '?demo=1' : '');
  const back = document.querySelector('.setup-actions a');
  if (back) back.href = nextStep(editingShopId && document.querySelector('#appearance-form')
    ? 'configurar-negocio.html' : back.getAttribute('href'));
  const read = () => {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
  };
  const write = (draft) => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...draft, version: 1, mode: demoMode ? 'local-demo' : 'owner-draft', updatedAt: new Date().toISOString() }));
      return true;
    } catch {
      const error = document.querySelector('#setup-error');
      if (error) { error.textContent = 'Não foi possível salvar neste navegador. Verifique o espaço disponível e tente novamente.'; error.hidden = false; }
      return false;
    }
  };
  const slugify = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 45);
  const draft = read();
  let editingStatus = 'draft';
  let editingUnavailable = false;
  let existingBarbers = [];
  if (editingShopId && currentUser) {
    try {
      const shopSnapshot = await getDoc(doc(db, 'barbershops', editingShopId));
      const profileSnapshot = shopSnapshot.exists() ? await getDoc(doc(db, 'publicSites', shopSnapshot.data().slug)) : null;
      if (!shopSnapshot.exists() || !profileSnapshot?.exists()) throw new Error('Barbearia não encontrada.');
      const profile = profileSnapshot.data();
      editingStatus = profile.status;
      existingBarbers = (profile.barbers || []).filter(({id}) => id !== 'any');
      if (!draft.shop) {
        draft.shop = { ...profile, barbers: existingBarbers.map(({name}) => name) };
        write(draft);
      }
    } catch {
      editingUnavailable = true;
      window.location.replace('admin-login.html');
    }
  }
  const businessForm = document.querySelector('#business-form');
  const servicesForm = document.querySelector('#services-form');
  const appearanceForm = document.querySelector('#appearance-form');
  if (editingShopId && (businessForm || appearanceForm)) {
    document.querySelector('.stepper').hidden = true;
    document.querySelector('.setup-card .eyebrow').textContent = businessForm ? 'DADOS DO SITE' : 'APARÊNCIA DO SITE';
  }

  if (businessForm) {
    if (editingShopId) {
      businessForm.querySelector('[type="submit"]').textContent = 'Continuar para aparência';
    }
    const shop = draft.shop || {};
    const teamEnabled = shop.config?.recursos?.escolherBarbeiro === true;
    document.querySelector('#setup-team').hidden = !teamEnabled;
    for (const [id, value] of Object.entries({ 'shop-name': shop.name, description: shop.description, city: shop.city || 'Manaus', neighborhood: shop.neighborhood, address: shop.address, phone: shop.phone, hours: shop.hours, barbers: Array.isArray(shop.barbers) ? shop.barbers.map((barber) => typeof barber === 'string' ? barber : barber.name).join('\n') : '' })) {
      const input = document.getElementById(id); if (input && value) input.value = value;
    }
    businessForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const data = new FormData(businessForm);
      const name = String(data.get('shopName') || '').trim();
      const city = String(data.get('city') || '').trim();
      if (slugify(name).length < 3 || !city) return;
      const barbers = teamEnabled ? String(data.get('barbers') || '').split('\n').map((name) => name.trim()).filter(Boolean).slice(0, 20) : (shop.barbers || []);
      draft.shop = { ...(draft.shop || {}), name, slug: editingShopId ? draft.shop?.slug : slugify(name), description: String(data.get('description') || '').trim() || 'Atendimento próximo e cuidado em cada detalhe.', city, neighborhood: String(data.get('neighborhood') || '').trim(), location: `BARBEARIA · ${city.toLocaleUpperCase('pt-BR')}`, address: [String(data.get('address') || '').trim(), city].filter(Boolean).join(', '), phone: String(data.get('phone') || '').trim(), hours: String(data.get('hours') || '').trim() || 'Segunda a sábado · 09h às 19h', barbers };
      if (write(draft)) window.location.href = nextStep(editingShopId ? 'configurar-aparencia.html' : 'configurar-servicos.html');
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
    const PRESETS = {
      degrade: { name: 'Corte Degradê', description: 'Degradê na régua, navalhado e acabamento.', price: 40 },
      social: { name: 'Corte Social', description: 'Corte tradicional alinhado na tesoura e máquina.', price: 35 },
      barba: { name: 'Barba Alinhada', description: 'Desenho de barba com toalha quente e pós-barba.', price: 30 },
      combo: { name: 'Combo Corte + Barba', description: 'Cabelo e barba completos no capricho.', price: 65 },
      pezinho: { name: 'Pezinho / Acabamento', description: 'Alinhamento de contornos e nuca.', price: 20 },
      sobrancelha: { name: 'Sobrancelha', description: 'Limpeza e alinhamento na navalha.', price: 15 },
    };
    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset;
        const model = PRESETS[key];
        if (!model) return;
        if (services.length >= 8) {
          const error = document.querySelector('#setup-error');
          error.textContent = 'Você pode adicionar até 8 serviços.';
          error.hidden = false;
          return;
        }
        if (services.length === 1 && !services[0].name.trim() && (Number(services[0].price) === 0 || !services[0].price)) {
          services[0] = { ...model };
        } else {
          services.push({ ...model });
        }
        render();
        editor.querySelector('.service-edit-row:last-of-type input')?.focus();
      });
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
      if (write(draft)) window.location.href = nextStep('configurar-aparencia.html');
    });
  }

  if (appearanceForm) {
    const shop = draft.shop || {};
    const tagline = document.querySelector('#tagline');
    tagline.value = shop.tagline || '';
    const selectedAccent = shop.accent || '#d1ff62';
    const radio = appearanceForm.querySelector(`input[name="accent"][value="${selectedAccent}"]`);
    if (radio) radio.checked = true;
    appearanceForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(appearanceForm);
      draft.shop = { ...shop, accent: String(data.get('accent') || '#d1ff62'), tagline: String(data.get('tagline') || '').trim() || 'Corte no capricho. Do seu jeito.' };
      if (!write(draft)) return;
      if (demoMode) {
        window.location.href = `site.html?demo=1&b=${encodeURIComponent(draft.shop.slug || 'minha-barbearia')}`;
        return;
      }
      const button = appearanceForm.querySelector('[type="submit"]');
      const error = document.querySelector('#setup-error');
      button.disabled = true;
      button.textContent = 'Salvando sua barbearia…';
      error.hidden = true;
      try {
        const shopRef = editingShopId ? doc(db, 'barbershops', editingShopId) : doc(collection(db, 'barbershops'));
        const siteRef = doc(db, 'publicSites', draft.shop.slug);
        const memberRef = doc(db, 'barbershops', shopRef.id, 'members', currentUser.uid);
        const services = (draft.shop.services || []).map((service) => ({ ...service, id: service.id || crypto.randomUUID() }));
        const barbers = (draft.shop.barbers || []).map((name) => {
          const index = existingBarbers.findIndex((barber) => barber.name === name);
          const [existing] = index < 0 ? [] : existingBarbers.splice(index, 1);
          return { id: existing?.id || crypto.randomUUID(), name };
        });
        if (barbers.length === 0) barbers.push({ id: 'any', name: 'Sem preferência' });
        const batch = writeBatch(db);
        const profile = {
          shopId: shopRef.id, slug: draft.shop.slug, status: editingShopId ? editingStatus : 'draft',
          name: draft.shop.name, description: draft.shop.description, city: draft.shop.city,
          neighborhood: draft.shop.neighborhood || '', address: draft.shop.address || '',
          phone: draft.shop.phone || '', tagline: draft.shop.tagline, accent: draft.shop.accent,
          hours: draft.shop.hours || 'Segunda a sábado · 09h às 19h',
          ...(!editingShopId && {services, serviceIds: services.map((service) => service.id)}),
          barbers,
          barberIds: barbers.map((barber) => barber.id), updatedAt: serverTimestamp(),
        };
        if (editingShopId) {
          batch.update(shopRef, { updatedAt: serverTimestamp() });
          batch.update(siteRef, profile);
        } else {
          batch.set(shopRef, { ownerUid: currentUser.uid, slug: draft.shop.slug, status: 'draft', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
          batch.set(memberRef, { role: 'owner', active: true, createdAt: serverTimestamp() });
          batch.set(siteRef, profile);
        }
        await batch.commit();
        if (editingShopId) localStorage.removeItem(KEY);
        window.location.href = editingShopId
          ? `admin.html?shopId=${encodeURIComponent(editingShopId)}`
          : `site.html?slug=${encodeURIComponent(draft.shop.slug)}&preview=1`;
      } catch (saveError) {
        button.disabled = false;
        button.textContent = 'Ver meu site →';
        error.textContent = saveError.code === 'permission-denied'
          ? 'Não foi possível salvar com esta conta. Confira o acesso à barbearia ou tente outro link.'
          : saveError.code === 'already-exists'
            ? 'Este link já está em uso. Volte e escolha outro nome para sua barbearia.'
            : 'Não foi possível salvar a barbearia. Confira sua conexão e tente novamente.';
        error.hidden = false;
      }
    });
  }
  const activeForm = businessForm || servicesForm || appearanceForm;
  if (activeForm && !editingUnavailable) {
    activeForm.removeAttribute('aria-busy');
    activeForm.querySelector('button[type="submit"]').disabled = false;
  }
}
