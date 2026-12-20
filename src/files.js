const assets = new Map();
const embedded = new Map();
function asset(name) {
  if (!assets.has(name)) {
    const inline = document.getElementById(name);
    if (inline) embedded.set(name,new Blob([Uint8Array.from(atob(inline.textContent),v=>v.charCodeAt(0))],
      {type:name.endsWith(".zip")?"application/zip":"text/javascript"}));
    const url = inline ? URL.createObjectURL(embedded.get(name)) : new URL(name,document.baseURI).href;
    assets.set(name,url);
  }
  return assets.get(name);
}

// Pass embedded resources directly across file-origin worker boundaries.
function workerResource(name) {
  const url = asset(name);
  return embedded.get(name) ?? url;
}

export const images = ["jpg","jpeg","png","webp","gif","bmp","avif"];
const sounds = ["mp3","wav","m4a","ogg","flac","aac","opus","mp4","webm"];
const outputs = {
  docx:["pdf","txt","md"], doc:["pdf","docx","txt","md"],
  pptx:["pdf","md"], ppt:["pdf","md"], xlsx:["pdf","csv","tsv","json"], xls:["pdf","xlsx","csv","tsv","json"],
  csv:["xlsx","json","tsv","pdf"], tsv:["xlsx","csv","json","pdf"], json:["csv","xlsx","tsv","pdf"],
  txt:["pdf","docx"], md:["pdf","docx"], pdf:["docx","jpg","png","txt","md"],
};
for (const type of images) outputs[type] = ["pdf","jpg","png","webp"].filter(v => v!==(type==="jpeg"?"jpg":type));
for (const type of sounds) outputs[type] = ["mp3","wav"].filter(v=>v!==type);
export const inputs = Object.keys(outputs);
export const targets = type => Object.hasOwn(outputs,type) ? outputs[type] : [];
export const ext = file => file.name.split(".").pop().toLowerCase();
export const stem = file => file.name.replace(/\.[^.]+$/,"") || "converted";
const types = {pdf:"application/pdf",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",txt:"text/plain",csv:"text/csv",
  json:"application/json",md:"text/markdown",tsv:"text/tab-separated-values",jpg:"image/jpeg",png:"image/png",
  webp:"image/webp",zip:"application/zip",wav:"audio/wav",mp3:"audio/mpeg"};
const result = (name, to, data, note="") => ({
  name:name+"."+to, file:new Blob([data],{type:types[to]}), note,
});

// Jobs are serialized by the UI. Reuse an idle worker, discard one if a job is cancelled.
const workers = new Map();
let fontArchive;
function documentFonts() {
  if (!fontArchive) {
    const resource=workerResource("fonts.zip");
    if (resource instanceof Blob) return resource;
    fontArchive=fetch(resource).then(response=>{
      if (!response.ok) throw Error();
      return response.blob();
    }).catch(()=>{
      fontArchive=null;
      throw Error("Could not load document fonts. Reconnect and retry.");
    });
  }
  return fontArchive;
}

// Load the worker and fonts in parallel while the document picker is open.
export async function preparePDF() {
  if (!workers.has("engine.js")) {
    const worker=new Worker(asset("engine.js"));
    worker.onerror=()=>{worker.terminate();workers.delete("engine.js");};
    workers.set("engine.js",worker);
  }
  return documentFonts();
}

function run(request, context, workerName="engine.js", transfer=[]) {
  const {signal, report} = context;
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    if (!workers.has(workerName)) workers.set(workerName,new Worker(asset(workerName)));
    const worker = workers.get(workerName);
    const cancel = () => stop(signal.reason);
    const timer = setTimeout(()=>stop(Error("Processing took too long. Try a smaller file.")),120000);
    function cleanup() {
      clearTimeout(timer);
      signal.removeEventListener("abort",cancel);
      worker.onmessage = worker.onerror = null;
    }
    function stop(reason) {
      cleanup();
      worker.terminate();
      workers.delete(workerName);
      reject(reason);
    }
    signal.addEventListener("abort",cancel,{once:true});
    worker.onerror = () => stop(Error("The converter could not load. Refresh and retry."));
    worker.onmessage = ({data}) => {
      if (data.message) return report(data.message);
      cleanup();
      if (data.error) reject(Error(data.error));
      else resolve(data);
    };
    worker.postMessage(request,transfer);
  });
}

export async function archive(entries,name,context) {
  context.report("Packing ZIP");
  const {data} = await run({type:"zip",entries},context);
  return result(name,"zip",data,entries.length+" files");
}

function encode(canvas,to,quality) {
  return new Promise((resolve,reject) => canvas.toBlob(b => b && b.type === types[to] ? resolve(b) :
    reject(Error("Your browser cannot encode this format or size.")),types[to],quality));
}

