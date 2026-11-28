import {isTrackingToken, trackingUrl} from './briefing-tracking.js';
import {renderBriefingSummary} from './briefing-summary.js';
import {corteCertoPhone, whatsappLink} from './briefing-whatsapp.js';

const KEY = "cortecerto_intake_v1";
const STEP_NAMES = ["Identidade","Estilo visual","Contato","Endereço","Dias e horários","Agendamentos e serviços","Extras opcionais","Revisão"];
const TOTAL = STEP_NAMES.length;
const THEMES = {green:"Verde garrafa e marfim", ivory:"Grafite e marfim", gold:"Preto e ouro fosco", mono:"Chumbo e prata", later:"A definir"};
const QUICK = ["Corte","Barba","Corte e barba","Sobrancelha","Pezinho"];
const emptyService = (name = "") => ({name,price:"",duration:"",confirmed:false});
const $ = id => document.getElementById(id);
const addressFields = ["street","addressNumber","neighborhood","city","addressState","addressExtra"];
const oldSteps = [0,1,2,3,4,5,7,8,9,11,12];
/* v4→v5 step mapping: old 1-4 stay, old 5-6→5, old 7-8→6, old 9-11→7, old 12→8 */
const v4to5 = [0,1,2,3,4,5,5,6,6,7,7,7,8];

const DEFAULTS = {
  started:false, done:false, step:1, returnToReview:false, shopName:"", slogan:"", theme:"green", ownerName:"", whatsapp:"", instagram:"",
  version:5, cep:"", cepFill:{}, street:"", addressNumber:"", neighborhood:"", city:"", addressState:"", addressExtra:"",
  mapsLink:"", days:[], openTime:"", closeTime:"", approval:"manual",
  services:[emptyService()], barbers:"", amenities:[], extras:"", slug:"", logo:"", photos:[], hoursMode:"same", dayHours:{}, lunch:false, lunchStart:"12:00", lunchEnd:"13:00"
};
const fresh = () => JSON.parse(JSON.stringify(DEFAULTS));
const isThumb = value => typeof value === "string" && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(value);
function notice(id, message = "") {
  $(id).textContent = message;
  $(id).hidden = !message;
}

function load(){
  try{
    const s = JSON.parse(localStorage.getItem(KEY));
    if(!s) return fresh();
    const m = {...fresh(), ...s};
    if (s.version === 2) {
      m.step = v4to5[s.step >= 5 ? s.step - 1 : s.step] || 1;
    } else if (s.version === 3 || s.version === 4) {
      m.step = v4to5[s.step] || 1;
    } else if (s.version !== 5) {
      m.street = s.address || "";
      m.step = oldSteps[s.step] || 1;
      m.step = v4to5[m.step] || 1;
    }
    m.version = DEFAULTS.version;
    if (!Number.isInteger(m.step) || m.step < 1 || m.step > TOTAL) m.step = 1;
    for (const [key,value] of Object.entries(DEFAULTS)) {
      if (typeof value === "string" && typeof m[key] !== "string") m[key] = value;
      if (typeof value === "boolean") m[key] = m[key] === true;
    }
    if (!isTrackingToken(m.trackingToken)) { delete m.trackingToken; m.done = false; }
    if (m.done) m.started = true;
    m.days = [...new Set(Array.isArray(m.days) ? m.days.filter(d=>["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"].includes(d)) : [])];
    m.amenities = Array.isArray(m.amenities) ? m.amenities.filter(v=>typeof v === "string") : [];
    m.dayHours = Object.fromEntries(Object.entries(m.dayHours || {}).filter(([d,h])=>m.days.includes(d) && h && [h.open,h.close].every(t=>typeof t === "string" && /^(?:\d\d:\d\d)?$/.test(t))));
    m.cepFill = Object.fromEntries(Object.entries(m.cepFill || {}).filter(([key])=>addressFields.includes(key)));
    m.logo = isThumb(m.logo) ? m.logo : "";
    m.photos = Array.isArray(m.photos) ? m.photos.filter(isThumb).slice(0,4) : [];
    m.services = Array.isArray(m.services) ? m.services.filter(s=>s && typeof s.name === "string").map(s=>({
      name:s.name, price:String(s.price ?? ""), duration:String(s.duration ?? ""), confirmed:s.confirmed === true,
    })) : [];
    if(!Array.isArray(m.services) || !m.services.length) m.services = fresh().services;
    if (s.version !== 4 && s.version !== 5) m.services = m.services.map(service=>
      !service.name.trim() && !service.price && service.duration === "30" ? emptyService() : service);
    return m;
  }catch{
    notice("storage-notice","Não consegui abrir o rascunho salvo neste aparelho.");
    return fresh();
  }
}
let state = load();
let showCover = state.started && !state.done;
function save(){
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    notice("storage-notice");
    return true;
  } catch {
    notice("storage-notice", state.done
      ? "Recebi seu pedido, mas este aparelho não guardou o endereço. Abra o acompanhamento e copie o link antes de sair."
      : "Este aparelho não conseguiu salvar as alterações. Mantenha a página aberta ou libere espaço e tente novamente.");
    return false;
  }
}

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const slug = text => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-+/,"").slice(0,63);
const cleanSlug = text => slug(text).replace(/-+$/,"");
const suggestedSlug = () => cleanSlug(state.shopName);
const siteSlug = () => cleanSlug(state.slug) || suggestedSlug() || "sua-barbearia";
function syncSlugInput(){
  $("slug").value = cleanSlug(state.slug) || suggestedSlug();
}
const digits = s => String(s||"").replace(/\D/g,"");
const maskCep = (value) => digits(value).slice(0,8).replace(/^(\d{5})(\d)/, "$1-$2");
let cepRequest;

