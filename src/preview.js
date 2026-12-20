import {loadPDF} from "./files.js";

const $=id=>document.getElementById(id);
const options=["hideBorders","reduceGaps","evenSpaces"];

export function createPreview({queue,download,icon}) {
  const dialog=$("proof"), paper=$("page-sheet"), number=$("page-number");
  let job, output, task, pdf, drawing;
  let page=1, revision=0, frame=0;

  function navigation() {
    number.value=page;
    number.max=pdf?.numPages ?? page;
    $("pages").textContent=pdf?.numPages ?? "…";
    number.disabled=$("zoom").disabled=!pdf;
    $("prev").disabled=!pdf || page===1;
    $("next").disabled=!pdf || page===pdf.numPages;
  }

  function message(value) {
    $("page-status").textContent=value;
    $("page-status").hidden=!value;
    paper.hidden=!!value;
  }

  function unload() {
    revision++;
    frame++;
    drawing?.cancel();
    drawing=null;
    if (task) task.destroy().catch(()=>{});
    task=pdf=output=null;
    paper.replaceChildren();
    navigation();
  }

  async function draw(n) {
    if (!pdf) return;
    const id=++frame;
    drawing?.cancel();
    page=Math.max(1,Math.min(Math.trunc(n)||1,pdf.numPages));
    navigation();
    message("Rendering page…");
    try {
      const item=await pdf.getPage(page);
      if (frame!==id) return;
      const size=item.getViewport({scale:1});
      const viewport=item.getViewport({scale:Math.min(3,3000/Math.max(size.width,size.height))});
      const canvas=document.createElement("canvas");
      canvas.width=Math.ceil(viewport.width);
      canvas.height=Math.ceil(viewport.height);
      canvas.ariaLabel="PDF page "+page+" of "+pdf.numPages;
      drawing=item.render({canvasContext:canvas.getContext("2d"),viewport});
      await drawing.promise;
      if (frame!==id) return;
      drawing=null;
      item.cleanup();
      paper.replaceChildren(canvas);
      message("");
      $("page-area").scrollTo(0,0);
    } catch {
      if (frame===id) message("This page could not be previewed. Try downloading the PDF.");
    }
  }

  async function show(out) {
    const id=revision;
    output=out;
    message("Opening PDF…");
    try {
      const loader=await loadPDF(out.file);
      if (revision!==id) {
        await loader.destroy();
        return;
      }
      task=loader;
      const document=await task.promise;
      if (revision!==id) return;
      pdf=document;
      await draw(page);
    } catch {
      if (revision===id) message("Preview unavailable. You can still download your PDF.");
    }
  }

  function update(item) {
    if (item!==job || !dialog.open) return;
    $("reset-layout").disabled=!options.some(k=>$(k).checked);
    $("proof-save").disabled=!job.out;
    if (output && output===job.out) return;
    unload();
    if (job.out) show(job.out);
    else message(job.error || (job.progress==="Queued"?"Queued for conversion…":"Updating PDF…"));
  }

  function apply() {
    job.layout=Object.fromEntries(options.map(k=>[k,$(k).checked]));
    queue(job);
  }
  for (const k of options) $(k).onchange=apply;
  $("reset-layout").onclick=()=>{
    for (const k of options) $(k).checked=false;
    apply();
  };
  $("prev").onclick=()=>draw(page-1);
  $("next").onclick=()=>draw(page+1);
  number.onchange=()=>draw(number.valueAsNumber);
  number.onkeydown=e=>{if (e.key==="Enter") number.blur();};
  function zoom(useZoom) {
    $("page-area").classList.toggle("zoomed",useZoom);
    const button=$("zoom");
    button.ariaPressed=String(useZoom);
    button.title=button.ariaLabel=useZoom?"Fit page":"Zoom in";
    button.replaceChildren(icon(useZoom?"unzoom":"zoom"));
    $("page-area").scrollTo(0,0);
  }
  $("zoom").onclick=()=>zoom(!$("page-area").classList.contains("zoomed"));
  $("proof-save").onclick=()=>{if(job?.out) download(job.out);};
  dialog.onclose=()=>{
    if (dialog.open) return;
    unload();
    $("proof-name").textContent="";
    job?.command.querySelector(".preview")?.focus({preventScroll:true});
    job=null;
  };
  return {
    update,
    close:()=>dialog.close(),
    open(item) {
      job=item;
      for (const k of options) $(k).checked=!!item.layout?.[k];
      $("proof-name").textContent=item.out.name;
      page=1;
      zoom(false);
      dialog.showModal();
      update(item);
    }
  };
}
