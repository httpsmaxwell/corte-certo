import { auth, db } from './firebase.js';
import { isPlatformAdmin } from './platform-access.js';
import { saveAgenda } from './booking-api.js';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collection, doc, serverTimestamp, writeBatch } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const $ = (selector) => document.querySelector(selector);
const key = 'cortecerto.onboarding.v2';
const weekdays = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const themes = {
  classico: {name:'Escuro Clássico',accent:'#d1ff62',background:'#171914'},
  clean: {name:'Clean Minimalista',accent:'#b8da85',background:'#f6f4ed'},
  urbano: {name:'Urbano',accent:'#f1ad86',background:'#20202e'},
};
const presets = [
  ['Corte',40,30], ['Barba',30,20], ['Corte + barba',65,45], ['Sobrancelha',15,20],
];
const defaults = {
  name:'', ownerPhone:'', shopPhone:'', samePhone:true, cep:'', manual:false, street:'', number:'',
  neighborhood:'', city:'Manaus', uf:'AM', complement:'', services:[], capacity:1,
  days:[1,2,3,4,5,6], opens:'09:00', closes:'18:00', lunch:false, lunchStart:'12:00',
  lunchEnd:'13:00', theme:'classico', step:1, savedShop:null,
};
function restore() {
  try {
    const value=JSON.parse(localStorage.getItem(key));
    return {...defaults,...value,step:Math.min(7,Math.max(1,Number(value?.step)||1))};
  } catch { return {...defaults}; }
}
const state=restore();
let existingAccount=false;
let processing=false;
let cepQuery;
const form=$('#onboarding-form');
const fields=$('#step-fields');
const errorBox=$('#step-error');
const next=$('#step-next');
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const digits=(value)=>String(value ?? '').replace(/\D/g,'');
function phoneDigits(value) {
  const number=digits(value);
  return number.length>11 && number.startsWith('55') ? number.slice(2,13) : number.slice(0,11);
}
function phoneMask(value) {
  const number=phoneDigits(value);
  if(number.length<3)return number;
  const local=number.slice(2);
  const cut=number.length===11 ? 5 : 4;
  return '('+number.slice(0,2)+') '+local.slice(0,cut)+(local.length>cut?'-'+local.slice(cut):'');
}
const appointmentPhone=()=> '55'+phoneDigits(state.samePhone?state.ownerPhone:state.shopPhone);
const formatCep=(v)=>digits(v).slice(0,8).replace(/^(\d{5})(\d)/,'$1-$2');
const validPhone=(v)=>/^[1-9]{2}\d{8,9}$/.test(phoneDigits(v));
const slugify=(value)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const address=()=>[state.street && state.street+', '+state.number,state.complement,state.neighborhood,state.city+(state.uf?' / '+state.uf:'')].filter(Boolean).join(' · ');
const scheduleText=()=>state.days.map(i=>weekdays[i]).join(', ')+' · '+state.opens+'–'+state.closes+
  (state.lunch?' · Pausa '+state.lunchStart+'–'+state.lunchEnd:'');
