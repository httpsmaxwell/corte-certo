import { auth } from './firebase.js';

const call = (operation) => async (data) => {
  const headers = { 'Content-Type': 'application/json' };
  if (operation !== 'bookingAvailability' && operation !== 'bookingProfile') {
    const token = await auth.currentUser?.getIdToken();
    if (token) headers.Authorization = 'Bearer ' + token;
  }
  const response = await fetch('/.netlify/functions/booking', {
    method: 'POST', headers, body: JSON.stringify({ operation, data }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(response.status === 429 ? 'Muitas consultas. Aguarde um minuto e tente novamente.' : payload.error?.message || 'Agenda indisponível. Tente novamente.');
    error.code = payload.error?.status?.toLowerCase().replaceAll('_', '-');
    throw error;
  }
  return payload.result;
};

export const availability = call('bookingAvailability');
export const getBookingProfile = call('bookingProfile');
export const requestBooking = call('bookingRequest');
export const getAgenda = call('bookingGetAgenda');
export const saveAgenda = call('bookingSaveAgenda');
export const decideBooking = call('bookingDecide');
