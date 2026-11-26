import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithRedirect,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { auth } from './firebase.js';

const form = document.querySelector('#customer-login');
const emailInput = document.querySelector('#customer-email');
const passwordInput = document.querySelector('#customer-password');
const submitButton = form.querySelector('[type="submit"]');
const googleButton = document.querySelector('#customer-google');
const modeButton = document.querySelector('#customer-mode');
const resetButton = document.querySelector('#customer-reset');
const message = document.querySelector('#auth-message');
let creatingAccount = false;

function showMessage(text, isError = false) {
  message.textContent = text;
  message.dataset.kind = isError ? 'error' : 'success';
  message.hidden = false;
}

function friendlyError(error) {
  const known = {
    'auth/email-already-in-use': 'Este e-mail já tem uma conta. Entre ou use “Esqueci minha senha”.',
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/invalid-email': 'Digite um e-mail válido.',
    'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde um pouco e tente novamente.',
    'auth/unauthorized-domain': 'Este domínio ainda não está autorizado no Firebase Authentication.',
    'auth/operation-not-allowed': 'Ative este método de login no Firebase Authentication.',
    'auth/network-request-failed': 'Falha de conexão. Confira sua internet e tente novamente.',
  };
  return known[error.code] || 'Não foi possível concluir. Confira a configuração do Firebase e tente novamente.';
}

function updateMode() {
  submitButton.textContent = creatingAccount ? 'Criar conta' : 'Entrar';
  modeButton.textContent = creatingAccount ? 'Já tenho cadastro — entrar' : 'Criar uma conta';
  passwordInput.autocomplete = creatingAccount ? 'new-password' : 'current-password';
}

try {
  const result = await getRedirectResult(auth);
  if (result?.user) window.location.replace('cliente-area.html');
} catch (error) {
  showMessage(friendlyError(error), true);
}

onAuthStateChanged(auth, (user) => {
  if (user) window.location.replace('cliente-area.html');
});

modeButton.addEventListener('click', () => {
  creatingAccount = !creatingAccount;
  updateMode();
  message.hidden = true;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  message.hidden = true;
  submitButton.disabled = true;
  try {
    if (creatingAccount) await createUserWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
    else await signInWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
    showMessage('Acesso confirmado. Abrindo sua área…');
    window.location.replace('cliente-area.html');
  } catch (error) {
    showMessage(friendlyError(error), true);
    submitButton.disabled = false;
  }
});

googleButton.addEventListener('click', async () => {
  googleButton.disabled = true;
  message.hidden = true;
  try {
    await signInWithRedirect(auth, new GoogleAuthProvider());
  } catch (error) {
    showMessage(friendlyError(error), true);
    googleButton.disabled = false;
  }
});

resetButton.addEventListener('click', async () => {
  const email = emailInput.value.trim();
  if (!email) {
    showMessage('Digite seu e-mail acima para receber o link de redefinição.', true);
    emailInput.focus();
    return;
  }
  try {
    await sendPasswordResetEmail(auth, email);
    showMessage('Se houver uma conta para esse e-mail, o Firebase enviará instruções de redefinição.');
  } catch (error) {
    showMessage(friendlyError(error), true);
  }
});

// Evita que o modo de demonstração pareça um login real.
if (new URLSearchParams(location.search).get('demo') === '1') {
  document.querySelector('#demo-login-link').hidden = false;
}

updateMode();
