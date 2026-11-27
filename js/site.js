import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { doc,getDoc,onSnapshot,serverTimestamp,writeBatch } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {auth,db} from './firebase.js';
import {availability,getBookingProfile,requestBooking} from './booking-api.js';
import {formatPrice,formatDate,formatDay,manausToday,shiftDay,whatsappNumber,messageUrl,bookingMessage} from './booking-format.js';

const $=selector=>document.querySelector(selector);
const params=new URLSearchParams(location.search);
const demo=params.get('demo')==='1';
const preview=params.get('preview')==='1';
const slug=params.get('slug');
const contactKey='cortecerto.booking.contact';
const demoProfile={
  slug:'estudio-norte',name:'Estúdio Norte',address:'Adrianópolis, Manaus / AM',
  hours:'Seg a sáb · 09:00–18:00',theme:'classico',
  services:[{id:'corte',name:'Corte clássico',duration:30,price:45},{id:'barba',name:'Barba completa',duration:20,price:35}],
};
let shop;
let view=0;
let week=0;
let slots={};
let dayStates={};
let chosenDay='';
let chosenTime='';
let availabilityVersion=0;
let sending=false;
let requestId=null;
let firstSnapshot=true;
let quote=null;
let slotTimer;
let today=manausToday();
const selected=new Set();
const steps=['Escolha os serviços','Escolha dia e horário','Seus dados','Confira o pedido'];
const regions=['#booking-services','#booking-schedule','#booking-contact','#booking-review'];
const next=$('#booking-next');
const back=$('#booking-back');
const form=$('#booking-form');
const professional=$('#booking-barber');

