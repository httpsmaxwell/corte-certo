import {isTrackingToken, trackingUrl} from './briefing-tracking.js';

const KEY = "cortecerto_intake_v1";
const STEP_NAMES = ["Nome e frase","Paleta","Contato","CEP","Endereço","Dias","Horários","Agendamentos","Serviços","Equipe","Observações","Logo e fotos","Revisão"];
const TOTAL = STEP_NAMES.length;
const THEMES = {green:"Verde garrafa e marfim", ivory:"Grafite e marfim", gold:"Preto e ouro fosco", mono:"Chumbo e prata"};
const QUICK = [["Corte",35,40],["Barba",25,30],["Corte e barba",55,60],["Sobrancelha",15,15],["Pezinho",10,10]];
const $ = id => document.getElementById(id);
const addressFields = ["street","addressNumber","neighborhood","city","addressState","addressExtra"];
const oldSteps = [0,1,2,3,4,6,8,9,10,12,13];

const DEFAULTS = {
  started:false, done:false, step:1, shopName:"", slogan:"", theme:"green", ownerName:"", whatsapp:"", instagram:"",
  version:2, cep:"", cepFill:{}, street:"", addressNumber:"", neighborhood:"", city:"", addressState:"", addressExtra:"",
  mapsLink:"", days:[], openTime:"", closeTime:"", approval:"manual",
  services:[{name:"",price:"",duration:"30",confirmed:false}], barbers:"", amenities:[], extras:"", slug:"", logo:"", photos:[], hoursMode:"same", dayHours:{}, lunch:false, lunchStart:"12:00", lunchEnd:"13:00"
};
const fresh = () => JSON.parse(JSON.stringify(DEFAULTS));

function load(){
  try{
    const s = JSON.parse(localStorage.getItem(KEY));
    if(!s) return fresh();
    const m = {...fresh(), ...s};
    if (s.version !== 2) {
      m.street = s.address || "";
      m.step = oldSteps[s.step] || 1;
    }
    if(!Array.isArray(m.services) || !m.services.length) m.services = fresh().services;
    return m;
  }catch{ return fresh(); }
}
let state = load();
function save(){ try{ localStorage.setItem(KEY, JSON.stringify(state)); }catch{} }

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const slug = t => (t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"") || "sua-barbearia";
const siteSlug = () => slug(state.slug || state.shopName).slice(0,63).replace(/-+$/g,"");
const digits = s => String(s||"").replace(/\D/g,"");
const maskCep = (value) => digits(value).slice(0,8).replace(/^(\d{5})(\d)/, "$1-$2");
let cepRequest;

