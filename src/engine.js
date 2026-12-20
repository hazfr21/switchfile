import { Ream } from "reamkit";
import { PDFDocument, degrees } from "pdf-lib";
import { zipSync, unzipSync, strToU8 } from "fflate";
import { readSheet, serialize, table, word, workbook } from "./table.js";
import { wordLayout } from "./word-layout.js";

let fonts;
async function loadFonts(archive) {
  if (!fonts) {
    fonts = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  }
  return {
    id: "local",
    async resolve({family, bold, italic}) {
      const name = /times|cambria|georgia|^serif|garamond/i.test(family || "") ? "Serif" : "Sans";
      const key = name + ((bold ? "Bold" : "") + (italic ? "Italic" : "") || "Regular");
      return {kind:"bytes", bytes:fonts[key], faceName:key, providerId:"local"};
    }
  };
}

const bytes = async file => new Uint8Array(await file.arrayBuffer());
const decode = b => new TextDecoder("utf-8", { fatal:true }).decode(b);
const progress = message => self.postMessage({message});

function checkPackage(input) {
  // Inspect directory sizes before expanding an OOXML package.
  if (input[0] !== 80 || input[1] !== 75) return;
  let size = 0;
  unzipSync(input, {filter(entry) {
    size += entry.originalSize;
    if (size > 240 * 1024 * 1024) throw Error("This document expands beyond 240 MB. Try a smaller file.");
    return false;
  }});
}

async function convert({file, from, to, fontArchive, layout}) {
  let input = await bytes(file);
  let note = "";
  if (["txt","md"].includes(from)) input = word(decode(input));
  if (["csv","tsv","json"].includes(from)) {
    const rows = table(decode(input), from);
    if (to !== "pdf") return {data:serialize(rows, to)};
    input = workbook(rows);
  }
  if (to === "docx" && ["txt","md"].includes(from)) return {data:input};
  progress("Reading document");
  checkPackage(input);
  const doc = Ream.parse(input);
  if (["csv","tsv","json"].includes(to)) {
    const rows = readSheet(doc.sheet);
    return {data:serialize(rows, to), note:"First sheet only · raw cell values"};
  }
  if (to === "txt") {
    const runs = [];
    function collect(blocks) {
      for (const block of blocks) {
        if (block.kind === "paragraph") runs.push(block.paragraph.runs.map(r => r.text ?? "").join(""));
        if (block.kind === "table") for (const row of block.table.rows) for (const cell of row.cells) collect(cell.content);
      }
    }
    collect(doc.flow.body);
    const text = runs.join("\n");
    if (!text.trim()) throw Error("No readable text found. Try Markdown instead.");
    return {data:strToU8(text)};
  }
  progress("Creating " + to.toUpperCase());
  const options = to === "pdf" ? {fontProviders:[await loadFonts(fontArchive)],
    fontFetch: async () => { throw Error("Only bundled fonts are supported."); }} : {};
  const wordPDF = to==="pdf" && (from==="docx" || from==="doc");
  if (wordPDF) Object.assign(options,wordLayout(doc.flow,layout));
  const result = await doc.convertWithReport(to, options);
  if (result.losses.some(item => item.severity === "dropped")) note = "Some elements were omitted. Check the result.";
  else if (wordPDF) note = Object.values(layout??{}).some(Boolean) ? "Layout adjusted" : "Word layout";
  else if (to === "pdf" || to === "docx") note = "Check fonts and layout before sharing.";
  return {data:result.bytes, note};
}

function pageList(spec, n) {
  const selected = [];
  for (const part of spec.split(",")) {
    const range = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
    const a = Number(range?.[1]), b = Number(range?.[2] ?? a);
    if (!range || a < 1 || b > n || b < a || selected.length + b - a >= 2000) {
      throw Error("Enter pages from 1 to " + n + ", for example 1 or 1-3, 5.");
    }
    for (let i=a; i<=b; i++) selected.push(i-1);
  }
  return selected;
}

async function pdfTool({files, action, spec}) {
  const out = await PDFDocument.create();
  const pages = Object.create(null);
  for (const [index, file] of files.entries()) {
    progress("Reading file " + (index+1) + " of " + files.length);
    const input = await bytes(file);
    if (action === "photos") {
      const image = input[0] === 137 ? await out.embedPng(input) : await out.embedJpg(input);
      const ratio = Math.min(1, 1600/Math.max(image.width,image.height));
      const {width,height} = image.scale(.75 * ratio);
      out.addPage([width,height]).drawImage(image,{x:0,y:0,width,height});
      continue;
    }
    const source = await PDFDocument.load(input);
    if (action === "rotate") {
      for (const page of source.getPages()) page.setRotation(degrees((page.getRotation().angle + Number(spec)) % 360));
      return {data:await source.save()};
    }
    if (action === "split") {
      if (source.getPageCount() > 300) throw Error("Split supports up to 300 pages at once.");
      for (const i of source.getPageIndices()) {
        progress("Saving page " + (i+1));
        const pdf = await PDFDocument.create();
        pdf.addPage((await pdf.copyPages(source,[i]))[0]);
        pages["page-" + String(i+1).padStart(3,"0") + ".pdf"] = await pdf.save();
      }
      return {data:zipSync(pages,{level:0})};
    }
    const indices = action === "extract" ? pageList(spec, source.getPageCount()) : source.getPageIndices();
    for (const page of await out.copyPages(source,indices)) out.addPage(page);
  }
  return {data:await out.save()};
}

async function zip({entries}) {
  const parts = Object.create(null);
  const names = new Set();
  for (const entry of entries) {
    const base = entry.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,"_").replace(/^\.+(?=\.)/,"_");
    let name = base;
    for (let i=2; names.has(name.toLowerCase()); i++) name = base.replace(/(\.[^.]+)$/, " ("+i+")$1");
    names.add(name.toLowerCase());
    parts[name] = await bytes(entry.file);
  }
  return {data:zipSync(parts,{level:0})};
}

self.onmessage = async ({data: request}) => {
  try {
    const result = await ({convert, pdfTool, zip})[request.type](request);
    if (!result.data?.length) throw Error("No content could be converted.");
    self.postMessage(result, [result.data.buffer]);
  } catch (error) {
    const message = String(error.message || "");
    const friendly = /encrypt|password/i.test(message) ? "Password-protected files are not supported." :
      /^(No |Choose |Check |Use |The first|This document|Could not|Enter pages|Every row|JSON needs|Split supports)/.test(message) ?
      message : "Couldn’t read this file. Check its format or try another copy.";
    self.postMessage({error:friendly});
  }
};
