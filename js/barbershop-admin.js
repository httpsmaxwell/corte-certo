import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, startAfter, where } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { decideBooking, getAgenda, saveAgenda } from './booking-api.js';
import { auth, db } from './firebase.js';
import { isPlatformAdmin } from './platform-access.js';

const params = new URLSearchParams(location.search);
const demo = params.get('demo') === '1';
const shopId = params.get('shopId');
const banner = document.querySelector('#shop-banner');
const header = document.querySelector('#shop-header');
const main = document.querySelector('#shop-content');
const accessError = document.querySelector('#shop-access-error');
const accessMessage = document.querySelector('#shop-access-message');

function setupShareBanner(siteUrl) {
  const banner = document.querySelector('#shop-share-banner');
  if (!banner) return;
  const urlText = document.querySelector('#shop-public-url-text');
  const openLink = document.querySelector('#btn-open-shop-link');
  const copyBtn = document.querySelector('#btn-copy-shop-link');
  if (urlText) urlText.textContent = siteUrl;
  if (openLink) openLink.href = siteUrl;
  if (copyBtn) {
    copyBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(siteUrl);
        const originalText = copyBtn.textContent;
        copyBtn.textContent = '✓ Link copiado!';
        setTimeout(() => { copyBtn.textContent = originalText; }, 3000);
      } catch {
        window.prompt('Copie o link abaixo:', siteUrl);
      }
    };
  }
}