async function lookupCep() {
  cepRequest?.abort();
  const status = $("cep-status");
  const code = digits(state.cep);
  status.textContent = "";
  if (code.length !== 8) {
    cepRequest = null;
    $("nextBtn").disabled = false;
    return;
  }
  const controller = new AbortController();
  cepRequest = controller;
  $("nextBtn").disabled = true;
  const initial = Object.fromEntries(addressFields.map((key) => [key,state[key]]));
  status.textContent = "Buscando o CEP…";
  try {
    const response = await fetch(`https://viacep.com.br/ws/${code}/json/`, {
      signal:AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
      referrerPolicy:"no-referrer",
    });
    if (!response.ok) throw new Error("Consulta indisponível");
    const result = await response.json();
    if (controller.signal.aborted || digits(state.cep) !== code) return;
    if (result.erro) {
      status.textContent = "CEP não encontrado. Você pode preencher o endereço manualmente.";
      return;
    }
    const fields = {street:result.logradouro,neighborhood:result.bairro,city:result.localidade,addressState:result.uf};
    state.cepFill = {};
    for (const [id,value] of Object.entries(fields)) {
      if (typeof value !== "string" || !value.trim() || state[id] !== initial[id]) continue;
      state.cepFill[id] = state[id] = $(id).value = value.trim().slice(0,$(id).maxLength);
    }
    save();
    status.textContent = "CEP encontrado. Confira os campos abaixo e complete o número.";
  } catch {
    if (!controller.signal.aborted && digits(state.cep) === code) {
      status.textContent = "Não foi possível consultar o CEP. Você pode preencher o endereço manualmente.";
    }
  } finally {
    if (cepRequest === controller) {
      cepRequest = null;
      $("nextBtn").disabled = false;
    }
  }
}

$("cep").addEventListener("input", (event) => {
  const nextCep = event.target.value = maskCep(event.target.value);
  if (nextCep === state.cep) return;
  for (const [id,value] of Object.entries(state.cepFill)) {
    if (state[id] === value) state[id] = $(id).value = "";
  }
  state.cepFill = {};
  state.cep = nextCep;
  $("e-cep").classList.remove("on");
  event.target.removeAttribute("aria-invalid");
  save();
  void lookupCep();
});
$("manual-address").onclick = () => {
  cepRequest?.abort();
  cepRequest = null;
  $("nextBtn").disabled = false;
  state.cep = $("cep").value = "";
  state.cepFill = {};
  $("e-cep").classList.remove("on");
  $("cep").removeAttribute("aria-invalid");
  $("cep-status").textContent = "Você pode continuar sem o CEP.";
  save();
  $("street").focus();
};

