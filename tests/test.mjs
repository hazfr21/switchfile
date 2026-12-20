import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {unzipSync} from "fflate";
import {chromium} from "playwright-core";
import serve from "./server.cjs";

const fixture = file => resolve("tests/fixtures",file);
const out = file => resolve("tests/out",file);
mkdirSync(out(""),{recursive:true});
const server=await serve();
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || "google-chrome"});
const errors=[];
try {
  const p=await browser.newPage({viewport:{width:1280,height:1000},acceptDownloads:true});
  p.setDefaultTimeout(15000);
  let offline=false;
  p.on("pageerror",e=>errors.push(e.message));
  p.on("console",m=>{if(m.type()==="error") console.log(m.text().slice(0,150));});
  p.on("request",req=>{
    if (!/^https?:/.test(req.url())) return;
    if (offline || req.method()!=="GET" || !req.url().startsWith(server.url) ||
        !/^(|engine\.js|audio\.js|mp3\.mjs|pdf(\.worker)?\.mjs|fonts\.zip|Switchfile\.zip)$/.test(req.url().slice(server.url.length))) {
      errors.push("Unexpected network request "+req.url().slice(0,120));
    }
  });
  const click=s=>p.locator(s).click();
  async function pick(button,...files) {
    const chooser=p.waitForEvent("filechooser");
    await click(button);
    await (await chooser).setFiles(files);
  }
  async function save(file,action) {
    const event=p.waitForEvent("download");
    await action();
    const download=await event;
    assert.equal(download.suggestedFilename().split(".").pop(),file.split(".").pop());
    await download.saveAs(out(file));
    console.log("Downloaded",file);
  }
  async function ready() {
    await p.waitForFunction(()=>document.querySelector(".job") && !document.querySelector(".job .busy"));
    const problems=await p.locator(".job .error").allTextContents();
    assert.deepEqual(problems,[]);
  }
  async function convert(input,options) {
    await pick("#choose",input);
    for (const [to,file] of Object.entries(options)) {
      if(await p.inputValue(".job select")!==to) await p.selectOption(".job select",to);
      await ready();
      await save(file,()=>click(".job .save"));
    }
    await click("#clear");
  }

  await p.goto(server.url);
  await click("#formats");
  console.log(await p.locator(".format button").count(),"format pairs");
  await p.fill("#search","word to pdf");
  assert.equal(await p.locator('[aria-label="DOCX to PDF"]').count(),1);
  await click("#directory .close");
  await save("notes.pdf",()=>pick("#cards .card:first-child",fixture("notes.docx")));
  await click("#clear");
  const pageShown=page=>p.locator('#page-sheet canvas[aria-label="PDF page '+page+' of 2"]').waitFor();
  await pick("#choose",fixture("report.docx"));
  await ready();
  await click(".job .preview");
  await pageShown(1);
  await save("report.pdf",()=>click("#proof-save"));
  await click("#next");
  await pageShown(2);
  await click("#zoom");
  assert.equal(await p.getAttribute("#zoom","aria-pressed"),"true");
  await click("#zoom");
  await click("#reduceGaps");
  await pageShown(2);
  await save("compact.pdf",()=>click("#proof-save"));
  await click("#hideBorders");
  await click("#evenSpaces");
  await pageShown(2);
  await save("adjusted.pdf",()=>click("#proof-save"));
  await click("#proof .close");
  await save("queue.pdf",()=>click(".job .save"));
  assert.deepEqual(readFileSync(out("queue.pdf")),readFileSync(out("adjusted.pdf")));
  await click(".job .preview");
  await pageShown(1);
  assert.ok(await p.isChecked("#evenSpaces"));
  await click("#reset-layout");
  await pageShown(1);
  await save("reset.pdf",()=>click("#proof-save"));
  await p.keyboard.press("Escape");
  await click("#clear");
  await pick("#choose",...["slides.pptx","grades.xlsx","photo.png","photo.jpg","tone.wav","data.json","essay.txt"].map(fixture));
  await ready();
  assert.equal(await p.textContent("#summary"),"7 of 7 ready");
  await save("batch.zip",()=>click("#run"));
  for (const [file,bytes] of Object.entries(unzipSync(readFileSync(out("batch.zip"))))) {
    assert.equal(file,join(".",file));
    assert.ok(!file.includes("/") && !file.includes("\\"));
    writeFileSync(out(file),bytes);
  }
  await click("#clear");
  await convert(out("notes.pdf"),{docx:"returned.docx",txt:"pdf.txt",jpg:"pages.zip",png:"images.zip",md:"pdf.md"});
  await convert(fixture("notes.docx"),{txt:"word.txt",md:"word.md"});
  await convert(fixture("slides.pptx"),{md:"slides.md"});
  await convert(fixture("grades.xlsx"),{json:"grades.json",csv:"grades.csv"});
  await convert(fixture("data.csv"),{xlsx:"converted.xlsx",json:"table.json",tsv:"data.tsv",pdf:"table.pdf"});
  await convert(fixture("essay.txt"),{docx:"text.docx"});
  await convert(fixture("photo.png"),{jpg:"out.jpg",webp:"out.webp"});
  await convert(fixture("photo.webp"),{png:"out.png"});
  await convert(out("tone.mp3"),{wav:"decoded.wav"});
  await convert(out("photo.pdf"),{png:"page.png"});
  await p.setInputFiles("#pick",{name:"empty.pdf",mimeType:"application/pdf",buffer:Buffer.alloc(0)});
  assert.match(await p.innerText("#notice"),/nonempty/);
  await p.setInputFiles("#pick",{name:"bad.docx",mimeType:"application/octet-stream",buffer:Buffer.from("invalid")});
  await p.waitForSelector(".job .error");
  await click("#clear");

  await click("#pdf-tab");
  await click("#cards .card:first-child");
  await pick("#choose",out("notes.pdf"),out("slides.pdf"));
  await click('[aria-label="Move down notes.pdf"]');
  await save("merged.pdf",()=>click("#run"));
  for(const [tool,name] of [["split","split.zip"],["extract","one.pdf"],["rotate","rotate.pdf"],["photos","photos.pdf"]]){
    await p.goto(server.url+"#"+tool);
    await p.waitForSelector("#choose");
    if(tool==="photos") await pick("#choose",fixture("photo.png"),fixture("photo.bmp"));
    else await pick("#choose",out("notes.pdf"));
    if(tool==="extract") {
      await p.fill("#spec","7");
      await click("#run");
      await p.getByText(/Enter pages from 1 to 2/).waitFor();
      await p.fill("#spec","2");
    }
    if(tool==="rotate") await p.selectOption("#spec","270");
    await save(name,()=>click("#run"));
  }
  await click("#convert-tab");
  await p.setViewportSize({width:375,height:812});
  await click("#theme");
  await pick("#choose",fixture("notes.docx"));
  await ready();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await click("#clear");

  await save("Switchfile.zip",()=>click("#offline"));
  const data=unzipSync(readFileSync(out("Switchfile.zip")));
  writeFileSync(out("Switchfile.html"),data["Switchfile.html"]);
  offline=true;
  await p.context().setOffline(true);
  await p.goto(pathToFileURL(out("Switchfile.html")).href);
  await convert(fixture("notes.docx"),{pdf:"offline.pdf"});
  await pick("#choose",fixture("report.docx"));
  await ready();
  await click(".job .preview");
  await pageShown(1);
  await click("#hideBorders");
  await pageShown(1);
  assert.ok(await p.evaluate(()=>document.querySelector("#proof").scrollWidth<=innerWidth));
  await save("unframed.pdf",()=>click("#proof-save"));
  await click("#proof .close");
  await click("#clear");
  await convert(out("offline.pdf"),{jpg:"offline.zip",txt:"offline.txt"});
  await convert(fixture("tone.wav"),{mp3:"offline.mp3"});
  assert.deepEqual(errors,[]);
  console.log("Browser checks passed for web and offline editions.");
} finally {
  await browser.close();
  server.close();
}
