import {
  ArrowRight, ArrowUpRight, Moon, Sun, LockKeyhole, Zap, Plus, Search, X,
  Download, Grid2X2, Trash2, ArrowUp, ArrowDown, RotateCw, Files, Scissors, Copy, Images,
  Eye, ChevronLeft, ChevronRight, ZoomIn, ZoomOut,
} from "lucide";
import {createPreview} from "./preview.js";
import {archive, convert, ext, images, inputs, pdfTool, preparePDF, targets} from "./files.js";

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const icons = {preview:Eye,prev:ChevronLeft,next:ChevronRight,zoom:ZoomIn,unzoom:ZoomOut,
  arrow:ArrowRight,external:ArrowUpRight,moon:Moon,sun:Sun,lock:LockKeyhole,
  zap:Zap,plus:Plus,search:Search,close:X,download:Download,grid:Grid2X2,trash:Trash2,
  up:ArrowUp,down:ArrowDown,rotate:RotateCw,merge:Files,split:Scissors,extract:Copy,photos:Images};
function svg(tag,attrs) {
  const n = document.createElementNS("http://www.w3.org/2000/svg",tag);
  for (const [key,value] of Object.entries(attrs)) n.setAttribute(key,value);
  return n;
}
function icon(name) {
  const node=svg("svg",{viewBox:"0 0 24 24",class:"icon","aria-hidden":"true"});
  for (const [tag,attrs] of icons[name]) node.append(svg(tag,attrs));
  return node;
}
for (const slot of document.querySelectorAll("[data-icon]")) slot.replaceWith(icon(slot.dataset.icon));

function badge(type) {
  const color = type==="pdf"?"#ef544b":type.startsWith("doc")?"#3575de":
    type.startsWith("ppt")?"#df6b32":images.includes(type)?type==="png"?"#8562da":"#cd851f":
    ["xls","xlsx","csv","tsv","json"].includes(type)?"#169266":
    ["md","txt","zip"].includes(type)?"#4d7893":"#c55390";
  const node=svg("svg",{class:"badge",viewBox:"0 0 48 54","aria-hidden":"true"});
  node.append(svg("path",{d:"M11 2h18l12 12v32q0 5-5 5H11q-5 0-5-5V7q0-5 5-5Z",fill:color,"fill-opacity":.13,stroke:color,"stroke-width":1.6}),
    svg("path",{d:"M29 2v8q0 4 4 4h8",fill:color,"fill-opacity":.28,stroke:color,"stroke-width":1.6}),
    svg("path",{d:"M14 16h8M14 22h19",fill:"none",stroke:color,"stroke-width":2,"stroke-linecap":"round",opacity:.65}),
    svg("rect",{x:0,y:28,width:40,height:18,rx:5,fill:color}));
  const label=svg("text",{x:20,y:40.8,"text-anchor":"middle",fill:"white","font-size":type.length>3?10.3:11.6,"font-weight":850});
  label.textContent=type.toUpperCase();
  node.append(label);
  return node;
}

function theme(dark) {
  document.documentElement.classList.toggle("dark",dark);
  $("theme").ariaPressed=String(dark);
  $("theme").replaceChildren(icon(dark?"sun":"moon"));
}
try { theme((localStorage.getItem("switchfile-theme")??"light")==="dark"); } catch { theme(false); }
$("theme").onclick=()=>{
  const dark=!document.documentElement.classList.contains("dark");
  theme(dark);
  try {localStorage.setItem("switchfile-theme",dark?"dark":"light");} catch { /* Tab only. */ }
};
if (location.protocol==="file:") $("offline").hidden=true;