function persist() {
  try { localStorage.setItem(key,JSON.stringify(state)); }
  catch { /* O formulário continua disponível durante a sessão. */ }
}
function showError(message='') {
  errorBox.textContent=message;
  errorBox.hidden=!message;
}
function node(tag, text, parent) {
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  if(parent)parent.append(el);
  return el;
}
function makeField(parent,label,type,value,onInput,attrs={}) {
  const wrapper=node('label','',parent);
  wrapper.className='field';
  node('span',label,wrapper);
  const input=node('input','',wrapper);
  Object.assign(input,{type,value,...attrs});
  if(onInput)input.addEventListener('input',()=>{onInput(input);persist();preview();});
  return input;
}
function field(label,key,attrs={}) {
  return makeField(fields,label,attrs.type ?? 'text',state[key],(input)=>{
    if(key==='ownerPhone'||key==='shopPhone')input.value=phoneMask(input.value);
    if(key==='cep')input.value=formatCep(input.value);
    state[key]=input.value;
  },attrs);
}
function choice(parent,label,checked,onChange,type='checkbox',name='') {
  const wrap=node('label','',parent);
  wrap.className='choice';
  const input=node('input','',wrap);
  Object.assign(input,{type,checked,name});
  node('span',label,wrap);
  input.addEventListener('change',()=>{onChange(input.checked);persist();preview();});
  return wrap;
}
function control(parent,label,onClick) {
  const button=node('button',label,parent);
  button.type='button';
  button.className='text-control';
  button.addEventListener('click',onClick);
  return button;
}
function pairs(parent,entries) {
  const list=node('dl','',parent);
  for(const [label,value] of entries) {
    const row=node('div','',list);
    node('dt',label,row);
    node('dd',value,row);
  }
}
function preview() {
  for(const target of [$('#desktop-preview'),$('#mobile-preview-content')]) {
    target.replaceChildren();
    const card=node('div','',target);
    card.className='preview-card';
    card.dataset.theme=state.theme;
    node('p','Prévia da sua barbearia',card);
    node('h2',state.name.trim()||'Nome da barbearia',card);
    node('p',address()||'Manaus / AM',card);
    node('p',scheduleText(),card);
    if(state.services.length)pairs(card,state.services.map(s=>[s.name||'Serviço',money.format(Number(s.price)||0)+' · '+s.duration+' min']));
    if(validPhone(state.samePhone?state.ownerPhone:state.shopPhone))node('p','WhatsApp: '+phoneMask(appointmentPhone()),card);
    node('p','Pedir um horário',card).className='preview-action';
  }
}
async function lookupCep(status,manualFields) {
  const cep=digits(state.cep);
  cepQuery?.abort();
  if(cep.length!==8||state.manual){status.textContent='';return;}
  const controller=new AbortController();
  cepQuery=controller;
  status.textContent='Buscando endereço…';
  try {
    const response=await fetch('https://viacep.com.br/ws/'+cep+'/json/',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(6000)])});
    const result=await response.json();
    if(controller.signal.aborted||state.manual||digits(state.cep)!==cep)return;
    if(!response.ok||result.erro)throw new Error();
    Object.assign(state,{street:result.logradouro||'',neighborhood:result.bairro||'',city:result.localidade||'',uf:result.uf||''});
    status.textContent=[state.street,state.neighborhood,state.city+' / '+state.uf].filter(Boolean).join(' · ');
    if(!state.street){state.manual=true;syncAddressFields(manualFields);}
    persist();preview();
  } catch {
    if(controller.signal.aborted||state.manual||digits(state.cep)!==cep)return;
    state.manual=true;
    status.textContent='Não foi possível preencher pelo CEP. Digite o endereço.';
    syncAddressFields(manualFields);
    persist();
  }
}
function syncAddressFields(group) {
  group.hidden=!state.manual;
  if(group.manualControl)group.manualControl.textContent=state.manual?'Buscar pelo CEP':'Preencher endereço manualmente';
  for(const [key,input] of group.inputs)input.value=state[key];
}
function renderContact() {
  field('WhatsApp do dono','ownerPhone',{type:'tel',inputMode:'numeric',autocomplete:'tel'});
  const alternate=node('div','',fields);
  const same=choice(fields,'Usar o mesmo número para os agendamentos da barbearia',state.samePhone,(checked)=>{
    state.samePhone=checked;alternate.hidden=checked;
  });
  same.after(alternate);
  const shop=makeField(alternate,'WhatsApp da barbearia','tel',state.shopPhone,(input)=>{input.value=state.shopPhone=phoneMask(input.value);},{inputMode:'numeric'});
  shop.autocomplete='tel';
  node('p','Esse número fica no site e recebe a mensagem quando o cliente a envia pelo WhatsApp.',alternate).className='muted';
  alternate.hidden=state.samePhone;
  const cep=field('CEP','cep',{inputMode:'numeric',autocomplete:'postal-code',maxLength:9});
  const status=node('p',state.manual?'':state.street?[state.street,state.neighborhood,state.city+' / '+state.uf].filter(Boolean).join(' · '):'',fields);
  status.setAttribute('role','status');
  status.className='muted';
  const manual=control(fields,state.manual?'Buscar pelo CEP':'Preencher endereço manualmente',()=>{
    state.manual=!state.manual;
    manual.textContent=state.manual?'Buscar pelo CEP':'Preencher endereço manualmente';
    syncAddressFields(group);persist();
    if(!state.manual)void lookupCep(status,group);
    else {cepQuery?.abort();status.textContent='';}
  });
  const group=node('div','',fields);
  group.manualControl=manual;
  group.inputs=[['street','Rua'],['neighborhood','Bairro'],['city','Cidade'],['uf','UF']].map(([key,label])=>
    [key,makeField(group,label,'text',state[key],(input)=>{state[key]=input.value;},{maxLength:key==='uf'?2:60})]);
  syncAddressFields(group);
  field('Número','number',{inputMode:'numeric',maxLength:12});
  field('Complemento ou referência (opcional)','complement',{maxLength:40});
  cep.addEventListener('input',()=>{
    if(!state.manual){Object.assign(state,{street:'',neighborhood:'',city:'',uf:''});persist();preview();}
    void lookupCep(status,group);
  });
}
function renderServices() {
  const quick=node('fieldset','',fields);
  node('legend','Serviços rápidos',quick);
  const list=node('div','',fields);
  const draw=()=>{
    list.replaceChildren();
    for(const service of state.services) {
      const box=node('fieldset','',list);
      node('legend',service.preset||'Seu serviço',box);
      makeField(box,'Nome','text',service.name,(input)=>{service.name=input.value;},{maxLength:60});
      makeField(box,'Preço (R$)','text',service.price,(input)=>{service.price=input.value;},{inputMode:'decimal',maxLength:8});
      const times=node('fieldset','',box);
      node('legend','Duração',times);
      for(const minutes of [20,30,45,60])choice(times,minutes===60?'1h':minutes+' min',service.duration===minutes,()=>{service.duration=minutes;},'radio',service.id);
      control(box,'Remover serviço',()=>{state.services=state.services.filter(item=>item.id!==service.id);persist();render(false);});
    }
  };
  for(const [name,price,duration] of presets)choice(quick,name,state.services.some(s=>s.preset===name),(checked)=>{
    if(checked&&state.services.length>=8){showError('Cadastre até oito serviços.');render(false);return;}
    state.services=checked?[...state.services,{id:crypto.randomUUID(),preset:name,name,price,duration}]:state.services.filter(s=>s.preset!==name);
    draw();
  });
  control(fields,'Adicionar serviço',()=>{
    if(state.services.length>=8){showError('Cadastre até oito serviços.');return;}
    state.services.push({id:crypto.randomUUID(),name:'',price:'',duration:30});
    persist();draw();preview();
    list.lastElementChild?.querySelector('input')?.focus();
  });
  draw();
}
function renderCapacity() {
  const group=node('fieldset','',fields);
  node('legend','Atendimentos simultâneos',group);
  for(const count of [1,2,3,4])choice(group,String(count),state.capacity===count,(checked)=>{
    if(checked){state.capacity=count;input.value=count;}
  },'radio','capacity');
  const input=makeField(fields,'Quantidade','number',state.capacity,(el)=>{
    state.capacity=el.valueAsNumber;
    for(const [i,radio] of [...group.querySelectorAll('input')].entries())radio.checked=i+1===state.capacity;
  },{min:1,max:20,inputMode:'numeric'});
}
function renderHours() {
  const group=node('fieldset','',fields);
  node('legend','Dias de atendimento',group);
  for(const i of [1,2,3,4,5,6,0])choice(group,weekdays[i],state.days.includes(i),(checked)=>{
    state.days=checked?[...state.days,i].sort((a,b)=>(a||7)-(b||7)):state.days.filter(n=>n!==i);
  });
  field('Abre às','opens',{type:'time'});
  field('Fecha às','closes',{type:'time'});
  const toggle=choice(fields,'Faz pausa para almoço',state.lunch,(checked)=>{state.lunch=checked;pause.hidden=!checked;});
  const pause=node('div','',fields);
  toggle.after(pause);
  makeField(pause,'Início da pausa','time',state.lunchStart,(input)=>{state.lunchStart=input.value;});
  makeField(pause,'Fim da pausa','time',state.lunchEnd,(input)=>{state.lunchEnd=input.value;});
  pause.hidden=!state.lunch;
}
function renderThemes() {
  for(const [key,theme] of Object.entries(themes)){
    const item=choice(fields,theme.name,state.theme===key,(checked)=>{if(checked)state.theme=key;},'radio','theme');
    item.classList.add('theme-choice');
    const swatches=node('span','',item.lastElementChild);
    swatches.className='swatches';swatches.setAttribute('aria-hidden','true');
    for(const color of [theme.background,theme.accent])node('i','',swatches).style.backgroundColor=color;
  }
}
function renderSummary() {
  pairs(fields,[
    ['Barbearia',state.name],['WhatsApp de agendamentos',phoneMask(appointmentPhone())],['Endereço',address()],
    ['Serviços',state.services.map(s=>s.name+' · '+money.format(price(s.price))+' · '+s.duration+' min').join('; ')],
    ['Atendimentos ao mesmo tempo',String(state.capacity)],['Expediente',scheduleText()],['Estilo',themes[state.theme].name],
  ]);
  if(auth.currentUser) {
    node('p','Você está usando sua conta do CorteCerto.',fields).className='muted';
    return;
  }
  makeField(fields,'E-mail','email','',null,{id:'onboarding-email',required:true,autocomplete:'email'});
  makeField(fields,'Senha','password','',null,{id:'onboarding-password',required:true,minLength:6,autocomplete:existingAccount?'current-password':'new-password'});
  control(fields,existingAccount?'Criar uma conta nova':'Já tenho conta',()=>{
    existingAccount=!existingAccount;
    const email=$('#onboarding-email').value;
    render(false);
    $('#onboarding-email').value=email;
    $('#onboarding-password').focus();
  });
}
const steps=[
  ['Qual é o nome da barbearia?','',()=>field('Nome da barbearia','name',{maxLength:80,autocomplete:'organization'})],
  ['WhatsApp e endereço','O número de agendamentos aparece no seu site.',renderContact],
  ['Quais serviços você oferece?','Adicione preço e duração.',renderServices],
  ['Quantos clientes você atende ao mesmo tempo?','Esse número é o limite de reservas no mesmo horário.',renderCapacity],
  ['Quando sua barbearia abre?','Aplique o mesmo horário aos dias que escolher.',renderHours],
  ['Escolha o estilo do site','Você pode conferir a prévia.',renderThemes],
  ['Confira e publique','Revise os dados e crie seu acesso.',renderSummary],
];
function render(focus=true) {
  const [title,description,draw]=steps[state.step-1];
  $('#step-label').textContent='Passo '+state.step+' de 7';
  $('#step-progress').value=state.step;
  $('#step-title').textContent=title;
  $('#step-description').textContent=description;
  $('#step-back').hidden=state.step===1;
  $('#leave-setup').hidden=state.step!==1;
  next.textContent=state.step===7?'Gerar e publicar site':'Continuar';
  showError();fields.replaceChildren();draw();preview();
  if(focus)$('#step-title').focus();
}
function price(value) { return Number(String(value).trim().replace(',','.')); }
function validate(step) {
  if(step===1 && (slugify(state.name).length<3||state.name.trim().length>80))return 'Informe o nome da barbearia.';
  if(step===2) {
    if(!validPhone(state.ownerPhone)||(!state.samePhone&&!validPhone(state.shopPhone)))return 'Informe um WhatsApp válido com DDD.';
    if(!state.street.trim()||!state.number.trim()||!state.city.trim()||!/^[a-z]{2}$/i.test(state.uf.trim()))return 'Preencha rua, número, cidade e UF. Use o endereço manual se precisar.';
  }
  if(step===3 && (!state.services.length||state.services.some(s=>!s.name.trim()||String(s.price).trim()===''||!Number.isFinite(price(s.price))||price(s.price)<0||price(s.price)>9999)))return 'Informe nome, preço e duração de pelo menos um serviço.';
  if(step===4 && (!Number.isInteger(state.capacity)||state.capacity<1||state.capacity>20))return 'Escolha de 1 a 20 atendimentos.';
  if(step===5 && (!state.days.length||!state.opens||!state.closes||state.opens>=state.closes||
    (state.lunch&&(!state.lunchStart||!state.lunchEnd||state.opens>=state.lunchStart||state.lunchStart>=state.lunchEnd||state.lunchEnd>=state.closes))))return 'Confira os dias e horários de funcionamento.';
  return '';
}
async function publish() {
  for(let i=1;i<=6;i++) {
    const error=validate(i);
    if(error){state.step=i;persist();render();showError(error);return;}
  }
  let user=auth.currentUser;
  if(!user) {
    const email=$('#onboarding-email').value.trim();
    const password=$('#onboarding-password').value;
    const credential=existingAccount?await signInWithEmailAndPassword(auth,email,password):await createUserWithEmailAndPassword(auth,email,password);
    user=credential.user;
    $('#onboarding-password').value='';
  }
  if(await isPlatformAdmin(user)){location.replace('admin-cortecerto.html');return;}
  const services=state.services.map(s=>({id:s.id,name:s.name.trim(),price:price(s.price),duration:s.duration}));
  if(state.savedShop && state.savedShop.uid!==user.uid)throw new Error('Entre com a conta que iniciou a publicação.');
  const shopRef=state.savedShop?doc(db,'barbershops',state.savedShop.id):doc(collection(db,'barbershops'));
  const slug=state.savedShop?.slug??slugify(state.name).slice(0,36).replace(/-$/,'')+'-'+shopRef.id.slice(0,8).toLowerCase();
  const siteRef=doc(db,'publicSites',slug);
  const profile={
    name:state.name.trim(), city:state.city.trim(), neighborhood:state.neighborhood.trim(), address:address(),
    phone:appointmentPhone(), hours:scheduleText(), accent:themes[state.theme].accent, updatedAt:serverTimestamp(),
  };
  const batch=writeBatch(db);
  if(!state.savedShop) {
    batch.set(shopRef,{ownerUid:user.uid,slug,status:'draft',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
    batch.set(doc(db,'barbershops',shopRef.id,'members',user.uid),{role:'owner',active:true,createdAt:serverTimestamp()});
    batch.set(siteRef,{...profile,shopId:shopRef.id,slug,status:'draft',services,serviceIds:services.map(s=>s.id),barbers:[],barberIds:[]});
    await batch.commit();
    state.savedShop={id:shopRef.id,slug,uid:user.uid};persist();
  }
  const hours=state.lunch?[[state.opens,state.lunchStart],[state.lunchEnd,state.closes]]:[[state.opens,state.closes]];
  await saveAgenda({shopId:shopRef.id,services,agenda:{capacity:state.capacity,stepMinutes:15,services,
    barbers:[{id:'solo',name:'Agenda da barbearia',serviceIds:services.map(s=>s.id),
      weekly:Object.fromEntries(state.days.map(day=>[day,hours])),exceptions:{}}]},
    onboarding:{ownerPhone:'55'+phoneDigits(state.ownerPhone),whatsappAgendamento:appointmentPhone(),theme:state.theme}});
  const finish=writeBatch(db);
  finish.update(shopRef,{status:'published',updatedAt:serverTimestamp()});
  finish.update(siteRef,{...profile,status:'published'});
  await finish.commit();
  try {localStorage.removeItem(key);} catch {}
  location.replace('admin.html?shopId='+encodeURIComponent(shopRef.id));
}
form.addEventListener('submit',async(event)=>{
  event.preventDefault();
  if(processing)return;
  showError();
  if(state.step<7) {
    const error=validate(state.step);
    if(error){showError(error);return;}
    cepQuery?.abort();
    state.step+=1;persist();render();return;
  }
  processing=true;next.disabled=true;$('#step-back').disabled=true;next.textContent='Publicando…';
  try{await publish();}
  catch(error){
    if(error.code==='auth/email-already-in-use'){existingAccount=true;render(false);showError('Já existe uma conta com esse e-mail. Entre para continuar.');}
    else if(error.code?.startsWith('auth/'))showError('Não foi possível entrar. Confira o e-mail e a senha.');
    else showError(error.message||'Não foi possível publicar. Seu rascunho foi mantido.');
  }finally{processing=false;next.disabled=false;$('#step-back').disabled=false;next.textContent=state.step===7?'Gerar e publicar site':'Continuar';}
});
$('#step-back').addEventListener('click',()=>{if(!processing&&state.step>1){cepQuery?.abort();state.step--;persist();render();}});
$('#open-preview').addEventListener('click',()=>$('#mobile-preview').showModal());
$('#close-preview').addEventListener('click',()=>$('#mobile-preview').close());
const user=await new Promise(resolve=>{const remove=onAuthStateChanged(auth,account=>{remove();resolve(account);});});
try {
  if(await isPlatformAdmin(user))location.replace('admin-cortecerto.html');
  else {render(false);next.disabled=false;$('#open-preview').hidden=false;}
} catch {showError('Não foi possível conferir o acesso. Atualize a página para tentar novamente.');}