function formattedAddress() {
  const streetLine = [state.street,state.addressNumber].map((value) => value.trim()).filter(Boolean).join(", ");
  const cityLine = [state.city,state.addressState].map((value) => value.trim()).filter(Boolean).join(" / ");
  return [streetLine,state.neighborhood.trim(),cityLine,state.addressExtra.trim(),state.cep ? "CEP " + state.cep : ""].filter(Boolean).join(" · ");
}
function maskPhone(v){
  const d = digits(v).slice(0,11);
  if(d.length<=2) return d ? "("+d : "";
  if(d.length<=6) return `(${d.slice(0,2)}) ${d.slice(2)}`;
  if(d.length<=10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
}

/* serviços */
const meta = s => [s.price && `R$ ${s.price}`, s.duration && `${s.duration} min`].filter(Boolean).join(" · ") || "Valor e tempo a definir";
function serviceErrors({name,price,duration}){
  return [
    ["name", !name.trim() ? "Informe o nome." : name.length > 100 ? "Use até 100 caracteres." : ""],
    ["price", price === "" ? "Informe o preço." : !Number.isFinite(Number(price)) || Number(price) < 0 ? "Informe um valor a partir de R$ 0." : ""],
    ["duration", duration === "" ? "Informe a duração." : !Number.isInteger(Number(duration)) || Number(duration) < 5 || Number(duration) > 1440 ? "Use de 5 a 1.440 minutos." : ""],
  ].filter(([,message])=>message);
}
function serviceAlert(message){
  const alert=$("e-services");
  alert.textContent=message;
  return fail("services");
}
function showServiceErrors(errors){
  if(errors.some(({index})=>state.services[index].confirmed)){
    for(const {index} of errors) state.services[index].confirmed=false;
    renderServices();
  }
  const firstError=errors[0];
  const firstEditor=$(`service-${firstError.index}-${firstError.fields[0][0]}`);
  for(const {index,fields} of errors){
    for(const [field,message] of fields){
      const input=$(`service-${index}-${field}`);
      if (!input) continue;
      input.setAttribute("aria-invalid","true");
      $(`service-${index}-${field}-error`).textContent=message;
    }
  }
  firstEditor?.focus();
  const {name}=state.services[firstError.index];
  const message=firstError.fields.map(([,issue])=>issue).join(" ");
  return serviceAlert(name.trim() ? `${name.trim()}: ${message}` : message);
}
function renderServices(){
  const ok = $("confirmed"), ed = $("editing");
  const list = state.services.map((s,i)=>({s,i}));
  const done = list.filter(x=>x.s.confirmed), open = list.filter(x=>!x.s.confirmed);
  ok.style.display = done.length ? "block" : "none";
  ok.innerHTML = done.map(({s,i})=>`
    <div class="svc"><div><div class="svc-name">${esc(s.name||"Serviço "+(i+1))}</div><div class="svc-meta">${esc(meta(s))}</div></div>
    <div class="acts"><button type="button" class="mini" data-edit="${i}" aria-label="Editar ${esc(s.name)}">Editar</button>
    ${state.services.length>1?`<button type="button" class="mini del" data-del="${i}" aria-label="Remover ${esc(s.name)}">Remover</button>`:""}</div></div>`).join("");
  ed.innerHTML = open.map(({s,i})=>`
    <div class="edit">
      <div class="field"><label for="service-${i}-name">Nome do serviço</label><input id="service-${i}-name" type="text" maxlength="100" data-f="name" data-i="${i}" value="${esc(s.name)}" placeholder="Ex.: Corte e barba" aria-describedby="service-${i}-name-error" /><span class="service-error" id="service-${i}-name-error"></span></div>
      <div class="row">
        <div class="field"><label for="service-${i}-price">Preço (R$)</label><input id="service-${i}-price" type="number" inputmode="decimal" min="0" step="0.01" data-f="price" data-i="${i}" value="${esc(s.price)}" aria-describedby="service-${i}-price-example service-${i}-price-error" /><span class="hint" id="service-${i}-price-example">Exemplo: R$ 50,00</span><span class="service-error" id="service-${i}-price-error"></span></div>
        <div class="field"><label for="service-${i}-duration">Duração (min)</label><input id="service-${i}-duration" type="number" inputmode="numeric" min="5" max="1440" step="1" data-f="duration" data-i="${i}" value="${esc(s.duration)}" aria-describedby="service-${i}-duration-example service-${i}-duration-error" /><span class="hint" id="service-${i}-duration-example">Exemplo: 45 min</span><span class="service-error" id="service-${i}-duration-error"></span></div>
      </div>
      <div class="acts"><button type="button" class="primary-sm" data-ok="${i}">Confirmar serviço</button>
      ${state.services.length>1?`<button type="button" class="mini del" data-del="${i}">Remover</button>`:""}</div>
    </div>`).join("");
  const used = new Set(state.services.map(s=>s.name.trim().toLowerCase()));
  const q = QUICK.filter(name=>!used.has(name.toLowerCase()));
  $("quickWrap").style.display = q.length ? "flex" : "none";
  $("quick").innerHTML = q.map(name=>`<button type="button" class="chip" data-q="${esc(name)}">+ ${esc(name)}</button>`).join("");
}
document.addEventListener("click", e=>{
  const t = e.target.closest("[data-edit],[data-del],[data-ok],[data-q]"); if(!t) return;
  const d = t.dataset;
  let addedIndex;
  if(d.edit!==undefined) state.services[+d.edit].confirmed = false;
  else if(d.del!==undefined) state.services.splice(+d.del,1);
  else if(d.ok!==undefined){
    const service=state.services[+d.ok];
    const fields=serviceErrors(service);
    if(fields.length) { showServiceErrors([{index:+d.ok,fields}]); return; }
    service.confirmed=true;
  }
  else if(d.q){
    const blank=state.services.findIndex(service=>!service.name.trim() && !service.price && !service.confirmed);
    addedIndex=blank < 0 ? state.services.length : blank;
    state.services[addedIndex]=emptyService(d.q);
  }
  $("e-services").classList.remove("on");
  save(); renderServices();
  if(addedIndex !== undefined) $("editing").querySelector(`[data-i="${addedIndex}"][data-f="price"]`).focus();
});
$("editing").addEventListener("input", e=>{
  const f=e.target.dataset.f; if(!f) return;
  state.services[+e.target.dataset.i][f]=e.target.value; save();
  e.target.removeAttribute("aria-invalid");
  $(e.target.id+"-error").textContent="";
  $("e-services").classList.remove("on");
});
$("addSvc").onclick = ()=>{ state.services.push(emptyService()); save(); renderServices(); $("editing").querySelector(`[data-i="${state.services.length-1}"][data-f="name"]`).focus(); };

/* campos simples */
["shopName","slogan","ownerName","whatsapp","instagram",...addressFields,"mapsLink","openTime","closeTime","barbers","extras","slug","lunchStart","lunchEnd"].forEach(id=>{
  $(id).addEventListener("input", e=>{
    let v = e.target.value;
    if(id==="whatsapp"){ v = maskPhone(v); e.target.value = v; }
    if(id==="slug"){ v = slug(v); if(e.target.value !== v) e.target.value = v; }
    if(id==="instagram"){ v = v.replace(/\s/g,""); if(v && v[0]!=="@") v="@"+v; e.target.value = v; }
    if(id==="addressState"){ v = v.toUpperCase().replace(/[^A-Z]/g,""); e.target.value = v; }
    state[id] = v; save();
    if(id==="shopName" && !cleanSlug(state.slug)) syncSlugInput();
    const err=$("e-"+id); if(err){ err.classList.remove("on"); e.target.removeAttribute("aria-invalid"); }
    if(id==="openTime"||id==="closeTime") $("e-time").classList.remove("on");
    if(id.startsWith("lunch")) $("e-lunch").classList.remove("on");
  });
});
$("slug").addEventListener("blur", syncSlugInput);

/* grupos de escolha */
function pick(groupId, key, multi){
  $(groupId).addEventListener("click", e=>{
    const b = e.target.closest("[data-v]"); if(!b) return;
    const v = b.dataset.v;
    if(multi) state[key] = state[key].includes(v) ? state[key].filter(x=>x!==v) : [...state[key], v];
    else state[key] = v;
    if(key==="days") $("e-days").classList.remove("on");
    save(); syncChoices();
  });
}
pick("themes","theme"); pick("approval","approval"); pick("days","days",true); pick("amenities","amenities",true);
$("sloganChips").addEventListener("click", e=>{
  const b=e.target.closest("[data-v]"); if(!b) return;
  state.slogan=b.dataset.v; $("slogan").value=state.slogan; save();
});
function showPalette(){
  const theme = state.started && !showCover && !state.done && state.step === 2 && state.theme !== "later" && Object.hasOwn(THEMES,state.theme) ? state.theme : "";
  if (theme) document.body.dataset.palette = theme;
  else delete document.body.dataset.palette;
}
function syncChoices(){
  [["themes","theme"],["approval","approval"]].forEach(([g,k])=>$(g).querySelectorAll("[data-v]").forEach(b=>b.setAttribute("aria-pressed", b.dataset.v===state[k])));
  [["days","days"],["amenities","amenities"]].forEach(([g,k])=>$(g).querySelectorAll("[data-v]").forEach(b=>b.setAttribute("aria-pressed", state[k].includes(b.dataset.v))));
  renderHours();
  showPalette();
}
function syncInputs(){
  cepRequest?.abort();
  if (cepRequest) $("nextBtn").disabled = false;
  cepRequest = null;
  $("cep").value=state.cep;
  $("cep-status").textContent="";
  ["shopName","slogan","ownerName","whatsapp","instagram",...addressFields,"mapsLink","openTime","closeTime","barbers","extras","slug","lunchStart","lunchEnd"].forEach(id=>$(id).value=state[id]);
  syncSlugInput();
  syncChoices(); renderServices(); renderMedia();
}

/* resumo */
function renderSummary(){ renderBriefingSummary($("summary"), buildPayload(), true); }

$("summary").addEventListener("click", e=>{
  const button=e.target.closest("[data-jump]");
  if(button){
    state.returnToReview=true;
    go(+button.dataset.jump);
  }
});

/* validação */
function fail(id, inputId){ $("e-"+id).classList.add("on"); if(inputId){ const i=$(inputId); i.setAttribute("aria-invalid","true"); i.focus(); } return false; }
function validate(step){
  document.querySelectorAll(".err").forEach(e=>e.classList.remove("on"));
  document.querySelectorAll("[aria-invalid]").forEach(e=>e.removeAttribute("aria-invalid"));
  if(step===1 && !state.shopName.trim()) return fail("shopName","shopName");
  if(step===3){
    const n = digits(state.whatsapp).length;
    if(n<10 || n>11) return fail("whatsapp","whatsapp");
  }
  if(step===4 && state.cep && digits(state.cep).length!==8) return fail("cep","cep");
  if(step===4 && state.mapsLink.trim() && !/^https?:\/\/\S+$/i.test(state.mapsLink.trim())) return fail("mapsLink","mapsLink");
  if(step===5 && !state.days.length) return fail("days");
  if(step===5){
    if(state.hoursMode!=="custom" && (!state.openTime || !state.closeTime || state.closeTime<=state.openTime)) return fail("time",state.openTime ? "closeTime" : "openTime");
    if(state.hoursMode==="custom" && state.days.some(d=>{const h=dayH(d); return !h.open || !h.close || h.close<=h.open;})) return fail("time");
    if(state.lunch && (!state.lunchStart || !state.lunchEnd || state.lunchEnd<=state.lunchStart)) return fail("lunch","lunchEnd");
  }
  if(step===6){
    document.querySelectorAll(".service-error").forEach(error=>error.textContent="");
    const selected = state.services.map((service,index)=>({service,index})).filter(({service:{name,price,duration}})=>name.trim() || price || duration);
    if(!selected.length) return serviceAlert("Adicione ao menos um serviço.");
    if(selected.length > 30) return serviceAlert("Adicione até 30 serviços.");
    const errors=selected.map(({service,index})=>({index,fields:serviceErrors(service)})).filter(({fields})=>fields.length);
    if(errors.length) return showServiceErrors(errors);
    state.services=selected.map(({service})=>({...service,confirmed:true}));
    save(); renderServices();
  }
  return true;
}

/* navegação */
function render(){
  showPalette();
  const on = state.started && !state.done && !showCover;
  const hasLink = isTrackingToken(state.trackingToken);
  $("tracking-recent").hidden = !hasLink;
  if (hasLink) $("tracking-recent").href = trackingUrl(state.trackingToken);
  $("hero").classList.toggle("hide", on || state.done);
  $("wizard").classList.toggle("on", on);
  $("progress").classList.toggle("on", on);

  $("done").classList.toggle("on", state.done);
  $("bar").hidden = $("resetBtn").hidden = !on;
  $("startBtn").textContent = showCover ? "Continuar cadastro" : "Preencher dados da barbearia";
  $("resumeHint").hidden = !showCover;
  $("resumeHint").textContent = showCover && state.shopName.trim()
    ? `Cadastro salvo neste aparelho · ${state.shopName.trim()}` : "Você pode continuar seu cadastro neste aparelho.";
  if(!state.started || showCover) return;
  if(state.done){
    $("tracking-open").hidden = !hasLink;
    const waBtn = $("tracking-whatsapp");
    if (hasLink) {
      const url = trackingUrl(state.trackingToken);
      $("tracking-open").href = url;
      if (waBtn) {
        waBtn.href = whatsappLink(corteCertoPhone, {
          greeting: "Olá! Acabei de pedir o site da minha barbearia.",
          details: [["Meu pedido", [["Barbearia", state.lastShopName], ["Meu nome", state.lastOwnerName]]]],
          links: [["Acompanhar pedido", url]],
          closing: "Fico no aguardo. Obrigado!",
        });
        waBtn.hidden = false;
      }
    } else if (waBtn) {
      waBtn.hidden = true;
    }
    return;
  }
  document.querySelectorAll(".step").forEach(el=>el.classList.toggle("on", +el.dataset.step===state.step));
  $("stepCount").textContent = `Passo ${state.step} de ${TOTAL}`;
  $("stepName").textContent = STEP_NAMES[state.step-1];
  $("poleFill").style.width = (state.step/TOTAL*100)+"%";
  $("poleBar").setAttribute("aria-valuenow", state.step);
  $("prevBtn").hidden = state.returnToReview && state.step < TOTAL;
  $("nextBtn").textContent = state.step===TOTAL ? "Enviar pedido" : state.returnToReview ? "Voltar à revisão" : "Continuar";
  if(state.step===TOTAL) renderSummary();
}
function go(n){
  if (n !== 4 && cepRequest) {
    cepRequest.abort();
    cepRequest = null;
    $("cep-status").textContent = "";
    $("nextBtn").disabled = false;
  }
  state.step=n;
  if(n===TOTAL) state.returnToReview=false;
  state.done=false;
  save();
  render();
  const heading=document.querySelector(".step.on h2");
  heading.tabIndex=-1;
  heading.focus({preventScroll:true});
  window.scrollTo({top:0,behavior:"instant"});
}

async function submitBriefing(payload){
  const response = await fetch('/.netlify/functions/briefing', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),
  });
  if (!response.ok) throw new Error('Falha no envio');
  const {token} = await response.json();
  if (!isTrackingToken(token)) throw new Error('Link de acompanhamento inválido');
  return token;
}
function buildPayload(){
  const {shopName,slogan,theme,ownerName,instagram,mapsLink,days,approval,services,barbers,amenities,extras} = state;
  return {
    shopName,slogan,theme:theme==="later" ? THEMES.later : theme,ownerName,instagram,address:formattedAddress(),mapsLink,approval,barbers,amenities,extras,
    whatsapp:digits(state.whatsapp), preferredSlug:siteSlug(),
    hours:days.map(day=>({day,...dayH(day)})),
    lunch:state.lunch ? {start:state.lunchStart,end:state.lunchEnd} : null,
    services:services.filter(service=>service.name.trim()).map(({name,price,duration})=>({name,price,duration})),
    hasLogo:Boolean(state.logo), photoCount:state.photos.length,
  };
}

