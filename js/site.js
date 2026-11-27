import {formatPrice,formatDate,formatDay,manausToday,shiftDay,whatsappNumber,messageUrl,bookingMessage} from './booking-format.js';
import {isBookingTour,tourShop,tourTimes,tourStartsOn,readTourOrder,saveTourOrder} from './booking-tour.js';

const $=selector=>document.querySelector(selector);
const params=new URLSearchParams(location.search);
const demo=params.get('demo')==='1';
const tour=isBookingTour(params);
const preview=params.get('preview')==='1';
const slug=params.get('slug') ?? location.pathname.match(/^\/b\/([a-zA-Z0-9_-]{1,100})\/?$/)?.[1];
const contactKey='cortecerto.booking.contact';
const demoProfile={
  slug:'estudio-norte',name:'Estúdio Norte',address:'Adrianópolis, Manaus / AM',
  hours:'Seg a sáb · 09:00–18:00',theme:'classico',
  services:[{id:'corte',name:'Corte clássico',duration:30,price:45},{id:'barba',name:'Barba completa',duration:20,price:35}],
};
let shop;
let auth,db,onAuthStateChanged,doc,getDoc,onSnapshot,serverTimestamp,writeBatch,availability,getBookingProfile,requestBooking;
let view=0;
let lastWeek=0;
let slots={};
let dayStates={};
let chosenDay='';
let chosenTime='';
let availabilityVersion=0;
let loadingSlots=false;
let sending=false;
let requestId=null;
let firstSnapshot=true;
let quote=null;
let slotTimer;
let today=manausToday();
const selected=new Set();
const steps=['O que vamos fazer hoje?','Escolha a data e o horário','Como podemos falar com você?','Revise seu agendamento'];
const regions=['#booking-services','#booking-schedule','#booking-contact','#booking-review'];
const receiptStep=steps.length+1;
const next=$('#booking-next');
const back=$('#booking-back');
const form=$('#booking-form');
const professional=$('#booking-barber');
const moreDays=$('#booking-more-days');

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
    pick.disabled=preview && shop.status!=='published';
    const details=node('div','',pick);
    node('strong',service.name,details);
    node('span',service.duration?service.duration+' min':'Duração a confirmar',details);
    node('strong',formatPrice(service.price),pick);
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
  const style = document.body.style;
  style.removeProperty('--shop-brand');
  style.removeProperty('--shop-ink');
  const oldClassicAccent = (!shop.theme || shop.theme==='classico') && shop.accent?.toLowerCase()==='#d1ff62';
  if (!oldClassicAccent && /^#[a-f0-9]{6}$/i.test(shop.accent??'')) {
    const channels = [1,3,5].map((offset) => {
      const value = parseInt(shop.accent.slice(offset,offset+2),16)/255;
      return value<=0.04045 ? value/12.92 : ((value+0.055)/1.055)**2.4;
    });
    const luminance = channels[0]*0.2126 + channels[1]*0.7152 + channels[2]*0.0722;
    style.setProperty('--shop-brand',shop.accent);
    style.setProperty('--shop-ink',luminance>=0.179 ? '#000' : '#fff');
  }
  $('#public-title').textContent=shop.name;
  $('#booking-shop-name').textContent=shop.name;
  $('#booking-shop-mark').textContent=shop.name?.trim().charAt(0).toLocaleUpperCase('pt-BR')||'C';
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
function setNextSlot(nextSlot) {
  const target=$('#shop-next-slot');
  const service=nextSlot && catalog().find((item)=>item.id===nextSlot.serviceId);
  target.hidden=!service;
  if(!service)return;
  const tomorrow=shiftDay(today,1);
  const label=nextSlot.date===today?'hoje':nextSlot.date===tomorrow?'amanhã':formatDate(nextSlot.date);
  target.replaceChildren();
  node('strong','Próximo horário: '+label+', '+nextSlot.time,target);
  node('span',service.name,target);
  target.onclick=()=>{
    start(nextSlot.serviceId);
    professional.value='any';
    chosenDay=nextSlot.date;
    chosenTime=nextSlot.time;
    openView(2);
    void loadSlots();
  };
}
function openView(step,focus=true) {
  view=step;
  if(step!==2){
    clearTimeout(slotTimer);
    loadingSlots=false;
  }
  error();
  $('#shop-front').hidden=step!==0;
  $('#booking-view').hidden=step===0;
  $('#shop-footer').hidden=step!==0;
  form.hidden=step===receiptStep;
  $('#booking-success').hidden=step!==receiptStep;
  if(step===0)return;
  $('#booking-progress').hidden=step===receiptStep;
  $('#booking-steps').hidden=step===receiptStep;
  const context = $('#booking-context');
  context.hidden=step!==2;
  if(step===receiptStep){$('#booking-title').focus();return;}
  $('#booking-step').textContent='Passo '+step+' de '+steps.length;
  $('#booking-progress').value=step;
  [...$('#booking-steps').children].forEach((item,index)=>{
    item.toggleAttribute('data-complete',index<step-1);
    if(index===step-1)item.setAttribute('aria-current','step');
    else item.removeAttribute('aria-current');
  });
  $('#booking-title').textContent=steps[step-1];
  if(step===2) {
    const services=currentServices();
    const {duration,price}=totals(services);
    context.textContent=[services.map((service)=>service.name).join(' + '),duration?duration+' min':'',formatPrice(price)].filter(Boolean).join(' · ');
  }
  regions.forEach((selector,index)=>{$(selector).hidden=index!==step-1;});
  next.textContent=step===4?'Enviar pedido':step===3?'Revisar pedido':'Continuar';
  next.disabled=step===1?!selected.size:step===2?!chosenTime:false;
  if(step===4){
    summary($('#review-summary'),reviewDetails(currentServices(),chosenDay,chosenTime,quote??totals()));
    $('#review-contact').textContent=[$('#customer-name').value.trim(),$('#customer-phone').value.trim()].join(' · ');
  }
  if(focus)$('#booking-title').focus();
}
function start(id) {
  if(id){selected.clear();selected.add(id);}
  chosenDay='';chosenTime='';lastWeek=0;slots={};dayStates={};quote=null;requestId=null;
  renderCatalog();
  openView(1);
}
function dayStrip(dates) {
  const strip=$('#booking-days');
  const scrollLeft=strip.scrollLeft;
  strip.replaceChildren();
  for(const date of dates) {
    const label=formatDay(date);
    const item=button('',()=>{
      chosenDay=date;chosenTime='';requestId=null;
      for(const day of strip.querySelectorAll('button'))day.setAttribute('aria-pressed',String(day===item));
      renderTimes();
    },strip);
    item.setAttribute('aria-pressed',String(chosenDay===date));
    item.disabled=!slots[date]?.length;
    const state=item.disabled?(dayStates[date]==='closed'?'Fechado':'Sem vagas'):'Disponível';
    item.setAttribute('aria-label',label+' · '+state);
    node('small',date===today?'Hoje':date===shiftDay(today,1)?'Amanhã':label.split('.')[0].slice(0,3),item);
    node('strong',formatDate(date).slice(0,5),item);
    if(item.disabled)node('small',state,item).className='shop-day-state';
  }
  strip.scrollLeft=scrollLeft;
  const chosen=strip.querySelector('[aria-pressed="true"]');
  if(chosen) {
    const item=chosen.getBoundingClientRect();
    const rail=strip.getBoundingClientRect();
    if(item.right>rail.right)strip.scrollLeft+=item.right-rail.right;
    if(item.left<rail.left)strip.scrollLeft-=rail.left-item.left;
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
      next.disabled=loadingSlots;
    },grid);
    pick.setAttribute('aria-pressed',String(chosenTime===time));
  }
  next.disabled=!chosenTime;
}
async function loadSlots(week=0,append=false) {
  if(view!==2 || !selected.size)return;
  clearTimeout(slotTimer);
  const generation=++availabilityVersion;
  const dates=Array.from({length:7},(_,i)=>week+i).filter(i=>i<=90).map(i=>shiftDay(today,i));
  const status=$('#slot-message');
  const whatsapp=$('#slot-whatsapp');
  loadingSlots=true;
  status.textContent='Buscando horários…';
  next.disabled=true;
  if(!append){$('#booking-days').replaceChildren();$('#time-options').replaceChildren();moreDays.hidden=true;}
  whatsapp.hidden=true;
  moreDays.disabled=true;
  try {
    const response=demo ? {days:Object.fromEntries(dates.map(date=>[date,
      (tour ? tourTimes(date,totals().duration) : ['09:00','10:30','14:00']).map(time=>({time}))])),
      dayStates:Object.fromEntries(dates.filter(date=>new Date(date+'T12:00:00Z').getUTCDay()===0).map(date=>[date,'closed'])),...totals()}
      : await availability({slug:shop.slug,serviceIds:[...selected],date:dates[0],dates,...(teamEnabled()?{barberId:professional.value}:{})});
    if(view!==2||generation!==availabilityVersion)return;
    loadingSlots=false;
    const addedDays=append && week>lastWeek;
    lastWeek=append ? Math.max(lastWeek,week) : week;
    slots=append ? {...slots,...response.days} : response.days;
    dayStates=append ? {...dayStates,...response.dayStates} : response.dayStates;
    quote={duration:response.duration,price:response.price};
    if(response.refreshAt)slotTimer=setTimeout(()=>void loadSlots(week,true),Math.max(500,response.refreshAt-Date.now()+150));
    const displayed=Object.keys(slots).sort();
    if(!slots[chosenDay]?.length)chosenDay=displayed.find(date=>slots[date]?.length)??'';
    if(!slots[chosenDay]?.some(slot=>slot.time===chosenTime))chosenTime='';
    dayStrip(displayed);renderTimes();
    if(addedDays) {
      const rail=$('#booking-days');
      const firstNewDay=rail.children[week];
      if(firstNewDay)rail.scrollLeft+=firstNewDay.getBoundingClientRect().left-rail.getBoundingClientRect().left;
    }
    const hasSlots=displayed.some(date=>slots[date]?.length);
    status.textContent=hasSlots?'Escolha um dia e horário.':'Sem horários livres nestes dias.';
    exposeLink('#slot-whatsapp',hasSlots?'':messageUrl(getDestination(),'Olá! Não encontrei horário disponível pelo site. Podemos combinar um horário?'));
    moreDays.hidden=lastWeek>=84;
  } catch(e) {
    if(view!==2||generation!==availabilityVersion)return;
    chosenTime='';
    status.textContent='Não foi possível buscar horários. Tente novamente.';
    $('#time-options').replaceChildren();
    button('Tentar novamente',()=>void loadSlots(week,append),$('#time-options'));
  } finally {
    if(generation===availabilityVersion){
      loadingSlots=false;
      moreDays.disabled=false;
    }
  }
}
function reloadSelectedWeek() {
  const offset=chosenDay ? (Date.parse(chosenDay)-Date.parse(today))/86400000 : 0;
  const week=Math.max(0,Math.min(84,Math.floor(offset/7)*7));
  return loadSlots(week,Object.keys(slots).length>0);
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
    setNextSlot(page.nextSlot);
    for(const id of selected)if(!catalog().some(s=>s.id===id))selected.delete(id);
    if(!sending)renderCatalog();
  }catch{
    if(shop===current) {
      $('#shop-open-status').textContent='';
      setNextSlot(null);
    }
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
    if(tour&&!saveTourOrder({customerName,serviceIds:[...selected],date,time,status:'pending'})){
      error('O navegador bloqueou o armazenamento da sessão. Libere-o para testar a passagem ao painel.');
      return;
    }
    const result=demo?{status:'pending'}:await requestBooking({slug:shop.slug,serviceIds:[...selected],date,time,
      customerName,customerPhone,requestId,quote:amounts,...(teamEnabled()?{barberId:professional.value}:{})});
    if(!demo)try{localStorage.setItem(contactKey,JSON.stringify({name:customerName,phone:customerPhone}));}catch{}
    showReceipt(result,services,date,time,amounts,address);
    if(!demo) {
      const message=bookingMessage({shop:shop.name,customerName,customerPhone,services:services.map(s=>s.name).join(' + '),date,time});
      exposeLink('#booking-whatsapp',messageUrl(getDestination(),message));
    }
  } catch(e) {
    if(e.code==='failed-precondition'){
      chosenTime='';
      requestId=null;
      openView(2);
      await reloadSelectedWeek();
    }
    error(e.message||'Não foi possível enviar. Tente novamente.');
  } finally {
    sending=false;
    back.disabled=false;
    next.disabled=view===2?!chosenTime:false;
    next.textContent=view===4?'Enviar pedido':view===3?'Revisar pedido':'Continuar';
  }
}
function showReceipt(result,services,date,time,amounts,address) {
  const {status}=result;
  const title=status==='approved'?'Horário confirmado':status==='declined'?'Pedido recusado':'Pedido enviado';
  const message={
    pending:demo?'Pedido simulado. A barbearia ainda precisa aprovar.':'Aguardando confirmação da barbearia.',
    approved:demo?'A barbearia aceitou o pedido de demonstração.':'A barbearia aceitou o seu pedido.',
    declined:demo?'A barbearia recusou o pedido de demonstração.':'A barbearia recusou o pedido.',
  };
  $('#booking-step').textContent=tour?'':demo?'Demonstração':'Seu pedido';
  $('#booking-title').textContent=title;
  $('#success-status').textContent=message[status]||'Pedido já registrado. Fale com a barbearia.';
  $('#success-hold').hidden=status!=='pending'||!(result.holdUntil>Date.now());
  summary($('#success-summary'),reviewDetails(services,date,time,amounts,address));
  $('#booking-demo-panel').hidden=!tour;
  openView(receiptStep);
}
form.addEventListener('submit',event=>{
  event.preventDefault();
  if(sending)return;
  if(view===1&&selected.size){openView(2);void loadSlots();}
  else if(view===2&&chosenTime&&!loadingSlots)openView(3);
  else if(view===3){
    if(!$('#customer-name').value.trim()||!whatsappNumber($('#customer-phone').value)){
      error('Informe seu nome e um WhatsApp válido com DDD.');return;
    }
    openView(4);
  } else if(view===4)void send();
});
back.addEventListener('click',()=>{
  if(view===1){
    openView(0);
    $('#start-booking').focus();
    return;
  }
  openView(view-1);
  if(view===2)void reloadSelectedWeek();
});
$('#start-booking').addEventListener('click',()=>start());
$('#review-edit-contact').addEventListener('click',()=>openView(3));
$('#return-front').addEventListener('click',()=>{selected.clear();renderCatalog();openView(0);$('#start-booking').focus();});
moreDays.addEventListener('click',()=>void loadSlots(lastWeek+7,true));
professional.addEventListener('change',()=>{chosenTime='';requestId=null;void loadSlots();});
for(const selector of ['#customer-name','#customer-phone'])$(selector).addEventListener('input',()=>{requestId=null;});
$('#publish-site').addEventListener('click',async()=>{
  if(demo||!shop?.shopId||!auth?.currentUser)return;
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
if(!demo)readContact();
try {
  if(demo){
    shop=tour?{...tourShop}:{...demoProfile};
    if(!tour&&params.has('b'))try {
      const draft=JSON.parse(localStorage.getItem('cortecerto.demo.v1'))?.shop;
      if(draft?.name)shop={...shop,...draft,slug:demoProfile.slug,
        services:(draft.services??shop.services).map((service,i)=>({...service,id:service.id||'demo-'+i,duration:service.duration||30}))};
    }catch{}
    $('#demo-banner').hidden=false;
    $('#banner-title').textContent='Demonstração';
    $('#banner-message').textContent=tour?'Use dados fictícios.':'Use dados fictícios. Nenhum pedido será salvo.';
    $('#booking-privacy').textContent='Use dados fictícios. O WhatsApp não será salvo nesta demonstração.';
    $('#review-note').textContent='Ao enviar, o pedido ficará pendente no painel de demonstração.';
    if(tour){
      document.body.classList.add('shop-tour');
      form.autocomplete='off';
      for(const [selector,value] of [['#customer-name','Cliente de exemplo'],['#customer-phone','(92) 90000-0000']]){
        const field=$(selector);
        field.removeAttribute('name');
        field.autocomplete='off';
        field.value=value;
      }
      $('#booking-privacy').textContent='Dados fictícios preenchidos para você testar. O WhatsApp não é salvo.';
    }
  } else {
    if(!/^[a-zA-Z0-9_-]{1,100}$/.test(slug??''))throw new Error('Link de barbearia inválido.');
    const [authSdk,firestoreSdk,firebaseApi,bookingApi]=await Promise.all([
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js'),
      import('./firebase.js'), import('./booking-api.js'),
    ]);
    ({onAuthStateChanged}=authSdk);
    ({doc,getDoc,onSnapshot,serverTimestamp,writeBatch}=firestoreSdk);
    ({auth,db}=firebaseApi);
    ({availability,getBookingProfile,requestBooking}=bookingApi);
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
        if(view===2)void reloadSelectedWeek();
      },()=>{});
    }
  }
  renderShop();
  if(demo)setNextSlot({date:tour?tourStartsOn():shiftDay(today,1),time:'09:00',serviceId:catalog()[0]?.id});
  $('#site-loading').hidden=true;
  $('#site-load-error').hidden=true;
  $('#shop-main').hidden=false;
  $('#shop-footer').hidden=false;
  if(tour){
    const receipt=params.has('pedido')&&readTourOrder();
    if(receipt){
      const services=tourShop.services.filter((item)=>receipt.serviceIds.includes(item.id));
      showReceipt(receipt,services,receipt.date,receipt.time,totals(services),shop.address);
    }
  }
  void refreshProfile();
  if(!demo&&!preview)document.addEventListener('visibilitychange',()=>{
    if(!document.hidden){
      const currentDay=manausToday();
      const dayChanged=today!==currentDay;
      today=currentDay;
      void refreshProfile();
      if(view===2)void (dayChanged ? loadSlots() : reloadSelectedWeek());
    }
  });
} catch(e) {
  $('#site-loading').hidden=true;
  $('#site-load-error').hidden=false;
  $('#site-load-error').textContent=['permission-denied','not-found'].includes(e.code)||/não encontrada|indisponível/i.test(e.message)
    ? 'Barbearia não encontrada.' : 'Não foi possível abrir esta barbearia. Tente novamente.';
}