function textNode(tag, text, className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function showError(message) {
  accessMessage.textContent = message;
  accessError.hidden = false;
}

function statusText(status) {
  return ({ pending: 'Aguardando aprovação', approved: 'Aprovado', contacted: 'Em contato', declined: 'Recusado', cancelled: 'Cancelado', expired: 'Expirado' })[status] || status;
}

function approvalStatus(data) {
  if (data.status === 'pending' && data.requestedAt?.toMillis?.() <= Date.now()) return 'expired';
  return data.status;
}

function makeAppointmentRow(snapshot, isOwner) {
  const data = snapshot.data();
  const row = document.createElement('article');
  row.className = 'schedule-row';
  const when = document.createElement('time');
  if (data.requestedDate && data.requestedTime) when.dateTime = data.requestedDate + 'T' + data.requestedTime;
  when.append(textNode('strong', data.requestedTime || '—'), textNode('span', data.requestedDate?.split('-').reverse().join('/') || ''));
  row.append(when);
  const person = document.createElement('div');
  person.className = 'schedule-person';
  person.append(textNode('b', data.customerName || 'Cliente'), textNode('span',
    [data.customerPhone,showTeam ? data.barberSnapshot?.name : '',data.serviceSnapshot?.name || 'Serviço'].filter(Boolean).join(' · ')));
  if(data.suggestedSlot) {
    const when=data.suggestedSlot.date.split('-').reverse().join('/')+' às '+data.suggestedSlot.time;
    person.append(textNode('span','Horário sugerido: '+when));
    const phone=String(data.customerPhone ?? '').replace(/\D/g,'');
    if (/^(?:55)?\d{10,11}$/.test(phone)) {
      const link=textNode('a','Enviar sugestão pelo WhatsApp','text-link');
      link.href='https://wa.me/'+(phone.length<=11?'55':'')+phone+'?text='+encodeURIComponent('Olá! Podemos atender seu pedido em '+when+'?');
      link.target='_blank';
      link.rel='noopener noreferrer';
      person.append(link);
    }
  }
  const status = approvalStatus(data);
  row.append(person, textNode('span', statusText(status), `status-pill owner-state owner-state-${status}`));
  if (data.status === 'pending' && isOwner) {
    const actions = document.createElement('div');
    actions.className = 'request-actions';
    const contacted = textNode('button', 'Aprovar pedido', 'button button-primary button-small');
    contacted.type = 'button';
    contacted.addEventListener('click', () => updateRequest(snapshot.id, 'approved', actions));
    const decline = textNode('button', 'Recusar pedido', 'button button-outline button-small');
    decline.type = 'button';
    decline.addEventListener('click', () => updateRequest(snapshot.id, 'declined', actions));
    if (data.bookingVersion === 1 && status === 'pending') actions.append(contacted);
    else if (status === 'pending') actions.append(textNode('span', 'Pedido anterior à agenda. Solicite um novo horário ao cliente antes de aprovar.'));
    actions.append(decline);
    if(data.suggestedSlot && data.bookingVersion===1) {
      const confirmSuggestion=agendaButton('Confirmar horário sugerido',()=>{
        if(window.confirm('O cliente aceitou o novo horário?')) void updateRequest(snapshot.id,'approved',actions,true);
      });
      actions.append(confirmSuggestion);
    }
    row.append(actions);
    if(data.bookingVersion===1 && status==='pending') slotActions(row,snapshot,'suggest');
  }
  if (status === 'approved' && isOwner) {
    const actions = document.createElement('div');
    actions.className = 'request-actions';
    if (data.customerPhone) {
      const cleanPhone = String(data.customerPhone).replace(/\D/g, '');
      if (cleanPhone.length >= 10) {
        const fullPhone = cleanPhone.startsWith('55') ? cleanPhone : '55' + cleanPhone;
        const serviceName = data.serviceSnapshot?.name || 'seu atendimento';
        const dateFormatted = data.requestedDate ? data.requestedDate.split('-').reverse().join('/') : 'a data combinada';
        const text = encodeURIComponent(`Olá, ${data.customerName || 'amigo'}! Seu agendamento para ${serviceName} no dia ${dateFormatted} às ${data.requestedTime || ''} foi aprovado com sucesso! Te esperamos.`);
        const zap = textNode('a', '💬 Avisar no WhatsApp', 'button button-primary button-small button-whatsapp');
        zap.href = `https://wa.me/${fullPhone}?text=${text}`;
        zap.target = '_blank';
        zap.rel = 'noopener';
        actions.append(zap);
      }
    }
    const cancel = textNode('button', 'Cancelar reserva', 'button button-outline button-small');
    cancel.type = 'button';
    cancel.addEventListener('click', () => {
      if (window.confirm('Cancelar a reserva e liberar o horário?')) updateRequest(snapshot.id, 'cancelled', actions);
    });
    actions.append(cancel);
    row.append(actions);
    if(data.bookingVersion===1) slotActions(row,snapshot,'reschedule');
  }
  return row;
}

async function updateRequest(appointmentId, decision, actions, useSuggestion = false) {
  const buttons = [...actions.querySelectorAll('button')];
  buttons.forEach((button) => { button.disabled = true; });
  const note = document.querySelector('#shop-appointment-note');
  try {
    await decideBooking({ shopId, appointmentId, decision, useSuggestion });
    void refreshDay();
  } catch (error) {
    note.textContent = error.code?.endsWith('failed-precondition')
      ? 'O pedido mudou ou o horário ficou indisponível. Revise a agenda.'
      : 'Não foi possível atualizar a solicitação agora.';
    buttons.forEach((button) => { button.disabled = false; });
  }
}

let stopRequests;
let showTeam = false;
let refreshDay = async () => {};

function dateToday() {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Manaus',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}

function slotActions(row, snapshot, decision) {
  const data = snapshot.data();
  const box = document.createElement('details');
  box.className = 'owner-slot-action';
  box.append(textNode('summary', decision === 'suggest' ? 'Sugerir outro horário' : 'Reagendar'));
  const date=agendaInput(box,'Dia','date',data.suggestedSlot?.date ?? data.requestedDate);
  date.min=dateToday();
  const time=agendaInput(box,'Horário','time',data.suggestedSlot?.time ?? data.requestedTime);
  const feedback=textNode('p','');
  feedback.setAttribute('role','status');
  const save=agendaButton('Salvar horário',async()=>{
    if(!date.value||!time.value){feedback.textContent='Escolha o dia e o horário.';return;}
    save.disabled=true;
    try{
      await decideBooking({shopId,appointmentId:snapshot.id,decision,date:date.value,time:time.value});
      await refreshDay();
      feedback.textContent=decision==='suggest'?'Sugestão salva. Combine com o cliente.':'Horário alterado.';
    }catch(error){feedback.textContent=error.message;}
    finally{save.disabled=false;}
  });
  box.append(save,feedback);
  row.append(box);
}

function agendaButton(label, action, variant = 'button-outline') {
  const button = textNode('button', label, 'button button-small ' + variant);
  button.type = 'button';
  button.addEventListener('click', action);
  return button;
}

function agendaInput(parent, labelText, type, value = '') {
  const label = textNode('label', labelText, 'owner-input');
  const input = document.createElement('input');
  input.type = type;
  input.value = value;
  label.append(input);
  parent.append(label);
  return input;
}

function invalidAgenda(input, message) {
  if (input.closest('details')) input.closest('details').open = true;
  input.focus();
  throw new Error(message);
}

function periodEditor(parent, original = []) {
  const list = document.createElement('div');
  list.className = 'owner-period-list';
  const empty = textNode('p', 'Sem atendimento.', 'owner-editor-note');
  list.append(empty);
  const rows = [];
  function add([start = '', end = ''] = [], focus = false) {
    const row = document.createElement('div');
    row.className = 'owner-period';
    const from = agendaInput(row, 'Início', 'time', start);
    const until = agendaInput(row, 'Fim', 'time', end === '24:00' ? '00:00' : end);
    const entry = { row, from, until };
    rows.push(entry);
    const remove = agendaButton('Remover período', () => {
      rows.splice(rows.indexOf(entry), 1);
      row.remove();
      empty.hidden = rows.length > 0;
      addButton.focus();
    });
    row.append(remove);
    list.append(row);
    empty.hidden = true;
    if (focus) from.focus();
  }
  const addButton = agendaButton('Adicionar período', () => add([], true));
  parent.append(list, addButton);
  original.forEach((period) => add(period));
  return {
    replace(periods) {
      for (const { row } of rows) row.remove();
      rows.length = 0;
      empty.hidden = false;
      periods.forEach((period) => add(period));
    },
    read() {
      return rows.map(({ from, until }) => {
        if (!from.value || !until.value) invalidAgenda(!from.value ? from : until, 'Preencha o início e o fim de cada período.');
        const end = until.value === '00:00' ? '24:00' : until.value;
        if (from.value >= end) invalidAgenda(until, 'O fim deve ser depois do início.');
        return [from.value, end];
      });
    },
  };
}

async function configureAgenda(profile) {
  document.querySelector('#shop-agenda-settings').hidden = false;
  document.querySelector('#shop-agenda-link').hidden = false;
  const form = document.querySelector('#shop-agenda-form');
  const fields = document.querySelector('#shop-agenda-fields');
  const feedback = document.querySelector('#shop-agenda-message');
  const button = document.querySelector('#shop-agenda-save');
  button.disabled = true;
  feedback.textContent = 'Carregando disponibilidade…';
  let agenda;
  try {
    ({ agenda } = demo ? { agenda: null } : await getAgenda({ shopId }));
  } catch {
    feedback.textContent = 'Não foi possível carregar a disponibilidade. Atualize a página para tentar de novo.';
    return;
  }
  const setup = document.querySelector('#shop-agenda-setup');
  const hasAvailability = (item) => item?.barbers?.some((barber) =>
    barber.serviceIds.length && [...Object.values(barber.weekly), ...Object.values(barber.exceptions)].some((periods) => periods.length));
  setup.hidden = demo || Boolean(hasAvailability(agenda));
  fields.replaceChildren();
  const durations = document.createElement('fieldset');
  durations.className = 'owner-durations';
  durations.id = 'editar-servicos';
  durations.append(textNode('legend', 'Serviços'));
  fields.append(durations);
  const services = [];
  let editors = [];
  function addService({id=crypto.randomUUID(),name='',price=0,description='',active=true,duration=30}={}) {
    const row=document.createElement('fieldset');
    row.append(textNode('legend',name || 'Novo serviço'));
    durations.append(row);
    const nameInput=agendaInput(row,'Nome','text',name);
    nameInput.required=true;
    nameInput.maxLength=60;
    const priceInput=agendaInput(row,'Preço (R$)','number',price);
    Object.assign(priceInput,{min:'0',max:'9999',step:'0.01',required:true});
    const input = agendaInput(row, 'Duração (min)', 'number', agenda?.services?.find((entry) => entry.id === id)?.duration ?? duration);
    Object.assign(input, { min: '5', max: '480', required: true });
    const activeInput=agendaInput(row,'Disponível para pedidos','checkbox');
    activeInput.checked=active;
    const entry={id,nameInput,priceInput,input,activeInput,description};
    services.push(entry);
    for(const editor of editors) editor.addChoice(entry);
    row.append(agendaButton('Excluir serviço',()=>{
      services.splice(services.indexOf(entry),1);
      for(const editor of editors) editor.removeChoice(id);
      row.remove();
    }));
    return entry;
  }
  for(const service of profile.services ?? []) addService(service);
  fields.append(agendaButton('Adicionar serviço',()=>{
    if(services.length>=8){feedback.textContent='Cadastre até oito serviços.';return;}
    addService().nameInput.focus();
  }));
  const stepInput=agendaInput(fields,'Intervalo entre horários (min)','number',agenda?.stepMinutes ?? 15);
  Object.assign(stepInput,{min:'5',max:'120',required:true});
  const capacityInput=agendaInput(fields,'Atendimentos ao mesmo tempo','number',agenda?.capacity ?? 1);
  capacityInput.parentElement.hidden=showTeam;
  Object.assign(capacityInput,{min:'1',max:'20',required:true});
  const team = (profile.barbers || []).filter(({ id }) => id !== 'any');
  const staff = showTeam && team.length ? team : [{ id: 'solo', name: 'Agenda da barbearia' }];
  const days = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
  fields.append(textNode('h3', showTeam ? 'Horários por profissional' : 'Horários de funcionamento'));
  editors = staff.map(({ id, name }, staffIndex) => {
    const previous = agenda?.barbers?.find((entry) => entry.id === id);
    const group = document.createElement('details');
    group.className = 'owner-professional';
    group.name = 'owner-professionals';
    group.open = staffIndex === 0;
    group.append(textNode('summary', name));
    fields.append(group);
    const choices = document.createElement('div');
    choices.className = 'owner-service-choices';
    if(showTeam) group.append(textNode('h4', 'Serviços atendidos'),choices);
    group.append(textNode('h4', 'Expediente semanal'),textNode('p','Use dois períodos para incluir uma pausa, como o almoço.','owner-editor-note'));
    const assigned = new Map();
    function addChoice(service) {
      if(!showTeam)return;
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = previous ? previous.serviceIds.includes(service.id) : true;
      const caption=textNode('span',service.nameInput.value || 'Novo serviço');
      service.nameInput.addEventListener('input',()=>{caption.textContent=service.nameInput.value || 'Novo serviço';});
      label.append(input,caption);
      choices.append(label);
      assigned.set(service.id,{input,label});
    }
    for(const service of services) addChoice(service);
    function removeChoice(serviceId){
      assigned.get(serviceId)?.label.remove();
      assigned.delete(serviceId);
    }
    const week = document.createElement('div');
    week.className = 'owner-week';
    group.append(week);
    const weekly = days.map((day, index) => {
      const panel = document.createElement('fieldset');
      panel.append(textNode('legend', day));
      week.append(panel);
      return periodEditor(panel, previous?.weekly?.[index] || []);
    });
    const copyRow = document.createElement('div');
    copyRow.className = 'owner-copy';
    const copyLabel = textNode('label', 'Copiar expediente de');
    const source = document.createElement('select');
    days.forEach((day, index) => { source.add(new Option(day, index)); });
    source.value = '1';
    copyLabel.append(source);
    const copyFeedback = textNode('p', '', 'owner-editor-note');
    copyFeedback.setAttribute('role', 'status');
    const copyButton = agendaButton('Aplicar aos dias úteis', () => {
      try {
        const periods = weekly[Number(source.value)].read();
        if (!periods.length) throw new Error('Adicione um período ao dia escolhido antes de copiar.');
        for (const index of [1, 2, 3, 4, 5]) weekly[index].replace(periods);
        copyFeedback.textContent = 'Expediente copiado para segunda a sexta. Salve para aplicar à agenda.';
      } catch (error) {
        copyFeedback.textContent = error.message;
      }
    });
    copyRow.append(copyLabel, copyButton);
    week.before(copyRow, copyFeedback);
    group.append(textNode('h4', 'Datas especiais'));
    const exceptionsList = document.createElement('div');
    group.append(textNode('p', 'Bloqueie o dia inteiro ou informe os períodos em que não haverá atendimento.', 'owner-editor-note'), exceptionsList);
    const exceptions = [];
    function addException(date = '', periods = [], focus = false) {
      const entry = document.createElement('fieldset');
      entry.className = 'owner-special-day';
      entry.append(textNode('legend', 'Data especial'));
      exceptionsList.append(entry);
      const day = agendaInput(entry, 'Data', 'date', date);
      const editor = periodEditor(entry, periods);
      const mode=document.createElement('select');
      mode.add(new Option('Bloquear períodos','block'));
      mode.add(new Option('Definir horários abertos','open'));
      mode.value=focus?'block':'open';
      const modeLabel=textNode('label','Ajuste para esta data');
      modeLabel.append(mode);
      day.parentElement.after(modeLabel);
      const item = { day, editor, mode };
      exceptions.push(item);
      entry.append(agendaButton('Remover data especial', () => {
        exceptions.splice(exceptions.indexOf(item), 1);
        entry.remove();
        addExceptionButton.focus();
      }));
      if (focus) day.focus();
    }
    const addExceptionButton = agendaButton('Adicionar data especial', () => addException('', [], true));
    group.append(addExceptionButton);
    for (const [date, periods] of Object.entries(previous?.exceptions || {})) addException(date, periods);
    return { id, name, assigned, weekly, exceptions, addChoice, removeChoice };
  });
  feedback.textContent = services.length ? '' : 'Cadastre um serviço primeiro.';
  button.disabled = false;
  form.onsubmit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    feedback.textContent = 'Salvando disponibilidade…';
    try {
      const barbers = editors.map(({ id, name, assigned, weekly, exceptions }) => {
        const specialDays = {};
        const week=Object.fromEntries(weekly.map((editor, day) => [day, editor.read()]));
        for (const { day, editor, mode } of exceptions) {
          if (!day.value || Object.hasOwn(specialDays, day.value)) invalidAgenda(day, 'Informe uma data diferente para cada exceção.');
          const periods=editor.read();
          const weekday=new Date(day.value+'T12:00:00Z').getUTCDay();
          specialDays[day.value] = mode.value==='open' ? periods : periods.length ? periods.reduce((open,[start,end])=>
            open.flatMap(([from,to])=>end<=from||start>=to?[[from,to]]:[
              ...(start>from?[[from,start]]:[]),...(end<to?[[end,to]]:[]),
            ]),week[weekday]) : [];
        }
        return {
          id, name, serviceIds: showTeam ? [...assigned].filter(([,entry])=>entry.input.checked).map(([id])=>id) : services.map(({id})=>id),
          weekly: week,
          exceptions: specialDays,
        };
      });
      const updated = {
        stepMinutes: stepInput.valueAsNumber,
        capacity: capacityInput.valueAsNumber,
        services: services.map(({ id, nameInput, input }) => ({ id, name:nameInput.value.trim(), duration: input.valueAsNumber })),
        barbers,
      };
      if (!demo) {
        await saveAgenda({ shopId, agenda: updated, services:services.map(({id,nameInput,priceInput,activeInput,description})=>({
          id,name:nameInput.value.trim(),price:priceInput.valueAsNumber,active:activeInput.checked,description,
        })) });
        void refreshDay();
        setup.hidden = Boolean(hasAvailability(updated));
      }
      feedback.textContent = demo ? 'Disponibilidade simulada nesta tela.' : 'Disponibilidade salva.';
    } catch (error) {
      feedback.textContent = error.message || 'Não foi possível salvar. Revise os horários.';
    } finally {
      button.disabled = false;
    }
  };
}

async function loadShop() {
  const [shopSnapshot, membership] = await Promise.all([
    getDoc(doc(db, 'barbershops', shopId)),
    getDoc(doc(db, 'barbershops', shopId, 'members', auth.currentUser.uid)),
  ]);
  if (!shopSnapshot.exists() || !membership.exists() || membership.data().active !== true) {
    showError('Esta conta não tem permissão para ver esta barbearia.');
    return;
  }
  const shop = shopSnapshot.data();
  const publicSnapshot = await getDoc(doc(db, 'publicSites', shop.slug));
  const profile = publicSnapshot.exists() ? publicSnapshot.data() : {};
  showTeam = profile.config?.recursos?.escolherBarbeiro === true;
  document.querySelector('a[href="#equipe"]').hidden = !showTeam;
  document.querySelector('#equipe').hidden = !showTeam;
  banner.hidden = false;
  header.hidden = false;
  main.hidden = false;
  document.querySelector('#shop-banner-title').textContent = shop.status === 'published' ? 'BARBEARIA PUBLICADA' : 'RASCUNHO DA BARBEARIA';
  document.querySelector('#shop-banner-message').textContent = shop.status === 'published' ? 'Seu site está no ar.' : 'Seu site ainda não foi publicado.';
  document.querySelector('#shop-heading').textContent = profile.name || 'Sua barbearia';
  const publicRelative = shop.status === 'published' ? `site.html?slug=${encodeURIComponent(shop.slug)}` : `site.html?slug=${encodeURIComponent(shop.slug)}&preview=1`;
  document.querySelector('#shop-site-link').href = publicRelative;
  setupShareBanner(new URL(publicRelative, location.href).href);
  document.querySelector('#edit-shop-link').href = `configurar-negocio.html?shopId=${encodeURIComponent(shopId)}`;
  const isOwner = membership.data().role === 'owner' && shop.ownerUid === auth.currentUser.uid;
  stopRequests?.();
  const requests = collection(db, 'barbershops', shopId, 'appointments');
  const history = document.querySelector('#shop-history');
  const historyNote = document.querySelector('#shop-history-note');
  const more = document.querySelector('#shop-history-more');
  const historyQuery = [where('status', 'in', ['approved', 'declined', 'cancelled', 'contacted']), orderBy('createdAt', 'desc')];
  let cursor;
  let historyVersion = 0;
  let nextPage;
  document.querySelector('#shop-history-panel').hidden = false;
  const stopQueue = onSnapshot(query(requests, where('status', '==', 'pending')), (snapshot) => {
    const appointments = [...snapshot.docs].sort((a, b) => Number(approvalStatus(b.data()) === 'pending') - Number(approvalStatus(a.data()) === 'pending') || (a.data().requestedAt?.toMillis() ?? 0) - (b.data().requestedAt?.toMillis() ?? 0));
    const pendingCount = appointments.filter((item) => approvalStatus(item.data()) === 'pending').length;

    const requestList = document.querySelector('#shop-appointments');
    requestList.replaceChildren();
    if (!appointments.length) requestList.append(textNode('p', 'Ainda não há pedidos de horário.', 'empty-state'));
    else appointments.forEach((appointment) => requestList.append(makeAppointmentRow(appointment, isOwner)));
    document.querySelector('#shop-appointment-note').textContent = pendingCount + ' aguardando aprovação.';

  }, () => {
    document.querySelector('#shop-appointment-note').textContent = 'Não foi possível acompanhar os pedidos.';
  });
  function appendHistory(docs) {
    for (const item of docs.slice(0, 20)) history.append(makeAppointmentRow(item, isOwner));
    cursor = docs[Math.min(docs.length, 20) - 1];
    more.hidden = docs.length <= 20;
  }
  const stopHistory = onSnapshot(query(requests, ...historyQuery, limit(21)), (snapshot) => {
    historyVersion += 1;
    history.replaceChildren();
    historyNote.textContent = snapshot.empty ? 'Ainda não há decisões no histórico.' : '';
    appendHistory(snapshot.docs);
    nextPage = null;
    more.disabled = false;
  }, () => {
    historyNote.textContent = 'Não foi possível carregar o histórico.';
  });
  more.onclick = async () => {
    if (!cursor || nextPage) return;
    const version = historyVersion;
    const page = getDocs(query(requests, ...historyQuery, startAfter(cursor), limit(21)));
    nextPage = page;
    more.disabled = true;
    try {
      const snapshot = await page;
      if (version === historyVersion) {
        appendHistory(snapshot.docs);
        historyNote.textContent = '';
      }
    } catch {
      if (version === historyVersion) historyNote.textContent = 'Não foi possível carregar mais pedidos.';
    } finally {
      if (nextPage === page) {
        nextPage = null;
        more.disabled = false;
      }
    }
  };
  stopRequests = () => {
    historyVersion += 1;
    stopQueue();
    stopHistory();
  };
  if (isOwner) {
    const panel=document.querySelector('#shop-day-panel');
    const date=document.querySelector('#shop-day-date');
    const status=document.querySelector('#shop-day-status');
    const slots=document.querySelector('#shop-day-slots');
    let version=0;
    panel.hidden=false;
    document.querySelector('#shop-day-link').hidden=false;
    date.value=dateToday();
    refreshDay=async()=>{
      if(!date.value)return;
      const current=++version;
      status.textContent='Carregando agenda…';
      try {
        const response=await getAgenda({shopId,date:date.value});
        if(current!==version)return;
        const labels={free:'Livre',occupied:'Ocupado',blocked:'Bloqueado',partial:'Com vaga'};
        slots.replaceChildren(...response.slots.map(({time,status})=>{
          const item=textNode('li',time+' · '+labels[status],'shop-slot-'+status);
          return item;
        }));
        status.textContent=response.slots.length?'':'Sem expediente neste dia.';
      } catch(error){
        if(current===version){slots.replaceChildren();status.textContent=error.message;}
      }
    };
    date.addEventListener('change',refreshDay);
    void refreshDay();
    void configureAgenda(profile);
  }

  const team = document.querySelector('#shop-team');
  team.replaceChildren();
  (profile.barbers || []).forEach((barber) => {
    const entry = document.createElement('div');
    entry.append(textNode('span', barber.name.slice(0, 1).toUpperCase(), 'staff-avatar'), textNode('span', barber.name));
    team.append(entry);
  });
  if (!team.childElementCount) team.append(textNode('p', 'Nenhum profissional cadastrado.', 'empty-state'));

  const serviceList = document.querySelector('#shop-services');
  serviceList.replaceChildren();
  (profile.services || []).forEach((service) => {
    const entry = document.createElement('div');
    entry.append(textNode('span', service.name));
    entry.append(textNode('small', Number(service.price).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })));
    serviceList.append(entry);
  });
  if (!serviceList.childElementCount) serviceList.append(textNode('p', 'Nenhum serviço cadastrado.', 'empty-state'));
}

