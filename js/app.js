const demo = document.querySelector('#landing-demo');
const tabs = [...demo.querySelectorAll('[role="tab"]')];
const panels = tabs.map((tab) => document.getElementById(tab.getAttribute('aria-controls')));
const ordersList = document.querySelector('#demo-orders');
const count = document.querySelector('#demo-order-count');
const simulate = document.querySelector('#demo-simulate');
const form = document.querySelector('#landing-demo-form');
const service = document.querySelector('#landing-demo-service');
const time = document.querySelector('#landing-demo-time');
const customer = document.querySelector('#landing-demo-name');
const phone = document.querySelector('#landing-demo-phone');
const submit = document.querySelector('#demo-submit');
const receipt = document.querySelector('#demo-receipt');
const customerStatus = document.querySelector('#landing-demo-client-status');
const seeOwner = document.querySelector('#demo-see-owner');
const announcement = document.querySelector('#demo-announcement');

const slots = ['09:00', '11:30', '14:00', '15:00', '16:30', '17:30', '18:00'];
const orders = [
  { name: 'Lucas', service: 'Corte degradê', time: '15:00', state: 'pending' },
  { name: 'Mateus', service: 'Barba', time: '16:30', state: 'confirmed' },
];
const sampleNames = ['Caio', 'Davi', 'Gabriel', 'João', 'Pedro', 'Samuel'];
const states = { pending: 'Pendente', confirmed: 'Confirmado', declined: 'Recusado' };
let lastCustomerOrder = null;
let simulated = 0;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function showTab(index, focus = false) {
  tabs.forEach((tab, tabIndex) => {
    const selected = tabIndex === index;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    panels[tabIndex].hidden = !selected;
  });
  if (focus) {
    tabs[index].focus({ preventScroll: true });
    tabs[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => showTab(index, true));
  tab.addEventListener('keydown', (event) => {
    const targets = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    showTab(targets[event.key], true);
  });
});

function availableSlots() {
  const busy = new Set(orders.filter((order) => order.state !== 'declined').map((order) => order.time));
  return slots.filter((slot) => !busy.has(slot));
}

function syncAvailability() {
  const previous = time.value;
  const available = availableSlots();
  const full = !available.length;
  time.replaceChildren(...available.map((slot) => new Option(slot)));
  if (full) time.add(new Option('Sem vagas', ''));
  if (available.includes(previous)) time.value = previous;
  time.disabled = submit.disabled = simulate.disabled = full;
  document.querySelector('#demo-owner-full').hidden = !full;
  document.querySelector('#demo-client-full').hidden = !full;
}

function updateReceipt() {
  if (!lastCustomerOrder) return;
  const { state, time: requestedTime } = lastCustomerOrder;
  receipt.hidden = false;
  receipt.dataset.state = state;
  if (state === 'pending') customerStatus.textContent = 'Pedido enviado. A barbearia ainda precisa aprovar.';
  else if (state === 'confirmed') customerStatus.textContent = 'Horário confirmado para amanhã, às ' + requestedTime + '.';
  else customerStatus.textContent = 'Pedido recusado. Você pode tentar outro horário.';
}

function updateCount() {
  count.textContent = orders.length + ' pedidos';
  const scroll = orders.length > 3;
  ordersList.toggleAttribute('data-scroll', scroll);
  ordersList.tabIndex = scroll ? 0 : -1;
}

function orderCard(order) {
  const row = element('article', 'demo-order');
  row.dataset.state = order.state;
  row.tabIndex = -1;
  const when = element('time', 'demo-order-time', order.time);
  when.dateTime = order.time;
  const info = element('div', 'demo-order-main');
  const heading = element('div', 'demo-order-heading');
  const name = element('strong', '', order.name);
  const badge = element('span', 'demo-badge', states[order.state]);
  badge.dataset.state = order.state;
  heading.append(name, badge);
  info.append(heading, element('p', '', order.service));
  row.append(when, info);

  if (order.state === 'pending') {
    const actions = element('div', 'demo-order-actions');
    for (const [label, decision, className] of [
      ['Aceitar', 'confirmed', 'demo-accept'],
      ['Recusar', 'declined', 'demo-decline'],
    ]) {
      const button = element('button', 'button ' + className, label);
      button.type = 'button';
      button.setAttribute('aria-label', label + ' pedido de ' + order.name);
      button.addEventListener('click', () => {
        order.state = decision;
        const updated = orderCard(order);
        row.replaceWith(updated);
        updated.focus({ preventScroll: true });
        syncAvailability();
        updateReceipt();
        announcement.textContent = 'Pedido de ' + order.name + ' ' + states[decision].toLocaleLowerCase('pt-BR') + '.';
      });
      actions.append(button);
    }
    row.append(actions);
  }
  return row;
}

function addOrder(name, chosenService, chosenTime) {
  const order = { name, service: chosenService, time: chosenTime, state: 'pending' };
  orders.unshift(order);
  ordersList.prepend(orderCard(order));
  ordersList.scrollTop = 0;
  updateCount();
  syncAvailability();
  return order;
}

simulate.addEventListener('click', () => {
  const [free] = availableSlots();
  if (!free) return;
  const name = sampleNames[simulated % sampleNames.length];
  simulated++;
  const order = addOrder(name, 'Corte + barba', free);
  if (simulate.disabled) ordersList.firstElementChild.focus({ preventScroll: true });
  announcement.textContent = 'Novo pedido de ' + order.name + ' para amanhã, às ' + order.time + '.';
});

for (const field of [customer, phone]) field.addEventListener('input', () => field.setCustomValidity(''));

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = customer.value.trim();
  const digits = phone.value.replace(/\D/g, '');
  if (!name) {
    customer.setCustomValidity('Informe um nome para o exemplo.');
    customer.reportValidity();
    return;
  }
  if (!/^(?:55)?[1-9]\d\d{8,9}$/.test(digits)) {
    phone.setCustomValidity('Informe um número com DDD, como o exemplo.');
    phone.reportValidity();
    return;
  }
  if (!availableSlots().includes(time.value)) return;
  lastCustomerOrder = addOrder(name, service.value, time.value);
  updateReceipt();
  seeOwner.focus();
  announcement.textContent = customerStatus.textContent;
});

seeOwner.addEventListener('click', () => showTab(0, true));

ordersList.replaceChildren(...orders.map(orderCard));
updateCount();
syncAvailability();
demo.hidden = false;