function node(tag,text,parent) {
  const element=document.createElement(tag);
  if(text)element.textContent=text;
  if(parent)parent.append(element);
  return element;
}
function button(text,action,parent) {
  const element=node('button',text,parent);
  element.type='button';
  element.addEventListener('click',action);
  return element;
}
function exposeLink(selector,url) {
  const link=$(selector);
  link.hidden=!url;
  if(url)link.href=url;
  else link.removeAttribute('href');
}
function error(message='') {
  $('#booking-error').textContent=message;
  $('#booking-error').hidden=!message;
}
function teamEnabled() {
  return shop?.config?.recursos?.escolherBarbeiro===true;
}
function catalog() {
  return (shop?.services ?? []).filter(service=>service.active!==false);
}
function currentServices() {
  return catalog().filter(service=>selected.has(service.id));
}
function totals(services=currentServices()) {
  return {
    duration:services.every(s=>s.duration)?services.reduce((n,s)=>n+s.duration,0):null,
    price:services.reduce((n,s)=>n+Math.round((Number(s.price)||0)*100),0)/100,
  };
}
function summary(list,details) {
  list.replaceChildren();
  for(const [label,value] of details) {
    const row=node('div','',list);
    node('dt',label,row);
    node('dd',value||'—',row);
  }
}
function reviewDetails(services, date, time, amounts, givenAddress=shop.address) {
  return [
    ['Dia e horário',formatDate(date)+' às '+time],
    ['Serviços',services.map(s=>s.name).join(' + ')],
    ['Duração',amounts.duration?amounts.duration+' min':'A confirmar'],
    ['Valor total',formatPrice(amounts.price)],
    ['Endereço',givenAddress||shop.city],
  ];
}
function getDestination() {
  return shop.whatsappAgendamento || shop.phone;
}
function renderCatalog() {
  const quick=$('#service-list');
  quick.replaceChildren();
  const options=$('#booking-service-options');
  for(const option of [...options.children].slice(1))option.remove();
  for(const service of catalog()) {
    const row=node('li','',quick);
    const pick=button('',()=>start(service.id),row);
    pick.className='shop-service-pick';
    const details=node('div','',pick);
    node('strong',service.name,details);
    node('span',service.duration?service.duration+' min':'Duração a confirmar',details);
    node('strong',formatPrice(service.price),pick);
    node('span','›',pick).setAttribute('aria-hidden','true');
    const label=node('label','',options);
    label.className='shop-service-choice';
    const input=node('input','',label);
    input.type='checkbox';
    input.checked=selected.has(service.id);
    const description=node('span','',label);
    description.className='shop-service-description';
    node('strong',service.name,description);
    node('small',service.duration?service.duration+' min':'Duração a confirmar',description);
    node('strong',formatPrice(service.price),label).className='shop-service-price';
    input.addEventListener('change',()=>{
      if(input.checked)selected.add(service.id);
      else selected.delete(service.id);
      chosenDay='';chosenTime='';requestId=null;quote=null;
      updateTotals();
    });
  }
  if(!catalog().length)node('li','Nenhum serviço disponível no momento.',quick);
  $('#start-booking').disabled=!catalog().length;
  updateTotals();
}
function updateTotals() {
  const services=currentServices();
  const {duration,price}=totals(services);
  $('#booking-total').textContent=services.length
    ? (duration?duration+' min':'Duração a confirmar')+' · '+formatPrice(price)
    : 'Você pode escolher mais de um serviço.';
  if(view===1)next.disabled=!services.length;
}
function displayHours(hours) {
  const weekdays=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
  const groups=[];
  for(const line of hours.split('\n')) {
    const match=/^([^ ]+) · (.+)$/.exec(line);
    const index=weekdays.indexOf(match?.[1]);
    if(index===-1) { groups.push({label:line}); continue; }
    const last=groups.at(-1);
    if(last?.end===index-1 && last.hours===match[2])last.end=index;
    else groups.push({start:index,end:index,hours:match[2]});
  }
  return groups.map(g=>g.label??(weekdays[g.start]+(g.start===g.end?'':' a '+weekdays[g.end].toLowerCase())+' · '+g.hours)).join('\n');
}
function renderShop() {
  document.title=shop.name+' · CorteCerto';
  if(['classico','clean','urbano'].includes(shop.theme))document.body.dataset.theme=shop.theme;
  else delete document.body.dataset.theme;
  if(/^#[a-f0-9]{6}$/i.test(shop.accent??''))document.body.style.setProperty('--shop-brand',shop.accent);
  $('#public-title').textContent=shop.name;
  $('#shop-location').textContent=[shop.neighborhood,shop.city].filter(Boolean).join(' · ');
  $('#public-address').textContent=shop.address||shop.city||'';
  exposeLink('#map-link',shop.address?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(shop.address):'');
  exposeLink('#shop-whatsapp',!demo?messageUrl(getDestination()):'');
  $('#hours-copy').textContent=displayHours(shop.hours||'Horário não informado.');
  const current=professional.value||'any';
  professional.replaceChildren(new Option('Sem preferência','any'));
  if(teamEnabled()) for(const item of shop.barbers??[]) {
    if(item.id!=='any')professional.add(new Option(item.name,item.id));
  }
  professional.value=[...professional.options].some(option=>option.value===current)?current:'any';
  $('#booking-barber-field').hidden=!teamEnabled()||professional.options.length<2;
  renderCatalog();
}
function openView(step,focus=true) {
  view=step;
  if(step!==2)clearTimeout(slotTimer);
  error();
  $('#shop-front').hidden=step!==0;
  $('#booking-view').hidden=step===0;
  $('#shop-footer').hidden=step!==0;
  form.hidden=step===5;
  $('#booking-success').hidden=step!==5;
  if(step===0)return;
  $('#booking-progress').hidden=step===5;
  if(step===5){$('#booking-title').focus();return;}
  $('#booking-step').textContent='Passo '+step+' de 4';
  $('#booking-progress').value=step;
  $('#booking-title').textContent=steps[step-1];
  regions.forEach((selector,index)=>{$(selector).hidden=index!==step-1;});
  next.textContent=step===4?'Confirmar pedido':'Continuar';
  next.disabled=step===1?!selected.size:step===2?!chosenTime:false;
  if(step===4)summary($('#review-summary'),reviewDetails(currentServices(),chosenDay,chosenTime,quote??totals()));
  if(focus)$('#booking-title').focus();
}
function start(id) {
  if(id){selected.clear();selected.add(id);}
  chosenDay='';chosenTime='';week=0;quote=null;requestId=null;
  renderCatalog();
  openView(1);
}
function dayStrip(dates) {
  const strip=$('#booking-days');
  strip.replaceChildren();
  $('#booking-week').textContent=dates.length?formatDate(dates[0]).slice(0,5)+' a '+formatDate(dates.at(-1)).slice(0,5):'';
  for(const date of dates) {
    const label=formatDay(date);
    const item=button('',()=>{
      chosenDay=date;chosenTime='';requestId=null;
      dayStrip(dates);renderTimes();
      strip.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    },strip);
    item.setAttribute('aria-pressed',String(chosenDay===date));
    item.disabled=!slots[date]?.length;
    const state=item.disabled?(dayStates[date]==='closed'?'Fechado':'Sem vagas'):'Disponível';
    item.setAttribute('aria-label',label+' · '+state);
    node('small',label.split('.')[0].slice(0,3),item);
    node('strong',date.slice(-2),item);
    if(item.disabled)node('small',state,item).className='shop-day-state';
  }
}
function renderTimes() {
  const list=$('#time-options');
  list.replaceChildren();
  const groups=new Map();
  for(const {time} of slots[chosenDay]??[]) {
    const hour=Number(time.slice(0,2));
    const period=hour<12?'Manhã':hour<18?'Tarde':'Noite';
    if(!groups.has(period)){
      const group=node('section','',list);
      node('h2',period,group);
      groups.set(period,node('div','',group));
    }
    const grid=groups.get(period);
    const pick=button(time,()=>{
      chosenTime=time;requestId=null;
      for(const item of list.querySelectorAll('button'))item.setAttribute('aria-pressed',String(item===pick));
      next.disabled=false;
    },grid);
    pick.setAttribute('aria-pressed',String(chosenTime===time));
  }
  next.disabled=!chosenTime;
}
async function loadSlots() {
  if(view!==2 || !selected.size)return;
  clearTimeout(slotTimer);
  const generation=++availabilityVersion;
  const dates=Array.from({length:7},(_,i)=>week+i).filter(i=>i<=90).map(i=>shiftDay(today,i));
  const status=$('#slot-message');
  status.textContent='Buscando horários…';
  next.disabled=true;
  $('#booking-days').replaceChildren();
  $('#time-options').replaceChildren();
  $('#booking-dates-prev').disabled=week===0;
  $('#booking-dates-next').disabled=week>=84;
  try {
    const response=demo ? {days:Object.fromEntries(dates.map(date=>[date,[{time:'09:00'},{time:'10:30'},{time:'14:00'}]])),dayStates:{},...totals()}
      : await availability({slug:shop.slug,serviceIds:[...selected],date:dates[0],dates,...(teamEnabled()?{barberId:professional.value}:{})});
    if(view!==2||generation!==availabilityVersion)return;
    slots=response.days;
    dayStates=response.dayStates;
    quote={duration:response.duration,price:response.price};
    if(response.refreshAt)slotTimer=setTimeout(()=>void loadSlots(),Math.max(500,response.refreshAt-Date.now()+150));
    if(!slots[chosenDay]?.length)chosenDay='';
    if(!slots[chosenDay]?.some(slot=>slot.time===chosenTime))chosenTime='';
    dayStrip(dates);renderTimes();
    status.textContent=dates.some(date=>slots[date]?.length)?'Escolha um dia e horário.':'Sem horários livres nestes dias.';
  } catch(e) {
    if(view!==2||generation!==availabilityVersion)return;
    chosenTime='';
    status.textContent=e.message||'Não foi possível buscar horários.';
    button('Tentar novamente',()=>void loadSlots(),$('#time-options'));
  }
}
function readContact() {
  try {
    const data=JSON.parse(localStorage.getItem(contactKey));
    $('#customer-name').value=typeof data?.name==='string'?data.name:'';
    $('#customer-phone').value=typeof data?.phone==='string'?data.phone:'';
  } catch { /* Segue com os campos em branco. */ }
}
async function refreshProfile() {
  const current=shop;
  if(demo || preview || !current)return;
  try{
    const page=await getBookingProfile({slug:current.slug});
    if(shop!==current)return;
    shop.services=page.services;
    if(page.hours)shop.hours=page.hours;
    $('#hours-copy').textContent=displayHours(shop.hours||'Horário não informado.');
    $('#shop-open-status').textContent=page.open?'Aberto agora':page.next?'Abre às '+page.next:'Fechado agora';
    for(const id of selected)if(!catalog().some(s=>s.id===id))selected.delete(id);
    if(!sending)renderCatalog();
  }catch{
    if(shop===current)$('#shop-open-status').textContent='';
  }
}
async function send() {
  sending=true;
  next.disabled=true;
  back.disabled=true;
  next.textContent='Enviando…';
  const customerName=$('#customer-name').value.trim();
  const customerPhone=whatsappNumber($('#customer-phone').value);
  const services=currentServices();
  const date=chosenDay,time=chosenTime;
  const amounts=quote??totals(services);
  const address=shop.address;
  requestId??=crypto.randomUUID();
  try {
    const result=demo?{status:'pending'}:await requestBooking({slug:shop.slug,serviceIds:[...selected],date,time,
      customerName,customerPhone,requestId,quote:amounts,...(teamEnabled()?{barberId:professional.value}:{})});
    if(!demo)try{localStorage.setItem(contactKey,JSON.stringify({name:customerName,phone:customerPhone}));}catch{}
    $('#booking-step').textContent='';
    $('#booking-title').textContent='Pedido enviado';
    $('#success-status').textContent=demo?'Demonstração: nenhum pedido foi gravado.':result.status==='approved'?'Horário confirmado.':
      result.status==='pending'?'Aguardando confirmação da barbearia.':'Pedido já registrado. Fale com a barbearia.';
    summary($('#success-summary'),reviewDetails(services,date,time,amounts,address));
    const message=bookingMessage({shop:shop.name,customerName,customerPhone,services:services.map(s=>s.name).join(' + '),date,time});
    exposeLink('#booking-whatsapp',demo?'':messageUrl(getDestination(),message));
    openView(5);
  } catch(e) {
    if(e.code==='failed-precondition'){
      chosenTime='';
      requestId=null;
      openView(2);
      await loadSlots();
    }
    error(e.message||'Não foi possível enviar. Tente novamente.');
  } finally {
    sending=false;
    back.disabled=false;
    next.disabled=view===2?!chosenTime:false;
    next.textContent=view===4?'Confirmar pedido':'Continuar';
  }
}
form.addEventListener('submit',event=>{
  event.preventDefault();
  if(sending)return;
  if(view===1&&selected.size){openView(2);void loadSlots();}
  else if(view===2&&chosenTime)openView(3);
  else if(view===3){
    if(!$('#customer-name').value.trim()||!whatsappNumber($('#customer-phone').value)){
      error('Informe seu nome e um WhatsApp válido com DDD.');return;
    }
    openView(4);
  }else if(view===4)void send();
});
back.addEventListener('click',()=>{
  openView(view-1);
  if(view===2)void loadSlots();
});
$('#start-booking').addEventListener('click',()=>start());
$('#return-front').addEventListener('click',()=>{selected.clear();renderCatalog();openView(0);$('#start-booking').focus();});
$('#booking-dates-prev').addEventListener('click',()=>{week=Math.max(0,week-7);void loadSlots();});
$('#booking-dates-next').addEventListener('click',()=>{week=Math.min(84,week+7);void loadSlots();});
professional.addEventListener('change',()=>{chosenTime='';requestId=null;void loadSlots();});
for(const selector of ['#customer-name','#customer-phone'])$(selector).addEventListener('input',()=>{requestId=null;});
$('#publish-site').addEventListener('click',async()=>{
  if(!shop?.shopId||!auth.currentUser)return;
  const publish=$('#publish-site');
  publish.disabled=true;
  try{
    const batch=writeBatch(db);
    batch.update(doc(db,'barbershops',shop.shopId),{status:'published',updatedAt:serverTimestamp()});
    batch.update(doc(db,'publicSites',shop.slug),{status:'published',updatedAt:serverTimestamp()});
    await batch.commit();location.replace('site.html?slug='+encodeURIComponent(shop.slug));
  }catch{
    $('#banner-message').textContent='Não foi possível publicar. Tente novamente.';
    publish.disabled=false;
  }
});
readContact();
try {
  if(demo){
    shop={...demoProfile};
    if(params.has('b'))try {
      const draft=JSON.parse(localStorage.getItem('cortecerto.demo.v1'))?.shop;
      if(draft?.name)shop={...shop,...draft,slug:demoProfile.slug,
        services:(draft.services??shop.services).map((service,i)=>({...service,id:service.id||'demo-'+i,duration:service.duration||30}))};
    }catch{}
    $('#demo-banner').hidden=false;
    $('#banner-title').textContent='Demonstração';
    $('#banner-message').textContent='Use dados fictícios. Nenhum pedido será salvo.';
  } else {
    if(!/^[a-zA-Z0-9_-]{1,100}$/.test(slug??''))throw new Error('Link de barbearia inválido.');
    if(preview)await new Promise(resolve=>{const stop=onAuthStateChanged(auth,user=>{stop();resolve(user);});});
    const ref=doc(db,'publicSites',slug);
    const snapshot=await getDoc(ref);
    if(!snapshot.exists())throw new Error('Barbearia não encontrada.');
    shop={...snapshot.data(),slug};
    if(shop.status!=='published'&&!preview)throw new Error('Esta barbearia ainda não publicou o site.');
    if(preview&&shop.status!=='published'){
      $('#demo-banner').hidden=false;
      $('#banner-title').textContent='Prévia da barbearia';
      $('#banner-message').textContent='Seu site ainda não está publicado.';
      $('#publish-site').hidden=false;
      exposeLink('#preview-edit-link','configurar-negocio.html?shopId='+encodeURIComponent(shop.shopId));
      $('#start-booking').hidden=true;
    }else{
      onSnapshot(ref,async(latest)=>{
        if(firstSnapshot){
          firstSnapshot=false;
          if(latest.data()?.updatedAt?.toMillis?.()===shop.updatedAt?.toMillis?.())return;
        }
        if(!latest.exists()||latest.data().status!=='published'){
          $('#shop-main').hidden=true;$('#shop-footer').hidden=true;
          $('#site-load-error').hidden=false;$('#site-load-error').textContent='Esta barbearia está indisponível.';
          return;
        }
        shop={...latest.data(),slug};
        if(!sending)renderShop();
        void refreshProfile();
        if(view===2)void loadSlots();
      },()=>{});
    }
  }
  renderShop();
  $('#site-load-error').hidden=true;
  $('#shop-main').hidden=false;
  $('#shop-footer').hidden=false;
  void refreshProfile();
  if(!demo&&!preview)document.addEventListener('visibilitychange',()=>{
    if(!document.hidden){
      today=manausToday();
      void refreshProfile();
      if(view===2)void loadSlots();
    }
  });
} catch(e) {
  $('#site-load-error').textContent=e.code==='permission-denied'?'Esta barbearia está indisponível.':e.message;
}