const groups={
  Popular:[
    ["Word to PDF","docx doc","pdf"], ["PDF to Word","pdf","docx"], ["JPG to PDF","jpg jpeg","pdf"],
    ["PDF to JPG","pdf","jpg"], ["Excel to PDF","xlsx xls","pdf"], ["PowerPoint to PDF","pptx ppt","pdf"]
  ],
  Documents:[
    ["Word to PDF","docx doc","pdf"], ["PDF to Word","pdf","docx"], ["PowerPoint to PDF","pptx ppt","pdf"],
    ["Text to Word","txt md","docx"], ["Text to PDF","txt md","pdf"],["PDF to text","pdf","txt"],
    ["Word to text","docx doc","txt"], ["Word to Markdown","docx doc","md"], ["DOC to DOCX","doc","docx"]
  ],
  Images:[
    ["JPG to PNG","jpg jpeg","png"], ["PNG to JPG","png","jpg"], ["WebP to JPG","webp","jpg"],
    ["PNG to PDF","png","pdf"],["JPG to WebP","jpg jpeg","webp"], ["PDF to PNG","pdf","png"]
  ],
  Data:[
    ["Excel to PDF","xlsx xls","pdf"], ["Excel to CSV","xlsx xls","csv"], ["CSV to Excel","csv","xlsx"],
    ["JSON to CSV","json","csv"], ["CSV to JSON","csv","json"], ["Excel to JSON","xlsx xls","json"]
  ],
  Audio:[
    ["MP4 to MP3","mp4","mp3"], ["WAV to MP3","wav","mp3"], ["MP3 to WAV","mp3","wav"],
    ["M4A to MP3","m4a","mp3"], ["FLAC to WAV","flac","wav"], ["WebM to MP3","webm","mp3"]
  ]
};
const tools={
  merge:["Merge PDFs","Combine PDFs in order","Merge PDFs",["pdf"],2],
  split:["Split PDF","One PDF per page in a ZIP","Split PDF",["pdf"],1],
  extract:["Extract pages","Keep selected pages","Extract pages",["pdf"],1],
  rotate:["Rotate PDF","Turn all pages","Rotate PDF",["pdf"],1],
  photos:["Images to PDF","One image per page","Create PDF",images,1],
};
let group="Popular", action="", jobs=[], pending=null, busy=false, current;
const isTool = () => Object.hasOwn(tools,action);
const single = () => ["split","extract","rotate"].includes(action);
const formatSize = size => size<1024?size+" B":size<1048576?Math.ceil(size/1024)+" KB":(size/1048576).toFixed(1)+" MB";
const say = text => { $("notice").textContent=text; $("notice").hidden=!text; };
const makeButton=(cls,label,handler,symbol)=>{
  const b=el("button",cls);
  if (symbol) b.append(icon(symbol));
  if (cls==="round") b.ariaLabel=b.title=label;
  else b.append(label);
  b.onclick=handler;
  return b;
};
function pick(from=inputs,to="") {
  pending={from,to};
  $("pick").multiple=!single();
  $("pick").accept=from.map(v=>"."+v).join(",");
  $("pick").value="";
  $("pick").click();
}
function shortcut(from,to) {
  $("directory").close();
  if (action) { history.replaceState(null,"","#convert"); route(); }
  pick(from,to);
  if (to==="pdf" && !images.includes(from[0]) && location.protocol!=="file:") {
    preparePDF().catch(()=>{}); // Selecting a file will retry a failed preload.
  }
}
function card(label,detail,type,handler) {
  const b=makeButton("card","",handler);
  const copy=el("span");
  copy.append(el("strong","",label),el("small","",detail));
  const image=Object.hasOwn(tools,type)?icon(type):badge(type);
  if (Object.hasOwn(tools,type)) {
    const frame=el("div","tool-icon");
    frame.append(image);
    b.append(frame);
  } else b.append(image);
  b.append(copy,icon("external"));
  return b;
}
function cards() {
  $("cards").replaceChildren();
  $("tabs").hidden=!!action;
  $("browse").hidden=!!action;
  $("quick-title").textContent=action?"PDF tools":"Quick conversions";
  if (action) {
    for (const [key,[label,detail]] of Object.entries(tools)) {
      const button=card(label,detail,key,()=>{
        if (location.hash==="#"+key) choose();
        else location.hash=key;
      });
      if (action===key) button.setAttribute("aria-current","true");
      $("cards").append(button);
    }
    return;
  }
  $("tabs").replaceChildren();
  for (const key of Object.keys(groups)) {
    const b=makeButton("",key,()=>{group=key;cards();});
    b.ariaPressed=String(group===key);
    $("tabs").append(b);
  }
  for (const [label,types,to] of groups[group]) {
    const from=types.split(" ");
    const b=card(label,from.join(", ").toUpperCase()+" → "+to.toUpperCase(),from[0],()=>shortcut(from,to));
    b.title="Choose files to convert and download";
    $("cards").append(b);
  }
}