$("startBtn").onclick = () => { showCover=false; state.started=true; go(state.step); };
$("nextBtn").onclick = async ()=>{
  if ($("nextBtn").disabled) return;
  if(!validate(state.step)) return;
  if(state.step<TOTAL){ go(state.returnToReview ? TOTAL : state.step+1); return; }
  for (let step=1;step<TOTAL;step++) {
    if (!validate(step)) { go(step); validate(step); return; }
  }
  const btn=$("nextBtn"); btn.disabled=true; $("wizard").inert=true; $("resetBtn").disabled=$("prevBtn").disabled=true; btn.classList.add("loading"); $("poleBar").classList.add("busy"); btn.textContent="Enviando…"; $("e-submit").classList.remove("on");
  try{
    const payload = buildPayload();
    const trackingToken=await submitBriefing(payload);
    state={
      ...fresh(),
      started:true,
      done:true,
      trackingToken,
      lastShopName: payload.shopName || "",
      lastOwnerName: payload.ownerName || ""
    };
    save();
    render();
    window.scrollTo({top:0});
  }
  catch{ $("e-submit").classList.add("on"); }
  finally{ btn.disabled=false; $("wizard").inert=false; $("resetBtn").disabled=$("prevBtn").disabled=false; btn.classList.remove("loading"); $("poleBar").classList.remove("busy"); if(!state.done) btn.textContent="Enviar pedido"; }
};
$("prevBtn").onclick = ()=>{
  if(state.step>1) go(state.step-1);
  else { showCover=true; save(); render(); $("startBtn").focus(); }
};
function clearDraft() {
  state={...fresh(),trackingToken:state.trackingToken};
  showCover=false;
  notice("media-notice");
  document.querySelectorAll(".err.on").forEach(el=>el.classList.remove("on"));
  document.querySelectorAll("[aria-invalid]").forEach(el=>el.removeAttribute("aria-invalid"));
  syncInputs(); save(); render(); window.scrollTo({top:0});
}
$("reviewBtn").onclick = clearDraft;
$("resetBtn").onclick = ()=>{
  if(state.started && !confirm("Apagar tudo o que você preencheu e recomeçar?")) return;
  clearDraft();
};
$("wizard").addEventListener("keydown", e=>{
  if(e.key==="Enter" && e.target.tagName==="INPUT" && !e.target.dataset.f){ e.preventDefault(); $("nextBtn").click(); }
});
$("wizard").addEventListener("submit", e=>e.preventDefault());

