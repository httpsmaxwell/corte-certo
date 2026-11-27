import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { db } from './firebase.js';

export async function isPlatformAdmin(user) {
  if (!user) return false;
  const access = await getDoc(doc(db, 'platformAdmins', user.uid));
  return access.exists() && access.data().active === true;
}
