// Configuração pública do app web CorteCerto.
// As regras do Firebase, e não a ocultação deste arquivo, protegem os dados.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyD7-beUgq8BzdCTfzGsnZzD45_0KM6fceQ',
  authDomain: 'corte-certo-d9b2e.firebaseapp.com',
  projectId: 'corte-certo-d9b2e',
  storageBucket: 'corte-certo-d9b2e.firebasestorage.app',
  messagingSenderId: '540768759998',
  appId: '1:540768759998:web:dc0046733520cf5c5f2eef',
  measurementId: 'G-5ELL0MKJ2J',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
