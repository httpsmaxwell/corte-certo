const demoForm = document.querySelector('#landing-demo-form');
const demoService = document.querySelector('#landing-demo-service');
const demoTime = document.querySelector('#landing-demo-time');
const demoEmpty = document.querySelector('#landing-demo-empty');
const demoRequest = document.querySelector('#landing-demo-request');
const demoDetails = document.querySelector('#landing-demo-details');
const customerStatus = document.querySelector('#landing-demo-client-status');
const ownerStatus = document.querySelector('#landing-demo-owner-status');
const approve = document.querySelector('#landing-demo-approve');
const reset = document.querySelector('#landing-demo-reset');
const submit = demoForm.querySelector('button[type="submit"]');

function showStatus(state, message) {
  for (const status of [customerStatus, ownerStatus]) {
    status.dataset.state = state;
    status.textContent = message;
    status.hidden = false;
  }
}

demoForm.addEventListener('submit', (event) => {
  event.preventDefault();
  demoDetails.textContent = demoService.value + ' · Amanhã, às ' + demoTime.value;
  demoEmpty.hidden = true;
  demoRequest.hidden = false;
  submit.disabled = true;
  demoService.disabled = true;
  demoTime.disabled = true;
  showStatus('pending', 'Aguardando resposta');
  approve.focus({ preventScroll: true });
  demoRequest.closest('article').scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    block: 'nearest',
  });
});

approve.addEventListener('click', () => {
  showStatus('approved', 'Horário confirmado');
  approve.hidden = true;
  reset.hidden = false;
  reset.focus();
});

reset.addEventListener('click', () => {
  demoForm.reset();
  demoRequest.hidden = true;
  demoEmpty.hidden = false;
  customerStatus.hidden = true;
  ownerStatus.hidden = true;
  approve.hidden = false;
  reset.hidden = true;
  submit.disabled = false;
  demoService.disabled = false;
  demoTime.disabled = false;
  demoService.focus();
});