async function imageFile(file,to,quality) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw Error("This image could not be decoded in your browser."); }
  try {
    if (bitmap.width*bitmap.height > 40000000) throw Error("Use an image under 40 megapixels.");
    const c = document.createElement("canvas");
    c.width=bitmap.width; c.height=bitmap.height;
    const ctx = c.getContext("2d");
    if (to==="jpg") { ctx.fillStyle="white"; ctx.fillRect(0,0,c.width,c.height); }
    ctx.drawImage(bitmap,0,0);
    return await encode(c,to,quality);
  } finally { bitmap.close(); }
}

export async function pdfTool(files,action,spec,context) {
  let prepared = files;
  if (action==="photos") {
    prepared=[];
    for (const file of files) {
      context.signal.throwIfAborted();
      prepared.push(await imageFile(file,"jpg",.95));
    }
  }
  const {data} = await run({type:"pdfTool",files:prepared,action,spec},context);
  const name = action==="merge"?"Merged":action==="photos"?(files.length===1?stem(files[0]):"Photos"):stem(files[0])+"-"+action;
  return result(name,action==="split"?"zip":"pdf",data);
}

export async function loadPDF(file) {
  const {getDocument, GlobalWorkerOptions} = await import(asset("pdf.mjs"));
  GlobalWorkerOptions.workerSrc=asset("pdf.worker.mjs");
  return getDocument({data:new Uint8Array(await file.arrayBuffer()),useSystemFonts:true,
    useWasm:false,isEvalSupported:false,enableXfa:false});
}

async function renderPDF(file,to,context) {
  const task = await loadPDF(file);
  const all=[];
  const name = stem(file);
  let size=0;
  try {
    const pdf = await task.promise;
    if (to!=="txt" && pdf.numPages>100) throw Error("Extract a range of up to 100 pages first.");
    for (let i=1;i<=pdf.numPages;i++) {
      context.signal.throwIfAborted();
      context.report("Page "+i+" of "+pdf.numPages);
      const page=await pdf.getPage(i);
      if (to==="txt") {
        const text = await page.getTextContent();
        all.push(text.items.map(item=>(item.str??"")+(item.hasEOL?"\n":" ")).join("").trim());
      } else {
        const box=page.getViewport({scale:1});
        const viewport=page.getViewport({scale:Math.min(2,4096/Math.max(box.width,box.height))});
        const c=document.createElement("canvas");
        c.width=Math.ceil(viewport.width); c.height=Math.ceil(viewport.height);
        await page.render({canvasContext:c.getContext("2d"),viewport}).promise;
        const blob=await encode(c,to,context.quality);
        if ((size+=blob.size)>200*1024*1024) throw Error("Output exceeds 200 MB. Extract fewer pages.");
        all.push(result(name+"-"+String(i).padStart(3,"0"),to,blob));
        c.width=0;
      }
      page.cleanup();
    }
    if (to==="txt") {
      if (!all.some(Boolean)) throw Error("No selectable text. Scanned pages need OCR.");
      return result(name,"txt",all.join("\n\n"));
    }
    return all.length===1 ? all[0] : archive(all,name+"-pages",context);
  } catch (e) {
    if (e.name==="PasswordException") throw Error("Password-protected PDFs are not supported.");
    if (e.name==="InvalidPDFException") throw Error("This PDF is unreadable. Try another copy.");
    throw e;
  } finally { await task.destroy(); }
}

async function audioFile(file,to,context) {
  context.report("Decoding audio");
  const decoder=new OfflineAudioContext(2,1,44100);
  let audio;
  try { audio=await decoder.decodeAudioData(await file.arrayBuffer()); }
  catch { throw Error("No compatible audio track. Try a shorter clip or another codec."); }
  if (audio.duration>1200) throw Error("Choose a clip of 20 minutes or less.");
  const channels=Array.from({length:Math.min(2,audio.numberOfChannels)},(_,i)=>audio.getChannelData(i));
  const {data}=await run({channels,to,url:to==="mp3"?workerResource("mp3.mjs"):null},context,"audio.js",channels.map(c=>c.buffer));
  return result(stem(file),to,data);
}

export async function convert(file,to,context) {
  const from=ext(file);
  if (!targets(from).includes(to)) throw Error("Choose a supported file and output.");
  if (!file.size) throw Error("This file is empty.");
  if (images.includes(from)) {
    if (to==="pdf") return pdfTool([file],"photos","",context);
    return result(stem(file),to,await imageFile(file,to,context.quality),from==="gif"?"First frame only":"");
  }
  if (sounds.includes(from)) return audioFile(file,to,context);
  if (from==="pdf" && ["png","jpg","txt"].includes(to)) return renderPDF(file,to,context);
  const {data,note}=await run({type:"convert",file,from,to,layout:context.layout,
    fontArchive:to==="pdf"?await preparePDF():null},context);
  return result(stem(file),to,data,note);
}
