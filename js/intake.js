import {isTrackingToken, trackingUrl} from './briefing-tracking.js';

const KEY = "cortecerto_intake_v1";
const TOTAL = 10;
const STEP_NAMES = {1:"Nome e frase",2:"Logo e cores",3:"Contato",4:"Endereço",5:"Horários",6:"Agendamentos",7:"Serviços",8:"Equipe",9:"Fotos",10:"Revisão"};
const THEMES = {green:"Verde garrafa e marfim", ivory:"Grafite e marfim", gold:"Preto e ouro fosco", mono:"Chumbo e prata"};
const QUICK = [["Corte",35,40],["Barba",25,30],["Corte e barba",55,60],["Sobrancelha",15,15],["Pezinho",10,10]];
const $ = id => document.getElementById(id);

const DEFAULTS = {
  started:false, done:false, step:1, shopName:"", slogan:"", theme:"green", ownerName:"", whatsapp:"", instagram:"",
  address:"", mapsLink:"", days:["Seg","Ter","Qua","Qui","Sex","Sáb"], openTime:"09:00", closeTime:"20:00", approval:"manual",
  services:[{name:"Corte degradê",price:"35",duration:"40",confirmed:true}], barbers:"", amenities:[], extras:"", slug:"", logo:"", photos:[], hoursMode:"same", dayHours:{}, lunch:false, lunchStart:"12:00", lunchEnd:"13:00"
};
const fresh = () => JSON.parse(JSON.stringify(DEFAULTS));

