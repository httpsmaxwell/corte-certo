export const stages = {
  received: 'Dados recebidos',
  building: 'Em montagem',
  ready: 'Site pronto',
};

export const isTrackingToken = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
export const trackingUrl = (token) => new URL('/acompanhar.html#' + token, location.origin).href;
export const statusEndpoint = '/.netlify/functions/briefing-status';
