const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const calendar = new Intl.DateTimeFormat('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'});
export const formatPrice = (value) => money.format(Number(value)||0);
export const formatDate = (date) => date ? date.split('-').reverse().join('/') : '';
export const formatDay = (date) => calendar.format(new Date(date+'T12:00:00Z'));
export const manausToday = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Manaus',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const shiftDay = (date,offset) => new Date(Date.parse(date+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
export function whatsappNumber(value) {
  const digits=String(value??'').replace(/\D/g,'');
  if(/^[1-9]{2}\d{8,9}$/.test(digits))return '55'+digits;
  return /^55[1-9]{2}\d{8,9}$/.test(digits)?digits:'';
}
export function messageUrl(phone, message='') {
  const destination=whatsappNumber(phone);
  return destination ? 'https://wa.me/'+destination+(message?'?text='+encodeURIComponent(message):'') : '';
}
export function bookingMessage({shop,customerName,customerPhone,services,date,time}) {
  return ['Olá, '+shop+'! Enviei um pedido de horário pelo CorteCerto.',
    'Cliente: '+customerName,'WhatsApp: '+customerPhone,'Serviços: '+services,
    'Dia e horário: '+formatDate(date)+' às '+time].join('\n');
}