function load(){
  try{
    const s = JSON.parse(localStorage.getItem(KEY));
    if(!s) return fresh();
    const m = {...fresh(), ...s};
    if(!Array.isArray(m.services) || !m.services.length) m.services = fresh().services;
    return m;
  }catch{ return fresh(); }
}
let state = load();
function save(){ try{ localStorage.setItem(KEY, JSON.stringify(state)); }catch{} preview(); }

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const slug = t => (t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"") || "sua-barbearia";
const siteSlug = () => slug(state.slug || state.shopName).slice(0,63).replace(/-+$/g,"");
const digits = s => String(s||"").replace(/\D/g,"");
function maskPhone(v){
  const d = digits(v).slice(0,11);
  if(d.length<=2) return d ? "("+d : "";
  if(d.length<=6) return `(${d.slice(0,2)}) ${d.slice(2)}`;
  if(d.length<=10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
}

/* prévia + tema */
function preview(){
  document.body.dataset.theme = state.theme;
  $("pName").textContent = state.shopName.trim() || "Sua barbearia";
  $("pSlogan").textContent = state.slogan.trim() || "Seu site oficial com agenda online";
  $("pUrl").textContent = siteSlug()+".netlify.app";
  $("pTheme").textContent = THEMES[state.theme];
  $("pHours").textContent = `${state.openTime||"09:00"} – ${state.closeTime||"20:00"}`;
  $("pLogo").hidden = !state.logo; if(state.logo) $("pLogo").src = state.logo;
  $("pCover").hidden = !state.photos.length; if(state.photos.length) $("pCover").src = state.photos[0];
  $("slug").placeholder = slug(state.shopName);
  const info = [];
  if(state.address.trim()) info.push(state.address.trim());
  if(state.instagram.trim()) info.push("Instagram "+state.instagram.trim());
  info.push(state.days.length ? hoursText() : "Escolha os dias de atendimento");
  $("pInfo").innerHTML = info.map(t=>`<div>${esc(t)}</div>`).join("");
  $("pSvc").innerHTML = state.services.filter(x=>x.confirmed && x.name.trim()).map(x=>`<li><span>${esc(x.name)}${x.duration?`<small>${esc(x.duration)} min</small>`:""}</span><span>${x.price?"R$ "+esc(x.price):""}</span></li>`).join("");
  $("pTeam").innerHTML = (state.barbers.trim()?`<div class="mock-label">Equipe</div><div>${esc(state.barbers.trim())}</div>`:"") + (state.amenities.length?`<div class="mini-tags">${state.amenities.map(a=>`<span>${esc(a)}</span>`).join("")}</div>`:"");
  $("pTeam").style.display = $("pTeam").innerHTML ? "block" : "none";
  $("pWa").style.display = digits(state.whatsapp).length>=10 ? "" : "none";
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
["shopName","slogan","ownerName","whatsapp","instagram","address","mapsLink","openTime","closeTime","barbers","extras","slug","lunchStart","lunchEnd"].forEach(id=>{
  $(id).addEventListener("input", e=>{
    let v = e.target.value;
    if(id==="whatsapp"){ v = maskPhone(v); e.target.value = v; }
    if(id==="slug"){ v = v.toLowerCase().replace(/[^a-z0-9-]/g,"-").replace(/-+/g,"-").slice(0,40); e.target.value = v; }
    if(id==="instagram"){ v = v.replace(/\s/g,""); if(v && v[0]!=="@") v="@"+v; e.target.value = v; }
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
  ["shopName","slogan","ownerName","whatsapp","instagram","address","mapsLink","openTime","closeTime","barbers","extras","slug","lunchStart","lunchEnd"].forEach(id=>$(id).value=state[id]);
  syncChoices(); renderServices(); renderMedia(); preview();
}

/* resumo */
function summaryItems(){
  const svc = state.services.filter(s=>s.name.trim()).map(s=>`${s.name.trim()}${s.price?` — R$ ${s.price}`:""}${s.duration?` (${s.duration} min)`:""}`).join("\n") || "Nenhum serviço informado";
  return [
    [1,"Identidade",`${state.shopName||"—"}\n${siteSlug()}.netlify.app\nPaleta: ${THEMES[state.theme]}${state.logo?"\nLogo na prévia":""}${state.slogan?`\n“${state.slogan}”`:""}`],
    [3,"Contato e local",`WhatsApp: ${state.whatsapp||"—"}${state.ownerName?` (${state.ownerName})`:""}${state.instagram?`\nInstagram: ${state.instagram}`:""}${state.address?`\n${state.address}`:""}${state.mapsLink?`\n${state.mapsLink}`:""}`],
    [5,"Agenda",`${state.days.length?hoursText():"—"}\n${state.approval==="manual"?"Você aprova cada pedido":"Confirmação automática nos horários livres"}`],
    [7,"Serviços",svc],
    [8,"Equipe e diferenciais",`Equipe: ${state.barbers||"a definir"}${state.amenities.length?`\nComodidades: ${state.amenities.join(", ")}`:""}${state.extras?`\nObservações: ${state.extras}`:""}`],
    [9,"Fotos do espaço",state.photos.length?`${state.photos.length} foto(s) na prévia`:"Nenhuma foto na prévia"]
  ];
}
function renderSummary(){
  const sec = (n,l,v,cls="")=>`<div class="sec ${cls}"><div class="sec-head"><span class="sec-title">${l}</span>${n?`<button type="button" class="link" data-jump="${n}">Alterar</button>`:""}</div><div class="sec-text">${esc(v)}</div></div>`;
  const approval = state.approval==="manual" ? "Você aprova cada pedido" : "Confirmação automática nos horários livres";
  const items = summaryItems();
  const desk = sec(0,"Resumo do pedido",`Endereço do site: ${siteSlug()}.netlify.app\nPaleta: ${THEMES[state.theme]}${state.logo?"\nLogo na prévia":""}${state.photos.length?`\nFotos do espaço: ${state.photos.length}`:""}\nAgendamentos: ${approval}\nWhatsApp: ${state.whatsapp||"—"}${state.ownerName?` (${state.ownerName})`:""}${state.mapsLink?`\nMaps: ${state.mapsLink}`:""}${state.extras?`\nObservações: ${state.extras}`:""}`,"desk")
    + `<div class="sec desk"><span class="sec-title">Corrigir alguma etapa</span><div class="chips">${items.map(([n,l])=>`<button type="button" class="chip" data-jump="${n}">${l}</button>`).join("")}</div></div>`;
  $("summary").innerHTML = desk + items.map(([n,l,v])=>sec(n,l,v,"dup")).join("");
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
  if(step===4 && state.mapsLink.trim() && !/^https?:\/\/\S+$/i.test(state.mapsLink.trim())) return fail("mapsLink","mapsLink");
  if(step===5){
    if(!state.days.length) return fail("days");
    if(!state.openTime || !state.closeTime || state.closeTime<=state.openTime) return fail("time","closeTime");
    if(state.hoursMode==="custom" && state.days.some(d=>{const h=dayH(d); return !h.open || !h.close || h.close<=h.open;})) return fail("time");
    if(state.lunch && (!state.lunchStart || !state.lunchEnd || state.lunchEnd<=state.lunchStart)) return fail("lunch","lunchEnd");
  }
  if(step===7){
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
  $("mock").classList.toggle("on", on);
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
  $("stepName").textContent = STEP_NAMES[state.step];
  $("poleFill").style.width = (state.step/TOTAL*100)+"%";
  $("poleBar").setAttribute("aria-valuenow", state.step);
  $("nextBtn").textContent = state.step===TOTAL ? "Enviar pedido" : "Continuar";
  if(state.step===TOTAL) renderSummary();
}
function go(n){ state.step=n; state.done=false; save(); render(); window.scrollTo({top:0,behavior:"smooth"}); }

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
  const {shopName,slogan,theme,ownerName,instagram,address,mapsLink,days,approval,services,barbers,amenities,extras} = state;
  return {
    shopName,slogan,theme,ownerName,instagram,address,mapsLink,approval,barbers,amenities,extras,
    whatsapp:digits(state.whatsapp), preferredSlug:siteSlug(),
    hours:days.map(day=>({day,...dayH(day)})),
    lunch:state.lunch ? {start:state.lunchStart,end:state.lunchEnd} : null,
    services:services.filter(service=>service.name.trim()).map(({name,price,duration})=>({name,price,duration})),
    hasLogo:Boolean(state.logo), photoCount:state.photos.length,
  };
}

$("nextBtn").onclick = async ()=>{
  if(!state.started){ state.started=true; state.step=1; save(); render(); return; }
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
  return `${state.days.join(", ")}, das ${state.openTime||"09:00"} às ${state.closeTime||"20:00"}` + (lunch?`, ${lunch.toLowerCase()}`:"");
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
$("mockToggle").onclick = ()=>{ const c=$("mock").classList.toggle("collapsed"); $("mockToggle").textContent = c ? "Mostrar" : "Ocultar"; };

document.addEventListener("pointerdown", e=>{
  const b = e.target.closest(".btn,.primary-sm,.chip,.card,.add,.mini");
  if(!b || b.disabled) return;
  const r = b.getBoundingClientRect(), d = Math.max(r.width,r.height)*2, el = document.createElement("span");
  el.className = "ripple";
  el.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX-r.left-d/2}px;top:${e.clientY-r.top-d/2}px`;
  b.appendChild(el); setTimeout(()=>el.remove(),600);
});

syncInputs(); render();