function matrix() {
  const area=$("matrix");
  area.replaceChildren();
  const aliases={docx:"Word",doc:"Word",xlsx:"Excel",xls:"Excel",pptx:"PowerPoint",ppt:"PowerPoint",txt:"Text",md:"Markdown"};
  const words=$("search").value.trim().toLowerCase().split(/\s+/).filter(w=>w!=="to");
  for (const from of inputs) {
    const buttons=el("div");
    for (const to of targets(from)) {
      const key=[from,to,aliases[from],aliases[to]].join(" ").toLowerCase();
      if (!words.every(word=>key.includes(word))) continue;
      const b=makeButton("",to.toUpperCase(),()=>shortcut([from],to));
      b.ariaLabel=from.toUpperCase()+" to "+to.toUpperCase();
      buttons.append(b);
    }
    if (buttons.childElementCount) {
      const row=el("div","format");
      row.append(el("b","",from.toUpperCase()),icon("arrow"),buttons);
      area.append(row);
    }
  }
  if (!area.childElementCount) area.append(el("p","","No matching conversion. Try another format."));
  area.scrollTop=0;
}
$("formats").onclick=$("browse").onclick=()=>{
  $("search").value="";matrix();$("directory").showModal();$("search").focus();
};
$("search").oninput=matrix;
$("help").onclick=()=>$("guide").showModal();
for (const b of document.querySelectorAll(".close")) b.onclick=()=>b.closest("dialog").close();
for (const d of document.querySelectorAll("dialog")) d.onclick=e=>{
  if (e.target===d && !d.matches(":hover")) d.close();
};

