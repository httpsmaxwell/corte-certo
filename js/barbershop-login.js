import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithRedirect,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  collection,
  getDocs,
  query,
  where,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { auth, db } from './firebase.js';
import { isPlatformAdmin } from './platform-access.js';

const form = document.querySelector('#admin-login');
const email = document.querySelector('#admin-email');
const password = document.querySelector('#admin-password');
const submit = form.querySelector('[type="submit"]');
const message = document.querySelector('#admin-auth-message');
const modeButton = document.querySelector('#admin-mode');
const googleButton = document.querySelector('#admin-google');
const shopId = new URLSearchParams(location.search).get('shopId');
let creating = new URLSearchParams(location.search).get('mode') === 'signup';
let routing = false;

function show(text, error = false) {
  message.textContent = text;
  message.dataset.kind = error ? 'error' : 'success';
  message.hidden = false;
}

function errorText(error) {
  const messages = {
    'auth/email-already-in-use': 'Este e-mail já possui conta. Entre em vez de criar outra.',
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/weak-password': 'Use uma senha com pelo menos 6 caracteres.',
    'auth/unauthorized-domain': 'Adicione este domínio em Authentication → Configurações → Domínios autorizados.',
    'auth/operation-not-allowed': 'Ative este provedor no Firebase Authentication.',
  };
  return messages[error.code] || 'Não foi possível entrar. Confira a conexão e tente novamente.';
}

function updateMode() {
  submit.textContent = creating ? 'Criar conta da barbearia' : 'Entrar no painel';
  modeButton.textContent = creating ? 'Já tenho conta — entrar' : 'Criar conta da barbearia';
  password.autocomplete = creating ? 'new-password' : 'current-password';
}

async function openOwnerDestination(user) {
  if (routing) return;
  routing = true;
  show('Conferindo o acesso da sua conta…');
  try {
    if (await isPlatformAdmin(user)) {
      location.replace('admin-cortecerto.html');
      return;
    }
    if (shopId) {
      const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js');
      const membership = await getDoc(doc(db, 'barbershops', shopId, 'members', user.uid));
      if (!membership.exists() || membership.data().active !== true) {
        routing = false;
        show('Esta conta não tem acesso a essa barbearia.', true);
        return;
      }
      location.replace(`admin.html?shopId=${encodeURIComponent(shopId)}`);
      return;
    }
    const shops = await getDocs(query(collection(db, 'barbershops'), where('ownerUid', '==', user.uid)));
    if (shops.empty) location.replace('configurar-negocio.html');
    else location.replace(`admin.html?shopId=${encodeURIComponent(shops.docs[0].id)}`);
  } catch (error) {
    routing = false;
    submit.disabled = false;
    googleButton.disabled = false;
    show(error.code === 'permission-denied'
      ? 'O Firestore ainda precisa receber as regras do CorteCerto para liberar este acesso.'
      : errorText(error), true);
  }
}

try {
  const result = await getRedirectResult(auth);
  if (result?.user) await openOwnerDestination(result.user);
} catch (error) {
  show(errorText(error), true);
}

onAuthStateChanged(auth, (user) => {
  if (user) openOwnerDestination(user);
});

modeButton.addEventListener('click', () => {
  creating = !creating;
  updateMode();
  message.hidden = true;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  submit.disabled = true;
  message.hidden = true;
  try {
    const credential = creating
      ? await createUserWithEmailAndPassword(auth, email.value.trim(), password.value)
      : await signInWithEmailAndPassword(auth, email.value.trim(), password.value);
    await openOwnerDestination(credential.user);
  } catch (error) {
    submit.disabled = false;
    if (creating && error.code === 'auth/email-already-in-use') {
      creating = false;
      updateMode();
    }
    show(errorText(error), true);
  }
});

googleButton.addEventListener('click', async () => {
  googleButton.disabled = true;
  try {
    await signInWithRedirect(auth, new GoogleAuthProvider());
  } catch (error) {
    googleButton.disabled = false;
    show(errorText(error), true);
  }
});

updateMode();
