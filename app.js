"use strict";
// Install viewers and styles for the recruitment dashboard.
const viewerStyle=document.createElement("style");
viewerStyle.textContent=".photo-trigger{padding:0;border:0;background:transparent;border-radius:50%;line-height:0;cursor:zoom-in;flex:none}\n.photo-trigger:hover{box-shadow:0 0 0 3px #d6152955}\n.photo-viewer,.pdf-viewer{width:min(850px,calc(100% - 24px));max-height:92vh}\n.photo-viewer-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}\n.photo-viewer-head h2{overflow-wrap:anywhere}\n.photo-viewer img{display:block;max-width:100%;max-height:72vh;width:auto;height:auto;margin:auto;object-fit:contain}\n.pdf-viewer iframe{width:100%;height:65vh;border:1px solid var(--line);border-radius:8px;display:block;margin-bottom:14px}\n.candidate-card .actions .hint{width:100%;margin:0}\n";
document.head.append(viewerStyle);
viewerStyle.textContent += ".tabs{flex-wrap:wrap}#reviewCriteriaForm .question-card{margin:8px 0}#reviewCriteriaForm .answer{overflow-wrap:anywhere;font-size:14px}#reviewCriteriaForm label{margin-top:10px}";
document.body.insertAdjacentHTML("beforeend","<dialog id=\"photoViewer\" class=\"photo-viewer\" aria-labelledby=\"photoTitle\"><div class=\"photo-viewer-head\"><h2 id=\"photoTitle\">Fotograf\u00eda</h2><button id=\"closePhoto\" class=\"secondary\" type=\"button\">Cerrar</button></div><img id=\"largePhoto\" alt=\"\"></dialog><dialog id=\"pdfViewer\" class=\"pdf-viewer\" aria-labelledby=\"pdfTitle\"><div class=\"photo-viewer-head\"><h2 id=\"pdfTitle\">Curr\u00edculum</h2><button id=\"closePdf\" class=\"secondary\" type=\"button\">Cerrar</button></div><iframe id=\"pdfFrame\" title=\"Vista del curr\u00edculum\"></iframe><a id=\"downloadPdf\" class=\"primary card-link\" download>Descargar PDF</a></dialog>");