const dayH = d => (state.hoursMode === "custom" && state.dayHours[d]) || {open:state.openTime, close:state.closeTime};
function renderHours(){
  const c = state.hoursMode==="custom";
  $("lunchBtn").setAttribute("aria-pressed", state.lunch);
  $("customBtn").setAttribute("aria-pressed", c);
  $("lunchRow").style.display = state.lunch ? "grid" : "none";
  $("dayRows").style.display = c ? "block" : "none";
  $("dayRows").innerHTML = c ? state.days.map(d=>{const h=dayH(d); return `<div class="svc"><b>${d}</b><div class="acts"><input type="time" aria-label="${d} abre" data-d="${d}" data-k="open" value="${h.open}"><input type="time" aria-label="${d} fecha" data-d="${d}" data-k="close" value="${h.close}"></div></div>`;}).join("") : "";
}
$("lunchBtn").onclick = ()=>{ state.lunch=!state.lunch; save(); renderHours(); $("e-lunch").classList.remove("on"); };
$("customBtn").onclick = ()=>{ state.hoursMode = state.hoursMode==="custom" ? "same" : "custom"; save(); renderHours(); };
$("dayRows").addEventListener("input", e=>{ const d=e.target.dataset.d; if(!d) return; state.dayHours[d]={...dayH(d),[e.target.dataset.k]:e.target.value}; $("e-time").classList.remove("on"); save(); });

