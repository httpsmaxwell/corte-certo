(() => {
  const STORAGE_KEY = 'cortecerto.demo.v1';
  const form = document.querySelector('#signup-form');
  const errorBox = document.querySelector('#form-error');

  function slugify(value) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 45);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    errorBox.hidden = true;
    const values = new FormData(form);
    const shopName = String(values.get('shopName') || '').trim();
    const ownerName = String(values.get('ownerName') || '').trim();
    const email = String(values.get('email') || '').trim();
    const slug = slugify(shopName);
    if (!shopName || !ownerName || !email || slug.length < 3) {
      errorBox.textContent = 'Confira os dados e use um nome de barbearia com pelo menos 3 caracteres.';
      errorBox.hidden = false;
      return;
    }

    const demo = {
      version: 1,
      ownerName,
      email,
      shop: {
        name: shopName,
        slug,
        location: 'BARBEARIA · MANAUS',
        description: 'Atendimento próximo, ambiente confortável e aquele cuidado que faz diferença.',
        address: 'Manaus, AM',
        phone: '',
        hours: 'Segunda a sábado · 09h às 19h',
        services: [
          { name: 'Corte clássico', description: 'Corte personalizado com acabamento na régua.', price: 45 },
          { name: 'Barba completa', description: 'Toalha quente, cuidado e acabamento.', price: 35 },
          { name: 'Corte + barba', description: 'O combo completo para renovar o visual.', price: 70 },
          { name: 'Corte infantil', description: 'Cuidado e paciência para os pequenos.', price: 35 },
        ],
      },
      createdAt: new Date().toISOString(),
      mode: 'local-demo',
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(demo));
    window.location.href = `site.html?b=${encodeURIComponent(slug)}&demo=1`;
  });
})();
