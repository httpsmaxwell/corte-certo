import { manausToday, shiftDay } from './booking-format.js';

const key = 'cortecerto.booking-tour.v1';
export const tourShop = {
  slug: 'estudio-norte', name: 'Estúdio Norte', neighborhood: 'Adrianópolis', city: 'Manaus',
  address: 'Adrianópolis, Manaus / AM', hours: 'Seg a sáb · 09:00–18:00', theme: 'classico',
  services: [
    {id:'corte',name:'Corte clássico',duration:30,price:45},
    {id:'barba',name:'Barba completa',duration:25,price:35},
    {id:'combo',name:'Corte + barba',duration:50,price:70},
    {id:'infantil',name:'Corte infantil',duration:30,price:40},
    {id:'sobrancelha',name:'Sobrancelha',duration:15,price:20},
    {id:'toalha',name:'Barba com toalha quente',duration:35,price:55},
  ],
};

const startTimes = ['09:00','09:30','10:30','11:00','13:00','14:00','14:30','15:30','16:00','17:00','17:30'];
const weekday = (date) => new Date(date+'T12:00:00Z').getUTCDay();
const sampleMinutes = (time) => Number(time.slice(0,2))*60 + Number(time.slice(3));
export const isBookingTour = (params) => params.get('demo') === '1' && params.get('tour') === '1';
export const tourCustomerUrl = '/site.html?demo=1&tour=1';
export const tourOwnerUrl = '/admin.html?demo=1&tour=1';
export const tourReceiptUrl = tourCustomerUrl + '&pedido=1';
export const tourStartsOn = () => [1,2].map((offset)=>shiftDay(manausToday(),offset)).find((date)=>weekday(date)!==0);

export function tourTimes(date, duration) {
  if (date <= manausToday() || weekday(date) === 0) return [];
  return startTimes.filter((time) => {
    const start = sampleMinutes(time);
    return start + duration <= (start < 720 ? 720 : 1080);
  });
}

export function readTourOrder() {
  try {
    const value = JSON.parse(sessionStorage.getItem(key));
    if (!value || typeof value.customerName !== 'string' || !value.customerName.trim() || value.customerName.length > 80
      || !['pending','approved','declined'].includes(value.status)
      || !/^\d{4}-\d{2}-\d{2}$/.test(value.date) || !startTimes.includes(value.time)
      || !Array.isArray(value.serviceIds) || !value.serviceIds.length || value.serviceIds.length > tourShop.services.length
      || !value.serviceIds.every((id)=>tourShop.services.some((service)=>service.id===id))) return null;
    return value;
  } catch {
    return null;
  }
}

export function saveTourOrder({customerName,serviceIds,date,time,status}) {
  try {
    sessionStorage.setItem(key,JSON.stringify({customerName,serviceIds,date,time,status}));
    return true;
  } catch {
    return false;
  }
}