async function readImage(file,max,type,q){
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth*scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight*scale));
    canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
    const result = canvas.toDataURL(type,q);
    if (!isThumb(result)) throw new Error("Miniatura indisponível");
    return result;
  } finally { URL.revokeObjectURL(url); }
}
function renderMedia(){
  $("logoBox").innerHTML = state.logo
    ? `<div class="thumb-wrap"><img class="thumb" alt="Logo" src="${state.logo}"><button type="button" class="mini del" data-rm="logo">Remover</button></div>`
    : `<button type="button" class="add" data-pick="logo">+ Escolher logo</button>`;
  $("photoBox").innerHTML = state.photos.map((src,i)=>`<div class="thumb-wrap"><img class="thumb" alt="Foto ${i+1}" src="${src}"><button type="button" class="mini del" data-rm="photo" data-i="${i}">Remover</button></div>`).join("")
    + (state.photos.length<4 ? `<button type="button" class="add" data-pick="photo">+ Adicionar foto</button>` : "");
}
document.addEventListener("click", e=>{
  const t = e.target.closest("[data-pick],[data-rm]"); if(!t) return;
  if(t.dataset.pick){ $(t.dataset.pick==="logo" ? "logoFile" : "photoFile").click(); return; }
  if(t.dataset.rm==="logo") state.logo=""; else state.photos.splice(+t.dataset.i,1);
  save(); notice("media-notice"); renderMedia();
});
async function addMedia(event) {
  const input = event.target;
  const logo = input.id === "logoFile";
  const files = Array.from(input.files).slice(0, logo ? 1 : 4-state.photos.length);
  input.value = "";
  if (!files.length) return;
  const step = input.closest(".step");
  step.inert = true;
  $("prevBtn").disabled = $("nextBtn").disabled = $("resetBtn").disabled = true;
  let feedback = "";
  try {
    for (const file of files) {
      const thumb = await readImage(file, logo ? 256 : 900, logo ? "image/png" : "image/jpeg", .75);
      const previousLogo = state.logo;
      if (logo) state.logo = thumb;
      else state.photos.push(thumb);
      if (!save()) {
        if (logo) state.logo = previousLogo;
        else state.photos.pop();
        save();
        feedback = "Não consegui guardar esta imagem. Tente uma menor ou libere espaço neste aparelho.";
        break;
      }
    }
  } catch {
    feedback = "Não consegui abrir esta imagem. Escolha uma foto em JPG ou PNG e tente novamente.";
  } finally {
    step.inert = false;
    $("prevBtn").disabled = $("nextBtn").disabled = $("resetBtn").disabled = false;
    notice("media-notice", feedback);
    renderMedia();
  }
}
$("logoFile").addEventListener("change", addMedia);
$("photoFile").addEventListener("change", addMedia);
document.querySelectorAll(".skip").forEach(b=>b.onclick=()=>go(state.returnToReview ? TOTAL : state.step+1));

document.addEventListener("pointerdown", e=>{
  const b = e.target.closest(".btn,.primary-sm,.chip,.card,.add,.mini");
  if(!b || b.disabled) return;
  const r = b.getBoundingClientRect(), d = Math.max(r.width,r.height)*2, el = document.createElement("span");
  el.className = "ripple";
  el.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX-r.left-d/2}px;top:${e.clientY-r.top-d/2}px`;
  b.appendChild(el); setTimeout(()=>el.remove(),600);
});

function refreshLastOrder() {
  const saved = load();
  if (!isTrackingToken(saved.trackingToken) || saved.trackingToken === state.trackingToken) return;
  state.trackingToken = saved.trackingToken;
  state.lastShopName = saved.lastShopName;
  state.lastOwnerName = saved.lastOwnerName;
  render();
}
window.addEventListener("storage", event => { if (event.key === KEY) refreshLastOrder(); });
window.addEventListener("pageshow", event => { if (event.persisted) refreshLastOrder(); });
syncInputs(); render();
