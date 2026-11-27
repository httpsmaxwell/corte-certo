import { formatDate, messageUrl } from './booking-format.js';
import { isBookingTour, tourCustomerUrl, tourReceiptUrl, tourShop, tourTimes, readTourOrder, saveTourOrder } from './booking-tour.js';

const params = new URLSearchParams(location.search);
const demo = params.get('demo') === '1';
const tour = isBookingTour(params);
let onAuthStateChanged,signOut,collection,doc,getDoc,getDocs,limit,onSnapshot,orderBy,query,startAfter,where;
let decideBooking,getAgenda,saveAgenda,auth,db,isPlatformAdmin;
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

function makeAppointmentRow(snapshot, isOwner, simulateDecision = null) {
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
    contacted.addEventListener('click', () => simulateDecision ? simulateDecision('approved') : updateRequest(snapshot.id, 'approved', actions));
    const decline = textNode('button', 'Recusar pedido', 'button button-outline button-small');
    decline.type = 'button';
    decline.addEventListener('click', () => simulateDecision ? simulateDecision('declined') : updateRequest(snapshot.id, 'declined', actions));
    if (data.bookingVersion === 1 && status === 'pending') actions.append(contacted);
    else if (status === 'pending') actions.append(textNode('span', 'Peça ao cliente que envie um novo pedido de horário.'));
    actions.append(decline);
    if(data.suggestedSlot && data.bookingVersion===1) {
      const confirmSuggestion=agendaButton('Confirmar horário sugerido',()=>{
        if(window.confirm('O cliente aceitou o novo horário?')) void updateRequest(snapshot.id,'approved',actions,true);
      });
      actions.append(confirmSuggestion);
    }
    row.append(actions);
    if(!simulateDecision&&data.bookingVersion===1&&status==='pending') slotActions(row,snapshot,'suggest');
  }
  if (['approved', 'declined'].includes(status) && isOwner) {
    const actions = document.createElement('div');
    actions.className = 'request-actions';
    const when = [formatDate(data.requestedDate), data.requestedTime].filter(Boolean).join(' às ');
    const time = when ? ' de ' + when : '';
    const message = status === 'approved'
      ? `Olá! Seu agendamento${time} foi aprovado. Até lá!`
      : `Olá! Não conseguimos aceitar seu pedido${time}. Podemos combinar outro horário?`;
    const link = messageUrl(data.customerPhone, message);
    if (link) {
      const zap = textNode('a', 'Avisar no WhatsApp', 'button button-outline button-small');
      zap.href = link;
      zap.target = '_blank';
      zap.rel = 'noopener noreferrer';
      actions.append(zap);
    }
    if (status === 'approved') {
      const cancel = agendaButton('Cancelar reserva', () => {
        if (window.confirm('Cancelar a reserva e liberar o horário?')) void updateRequest(snapshot.id, 'cancelled', actions);
      });
      actions.append(cancel);
    }
    if (actions.childElementCount) row.append(actions);
    if (status === 'approved' && data.bookingVersion === 1) slotActions(row,snapshot,'reschedule');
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

function setupDayPanel(readSlots, initialDate = dateToday()) {
  const date = document.querySelector('#shop-day-date');
  const title = document.querySelector('#shop-day-title');
  const status = document.querySelector('#shop-day-status');
  const list = document.querySelector('#shop-day-slots');
  const today = document.querySelector('#shop-day-today');
  const labels = {free:'Livre', occupied:'Ocupado', blocked:'Bloqueado', partial:'Com vaga'};
  let version = 0;
  let renderedDate = '';
  document.querySelector('#shop-day-panel').hidden = false;
  document.querySelector('#shop-day-link').hidden = false;
  date.value = initialDate;
  async function refresh() {
    const selection = date.value;
    if (!selection) return;
    const current = ++version;
    const isToday = selection === dateToday();
    const sameDate = renderedDate === selection;
    title.textContent = isToday ? 'Agenda de hoje' : 'Agenda de ' + formatDate(selection);
    today.disabled = isToday;
    list.setAttribute('aria-busy', 'true');
    if (!sameDate) list.replaceChildren();
    status.textContent = 'Carregando agenda…';
    try {
      const slots = await readSlots(selection);
      if (current !== version) return;
      const opened = sameDate ? new Set([...list.querySelectorAll('details[open]')].map((item) => item.dataset.period)) : null;
      const groups = new Map();
      for (const slot of slots) {
        const hour = Number(slot.time.slice(0, 2));
        const period = hour < 12 ? 'Manhã' : hour < 18 ? 'Tarde' : 'Noite';
        if (!groups.has(period)) groups.set(period, []);
        groups.get(period).push(slot);
      }
      list.replaceChildren(...[...groups].map(([period, entries], index) => {
        const group = document.createElement('details');
        group.dataset.period = period;
        group.open = opened ? opened.has(period) : index === 0;
        const heading = document.createElement('summary');
        heading.append(textNode('strong', period), textNode('span', entries.length + (entries.length === 1 ? ' horário' : ' horários')));
        const rows = document.createElement('ul');
        rows.className = 'shop-day-slots';
        for (const entry of entries) {
          const row = textNode('li', '', 'shop-slot-' + entry.status);
          row.append(textNode('strong', entry.time), textNode('span', labels[entry.status] || 'Indisponível'));
          rows.append(row);
        }
        group.append(heading, rows);
        return group;
      }));
      renderedDate = selection;
      status.textContent = slots.length ? 'Horários de início no fuso de Manaus.' : 'Sem expediente neste dia.';
    } catch {
      if (current !== version) return;
      list.replaceChildren();
      status.textContent = 'Não foi possível carregar a agenda.';
      list.append(agendaButton('Tentar novamente', refresh));
    } finally {
      if (current === version) list.removeAttribute('aria-busy');
    }
  }
  date.onchange = refresh;
  today.onclick = () => { date.value = dateToday(); void refresh(); };
  return refresh;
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
    add,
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
  const form = document.querySelector('#shop-agenda-form');
  const fields = document.querySelector('#shop-agenda-fields');
  const servicesForm = document.querySelector('#shop-services-form');
  const serviceFields = document.querySelector('#shop-services-fields');
  const servicesFeedback = document.querySelector('#shop-services-message');
  const servicesButton = document.querySelector('#shop-services-save');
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
  serviceFields.replaceChildren();
  document.querySelector('#editar-servicos').hidden = false;
  document.querySelector('#shop-services-link').hidden = false;
  const durations = document.createElement('div');
  durations.className = 'owner-durations';
  serviceFields.append(durations);
  const services = [];
  let editors = [];
  function addService({id=crypto.randomUUID(),name='',price=0,description='',active=true,duration=30}={}) {
    const row=document.createElement('fieldset');
    const legend = textNode('legend',name || 'Novo serviço');
    row.append(legend);
    durations.append(row);
    const nameInput=agendaInput(row,'Nome','text',name);
    nameInput.required=true;
    nameInput.maxLength=60;
    nameInput.addEventListener('input', () => { legend.textContent = nameInput.value.trim() || 'Novo serviço'; });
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
  serviceFields.append(agendaButton('Adicionar serviço',()=>{
    if(services.length>=8){servicesFeedback.textContent='Cadastre até oito serviços.';return;}
    addService().nameInput.focus();
  }));
  const advanced=document.createElement('details');
  advanced.className='owner-advanced';
  advanced.append(textNode('summary','Opções avançadas'));
  fields.append(advanced);
  const stepInput=agendaInput(advanced,'Intervalo entre horários (min)','number',agenda?.stepMinutes ?? 15);
  Object.assign(stepInput,{min:'5',max:'120',required:true});
  const capacityInput=agendaInput(advanced,'Quantas pessoas podem atender ao mesmo tempo','number',agenda?.capacity ?? 1);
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
    function addException(date = '', periods = [], modeValue = 'open', focus = false) {
      const existing = date && exceptions.find(({day}) => day.value === date);
      if (existing) {
        feedback.textContent = 'Esta data já tem um ajuste. Edite o horário nela.';
        existing.day.focus();
        return;
      }
      const entry = document.createElement('fieldset');
      entry.className = 'owner-special-day';
      entry.append(textNode('legend', 'Data especial'));
      exceptionsList.append(entry);
      const day = agendaInput(entry, 'Data', 'date', date);
      const editor = periodEditor(entry, periods);
      const mode=document.createElement('select');
      mode.add(new Option('Bloquear períodos','block'));
      mode.add(new Option('Definir horários abertos','open'));
      mode.value=modeValue;
      const modeLabel=textNode('label','Ajuste para esta data','owner-input');
      modeLabel.append(mode);
      day.parentElement.after(modeLabel);
      const item = { day, editor, mode };
      exceptions.push(item);
      entry.append(agendaButton('Remover data especial', () => {
        exceptions.splice(exceptions.indexOf(item), 1);
        entry.remove();
        addExceptionButton.focus();
      }));
      if (modeValue === 'block') editor.add([], false);
      if (focus) day.focus();
    }
    const addExceptionButton = agendaButton('Adicionar data especial', () => addException('', [], 'open', true));
    const quickActions=document.createElement('div');
    quickActions.className='owner-quick-actions';
    quickActions.append(
      agendaButton('Fechar hoje',()=>addException(dateToday(),[],'open',true)),
      agendaButton('Bloquear horário',()=>addException(dateToday(),[],'block',true)),
      agendaButton('Folga em um dia',()=>addException('',[],'open',true)),
    );
    group.querySelector('summary').after(quickActions);
    group.append(addExceptionButton);
    for (const [date, periods] of Object.entries(previous?.exceptions || {})) addException(date, periods);
    return { id, name, assigned, weekly, exceptions, addChoice, removeChoice };
  });
  feedback.textContent = services.length ? '' : 'Cadastre um serviço primeiro.';
  button.disabled = false;
  servicesButton.disabled = false;
  let savedServices = agenda?.services ?? (profile.services ?? []).map(({id,name,duration}) => ({
    id, name, duration: duration ?? 30,
  }));
  let savedAgenda = agenda ?? {
    stepMinutes: 15, capacity: 1, services: savedServices,
    barbers: staff.map(({id,name}) => ({id,name,serviceIds:savedServices.map((item) => item.id),weekly:{},exceptions:{}})),
  };
  let saving = false;
  const saveSection = async (event, section) => {
    event.preventDefault();
    if (saving) return;
    saving = button.disabled = servicesButton.disabled = true;
    const editServices = section === 'services';
    const message = editServices ? servicesFeedback : feedback;
    message.textContent = editServices ? 'Salvando serviços…' : 'Salvando horários…';
    try {
      const catalog = editServices ? services.map(({id,nameInput,priceInput,activeInput,description}) => ({
        id,name:nameInput.value.trim(),price:priceInput.valueAsNumber,active:activeInput.checked,description,
      })) : undefined;
      const agendaServices = editServices ? services.map(({id,nameInput,input}) => ({
        id, name:nameInput.value.trim(), duration:input.valueAsNumber,
      })) : savedServices;
      const ids = new Set(agendaServices.map(({id}) => id));
      const currentBarbers = new Map(savedAgenda.barbers.map((barber) => [barber.id,barber]));
      const barbers = editServices ? savedAgenda.barbers.map((barber) => ({
        ...barber,
        serviceIds: showTeam ? barber.serviceIds.filter((id) => ids.has(id)) : [...ids],
      })) : editors.map(({ id, name, assigned, weekly, exceptions }) => {
        const specialDays = {};
        const week=Object.fromEntries(weekly.map((editor, day) => [day, editor.read()]));
        for (const { day, editor, mode } of exceptions) {
          if (!day.value || Object.hasOwn(specialDays, day.value)) invalidAgenda(day, 'Informe uma data diferente para cada exceção.');
          const periods=editor.read();
          if (mode.value === 'block' && !periods.length) invalidAgenda(day, 'Informe o período que deseja bloquear.');
          const weekday=new Date(day.value+'T12:00:00Z').getUTCDay();
          specialDays[day.value] = mode.value==='open' ? periods : periods.length ? periods.reduce((open,[start,end])=>
            open.flatMap(([from,to])=>end<=from||start>=to?[[from,to]]:[
              ...(start>from?[[from,start]]:[]),...(end<to?[[end,to]]:[]),
            ]),week[weekday]) : [];
        }
        return {
          id, name, serviceIds: showTeam ? [...ids].filter((serviceId) =>
            assigned.get(serviceId)?.input.checked ?? currentBarbers.get(id)?.serviceIds.includes(serviceId)) : [...ids],
          weekly: week,
          exceptions: specialDays,
        };
      });
      const updated = {
        stepMinutes: editServices ? savedAgenda.stepMinutes : stepInput.valueAsNumber,
        capacity: editServices ? savedAgenda.capacity : capacityInput.valueAsNumber,
        services: agendaServices,
        barbers,
      };
      if (!demo) {
        const result = await saveAgenda({ shopId, agenda: updated, services: catalog });
        savedAgenda = result.agenda;
        void refreshDay();
        setup.hidden = Boolean(hasAvailability(savedAgenda));
      } else {
        savedAgenda = updated;
      }
      savedServices = savedAgenda.services;
      message.textContent = editServices
        ? (demo ? 'Serviços simulados nesta tela.' : 'Serviços salvos.')
        : (demo ? 'Horários simulados nesta tela.' : 'Horários salvos.');
    } catch (error) {
      message.textContent = error.message || 'Não foi possível salvar. Confira os dados.';
    } finally {
      saving = button.disabled = servicesButton.disabled = false;
    }
  };
  form.onsubmit = (event) => saveSection(event, 'hours');
  servicesForm.onsubmit = (event) => saveSection(event, 'services');
  if (location.hash === '#editar-servicos') servicesForm.closest('section').scrollIntoView();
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
  banner.hidden = false;
  header.hidden = false;
  main.hidden = false;
  document.querySelector('#shop-banner-title').textContent = shop.status === 'published' ? 'BARBEARIA PUBLICADA' : 'RASCUNHO DA BARBEARIA';
  document.querySelector('#shop-banner-message').textContent = shop.status === 'published' ? 'Seu site está no ar.' : 'Seu site ainda não foi publicado.';
  document.querySelector('#shop-heading').textContent = profile.name || 'Sua barbearia';
  const publicRelative = shop.status === 'published' ? `/b/${encodeURIComponent(shop.slug)}` : `/site.html?slug=${encodeURIComponent(shop.slug)}&preview=1`;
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
  let hasAnyRequest = false;
  const updateShare = () => {
    document.querySelector('#shop-share-banner').classList.toggle('first-steps', !hasAnyRequest);
  };
  document.querySelector('#shop-history-panel').hidden = false;
  const stopQueue = onSnapshot(query(requests, where('status', '==', 'pending')), (snapshot) => {
    const appointments = [...snapshot.docs].sort((a, b) => Number(approvalStatus(b.data()) === 'pending') - Number(approvalStatus(a.data()) === 'pending') || (a.data().requestedAt?.toMillis() ?? 0) - (b.data().requestedAt?.toMillis() ?? 0));
    const pendingCount = appointments.filter((item) => approvalStatus(item.data()) === 'pending').length;
    hasAnyRequest = hasAnyRequest || !snapshot.empty;

    const requestList = document.querySelector('#shop-appointments');
    requestList.replaceChildren();
    appointments.forEach((appointment) => requestList.append(makeAppointmentRow(appointment, isOwner)));
    const counter = document.querySelector('#shop-pending-count');
    counter.textContent = pendingCount;
    counter.hidden = !pendingCount;
    document.title = (pendingCount ? '(' + pendingCount + ') ' : '') + (profile.name || 'Painel da barbearia') + ' · CorteCerto';
    document.querySelector('#shop-appointment-note').textContent = pendingCount ? pendingCount + ' aguardando aprovação.' : 'Nenhum pedido aguardando aprovação.';
    updateShare();

  }, () => {
    document.querySelector('#shop-appointment-note').textContent = 'Não foi possível acompanhar os pedidos.';
  });
  function appendHistory(docs) {
    for (const item of docs.slice(0, 20)) history.append(makeAppointmentRow(item, isOwner));
    cursor = docs[Math.min(docs.length, 20) - 1];
    more.hidden = docs.length <= 20;
  }
  const stopHistory = onSnapshot(query(requests, ...historyQuery, limit(21)), (snapshot) => {
    hasAnyRequest = hasAnyRequest || !snapshot.empty;
    historyVersion += 1;
    history.replaceChildren();
    historyNote.textContent = snapshot.empty ? 'Ainda não há decisões no histórico.' : '';
    appendHistory(snapshot.docs);
    nextPage = null;
    more.disabled = false;
    updateShare();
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
    refreshDay = setupDayPanel(async (date) => (await getAgenda({shopId,date})).slots);
    void refreshDay();
    void configureAgenda(profile);
  }

}

if (demo) {
  banner.hidden = false;
  header.hidden = false;
  main.hidden = false;
  document.querySelector('#shop-banner-title').textContent = 'PAINEL ADMINISTRATIVO · DEMONSTRAÇÃO';
  document.querySelector('#shop-banner-message').textContent = 'Agenda fictícia. Nenhum pedido real é alterado.';
  document.querySelector('#shop-heading').textContent = tour ? tourShop.name : 'Norte Barber';
  document.querySelector('#shop-signout').href = tour ? '/index.html' : 'admin-login.html';
  document.querySelector('#shop-signout').textContent = tour ? 'Voltar ao CorteCerto' : 'Sair';
  setupShareBanner(new URL(tour ? tourCustomerUrl : 'site.html?demo=1', location.href).href);
  document.querySelector('#edit-shop-link').href = 'configurar-negocio.html?demo=1';
  void configureAgenda(tour?tourShop:{ services: [{ id: 'corte', name: 'Corte clássico' }, { id: 'barba', name: 'Barba completa' }], barbers: [] });

  const example = (customerName, requestedTime, service, status) => makeAppointmentRow({ data: () => ({
    customerName, requestedTime, status, serviceSnapshot: { name: service },
  }) }, false);
  document.querySelector('#shop-history-panel').hidden = false;
  const demoCount = document.querySelector('#shop-pending-count');
  document.querySelector('#shop-share-banner').classList.remove('first-steps');
  if(tour){
    let order=readTourOrder();
    const queue=document.querySelector('#shop-appointments');
    const history=document.querySelector('#shop-history');
    const historyPanel=document.querySelector('#shop-history-panel');
    const note=document.querySelector('#shop-appointment-note');
    const receipt=document.querySelector('#owner-tour-receipt');
    document.querySelector('#owner-tour-actions').hidden=false;
    const renderOrder=()=>{
      const pending=order?.status==='pending';
      demoCount.hidden=!pending;
      demoCount.textContent=pending?'1':'0';
      receipt.href=order?tourReceiptUrl:tourCustomerUrl;
      receipt.textContent=order?'Ver resposta como cliente':'Simular um pedido como cliente';
      receipt.hidden=false;
      queue.replaceChildren();
      history.replaceChildren();
      if(!order){
        note.textContent='Simule um agendamento na visão do cliente para ver o pedido aqui.';
        return;
      }
      const snapshot={id:'tour',data:()=>({
        status:order.status,bookingVersion:1,customerName:order.customerName,
        requestedDate:order.date,requestedTime:order.time,
        serviceSnapshot:{name:tourShop.services.filter(({id})=>order.serviceIds.includes(id)).map(({name})=>name).join(' + ')},
      })};
      const row=makeAppointmentRow(snapshot,pending,(status)=>{
        const updated={...order,status};
        if(!saveTourOrder(updated)){
          note.textContent='Não foi possível salvar a resposta nesta aba.';
          return;
        }
        order=updated;
        renderOrder();
        void refreshDay();
        receipt.focus();
      });
      if(pending){
        queue.append(row);
        note.textContent='1 pedido de demonstração aguardando aprovação.';
      } else {
        history.append(row);
        historyPanel.open=true;
        note.textContent=order.status==='approved'?'Pedido de demonstração aprovado.':'Pedido de demonstração recusado.';
      }
    };
    refreshDay=setupDayPanel(async (date)=>tourTimes(date,15).map((time)=>({
      time,status:order?.date===date&&order.time===time&&order.status!=='declined'?'occupied':'free',
    })),order?.date);
    void refreshDay();
    renderOrder();
  } else {
    document.querySelector('#shop-appointments').replaceChildren(
      example('Marcos Lima', '10:30', 'Barba completa', 'pending'),
      example('Pedro Souza', '11:00', 'Corte + barba', 'pending'),
    );
    demoCount.textContent = '2';
    demoCount.hidden = false;
    refreshDay = setupDayPanel(async (date) => date === dateToday() ? [
      {time:'09:30',status:'occupied'}, {time:'10:00',status:'free'},
      {time:'10:30',status:'occupied'}, {time:'14:00',status:'free'},
      {time:'14:30',status:'blocked'},
    ] : []);
    void refreshDay();
    document.querySelector('#shop-history').replaceChildren(example('João Silva', '09:30', 'Corte clássico', 'approved'));
    document.querySelector('#shop-appointment-note').textContent = 'Lista ilustrativa. Nenhuma ação é salva nesta demonstração.';
  }
} else {
  try {
    const [authSdk,firestoreSdk,bookingApi,firebaseApi,platformAccess]=await Promise.all([
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js'),
      import('./booking-api.js'),import('./firebase.js'),import('./platform-access.js'),
    ]);
    ({onAuthStateChanged,signOut}=authSdk);
    ({collection,doc,getDoc,getDocs,limit,onSnapshot,orderBy,query,startAfter,where}=firestoreSdk);
    ({decideBooking,getAgenda,saveAgenda}=bookingApi);
    ({auth,db}=firebaseApi);
    ({isPlatformAdmin}=platformAccess);
  } catch {
    showError('Não foi possível carregar o acesso. Confira a conexão e tente novamente.');
  }
  if (auth) {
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
        } catch (error) {
          showError(error.code === 'permission-denied'
            ? 'Não foi possível confirmar seu acesso a esta barbearia.'
            : 'Não foi possível carregar a barbearia. Verifique o link e tente novamente.');
        }
      });
    }
  }
}
