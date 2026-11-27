import { GoogleAuthProvider, getRedirectResult, onAuthStateChanged, signInWithEmailAndPassword, signInWithRedirect, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collection, collectionGroup, doc, getDoc, getDocs, limit, orderBy, query } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { auth, db } from './firebase.js';

const login = document.querySelector('#platform-login');
const content = document.querySelector('#platform-content');
const message = document.querySelector('#platform-auth-message');
const bannerMessage = document.querySelector('#platform-message');
const shopsBox = document.querySelector('#platform-shops');
const appointmentsBox = document.querySelector('#platform-appointments');
let loadingUid = '';

function showMessage(text) {
  message.textContent = text;
  message.hidden = false;
  bannerMessage.textContent = text;
}

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

async function renderPlatform(user) {
  if (!user || loadingUid === user.uid) return;
  loadingUid = user.uid;
  try {
    const access = await getDoc(doc(db, 'platformAdmins', user.uid));
    if (!access.exists() || access.data().active !== true) {
      showMessage(`Esta conta ainda não é administradora da plataforma. UID para cadastro pelo Console Firebase: ${user.uid}`);
      document.querySelector('#platform-signout-login').hidden = false;
      return;
    }
    login.hidden = true;
    content.hidden = false;
    document.querySelector('#platform-user').textContent = user.email || 'Administração';
    bannerMessage.textContent = 'Acesso interno autorizado.';

    const [shopsSnapshot, appointmentsSnapshot] = await Promise.all([
      getDocs(collection(db, 'barbershops')),
      getDocs(query(collectionGroup(db, 'appointments'), orderBy('createdAt', 'desc'), limit(50))),
    ]);
    const shops = await Promise.all(shopsSnapshot.docs.map(async (item) => {
      const shop = { id: item.id, ...item.data() };
      const profile = await getDoc(doc(db, 'publicSites', shop.slug));
      return { ...shop, name: profile.exists() ? profile.data().name : shop.slug };
    }));
    const recentAppointments = appointmentsSnapshot.docs;
    const appointmentCount = recentAppointments.length;
    document.querySelector('#platform-stats').innerHTML = `<article><span>Barbearias</span><b>${shops.length}</b><small>Contas cadastradas</small></article><article><span>Pedidos recentes</span><b>${appointmentCount}</b><small>Até 50 pedidos de todas as barbearias</small></article><article><span>Sites publicados</span><b>${shops.filter((shop) => shop.status === 'published').length}</b><small>Vitrines públicas</small></article>`;
    shopsBox.innerHTML = shops.length ? shops.map((shop) => `<div><span><b>${escape(shop.name)}</b><small>${escape(shop.slug)} · ${escape(shop.status)} · dono ${escape(shop.ownerUid)}</small></span><a class="text-link" href="${shop.status === 'published' ? `site.html?slug=${encodeURIComponent(shop.slug)}` : `site.html?slug=${encodeURIComponent(shop.slug)}&preview=1`}">Abrir site ↗</a></div>`).join('') : '<p class="empty-state">Nenhuma barbearia cadastrada ainda.</p>';
    appointmentsBox.innerHTML = appointmentCount ? recentAppointments.map((item) => {
      const appointment = item.data();
      return `<article class="schedule-row"><time>${escape(appointment.requestedDate || '')} ${escape(appointment.requestedTime || '')}</time><div class="schedule-person"><b>${escape(appointment.customerName)}</b><span>${escape(appointment.slug)} · ${escape(appointment.customerPhone)} · ${escape(appointment.serviceSnapshot?.name)} · ${escape(appointment.barberSnapshot?.name)}</span></div><span class="status-pill ${appointment.status === 'pending' ? 'pending' : 'confirmed'}">${escape(appointment.status)}</span></article>`;
    }).join('') : '<p class="empty-state">Ainda não há pedidos de horário.</p>';
  } catch (error) {
    loadingUid = '';
    showMessage(error.code === 'permission-denied'
      ? 'A conta está autorizada, mas as regras do Firestore precisam ser publicadas.'
      : 'Não foi possível carregar a administração. Tente novamente.');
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

document.querySelector('#platform-signout').addEventListener('click', async () => {
  await signOut(auth);
  location.reload();
});

document.querySelector('#platform-signout-login').addEventListener('click', async () => {
  await signOut(auth);
  location.reload();
});
