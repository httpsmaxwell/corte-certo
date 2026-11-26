import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { auth } from './firebase.js';

const params = new URLSearchParams(location.search);
const demo = params.get('demo') === '1';
const banner = document.querySelector('#area-banner');
const userChip = document.querySelector('#area-user');
const stats = document.querySelector('#customer-stats');
const appointment = document.querySelector('#customer-appointment');
const note = document.querySelector('#booking-demo-note');
const signOutLink = document.querySelector('#customer-sign-out');

if (demo) {
  banner.querySelector('span').textContent = 'Dados de exemplo. Nenhum agendamento real foi consultado.';
  stats.innerHTML = '<article><span>Próximos pedidos</span><b>1</b><small>Exemplo demonstrativo</small></article><article><span>Última barbearia</span><b>Norte Barber</b><small>Perfil de demonstração</small></article><article><span>Status da conta</span><b>Prévia</b><small>Modo de demonstração</small></article>';
  appointment.innerHTML = '<article class="appointment-row"><div class="appointment-date"><b>12</b><span>DEZ</span></div><div class="appointment-info"><b>Corte clássico</b><span>Norte Barber · com Rafael</span></div><div class="appointment-time"><b>15:30</b><span>sexta-feira</span></div><span class="status-pill pending">Pendente</span></article>';
  note.textContent = 'Este cartão ilustra como um agendamento poderá aparecer. Não corresponde a um pedido salvo.';
  signOutLink.hidden = true;
  userChip.textContent = 'Demonstração';
  try {
    const request = JSON.parse(localStorage.getItem('cortecerto.booking.demo.v1') || 'null');
    if (request?.demo) note.textContent = `Sua seleção de demonstração: ${request.service}, com ${request.barber}, ${request.date} às ${request.time}. Ainda não foi enviada nem reservada.`;
  } catch { /* Mantém o conteúdo ilustrativo em caso de armazenamento indisponível. */ }
} else {
  banner.querySelector('span').textContent = 'Área de conta conectada; pedidos reais ainda não estão disponíveis.';
  document.querySelector('#find-services-link').hidden = true;
  document.querySelector('#new-booking-link').hidden = true;
  document.querySelector('#new-request-link').hidden = true;
  stats.innerHTML = '<article><span>Pedidos</span><b>0</b><small>Nenhum agendamento conectado</small></article><article><span>Conta</span><b>Ativa</b><small id="customer-email-label"></small></article><article><span>Agendamentos</span><b>Em breve</b><small>O banco e as regras ainda serão configurados</small></article>';
  appointment.innerHTML = '<div class="empty-state"><h3>Seus pedidos aparecerão aqui</h3><p>O cadastro e o login já funcionam. Os agendamentos ainda não são enviados nem armazenados.</p></div>';
  note.textContent = 'Não há dados demonstrativos nesta conta.';
  signOutLink.hidden = false;
  signOutLink.addEventListener('click', async (event) => {
    event.preventDefault();
    await signOut(auth);
    location.replace('cliente-login.html');
  });

  onAuthStateChanged(auth, (user) => {
    if (!user) {
      location.replace('cliente-login.html?return=cliente-area');
      return;
    }
    userChip.textContent = user.email || 'Conta do cliente';
    const emailLabel = document.querySelector('#customer-email-label');
    if (emailLabel) emailLabel.textContent = user.email || 'Conta Google';
  });
}