if (demo) {
  banner.hidden = false;
  header.hidden = false;
  main.hidden = false;
  document.querySelector('#shop-banner-title').textContent = 'PAINEL ADMINISTRATIVO · DEMONSTRAÇÃO';
  document.querySelector('#shop-banner-message').textContent = 'Agenda e números são dados fictícios; nenhuma ação será salva.';
  document.querySelector('#shop-heading').textContent = 'Norte Barber';
  document.querySelector('#shop-signout').href = 'admin-login.html';
  document.querySelector('#shop-signout').textContent = 'Sair';
  document.querySelector('#shop-site-link').href = 'site.html?demo=1';
  setupShareBanner(new URL('site.html?demo=1', location.href).href);
  document.querySelector('#edit-shop-link').href = 'configurar-negocio.html?demo=1';
  void configureAgenda({ services: [{ id: 'corte', name: 'Corte clássico' }, { id: 'barba', name: 'Barba completa' }], barbers: [{ id: 'rafael', name: 'Rafael' }, { id: 'lucas', name: 'Lucas' }] });

  const example = (customerName, requestedTime, service, status) => makeAppointmentRow({ data: () => ({
    customerName, requestedTime, status, barberSnapshot: { name: 'Rafael' }, serviceSnapshot: { name: service },
  }) }, false);
  document.querySelector('#shop-appointments').replaceChildren(
    example('Marcos Lima', '10:30', 'Barba completa', 'pending'),
    example('Pedro Souza', '11:00', 'Corte + barba', 'pending'),
  );
  document.querySelector('#shop-history-panel').hidden = false;
  document.querySelector('#shop-history').replaceChildren(example('João Silva', '09:30', 'Corte clássico', 'approved'));
  document.querySelector('#shop-appointment-note').textContent = 'Lista ilustrativa. Nenhuma ação é salva nesta demonstração.';
  document.querySelector('#shop-team').innerHTML = '<div><span class="staff-avatar">R</span><span><b>Rafael</b><small>3 pedidos hoje</small></span></div><div><span class="staff-avatar">L</span><span><b>Lucas</b><small>2 pedidos hoje</small></span></div><div><span class="staff-avatar">G</span><span><b>Gabriel</b><small>3 pedidos hoje</small></span></div>';
  document.querySelector('#shop-services').innerHTML = '<div><span><b>Corte clássico</b><small>30 min · R$ 45</small></span></div><div><span><b>Barba completa</b><small>30 min · R$ 35</small></span></div><div><span><b>Corte + barba</b><small>60 min · R$ 70</small></span></div>';
} else {
  document.querySelector('#shop-signout').addEventListener('click', async (event) => {
    event.preventDefault();
    await signOut(auth);
    location.replace('admin-login.html');
  });
  if (!shopId) {
    location.replace('admin-login.html');
  } else {
    onAuthStateChanged(auth, async (user) => {
      if (!user) {
        stopRequests?.();
        location.replace(`admin-login.html?shopId=${encodeURIComponent(shopId)}`);
        return;
      }
      try {
        if (await isPlatformAdmin(user)) location.replace('admin-cortecerto.html');
        else await loadShop();
      }
      catch (error) {
        showError(error.code === 'permission-denied'
          ? 'O Firestore ainda não recebeu as regras de acesso do CorteCerto.'
          : 'Não foi possível carregar a barbearia. Verifique o link e tente novamente.');
      }
    });
  }
}
