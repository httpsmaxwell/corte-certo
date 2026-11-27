import {
  BookingError, bookingProfile, bookingAvailability, bookingRequest, bookingGetAgenda, bookingSaveAgenda, bookingDecide, verifyBookingToken,
} from '../../functions/index.mjs';

const operations = new Map(Object.entries({
  bookingProfile, bookingAvailability, bookingRequest, bookingGetAgenda, bookingSaveAgenda, bookingDecide,
}));

export const config = {
  path: '/.netlify/functions/booking',
  rateLimit: { windowLimit: 45, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
const statuses = {
  'invalid-argument': 400, unauthenticated: 401, 'permission-denied': 403,
  'not-found': 404, 'failed-precondition': 409,
};

function reply(body, status) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export default async function booking(request) {
  if (request.method !== 'POST') return reply({error:{message:'Use POST.'}}, 405);
  try {
    const body = await request.text();
    if (body.length > 250_000) return reply({error:{message:'Pedido muito grande.'}}, 413);
    let input;
    try { input = JSON.parse(body); } catch { throw new BookingError('invalid-argument','Pedido inválido.'); }
    const handler = operations.get(input?.operation);
    if (!handler) throw new BookingError('not-found','Operação indisponível.');
    let auth;
    if (handler !== bookingAvailability && handler !== bookingProfile) {
      const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
      if (!token && handler !== bookingRequest) throw new BookingError('unauthenticated','Entre na sua conta.');
      try { if (token) auth = await verifyBookingToken(token); }
      catch { throw new BookingError('unauthenticated','Entre novamente na sua conta.'); }
    }
    return reply({result:await handler({data:input.data,auth})}, 200);
  } catch (error) {
    if (error instanceof BookingError) {
      return reply({error:{status:error.code.toUpperCase().replaceAll('-','_'),message:error.message}}, statuses[error.code] ?? 500);
    }
    console.error('Booking operation failed', error.code ?? error.name);
    return reply({error:{status:'INTERNAL',message:'Agenda indisponível. Tente novamente.'}}, 500);
  }
}