async function lookupCep() {
  cepRequest?.abort();
  const status = $("cep-status");
  const code = digits(state.cep);
  status.textContent = "";
  if (code.length !== 8) return;
  const controller = new AbortController();
  cepRequest = controller;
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
    status.textContent = "CEP encontrado. Confira o endereço na próxima etapa.";
  } catch {
    if (!controller.signal.aborted && digits(state.cep) === code) {
      status.textContent = "Não foi possível consultar o CEP. Você pode preencher o endereço manualmente.";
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
  $("cep-status").textContent = "";
  if (digits(state.cep).length !== 8) state.cep = $("cep").value = "";
  go(5);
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
      <div class="field"><label>Nome do serviço</label><input type="text" data-f="name" data-i="${i}" value="${esc(s.name)}" placeholder="Ex.: Corte e barba" /></div>
      <div class="row">
        <div class="field"><label>Preço (R$)</label><input type="number" inputmode="decimal" min="0" step="0.5" data-f="price" data-i="${i}" value="${esc(s.price)}" placeholder="50" /></div>
        <div class="field"><label>Duração (min)</label><input type="number" inputmode="numeric" min="5" step="5" data-f="duration" data-i="${i}" value="${esc(s.duration)}" placeholder="45" /></div>
      </div>
      <div class="acts"><button type="button" class="primary-sm" data-ok="${i}">Confirmar serviço</button>
      ${state.services.length>1?`<button type="button" class="mini del" data-del="${i}">Remover</button>`:""}</div>
    </div>`).join("");
  const used = new Set(state.services.map(s=>s.name.trim().toLowerCase()));
  const q = QUICK.filter(([n])=>!used.has(n.toLowerCase()));
  $("quickWrap").style.display = q.length ? "flex" : "none";
  $("quick").innerHTML = q.map(([n,p,d])=>`<button type="button" class="chip" data-q="${esc(n)}|${p}|${d}">+ ${esc(n)}</button>`).join("");
}
document.addEventListener("click", e=>{
  const t = e.target.closest("[data-edit],[data-del],[data-ok],[data-q]"); if(!t) return;
  const d = t.dataset;
  if(d.edit!==undefined) state.services[+d.edit].confirmed = false;
  else if(d.del!==undefined) state.services.splice(+d.del,1);
  else if(d.ok!==undefined){ const s=state.services[+d.ok]; if(!s.name.trim()) s.name="Serviço "+(+d.ok+1); s.confirmed=true; $("e-services").classList.remove("on"); }
  else if(d.q){ const [n,p,m]=d.q.split("|"); state.services.push({name:n,price:p,duration:m,confirmed:true}); $("e-services").classList.remove("on"); }
  save(); renderServices();
});
$("editing").addEventListener("input", e=>{
  const f=e.target.dataset.f; if(!f) return;
  state.services[+e.target.dataset.i][f]=e.target.value; save();
});
$("addSvc").onclick = ()=>{ state.services.push({name:"",price:"",duration:"30",confirmed:false}); save(); renderServices(); const x=$("editing").querySelector("input"); x&&x.focus(); };

/* campos simples */
["shopName","slogan","ownerName","whatsapp","instagram",...addressFields,"mapsLink","openTime","closeTime","barbers","extras","slug","lunchStart","lunchEnd"].forEach(id=>{
  $(id).addEventListener("input", e=>{
    let v = e.target.value;
    if(id==="whatsapp"){ v = maskPhone(v); e.target.value = v; }
    if(id==="slug"){ v = v.toLowerCase().replace(/[^a-z0-9-]/g,"-").replace(/-+/g,"-").slice(0,40); e.target.value = v; }
    if(id==="instagram"){ v = v.replace(/\s/g,""); if(v && v[0]!=="@") v="@"+v; e.target.value = v; }
    if(id==="addressState"){ v = v.toUpperCase().replace(/[^A-Z]/g,""); e.target.value = v; }
    state[id] = v; save();
    const err=$("e-"+id); if(err){ err.classList.remove("on"); e.target.removeAttribute("aria-invalid"); }
    if(id==="openTime"||id==="closeTime") $("e-time").classList.remove("on");
    if(id.startsWith("lunch")) $("e-lunch").classList.remove("on");
  });
});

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
function syncChoices(){
  [["themes","theme"],["approval","approval"]].forEach(([g,k])=>$(g).querySelectorAll("[data-v]").forEach(b=>b.setAttribute("aria-pressed", b.dataset.v===state[k])));
  [["days","days"],["amenities","amenities"]].forEach(([g,k])=>$(g).querySelectorAll("[data-v]").forEach(b=>b.setAttribute("aria-pressed", state[k].includes(b.dataset.v))));
  renderHours();
}
function syncInputs(){
  cepRequest?.abort();
  $("cep").value=state.cep;
  $("cep-status").textContent="";
  ["shopName","slogan","ownerName","whatsapp","instagram",...addressFields,"mapsLink","openTime","closeTime","barbers","extras","slug","lunchStart","lunchEnd"].forEach(id=>$(id).value=state[id]);
  syncChoices(); renderServices(); renderMedia();
}

/* resumo */
function summaryItems(){
  const svc = state.services.filter(s=>s.name.trim()).map(s=>`${s.name.trim()}${s.price?` · R$ ${s.price}`:""}${s.duration?` (${s.duration} min)`:""}`).join("\n");
  const address = formattedAddress();
  return [
    [1,"Barbearia",[state.shopName,state.slug && `Link desejado: ${siteSlug()}.netlify.app`,state.slogan].filter(Boolean).join("\n")],
    [2,"Paleta do site",THEMES[state.theme]],
    [3,"Contato",[state.ownerName,state.whatsapp && `WhatsApp: ${state.whatsapp}`,state.instagram && `Instagram: ${state.instagram}`].filter(Boolean).join("\n")],
    [5,"Endereço",[address,state.mapsLink].filter(Boolean).join("\n")],
    [7,"Horários",state.days.length && state.openTime && state.closeTime ? hoursText() : ""],
    [8,"Agendamentos",state.approval==="manual"?"Você aprova cada pedido":"Confirmação automática nos horários livres"],
    [9,"Serviços",svc],
    [10,"Equipe e comodidades",[state.barbers,state.amenities.join(", ")].filter(Boolean).join("\n")],
    [11,"Observações",state.extras],
    [12,"Logo e fotos",[state.logo && "Logo neste aparelho",state.photos.length && `${state.photos.length} foto(s) neste aparelho`].filter(Boolean).join("\n")],
  ];
}
function renderSummary(){
  $("summary").innerHTML = summaryItems().filter(([, ,value])=>value?.trim()).map(([step,label,value])=>
    `<div class="sec"><div class="sec-head"><span class="sec-title">${label}</span><button type="button" class="link" data-jump="${step}" aria-label="Alterar ${label}">Alterar</button></div><div class="sec-text">${esc(value)}</div></div>`).join("");
}
$("summary").addEventListener("click", e=>{ const b=e.target.closest("[data-jump]"); if(b){ go(+b.dataset.jump); } });

/* validação */
function fail(id, inputId){ $("e-"+id).classList.add("on"); if(inputId){ const i=$(inputId); i.setAttribute("aria-invalid","true"); i.focus(); } return false; }
function validate(step){
  document.querySelectorAll(".err").forEach(e=>e.classList.remove("on"));
  document.querySelectorAll("[aria-invalid]").forEach(e=>e.removeAttribute("aria-invalid"));
  if(step===1 && !state.shopName.trim()) return fail("shopName","shopName");
  if(step===3){
    const n = digits(state.whatsapp).length;
    if(n<10) return fail("whatsapp","whatsapp");
  }
  if(step===4 && state.cep && digits(state.cep).length!==8) return fail("cep","cep");
  if(step===5 && state.mapsLink.trim() && !/^https?:\/\/\S+$/i.test(state.mapsLink.trim())) return fail("mapsLink","mapsLink");
  if(step===6 && !state.days.length) return fail("days");
  if(step===7){
    if(!state.openTime || !state.closeTime || state.closeTime<=state.openTime) return fail("time","closeTime");
    if(state.hoursMode==="custom" && state.days.some(d=>{const h=dayH(d); return !h.open || !h.close || h.close<=h.open;})) return fail("time");
    if(state.lunch && (!state.lunchStart || !state.lunchEnd || state.lunchEnd<=state.lunchStart)) return fail("lunch","lunchEnd");
  }
  if(step===9){
    state.services = state.services.filter(s=>s.confirmed || s.name.trim());
    state.services.forEach(s=>{ if(s.name.trim()) s.confirmed=true; });
    const selected = state.services.filter(s=>s.name.trim());
    if(!selected.length || selected.length > 30 || selected.some(({name,price,duration}) =>
      name.length > 100 || price === '' || !Number.isFinite(Number(price)) || Number(price) < 0
      || !Number.isInteger(Number(duration)) || Number(duration) < 5 || Number(duration) > 1440)){
      if(!state.services.length) state.services.push({name:"",price:"",duration:"30",confirmed:false});
      renderServices();
      return fail("services");
    }
    save(); renderServices();
  }
  return true;
}

/* navegação */
function render(){
  const on = state.started && !state.done;
  const hasLink = isTrackingToken(state.trackingToken);
  $("tracking-recent").hidden = !hasLink;
  if (hasLink) $("tracking-recent").href = trackingUrl(state.trackingToken);
  $("hero").classList.toggle("hide", state.started);
  $("wizard").classList.toggle("on", on);
  $("progress").classList.toggle("on", on);

  $("done").classList.toggle("on", state.done);
  $("bar").style.display = state.done ? "none" : "block";
  $("prevBtn").classList.toggle("hide", !state.started);
  $("barHint").hidden = !(state.started && !state.done);
  if(!state.started){ $("nextBtn").textContent="Preencher dados da barbearia"; return; }
  if(state.done){
    $("tracking-open").hidden = $("tracking-copy").hidden = $("tracking-hint").hidden = !hasLink;
    if (hasLink) $("tracking-open").href = trackingUrl(state.trackingToken);
    return;
  }
  document.querySelectorAll(".step").forEach(el=>el.classList.toggle("on", +el.dataset.step===state.step));
  $("stepCount").textContent = `Passo ${state.step} de ${TOTAL}`;
  $("stepName").textContent = STEP_NAMES[state.step-1];
  $("poleFill").style.width = (state.step/TOTAL*100)+"%";
  $("poleBar").setAttribute("aria-valuenow", state.step);
  $("nextBtn").textContent = state.step===TOTAL ? "Enviar pedido" : "Continuar";
  if(state.step===TOTAL) renderSummary();
}
function go(n){
  state.step=n;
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
    shopName,slogan,theme,ownerName,instagram,address:formattedAddress(),mapsLink,approval,barbers,amenities,extras,
    whatsapp:digits(state.whatsapp), preferredSlug:siteSlug(),
    hours:days.map(day=>({day,...dayH(day)})),
    lunch:state.lunch ? {start:state.lunchStart,end:state.lunchEnd} : null,
    services:services.filter(service=>service.name.trim()).map(({name,price,duration})=>({name,price,duration})),
    hasLogo:Boolean(state.logo), photoCount:state.photos.length,
  };
}

$("nextBtn").onclick = async ()=>{
  if(!state.started){ state.started=true; go(1); return; }
  if(!validate(state.step)) return;
  if(state.step<TOTAL){ go(state.step+1); return; }
  const btn=$("nextBtn"); btn.disabled=true; btn.classList.add("loading"); $("poleBar").classList.add("busy"); btn.textContent="Enviando…"; $("e-submit").classList.remove("on");
  try{ const trackingToken=await submitBriefing(buildPayload()); state={...fresh(),started:true,done:true,trackingToken}; save(); render(); window.scrollTo({top:0}); }
  catch{ $("e-submit").classList.add("on"); }
  finally{ btn.disabled=false; btn.classList.remove("loading"); $("poleBar").classList.remove("busy"); if(!state.done) btn.textContent="Enviar pedido"; }
};
$("prevBtn").onclick = ()=>{
  if(state.step>1) go(state.step-1);
  else { state.started=false; save(); render(); }
};
$("reviewBtn").onclick = ()=>{ state={...fresh(),trackingToken:state.trackingToken}; syncInputs(); save(); render(); window.scrollTo({top:0}); };
$("tracking-copy").onclick = async () => {
  const url = trackingUrl(state.trackingToken);
  try {
    await navigator.clipboard.writeText(url);
    $("tracking-hint").textContent = 'Link copiado. Guarde em um lugar fácil de encontrar.';
  } catch {
    window.prompt('Copie seu link privado de acompanhamento', url);
  }
};
$("resetBtn").onclick = ()=>{
  if(state.started && !confirm("Apagar tudo o que você preencheu e recomeçar?")) return;
  try{ localStorage.removeItem(KEY); }catch{}
  state = {...fresh(),trackingToken:state.trackingToken}; syncInputs(); save(); render();
};
$("wizard").addEventListener("keydown", e=>{
  if(e.key==="Enter" && e.target.tagName==="INPUT" && !e.target.dataset.f){ e.preventDefault(); $("nextBtn").click(); }
});
$("wizard").addEventListener("submit", e=>e.preventDefault());

const dayH = d => state.dayHours[d] || {open:state.openTime, close:state.closeTime};
function hoursText(){
  const lunch = state.lunch ? `Almoço ${state.lunchStart} às ${state.lunchEnd}` : "";
  if(state.hoursMode==="custom") return state.days.map(d=>`${d} ${dayH(d).open}–${dayH(d).close}`).join("\n") + (lunch?"\n"+lunch:"");
  return `${state.days.join(", ")}, das ${state.openTime} às ${state.closeTime}` + (lunch?`, ${lunch.toLowerCase()}`:"");
}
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

function readImage(file,max,type,q){
  return new Promise((res,rej)=>{
    const fr=new FileReader(); fr.onerror=rej;
    fr.onload=()=>{ const im=new Image(); im.onerror=rej;
      im.onload=()=>{ const k=Math.min(1,max/Math.max(im.width,im.height)), c=document.createElement("canvas");
        c.width=Math.round(im.width*k); c.height=Math.round(im.height*k);
        c.getContext("2d").drawImage(im,0,0,c.width,c.height); res(c.toDataURL(type,q)); };
      im.src=fr.result; };
    fr.readAsDataURL(file);
  });
}
function renderMedia(){
  $("logoBox").innerHTML = state.logo
    ? `<div class="thumb-wrap"><img class="thumb" alt="Logo" src="${state.logo}"><button type="button" class="mini del" data-rm="logo">Remover</button></div>`
    : `<button type="button" class="add" data-pick="logo">+ Enviar logo</button>`;
  $("photoBox").innerHTML = state.photos.map((src,i)=>`<div class="thumb-wrap"><img class="thumb" alt="Foto ${i+1}" src="${src}"><button type="button" class="mini del" data-rm="photo" data-i="${i}">Remover</button></div>`).join("")
    + (state.photos.length<4 ? `<button type="button" class="add" data-pick="photo">+ Adicionar foto</button>` : "");
}
document.addEventListener("click", e=>{
  const t = e.target.closest("[data-pick],[data-rm]"); if(!t) return;
  if(t.dataset.pick){ $(t.dataset.pick==="logo" ? "logoFile" : "photoFile").click(); return; }
  if(t.dataset.rm==="logo") state.logo=""; else state.photos.splice(+t.dataset.i,1);
  save(); renderMedia();
});
$("logoFile").addEventListener("change", async e=>{
  const f=e.target.files[0]; e.target.value=""; if(!f) return;
  try{ state.logo = await readImage(f,256,"image/png"); save(); renderMedia(); }catch{}
});
$("photoFile").addEventListener("change", async e=>{
  const fs=[...e.target.files].slice(0,4-state.photos.length); e.target.value="";
  for(const f of fs){ try{ state.photos.push(await readImage(f,900,"image/jpeg",.75)); }catch{} }
  save(); renderMedia();
});
document.querySelectorAll(".skip").forEach(b=>b.onclick=()=>go(state.step+1));

document.addEventListener("pointerdown", e=>{
  const b = e.target.closest(".btn,.primary-sm,.chip,.card,.add,.mini");
  if(!b || b.disabled) return;
  const r = b.getBoundingClientRect(), d = Math.max(r.width,r.height)*2, el = document.createElement("span");
  el.className = "ripple";
  el.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX-r.left-d/2}px;top:${e.clientY-r.top-d/2}px`;
  b.appendChild(el); setTimeout(()=>el.remove(),600);
});

syncInputs(); render();