function download(output) {
  const link=el("a");
  link.href=URL.createObjectURL(output.file);
  link.download=output.name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
const saveButton=out=>makeButton("save","Download",()=>download(out),"download");
const preview=createPreview({queue,download,icon});
function status(job) {
  const out=job.out;
  job.detail.className=job.error?"error":job.progress?"busy":"";
  job.detail.textContent=job.error || job.progress || (out ? formatSize(job.file.size)+" → "+formatSize(out.file.size)+
    (out.name.endsWith(".zip")?" ZIP":"")+(out.note?" · "+out.note:"") : formatSize(job.file.size));
  job.command.replaceChildren();
  if (out) {
    if (job.to==="pdf" && ["doc","docx"].includes(ext(job.file))) {
      const inspect=makeButton("preview","Preview",()=>preview.open(job),"preview");
      inspect.disabled=busy;
      job.command.append(inspect);
    }
    job.command.append(saveButton(out));
  }
  else if (job.error && !action) job.command.append(makeButton("link","Retry",()=>queue(job),"rotate"));
  preview.update(job);
}
function summary() {
  const ready=jobs.filter(j=>j.out).length;
  $("summary").textContent=action ? jobs.length+" selected" : ready+" of "+jobs.length+" ready";
  $("run").hidden=!action && ready<2;
  $("run").disabled=busy || (isTool() ? jobs.length<tools[action][4] : ready!==jobs.length && jobs.some(j=>!j.error && !j.out));
  $("run").textContent=isTool()?tools[action][2]:"Download ZIP";
  if (busy) $("run").textContent="Working…";
}
function invalidate() {
  $("result").replaceChildren(); $("result").hidden=true;
  $("job-status").textContent="";
}
function move(index,delta) {
  if (busy || !jobs[index+delta]) return;
  const item=jobs.splice(index,1)[0];
  jobs.splice(index+delta,0,item); invalidate(); render();
}
function render() {
  $("jobs").hidden=!jobs.length;
  $("drop").hidden=jobs.length>0 || action==="tools";
  $("art").toggleAttribute("hidden",!!action);
  $("queue").replaceChildren();
  $("job-title").textContent=action?tools[action]?.[0]||"PDF tools":"Your files";
  $("add").hidden=single()||jobs.length>=20;
  $("add").disabled=busy;
  for (const [index,job] of jobs.entries()) {
    const row=el("div","job");
    const name=el("div","name");
    const title=el("strong","",job.file.name);
    title.title=job.file.name;
    job.detail=el("small");
    name.append(title,job.detail);
    const controls=el("div","controls");
    job.command=el("div");
    if (!action) {
      const select=el("select");
      select.ariaLabel="Convert "+job.file.name+" to";
      for (const type of targets(ext(job.file))) select.add(new Option(type.toUpperCase(),type));
      select.value=job.to;
      select.disabled=busy;
      select.onchange=()=>{job.to=select.value;queue(job);};
      controls.append(icon("arrow"),select,job.command);
    } else if (!single()) {
      for (const delta of [-1,1]) {
        const button=makeButton("round",(delta<0?"Move up ":"Move down ")+job.file.name,()=>move(index,delta),delta<0?"up":"down");
        button.disabled=!jobs[index+delta]||busy;
        controls.append(button);
      }
    }
    const remove=makeButton("round","Remove "+job.file.name,()=>{
      if (busy) return;
      if (current?.job===job) current.controller.abort();
      jobs=jobs.filter(j=>j!==job);
      invalidate(); render();
    },"close");
    remove.disabled=busy;
    status(job);
    row.append(badge(ext(job.file)),name,controls,remove);
    $("queue").append(row);
  }
  summary();
}

function clear() {
  preview.close();
  current?.controller.abort();
  jobs=[]; busy=false; invalidate(); say(""); render();
}
function context(controller,report) {return {signal:controller.signal,report,quality:.92};}
async function pump() {
  if (current || action || busy) return;
  const job=jobs.find(j=>j.waiting);
  if (!job) return summary();
  job.waiting=false;
  const controller=new AbortController();
  current={job,controller};
  const rev=job.rev;
  const report=message=>{if (rev===job.rev) {job.progress=message;status(job);}};
  report("Converting");
  try {
    const output=await convert(job.file,job.to,{...context(controller,report),layout:job.layout});
    if (!controller.signal.aborted && rev===job.rev) {
      job.out=output;
      if (job.auto) download(output);
    }
  } catch (error) {
    if (!controller.signal.aborted && rev===job.rev) job.error=error.message;
  } finally {
    if (rev===job.rev) {job.progress="";job.auto=false;status(job);}
    current=null;summary();pump();
  }
}
function queue(job) {
  if (current?.job===job) current.controller.abort();
  Object.assign(job,{rev:job.rev+1,out:null,auto:false,waiting:true,progress:"Queued",error:""});
  invalidate();status(job);summary();pump();
}
$("run").onclick=async()=>{
  if (busy || current) return;
  const controller=new AbortController();
  current={controller};busy=true;invalidate();render();
  const ctx=context(controller,message=>{$("job-status").textContent=message;});
  try {
    const out=action?await pdfTool(jobs.map(j=>j.file),action,$("spec")?.value,ctx):
      await archive(jobs.filter(j=>j.out).map(j=>j.out),"Switchfile",ctx);
    if (controller.signal.aborted) return;

    $("result").hidden=false;
    $("result").replaceChildren(el("strong","",out.name+" · "+formatSize(out.file.size)),saveButton(out));
    $("job-status").textContent="";
    download(out);
  } catch (e) {
    if (!controller.signal.aborted) $("job-status").textContent=e.message;
  } finally { busy=false;current=null;render();pump(); }
};
function add(files,selection) {
  if (busy) return;
  const allowed=selection?.from??(action?tools[action]?.[3]:inputs);
  if (!allowed) return;
  const errors=[];
  const accepted=[];
  let total=jobs.reduce((n,j)=>n+j.file.size,0);
  for (const file of files) {
    if (!allowed.includes(ext(file))) {errors.push(file.name+" isn’t supported here.");continue;}
    if (!file.size || file.size>100000000) {errors.push(file.name+" must be nonempty and at most 100 MB.");continue;}
    if (jobs.length+accepted.length >= (single()?1:20) || total+file.size>250000000) {
      errors.push(single()?"Choose one file at a time.":"Limit reached. Use up to 20 files and 250 MB total.");break;
    }
    total+=file.size;
    accepted.push({file,rev:0,waiting:!action,to:selection?.to||targets(ext(file))[0],progress:action?"":"Queued"});
  }
  if (accepted.length===1 && selection?.to) accepted[0].auto=true;
  say(errors.slice(0,3).join(" "));
  if (!accepted.length) return;
  jobs.push(...accepted);
  invalidate();render();pump();
  $("jobs").scrollIntoView({block:"nearest"});
}
function choose(){pick(action?tools[action][3]:inputs);}
$("choose").onclick=$("add").onclick=choose;
$("drop").onclick=e=>{if(!e.target.closest("button")) choose();};
$("pick").onchange=e=>{
  const files=Array.from(e.target.files);
  e.target.value="";
  add(files,pending);
  pending=null;
};
$("clear").onclick=clear;
document.ondragover=e=>{e.preventDefault();document.body.classList.add("drag");};
document.ondragleave=e=>{if (!e.relatedTarget) document.body.classList.remove("drag");};
document.ondrop=e=>{
  e.preventDefault();document.body.classList.remove("drag");
  if (document.querySelector("dialog[open]")) return;
  if (action==="tools") return say("Choose a PDF tool first.");
  add(Array.from(e.dataTransfer.files));
};

function route() {
  const hash=location.hash.slice(1);
  const next=Object.hasOwn(tools,hash)||hash==="tools"?hash:"";
  if (next!==action) {clear(); action=next;}
  for (const [tab,active] of [["convert",!action],["pdf",!!action]]) {
    const link=$(tab+"-tab");
    if (active) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  }
  $("heading").textContent=action==="tools"?"PDF tools":isTool()?tools[action][0]:"File converter";
  $("description").textContent=action==="tools"?"Organize PDF pages and combine files on your device.":
    isTool()?tools[action][1]+". Files stay on your device.":"Convert documents, images, spreadsheets and audio in your browser.";
  $("drop-title").textContent=!action?"Drop files here":action==="photos"?"Drop images here":single()?"Drop a PDF here":"Drop PDFs here";
  $("choose").replaceChildren(icon("plus"),single()?"Choose file":"Choose files");
  $("hint").textContent=single()?"One PDF · Up to 100 MB":"Up to 20 files · 100 MB per file";
  $("setting").hidden=!["extract","rotate"].includes(action);
  $("setting").replaceChildren();
  if (!$("setting").hidden) {
    const setting=el(action==="rotate"?"select":"input");
    setting.id="spec";
    if (action==="rotate") for (const a of [90,180,270]) setting.add(new Option(a+"° clockwise",a));
    else {setting.value="1";setting.placeholder="1-3, 5";setting.size=14;}
    setting.oninput=invalidate;
    $("setting").append(action==="rotate"?"Rotation":"Pages (e.g. 1-3, 5)",setting);
  }
  $("quick").classList.toggle("tools",!!action);
  cards();render();window.scrollTo(0,0);
}
window.onhashchange=route;
route();