const $ = id => document.getElementById(id);
const statuses = ["Nuevo","En revisión","Entrevista","Seleccionado","Descartado"];
const segments = ["Sin clasificar","Producción audiovisual","Redes sociales","Edición de video","Logística y coordinación","Perfil multidisciplinario"];
const reviewCriteria = [
  ["produccion","Producción de contenido"],["grabacion","Grabación y fotografía"],
  ["redes","Redes sociales"],["edicion","Edición y postproducción"],
  ["coordinacion","Coordinación y logística"],["herramientas","Herramientas digitales"]
];
const enc = new TextEncoder(), dec = new TextDecoder();
const storageKey = "jdaniel-talento-equipo-v2";
let records = [], questions = [], key = null, salt = null, editing = null, editingQuestion = null, reviewEditing = null, noticeTimer, pdfObjectUrl = null, favoritesOnly = false;
let sessionVault, sessionOnly = false, sessionReason = "", syncWarning = "";
const today = () => new Date().toLocaleDateString("en-CA");
const dateNow = () => { const d = new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); };
const uid = () => {
  if(crypto.randomUUID)return crypto.randomUUID();
  const b=crypto.getRandomValues(new Uint8Array(16));
  b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
  const h=Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
  return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20);
};
function bytes64(bytes) {
  let out = "";
  for (let i=0;i<bytes.length;i+=8192) out += String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(out);
}
function from64(s) { return Uint8Array.from(atob(s), c=>c.charCodeAt(0)); }
function message(s) {
  $("notice").textContent=s; clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>$("notice").textContent="",4500);
}
function db() {
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open(storageKey,1);
    let finished=false;
    const timer=setTimeout(()=>{finished=true;reject(Error("Almacenamiento bloqueado"));},5000);
    r.onupgradeneeded=()=>r.result.createObjectStore("vault");
    r.onsuccess=()=>{clearTimeout(timer);if(finished){r.result.close();return;}finished=true;resolve(r.result);};
    r.onerror=()=>{clearTimeout(timer);finished=true;reject(r.error);};
    r.onblocked=()=>{clearTimeout(timer);finished=true;reject(Error("Almacenamiento bloqueado"));};
  });
}
async function persistentStore(value) {
  const d=await db();
  return new Promise((resolve,reject)=>{
    const tx=d.transaction("vault",value===undefined?"readonly":"readwrite");
    const req=value===undefined?tx.objectStore("vault").get("current"):tx.objectStore("vault").put(value,"current");
    tx.oncomplete=()=>{d.close();resolve(req.result);};
    tx.onerror=()=>{d.close();reject(tx.error);};
    tx.onabort=()=>{d.close();reject(tx.error||Error("No se pudo guardar"));};
  });
}
async function store(value) {
  if(!sessionOnly) {
    try {return await persistentStore(value);}
    catch {sessionOnly=true;}
  }
  if(value!==undefined)sessionVault=value;
  return sessionVault;
}
async function derive(password,s) {
  const material=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",salt:s,iterations:600000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function seal() {
  if (!key) throw Error("Espacio bloqueado");
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,enc.encode(JSON.stringify({records,questions})));
  return {version:1,salt:bytes64(salt),iv:bytes64(iv),data:bytes64(new Uint8Array(encrypted))};
}
async function unseal(v,password) {
  if (!v || v.version!==1 || typeof v.salt!=="string" || typeof v.iv!=="string" || !(typeof v.data==="string" || (Array.isArray(v.data) && v.data.every(x=>typeof x==="string")))) throw Error("Formato de respaldo no válido");
  const s=from64(v.salt), iv=from64(v.iv);
  if(s.length!==16 || iv.length!==12) throw Error("Formato de respaldo no válido");
  const k=await derive(password,s);
  const raw=await crypto.subtle.decrypt({name:"AES-GCM",iv},k,from64(Array.isArray(v.data)?v.data.join(""):v.data));
  const payload=JSON.parse(dec.decode(raw)), data=Array.isArray(payload)?payload:payload.records;
  if(!Array.isArray(data) || data.some(r=>!r || typeof r.name!=="string")) throw Error("Datos no válidos");
  const qs=Array.isArray(payload.questions)?payload.questions.map(normalizeQuestion):[];
  return {k,s,data:data.map(normalize),questions:qs};
}
function validCvUrl(value) {
  try {
    const u=new URL(String(value||""));
    return u.protocol==="https:" && ["www.linkedin.com","employers.indeed.com","mail.google.com","drive.google.com"].includes(u.hostname)?u.href:"";
  } catch { return ""; }
}
function normalizeLinks(value) {
  return Array.isArray(value)?value.slice(0,5).map(x=>({label:String(x?.label||"").slice(0,60),url:validCvUrl(x?.url)})).filter(x=>x.label&&x.url):[];
}
function normalize(r) {
  return {id:typeof r.id==="string"?r.id:uid(),name:String(r.name||"").slice(0,150),
    email:String(r.email||"").slice(0,254),source:r.source==="Correo / LinkedIn"?"Correo":["Correo","Indeed","LinkedIn","Computrabajo","Facebook","Universidad","Otra"].includes(r.source)?r.source:"Otra",
    status:statuses.includes(r.status)?r.status:"Nuevo",favorite:r.favorite===true,date:/^\d{4}-\d{2}-\d{2}$/.test(r.date||"")?r.date:dateNow(),
    reviewEvidence:normalizeEvidence(r.reviewEvidence),review:normalizeReview(r.review),sebaOpinion:normalizeSeba(r.sebaOpinion),
    notes:String(r.notes||"").slice(0,10000),strengths:String(r.strengths||"").slice(0,5000),
    segment:segments.includes(r.segment)?r.segment:"Sin clasificar",skills:String(r.skills||"").slice(0,500),
    location:String(r.location||"").slice(0,200),photo:typeof r.photo==="string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(r.photo)?r.photo:"",
    associatedPhoto:typeof r.associatedPhoto==="string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(r.associatedPhoto)?r.associatedPhoto:"",
    photoNotice:String(r.photoNotice||"").slice(0,1000),
    previousStrengths:typeof r.previousStrengths==="string"?r.previousStrengths.slice(0,5000):null,
    cvUnverified:r.cvUnverified===true,cvNotice:String(r.cvNotice||"").slice(0,1000),quarantineCvName:String(r.quarantineCvName||"").slice(0,300),
    cvText:String(r.cvText||"").slice(0,50000),cvUrl:validCvUrl(r.cvUrl),extraLinks:normalizeLinks(r.extraLinks),question:String(r.question||"").slice(0,5000),
    cv:r.cv && typeof r.cv.data==="string" && typeof r.cv.name==="string"?{name:r.cv.name,data:r.cv.data}:null};
}
function normalizeEvidence(value) {
  const result={};
  for(const [id] of reviewCriteria)if(Array.isArray(value?.[id]))result[id]=value[id].filter(x=>typeof x==="string").slice(0,2).map(x=>x.slice(0,200));
  return result;
}
function normalizeReview(value) {
  const ratings={};
  for(const [id] of reviewCriteria)if(Number.isInteger(value?.ratings?.[id])&&value.ratings[id]>=0&&value.ratings[id]<=3)ratings[id]=value.ratings[id];
  return {ratings,notes:String(value?.notes||"").slice(0,5000),updated:String(value?.updated||"").slice(0,10)};
}
async function save() { await store(await seal()); render(); }
async function photoArea(src) {
  if(!src)return 0;
  return new Promise(resolve=>{
    const image=new Image();
    image.onload=()=>resolve(image.naturalWidth*image.naturalHeight);
    image.onerror=()=>resolve(0);image.src=src;
  });
}
async function loadPublished(password) {
  let response;
  try {response=await fetch("postulaciones.enc.json?revision=evaluacion-7",{cache:"no-cache"});}
  catch {throw Error("CONEXION");}
  if(!response.ok)throw Error("CONEXION");
  const published=await unseal(await response.json(),password);
  let additions;
  try {
    const update=await fetch("candidatos-23.enc.json?revision=23",{cache:"no-cache"});
    if(!update.ok)throw Error("Actualización no disponible");
    additions=await unseal(await update.json(),password);
  } catch {
    syncWarning="No se pudo cargar la última actualización. Revisa tu conexión y vuelve a abrir el panel para intentar de nuevo.";
    return published;
  }
  const byId=new Map(published.data.map(r=>[r.id,r]));
  for(const incoming of additions.data) {
    const existing=byId.get(incoming.id);
    if(existing){if(incoming.extraLinks.length)existing.extraLinks=incoming.extraLinks;}
    else {published.data.push(incoming);byId.set(incoming.id,incoming);}
  }
  try {
    const update=await fetch("candidatos-24.enc.json?revision=24",{cache:"no-cache"});
    if(!update.ok)throw Error("Actualización no disponible");
    const latest=await unseal(await update.json(),password);
    for(const incoming of latest.data) {
      if(!byId.has(incoming.id)){published.data.push(incoming);byId.set(incoming.id,incoming);}
    }
  } catch {
    syncWarning="No se pudo cargar la última actualización. Revisa tu conexión y vuelve a abrir el panel para intentar de nuevo.";
  }
  try {
    const update=await fetch("candidatos-25.enc.json?revision=25",{cache:"no-cache"});
    if(!update.ok)throw Error("Actualización no disponible");
    const latest=await unseal(await update.json(),password);
    for(const incoming of latest.data) {
      if(!byId.has(incoming.id)){published.data.push(incoming);byId.set(incoming.id,incoming);}
    }
  } catch {
    syncWarning="No se pudo cargar la última actualización. Revisa tu conexión y vuelve a abrir el panel para intentar de nuevo.";
  }
  try {
    const update=await fetch("candidatos-26.enc.json?revision=26",{cache:"no-cache"});
    if(!update.ok)throw Error("Actualización no disponible");
    const latest=await unseal(await update.json(),password);
    for(const incoming of latest.data) {
      if(!byId.has(incoming.id)){published.data.push(incoming);byId.set(incoming.id,incoming);}
    }
  } catch {
    syncWarning="No se pudo cargar la última actualización. Revisa tu conexión y vuelve a abrir el panel para intentar de nuevo.";
  }
  try {
    const update=await fetch("candidatos-27.enc.json?revision=27",{cache:"no-cache"});
    if(!update.ok)throw Error("Actualización no disponible");
    const latest=await unseal(await update.json(),password);
    for(const incoming of latest.data) {
      if(!byId.has(incoming.id)){published.data.push(incoming);byId.set(incoming.id,incoming);}
    }
  } catch {
    syncWarning="No se pudo cargar la última actualización. Revisa tu conexión y vuelve a abrir el panel para intentar de nuevo.";
  }
  try {
    const update=await fetch("candidatos-28.enc.json?revision=28",{cache:"no-cache"});
    if(!update.ok)throw Error("Actualización no disponible");
    const latest=await unseal(await update.json(),password);
    for(const incoming of latest.data) {
      if(!byId.has(incoming.id)){published.data.push(incoming);byId.set(incoming.id,incoming);}
    }
  } catch {
    syncWarning="No se pudo cargar la última actualización. Revisa tu conexión y vuelve a abrir el panel para intentar de nuevo.";
  }
  try {
    const update=await fetch("candidatos-29.enc.json?revision=29",{cache:"no-cache"});
    if(!update.ok)throw Error("Actualización no disponible");
    const latest=await unseal(await update.json(),password);
    for(const incoming of latest.data) {
      if(!byId.has(incoming.id)){published.data.push(incoming);byId.set(incoming.id,incoming);}
    }
  } catch {
    syncWarning="No se pudo cargar la última actualización. Revisa tu conexión y vuelve a abrir el panel para intentar de nuevo.";
  }
  return published;
}
async function mergePublishedAssets(password) {
  // Keep local notes and decisions while bringing in newly published attachments.
  try {
    const published=await loadPublished(password);
    const byId=new Map(published.data.map(r=>[r.id,r]));
    let changed=false;
    for(const q of published.questions)if(q.id==="consulta-general-rango-salarial"&&!questions.some(x=>x.id===q.id)){questions.push(q);changed=true;}
    const localIds=new Set(records.map(r=>r.id));
    for(const incoming of published.data) {
      if(!localIds.has(incoming.id)){records.push(incoming);localIds.add(incoming.id);changed=true;}
    }
    for(const local of records) {
      const incoming=byId.get(local.id);if(!incoming)continue;
      if(JSON.stringify(local.extraLinks||[])!==JSON.stringify(incoming.extraLinks||[])) {
        local.extraLinks=incoming.extraLinks;changed=true;
      }
      if(!Object.keys(local.reviewEvidence||{}).length&&Object.keys(incoming.reviewEvidence||{}).length){local.reviewEvidence=incoming.reviewEvidence;changed=true;}
      if(incoming.quarantineCvName && local.cv?.name===incoming.quarantineCvName){local.cv=null;changed=true;}
      if(!local.cv && incoming.cv){local.cv=incoming.cv;changed=true;}
      if(incoming.cvUnverified && local.cv?.name===incoming.cv?.name && !local.cvUnverified){local.cvUnverified=true;changed=true;}
      if(incoming.cvNotice && local.cvNotice!==incoming.cvNotice){local.cvNotice=incoming.cvNotice;changed=true;}
      if(incoming.cvUnverified && incoming.associatedPhoto && local.photo===incoming.associatedPhoto){local.photo="";changed=true;}
      if(!local.associatedPhoto && incoming.associatedPhoto){local.associatedPhoto=incoming.associatedPhoto;local.photoNotice=incoming.photoNotice;changed=true;}
      if(!local.cvText && incoming.cvText){local.cvText=incoming.cvText;changed=true;}
      if(incoming.previousStrengths!==null && local.strengths===incoming.previousStrengths &&
         local.strengths!==incoming.strengths){local.strengths=incoming.strengths;changed=true;}
      if(incoming.photo && incoming.photo!==local.photo &&
         await photoArea(incoming.photo)>await photoArea(local.photo)) {
        local.photo=incoming.photo;local.photoNotice=incoming.photoNotice;changed=true;
      }
    }
    if(changed)await store(await seal());
  } catch {
    syncWarning="No se pudo comprobar la última actualización. Se muestra la copia guardada en este navegador.";
  }
}
function showDashboard() {
  $("access").hidden=true;$("dashboard").hidden=false;$("lock").hidden=false;
  $("storageWarning").hidden=!sessionOnly;
  if(sessionOnly)$("storageWarning").textContent=sessionReason||"Este navegador no permite guardar cambios. Puedes consultar las fichas durante esta sesión. Guarda un respaldo cifrado antes de cerrar si hiciste cambios.";
  $("syncWarning").hidden=!syncWarning;$("syncWarning").textContent=syncWarning;
  $("pass").value="";render();
}
function lock() {
  if($("sebaEditor").open)$("sebaEditor").close();
  $("sebaList").replaceChildren();$("sebaSearch").value="";$("sebaFilter").value="all";
  if($("reviewEditor").open)$("reviewEditor").close();
  if($("cvTextViewer")?.open)$("cvTextViewer").close();
  if($("photoViewer").open)$("photoViewer").close();
  if($("pdfViewer").open)$("pdfViewer").close();
  records=[];questions=[];key=null;salt=null;editing=null;editingQuestion=null;
  $("candidateForm").reset();$("editor").close();
  $("list").replaceChildren();$("stats").replaceChildren();$("search").value="";$("filter").value="";
  $("questionEditor").close();$("questionForm").reset();$("questionList").replaceChildren();$("questionSearch").value="";$("questionFilter").value="";$("segmentFilter").value="";selectTab(false);
  $("reviewList").replaceChildren();$("reviewSearch").value="";$("reviewFilter").value="all";reviewEditing=null;
  $("dashboard").hidden=true;$("lock").hidden=true;$("access").hidden=false;
  $("pass").value="";$("accessTitle").textContent="Abrir espacio de talento";
  $("accessHelp").textContent="Introduce la contraseña de este espacio o importa un respaldo cifrado.";
}
function el(tag,text,cls) { const n=document.createElement(tag); if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n; }
function render() {
  const stats=[["Postulaciones",records.length],["Nuevas",records.filter(r=>r.status==="Nuevo").length],["En revisión",records.filter(r=>r.status==="En revisión").length],["Entrevistas",records.filter(r=>r.status==="Entrevista").length]];
  $("stats").replaceChildren(...stats.map(([label,n])=>{const a=el("div",undefined,"stat");a.append(el("span",label),el("strong",n));return a;}));
  const q=$("search").value.trim().toLocaleLowerCase("es"), f=$("filter").value, segment=$("segmentFilter").value;
  const shown=records.filter(r=>(!favoritesOnly||r.favorite)&&(!f||r.status===f)&&(!segment||r.segment===segment)&&[r.name,r.email,r.source,r.skills,r.strengths].some(v=>v.toLocaleLowerCase("es").includes(q))).sort((a,b)=>b.date.localeCompare(a.date));
  const list=$("list");list.replaceChildren();
  if(!shown.length) {
    const empty=el("div",undefined,"empty");
    if(favoritesOnly && !records.some(r=>r.favorite))empty.append(el("strong","Aún no hay candidatos destacados"),el("p","En Candidatos, pulsa Añadir a mejores candidatos en las fichas que elijas."));
    else empty.append(el("strong",records.length?"Sin resultados":"Aún no hay postulaciones"),el("p",records.length?"Prueba otra búsqueda o estado.":"Añade una persona o importa un archivo CSV o correo."));
    list.append(empty);return;
  }
  const grid=el("div",undefined,"candidate-grid");
  shown.forEach(r=>{
    const card=el("article",undefined,"candidate-card"), top=el("div",undefined,"card-top");
    const initials=r.name.trim().split(/\s+/).slice(0,2).map(v=>v[0]||"").join("").toUpperCase();
    if(r.photo){
      const trigger=el("button",undefined,"photo-trigger");trigger.type="button";
      trigger.setAttribute("aria-label","Ampliar foto de "+r.name);
      const img=el("img",undefined,"card-photo");img.src=r.photo;img.alt="Fotografía de "+r.name;
      trigger.append(img);trigger.onclick=()=>viewPhoto(r);top.append(trigger);
    }
    else top.append(el("span",initials,"card-avatar"));
    const identity=el("div");identity.append(el("h3",r.name),el("p",r.source+(r.location?" · "+r.location:""),"card-meta"));
    if(r.photo && r.photoNotice.startsWith("Foto recortada"))identity.append(el("p",r.photoNotice,"card-meta"));
    if(!r.photo)identity.append(el("p",r.associatedPhoto?"Foto del PDF pendiente de confirmar":"Sin fotografía disponible","card-meta"));
    top.append(identity);card.append(top);
    if(r.associatedPhoto){
      const preview=el("div",undefined,"associated-photo");
      preview.style.cssText="display:flex;align-items:center;gap:12px;border:1px solid #dedbd7;border-radius:12px;padding:10px;width:100%";
      const trigger=el("button",undefined,"photo-trigger");trigger.type="button";
      trigger.setAttribute("aria-label","Ampliar foto del PDF asociado");
      const img=el("img",undefined,"card-photo");img.src=r.associatedPhoto;img.alt="Foto del PDF asociado, identidad por confirmar";
      trigger.append(img);trigger.onclick=()=>viewPhoto({name:"PDF asociado · identidad por confirmar",photo:r.associatedPhoto});
      preview.append(trigger,el("p",r.photoNotice||"Foto del PDF asociado. Identidad pendiente de confirmar.","card-meta"));
      card.append(preview);
    }
    const badge=el("span",r.status,"badge");badge.dataset.status=r.status;card.append(badge);
    if(r.strengths)card.append(el("p",r.strengths,"card-description"));
    if(r.cvNotice)card.append(el("p",r.cvNotice,"card-meta"));
    if(r.skills)card.append(el("p","Habilidades: "+r.skills,"card-skills"));
    if(r.question)card.append(el("p","Consultas y respuestas: "+r.question,"card-meta"));
    const actions=el("div",undefined,"actions");
    const favorite=el("button",r.favorite?"Quitar de mejores candidatos":"Añadir a mejores candidatos","secondary");favorite.type="button";
    favorite.onclick=async()=>{const previous=r.favorite;r.favorite=!previous;favorite.disabled=true;try{await save();message(r.favorite?"Añadido a mejores candidatos":"Eliminado de mejores candidatos");}catch{r.favorite=previous;favorite.disabled=false;message("No se pudo guardar la selección");}};
    actions.append(favorite);
    const evaluate=el("button","Evaluar CV","secondary");evaluate.type="button";evaluate.onclick=()=>openReview(r);actions.append(evaluate);
    if(r.cvUrl){const a=el("a","Ver postulación original","secondary card-link");a.href=r.cvUrl;a.target="_blank";a.rel="noopener noreferrer";actions.append(a);}
    for(const link of r.extraLinks||[]){const a=el("a",link.label,"secondary card-link");a.href=link.url;a.target="_blank";a.rel="noopener noreferrer";actions.append(a);}
    if(r.cv){const b=el("button",r.cvUnverified?"Ver PDF asociado · por confirmar":"Ver currículum","primary");b.onclick=()=>viewPdf(r.cv);actions.prepend(b);}
    else if(r.cvText){const b=el("button","Ver texto del CV","primary");b.onclick=()=>viewCvText(r);actions.prepend(b);}
    if(!r.cv){const attach=el("button","Adjuntar PDF","secondary");attach.type="button";attach.onclick=()=>{openEditor(r);$("candidateForm").elements.cv.click();};actions.append(attach);}
    const btn=el("button","Editar ficha","secondary");btn.onclick=()=>openEditor(r);actions.append(btn);card.append(actions);grid.append(card);
  });list.append(grid);
}
function viewPhoto(r) {
  $("photoTitle").textContent="Fotografía de "+r.name;
  $("largePhoto").alt="Fotografía de "+r.name;$("largePhoto").src=r.photo;
  $("photoViewer").showModal();
}
$("closePhoto").onclick=()=>$("photoViewer").close();
$("photoViewer").addEventListener("close",()=>$("largePhoto").removeAttribute("src"));
function closeOnBackdrop(dialog) {
  dialog.addEventListener("click",e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
}
closeOnBackdrop($("photoViewer"));closeOnBackdrop($("pdfViewer"));
function viewCvText(r) {
  let dialog=$("cvTextViewer");
  if(!dialog) {
    dialog=el("dialog",undefined,"pdf-viewer");dialog.id="cvTextViewer";
    const head=el("div",undefined,"photo-viewer-head"),title=el("h2");title.id="cvTextTitle";
    const close=el("button","Cerrar","secondary");close.type="button";close.onclick=()=>dialog.close();
    head.append(title,close);
    const body=el("pre",undefined,"cv-text-body");body.id="cvTextBody";
    body.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere;max-height:65vh;overflow:auto;font:inherit;line-height:1.55";
    const link=el("a","Descargar texto","primary card-link");link.id="downloadCvText";link.download="curriculum.txt";
    dialog.append(head,el("p","Texto registrado del CV. Consulta la postulación para el documento original.","hint"),body,link);
    dialog.setAttribute("aria-labelledby","cvTextTitle");document.body.append(dialog);
    dialog.addEventListener("close",()=>{const a=$("downloadCvText");if(a.href.startsWith("blob:"))URL.revokeObjectURL(a.href);a.removeAttribute("href");$("cvTextBody").textContent="";});
  }
  $("cvTextTitle").textContent="Texto del CV · "+r.name;
  $("cvTextBody").textContent=r.cvText;
  $("downloadCvText").href=URL.createObjectURL(new Blob([r.cvText],{type:"text/plain;charset=utf-8"}));
  dialog.showModal();
}
function viewPdf(cv) {
  try {
    if(pdfObjectUrl)URL.revokeObjectURL(pdfObjectUrl);
    pdfObjectUrl=URL.createObjectURL(new Blob([from64(cv.data)],{type:"application/pdf"}));
    $("pdfTitle").textContent=cv.name;
    $("pdfFrame").src=pdfObjectUrl;
    $("downloadPdf").href=pdfObjectUrl;$("downloadPdf").download=cv.name;
    if(!$("pdfViewer").open)$("pdfViewer").showModal();
  } catch {message("No se pudo abrir el PDF");}
}
$("closePdf").onclick=()=>$("pdfViewer").close();
$("pdfViewer").addEventListener("close",()=>{
  $("pdfFrame").removeAttribute("src");$("downloadPdf").removeAttribute("href");
  if(pdfObjectUrl)URL.revokeObjectURL(pdfObjectUrl);pdfObjectUrl=null;
});
function openEditor(r=null) {
  editing=r;const form=$("candidateForm");form.reset();
  $("cvText").value=r?r.cvText||"":"";$("analysisResult").textContent="";
  $("editorTitle").textContent=r?"Ficha de candidato":"Añadir candidato";
  const v=r||{name:"",email:"",source:"Correo",status:"Nuevo",date:dateNow(),notes:""};
  for(const k of ["name","email","source","status","date","notes","strengths","segment","skills"]) if(v[k]!==undefined) form.elements[k].value=v[k];
  $("cvName").textContent=r&&r.cv?r.cv.name:"";
  $("photoName").textContent=r&&r.photo?"Fotografía guardada. Selecciona otra para reemplazarla.":"Sin fotografía guardada.";
  $("openCv").hidden=!(r&&r.cv);$("editor").showModal();
}
function readFile64(file) {
  return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(",")[1]);r.onerror=()=>reject(r.error);r.readAsDataURL(file);});
}
$("candidateForm").onsubmit=async e=>{
  e.preventDefault();
  try {
    const form=e.currentTarget, f=new FormData(form), cv=form.elements.cv.files[0], photo=form.elements.photo.files[0];
    if(!String(f.get("name")).trim()) throw Error("Escribe un nombre");
    if(cv && (cv.size>4*1024*1024 || !cv.name.toLowerCase().endsWith(".pdf"))) throw Error("El CV debe ser PDF y pesar menos de 4 MB");
    if(photo && (photo.size>4*1024*1024 || !["image/jpeg","image/png","image/webp"].includes(photo.type)))throw Error("La foto debe ser JPG, PNG o WebP y pesar máximo 4 MB");
    let r=normalize({...editing,id:editing?editing.id:uid(),name:String(f.get("name")).trim(),email:String(f.get("email")).trim(),source:f.get("source"),status:f.get("status"),date:f.get("date"),notes:f.get("notes"),strengths:f.get("strengths"),segment:f.get("segment"),skills:f.get("skills"),cvText:$("cvText").value,cv:editing?editing.cv:null});
    if(cv) r.cv={name:cv.name,data:await readFile64(cv)};
    if(photo) r.photo="data:"+photo.type+";base64,"+await readFile64(photo);
    const previous=records; records=editing?records.map(x=>x.id===editing.id?r:x):[r,...records];
    try { await save(); } catch(err) {records=previous;throw err;}
    $("editor").close();message("Candidato guardado");
  } catch(err) {message(err.message||"No se pudo guardar");}
};
$("openCv").onclick=()=>{if(editing&&editing.cv)viewPdf(editing.cv);};
statuses.forEach(s=>{const a=el("option",s);a.value=s;$("filter").append(a);const b=el("option",s);b.value=s;$("candidateForm").elements.status.append(b);});
$("add").onclick=()=>openEditor();$("close").onclick=()=>$("editor").close();
$("search").oninput=render;$("filter").onchange=render;$("lock").onclick=lock;
$("segmentFilter").onchange=render;
const skillGroups={
  "Producción audiovisual":["producción audiovisual","grabación","cámara","iluminación","sonido","producción de video"],
  "Redes sociales":["redes sociales","social media","tiktok","instagram","youtube","community management"],
  "Edición de video":["edición de video","premiere","davinci resolve","after effects","final cut"],
  "Logística y coordinación":["coordinación","logística","presupuestos","proveedores","gestión de proyectos","excel"]
};
$("analyze").onclick=()=>{
  const input=$("cvText").value.trim();
  if(!input){$("analysisResult").textContent="Pega primero el texto del CV.";return;}
  const plain=cleanHeader(input), matches=Object.entries(skillGroups).map(([segment,words])=>({
    segment,found:words.filter(w=>plain.includes(cleanHeader(w)))
  })).filter(g=>g.found.length).sort((a,b)=>b.found.length-a.found.length);
  if(!matches.length){$("analysisResult").textContent="No se encontraron coincidencias. Puedes completar la ficha manualmente.";return;}
  const form=$("candidateForm").elements;
  const skills=[...new Set(matches.flatMap(g=>g.found))];
  const segment=matches.length>1&&matches[0].found.length===matches[1].found.length?"Perfil multidisciplinario":matches[0].segment;
  form.segment.value=segment;form.skills.value=skills.join(", ");
  const suggestion="El CV menciona "+skills.join(", ")+".";
  if(!form.strengths.value.trim())form.strengths.value=suggestion;
  $("analysisResult").textContent="Segmento sugerido: "+segment+". Coincidencias: "+skills.join(", ")+". Revisa la experiencia concreta antes de guardar.";
};
segments.forEach(s=>{const o=el("option",s);o.value=s;$("segmentFilter").append(o);});
$("accessForm").onsubmit=async e=>{
  e.preventDefault();$("unlock").disabled=true;
  $("unlock").textContent="Abriendo…";
  $("accessStatus").textContent="Cargando las fichas cifradas. En una conexión lenta puede tardar un momento.";
  syncWarning="";
  try {
    if(!window.isSecureContext || !window.crypto?.subtle)throw Error("HTTPS");
    const password=$("pass").value, saved=await store();
    if(saved) {
      let result;
      try {result=await unseal(saved,password);}
      catch(err) {
        if(err.name!=="OperationError")throw err;
        result=await loadPublished(password);
        sessionOnly=true;sessionVault=undefined;
        sessionReason="Se abrió la versión publicada durante esta sesión. La copia guardada en este navegador se conserva. Guarda un respaldo si haces cambios.";
      }
      key=result.k;salt=result.s;records=result.data;questions=result.questions;
      if(sessionOnly)await store(await seal());
      else await mergePublishedAssets(password);
    } else {
      const result=await loadPublished(password);
      key=result.k;salt=result.s;records=result.data;questions=result.questions;
      await store(await seal());
    }
    showDashboard();
    $("accessStatus").textContent="";
  } catch(err) {
    key=null;salt=null;records=[];questions=[];
    $("accessStatus").textContent=err.message==="HTTPS"
      ?"Abre el enlace HTTPS completo en Chrome, Safari, Edge o Firefox."
      :err.message==="CONEXION"
      ?"No se pudieron descargar las fichas. Revisa tu conexión y vuelve a intentar."
      :err.name==="OperationError"
      ?"La clave no abrió este espacio. Revisa que esté completa y sin espacios adicionales."
      :"No se pudo abrir el espacio. Recarga la página e intenta de nuevo.";
  }
  finally {$("unlock").disabled=false;$("unlock").textContent="Ver postulaciones";}
};
$("backup").onclick=async()=>{
  try {
    const blob=new Blob([JSON.stringify(await seal())],{type:"application/json"});
    const url=URL.createObjectURL(blob),a=el("a");a.href=url;a.download="jdaniel-talento-"+dateNow()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    message("Respaldo cifrado preparado");
  } catch {message("No se pudo crear el respaldo");}
};
let restorePassword=null;
$("restore").onclick=()=>{restorePassword=$("pass").value;if(restorePassword.length<12){message("Introduce primero la contraseña del respaldo");return;}$("vaultFile").click();};
$("restoreInside").onclick=()=>{restorePassword=null;$("vaultFile").click();};
$("vaultFile").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  const password=restorePassword||prompt("Contraseña del respaldo cifrado");restorePassword=null;
  if(!password)return;
  try {
    if(file.size>80*1024*1024)throw Error("Respaldo demasiado grande");
    const result=await unseal(JSON.parse(await file.text()),password);
    if((await store()) && !confirm("El respaldo reemplazará el espacio guardado en este navegador. ¿Continuar?"))return;
    const previous={key,salt,records,questions};key=result.k;salt=result.s;records=result.data;questions=result.questions;
    try {await store(await seal());}catch(err){({key,salt,records,questions}=previous);throw err;}
    showDashboard();message("Respaldo abierto");
  } catch {message("No se pudo abrir el respaldo. Revisa la contraseña y el archivo.");}
};
function normalizeQuestion(q) {
  return {id:typeof q.id==="string"?q.id:uid(),person:String(q.person||"").slice(0,150),
    date:/^\d{4}-\d{2}-\d{2}$/.test(q.date||"")?q.date:dateNow(),
    question:String(q.question||"").slice(0,5000),answer:String(q.answer||"").slice(0,10000),
    status:q.status==="Respondida"?"Respondida":"Pendiente"};
}
function selectTab(showQuestions,showFavorites=false,showReviews=false,showSeba=false) {
  favoritesOnly=showFavorites;
  $("candidateSection").hidden=showQuestions||showReviews||showSeba;$("questionSection").hidden=!showQuestions;$("reviewSection").hidden=!showReviews;$("sebaSection").hidden=!showSeba;
  for(const [id,active] of [["tabCandidates",!showQuestions&&!showFavorites&&!showReviews&&!showSeba],["tabFavorites",showFavorites],["tabQuestions",showQuestions],["tabReviews",showReviews],["tabSeba",showSeba]]){
    $(id).classList.toggle("active",active);$(id).setAttribute("aria-selected",String(active));
  }
  $("candidateTitle").textContent=showFavorites?"Mejores candidatos":"Personas candidatas";
  $("candidateEyebrow").textContent=showFavorites?"SELECCIÓN":"POSTULACIONES";
  $("favoritesHelp").hidden=!showFavorites;$("add").hidden=showFavorites;
  if(showQuestions)renderQuestions();else if(showReviews)renderReviews();else if(showSeba)renderSeba();else render();
}
function reviewSummary(r) {
  const ratings=r.review?.ratings||{}, values=reviewCriteria.map(([id])=>ratings[id]);
  const count=values.filter(Number.isInteger).length;
  return {count,complete:count===reviewCriteria.length,score:values.reduce((sum,v)=>sum+(Number.isInteger(v)?v:0),0)};
}
function renderReviews() {
  const q=$("reviewSearch").value.trim().toLocaleLowerCase("es"), filter=$("reviewFilter").value;
  const list=$("reviewList");list.replaceChildren();
  const rows=records.map(r=>({r,...reviewSummary(r)})).filter(x=>x.r.name.toLocaleLowerCase("es").includes(q)&&(filter==="all"||(filter==="complete"?x.complete:!x.complete)));
  rows.sort((a,b)=>Number(b.complete)-Number(a.complete)||(a.complete&&b.complete?b.score-a.score:b.count-a.count)||a.r.name.localeCompare(b.r.name,"es"));
  if(!rows.length){list.append(el("p","No hay evaluaciones para mostrar.","hint"));return;}
  for(const {r,count,complete,score} of rows){
    const card=el("article",undefined,"question-card"),head=el("div",undefined,"section-head");
    const info=el("div");info.append(el("strong",r.name),el("p",complete?"Valoración del equipo · "+score+" / 18":"Pendiente · "+count+" de 6 habilidades valoradas","card-meta"));
    const button=el("button",complete?"Editar evaluación":"Evaluar CV","secondary");button.type="button";button.onclick=()=>openReview(r);
    head.append(info,button);card.append(head);
    if(r.cvUnverified||r.cvNotice)card.append(el("p","Identidad del PDF pendiente de confirmar.","hint"));
    list.append(card);
  }
}
function openReview(r) {
  reviewEditing=r;$("reviewTitle").textContent="Evaluar CV · "+r.name;
  $("reviewNotes").value=r.review?.notes||"";
  const container=$("reviewCriteriaForm");container.replaceChildren();
  if(r.cvUnverified||r.cvNotice)container.append(el("p","Confirma la identidad del PDF antes de valorar esta ficha.","hint"));
  const pdf=el("button","Abrir currículum","secondary");pdf.type="button";pdf.disabled=!r.cv;pdf.onclick=()=>viewPdf(r.cv);container.append(pdf);
  for(const [id,label] of reviewCriteria){
    const group=el("div",undefined,"question-card");group.append(el("strong",label));
    const snippets=r.reviewEvidence?.[id]||[];
    group.append(el("p",snippets.length?"Fragmentos del CV para revisar":"Sin coincidencias textuales registradas","hint"));
    for(const snippet of snippets)group.append(el("p",snippet,"answer"));
    const caption=el("label","Valoración del equipo"),select=el("select");select.dataset.criterion=id;
    for(const [value,text] of [["","Sin revisar"],["0","0 · Sin evidencia suficiente"],["1","1 · Básica"],["2","2 · Aplicada"],["3","3 · Sólida"]]){const option=el("option",text);option.value=value;select.append(option);}
    const rating=r.review?.ratings?.[id];select.value=Number.isInteger(rating)?String(rating):"";caption.append(select);group.append(caption);container.append(group);
  }
  $("reviewEditor").showModal();
}
$("closeReview").onclick=()=>$("reviewEditor").close();
$("reviewEditor").addEventListener("close",()=>{reviewEditing=null;$("reviewCriteriaForm").replaceChildren();$("reviewNotes").value="";});
$("reviewSearch").oninput=renderReviews;$("reviewFilter").onchange=renderReviews;
$("reviewForm").onsubmit=async e=>{
  e.preventDefault();if(!reviewEditing)return;
  const r=reviewEditing,previous=r.review,ratings={};
  for(const select of $("reviewCriteriaForm").querySelectorAll("select[data-criterion]"))if(select.value!=="")ratings[select.dataset.criterion]=Number(select.value);
  r.review=normalizeReview({ratings,notes:$("reviewNotes").value,updated:dateNow()});
  try{await save();$("reviewEditor").close();renderReviews();message("Evaluación guardada");}
  catch{r.review=previous;message("No se pudo guardar la evaluación");}
};
function renderQuestions() {
  const q=$("questionSearch").value.trim().toLocaleLowerCase("es"), f=$("questionFilter").value;
  const items=questions.filter(x=>(!f||x.status===f)&&[x.person,x.question,x.answer].some(v=>v.toLocaleLowerCase("es").includes(q))).sort((a,b)=>b.date.localeCompare(a.date));
  const list=$("questionList");list.replaceChildren();
  if(!items.length){const empty=el("div",undefined,"empty");empty.append(el("strong","No hay preguntas para mostrar"),el("p","Registra las consultas que recibas, como horario, ubicación o sueldo."));list.append(empty);return;}
  items.forEach(x=>{
    const card=el("article",undefined,"question-card"), top=el("div",undefined,"section-head");
    const info=el("div");info.append(el("strong",x.person||"Persona sin identificar"),el("p",x.date,"hint"));
    const badge=el("span",x.status,"badge");badge.dataset.status=x.status;top.append(info,badge);
    card.append(top,el("p",x.question,"question-text"));
    if(x.answer)card.append(el("p","Respuesta: "+x.answer,"answer"));
    const b=el("button","Editar pregunta","row-button");b.onclick=()=>openQuestion(x);card.append(b);list.append(card);
  });
}
function openQuestion(x=null) {
  editingQuestion=x;const f=$("questionForm");f.reset();
  const v=x||normalizeQuestion({});for(const k of ["person","date","question","answer","status"])f.elements[k].value=v[k];
  $("questionEditor").showModal();
}
$("tabCandidates").onclick=()=>selectTab(false);$("tabQuestions").onclick=()=>selectTab(true);
$("tabFavorites").onclick=()=>selectTab(false,true);
$("tabReviews").onclick=()=>selectTab(false,false,true);
$("tabSeba").onclick=()=>selectTab(false,false,false,true);
$("addQuestion").onclick=()=>openQuestion();$("closeQuestion").onclick=()=>$("questionEditor").close();
$("questionSearch").oninput=renderQuestions;$("questionFilter").onchange=renderQuestions;
$("questionForm").onsubmit=async e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);
  if(!String(f.get("question")).trim()){message("Escribe la pregunta");return;}
  if(f.get("status")==="Respondida"&&!String(f.get("answer")).trim()){message("Añade una respuesta antes de marcarla como respondida");return;}
  const x=normalizeQuestion({id:editingQuestion?editingQuestion.id:uid(),person:f.get("person"),date:f.get("date"),question:String(f.get("question")).trim(),answer:f.get("answer"),status:f.get("status")});
  const previous=questions;questions=editingQuestion?questions.map(q=>q.id===x.id?x:q):[x,...questions];
  try {await save();$("questionEditor").close();renderQuestions();message("Pregunta guardada");}
  catch {questions=previous;message("No se pudo guardar la pregunta");}
};
function parseCSV(text) {
  text=text.replace(/^\uFEFF/,"");
  const first=text.split(/\r?\n/,1)[0], sep=first.includes(";")?";":",";
  const rows=[];let row=[],field="",quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}
    else if(c===sep&&!quoted){row.push(field);field="";}
    else if((c==="\n"||c==="\r")&&!quoted){if(c==="\r"&&text[i+1]==="\n")i++;row.push(field);if(row.some(v=>v.trim()))rows.push(row);row=[];field="";}
    else field+=c;
  }
  if(quoted)throw Error("CSV con comillas sin cerrar");
  row.push(field);if(row.some(v=>v.trim()))rows.push(row);return rows;
}
const cleanHeader=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
function csvRecords(text) {
  const rows=parseCSV(text);if(rows.length<2)throw Error("El CSV no contiene datos");
  const headers=rows.shift().map(cleanHeader);
  const aliases={name:["nombre","nombre completo","name"],email:["correo","email","correo electronico"],source:["fuente","source","plataforma"],status:["estado","status"],date:["fecha","date"],notes:["notas","notes"],strengths:["fortalezas","strengths"],segment:["segmento","segment"],skills:["habilidades","skills"]};
  const indexes=Object.fromEntries(Object.entries(aliases).map(([k,a])=>[k,headers.findIndex(h=>a.includes(h))]));
  if(indexes.name<0)throw Error("Falta la columna nombre");
  return rows.map(row=>normalize(Object.fromEntries(Object.entries(indexes).map(([k,i])=>[k,i<0?"":(row[i]||"").trim()])))).filter(r=>r.name);
}
async function importRecords(incoming) {
  if(!incoming.length){message("No se encontraron candidatos");return;}
  const known=new Set(records.filter(r=>r.email).map(r=>r.email.toLowerCase()));
  const unique=incoming.filter(r=>{const e=r.email.toLowerCase();if(e&&known.has(e))return false;if(e)known.add(e);return true;});
  if(!unique.length){message("Los correos ya están registrados");return;}
  if(!confirm("Importar "+unique.length+" candidatos?\\n"+unique.slice(0,12).map(r=>r.name).join(", ")+(unique.length>12?"…":"")+"\\nSe omiten correos duplicados."))return;
  const previous=records;records=[...unique,...records];
  try {await save();message(unique.length+" candidatos importados");}catch(err){records=previous;throw err;}
}
$("import").onclick=()=>$("csvFile").click();
$("csvFile").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  try {if(file.size>5*1024*1024)throw Error("CSV demasiado grande");await importRecords(csvRecords(await file.text()));}
  catch(err){message(err.message||"No se pudo importar el CSV");}
};
function headersAndBody(raw) {
  const split=raw.search(/\r?\n\r?\n/);if(split<0)return [{},raw];
  const head=raw.slice(0,split).replace(/\r?\n[ \t]+/g," ");
  const h={};head.split(/\r?\n/).forEach(line=>{const p=line.indexOf(":");if(p>0)h[line.slice(0,p).toLowerCase()]=line.slice(p+1).trim();});
  return [h,raw.slice(split+(raw.slice(split,split+4)==="\r\n\r\n"?4:2))];
}
function decodeHeader(s) {
  return s.replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi,(all,charset,mode,data)=>{
    try {const binary=mode.toLowerCase()==="b"?atob(data):data.replace(/_/g," ").replace(/=([0-9a-f]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));
      return new TextDecoder(charset).decode(Uint8Array.from(binary,c=>c.charCodeAt(0)));}catch{return all;}
  });
}
function extractPDF(raw,depth=0) {
  if(depth>8)return null;
  const [h,body]=headersAndBody(raw), type=h["content-type"]||"";
  const boundary=type.match(/boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);
  if(boundary){for(const part of body.split("--"+(boundary[1]||boundary[2])).slice(1)){const cv=extractPDF(part.replace(/^\r?\n/,""),depth+1);if(cv)return cv;}return null;}
  if(/application\/pdf/i.test(type)&&/base64/i.test(h["content-transfer-encoding"]||"")){
    const data=body.replace(/\s/g,"");if(data.length>5600000||!data.startsWith("JVBER"))return null;
    const n=(h["content-disposition"]||"").match(/filename\s*=\s*"([^"]+)"/i);
    return {name:n?decodeHeader(n[1]):"curriculum.pdf",data};
  }
  return null;
}
function emailRecord(raw) {
  const [h]=headersAndBody(raw), from=decodeHeader(h.from||""), m=from.match(/([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i);
  if(!m)return null;
  const email=m[1], name=from.replace(m[0],"").replace(/[<>"']/g,"").trim()||email.split("@")[0];
  if(/(no.?reply|notifications?|indeed|linkedin|computrabajo)/i.test(email))return null;
  const d=new Date(h.date||"");const date=Number.isNaN(d.getTime())?dateNow():d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  return normalize({name,email,date,source:"Correo",cv:extractPDF(raw),notes:"Asunto: "+decodeHeader(h.subject||"")});
}
$("eml").onclick=()=>$("emlFile").click();
$("emlFile").onchange=async e=>{
  const files=Array.from(e.target.files);e.target.value="";if(!files.length)return;
  try {
    if(files.reduce((n,f)=>n+f.size,0)>60*1024*1024)throw Error("Importa lotes de menos de 60 MB");
    const incoming=(await Promise.all(files.map(f=>f.text()))).map(emailRecord).filter(Boolean);
    if(incoming.length<files.length)message("Se omitieron notificaciones o correos sin remitente válido");
    await importRecords(incoming);
  }catch(err){message(err.message||"No se pudieron importar los correos");}
};

// Opinions are stored inside the encrypted workspace and can be exchanged separately.
function normalizeSeba(value) {
  if(!value || !Number.isInteger(value.score) || value.score<1 || value.score>5)return null;
  const updated=typeof value.updated==="string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value.updated)?value.updated:"";
  return {score:value.score,notes:String(value.notes||"").slice(0,5000),updated};
}
let sebaEditing=null;
function renderSeba() {
  const q=$("sebaSearch").value.trim().toLocaleLowerCase("es"),filter=$("sebaFilter").value,list=$("sebaList");
  list.replaceChildren();
  const rows=records.filter(r=>r.name.toLocaleLowerCase("es").includes(q)&&(filter==="all"||(filter==="rated"?!!r.sebaOpinion:!r.sebaOpinion))).sort((a,b)=>a.name.localeCompare(b.name,"es"));
  if(!rows.length){list.append(el("p","No hay candidaturas para mostrar.","hint"));return;}
  for(const r of rows) {
    const card=el("article",undefined,"question-card"),head=el("div",undefined,"section-head"),info=el("div");
    info.append(el("strong",r.name),el("p",r.sebaOpinion?"Opinión de Seba · "+r.sebaOpinion.score+" / 5":"Opinión de Seba pendiente","card-meta"));
    const button=el("button",r.sebaOpinion?"Editar opinión":"Calificar","secondary");button.type="button";button.onclick=()=>openSeba(r);
    head.append(info,button);card.append(head);
    if(r.sebaOpinion?.notes)card.append(el("p",r.sebaOpinion.notes,"answer"));
    list.append(card);
  }
}
function openSeba(r) {
  sebaEditing=r;$("sebaTitle").textContent="Opinión de Seba · "+r.name;
  $("sebaScore").value=r.sebaOpinion?String(r.sebaOpinion.score):"";
  $("sebaNotes").value=r.sebaOpinion?.notes||"";$("sebaEditor").showModal();
}
$("closeSeba").onclick=()=>$("sebaEditor").close();
$("sebaEditor").addEventListener("close",()=>{sebaEditing=null;$("sebaForm").reset();});
$("sebaSearch").oninput=renderSeba;$("sebaFilter").onchange=renderSeba;
$("sebaForm").onsubmit=async e=>{
  e.preventDefault();if(!sebaEditing)return;
  const r=sebaEditing,previous=r.sebaOpinion;
  const value=normalizeSeba({score:Number($("sebaScore").value),notes:$("sebaNotes").value,updated:new Date().toISOString()});
  if(!value)return;
  r.sebaOpinion=value;
  try{await save();$("sebaEditor").close();renderSeba();message("Opinión de Seba guardada");}
  catch{r.sebaOpinion=previous;message("No se pudo guardar la opinión");}
};
$("exportSeba").onclick=async()=>{
  try {
    const opinions=records.filter(r=>r.sebaOpinion).map(r=>({id:r.id,opinion:r.sebaOpinion}));
    if(!opinions.length){message("Aún no hay opiniones para exportar");return;}
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,enc.encode(JSON.stringify({opinions})));
    const file={type:"seba-opinions-v1",salt:bytes64(salt),iv:bytes64(iv),data:bytes64(new Uint8Array(encrypted))};
    const url=URL.createObjectURL(new Blob([JSON.stringify(file)],{type:"application/json"})),a=el("a");
    a.href=url;a.download="opiniones-seba-"+dateNow()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    message("Archivo cifrado preparado");
  }catch{message("No se pudieron exportar las opiniones");}
};
$("importSeba").onclick=()=>$("sebaFile").click();
$("sebaFile").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  try {
    if(file.size>5*1024*1024)throw Error("Archivo demasiado grande");
    const v=JSON.parse(await file.text());
    if(v.type!=="seba-opinions-v1"||v.salt!==bytes64(salt))throw Error("Archivo de otro espacio");
    const raw=await crypto.subtle.decrypt({name:"AES-GCM",iv:from64(v.iv)},key,from64(v.data));
    const data=JSON.parse(dec.decode(raw));
    if(!Array.isArray(data.opinions)||data.opinions.length>10000)throw Error("Archivo inválido");
    const byId=new Map(records.map(r=>[r.id,r])),changes=[];
    for(const item of data.opinions){
      const r=byId.get(item.id),opinion=normalizeSeba(item.opinion);
      if(r&&opinion&&(!r.sebaOpinion||opinion.updated>r.sebaOpinion.updated)){
        changes.push([r,r.sebaOpinion]);r.sebaOpinion=opinion;
      }
    }
    if(!changes.length){message("No hay opiniones nuevas para estas fichas");return;}
    try{await save();}catch(err){for(const [r,old] of changes)r.sebaOpinion=old;throw err;}
    renderSeba();message("Opiniones importadas · "+changes.length);
  }catch{message("No se pudo importar. Usa un archivo de opiniones del mismo espacio.");}
};
