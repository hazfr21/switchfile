import {build} from "esbuild";
import {readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, copyFileSync} from "node:fs";
import {zipSync} from "fflate";
const read=path=>readFileSync(path,"utf8");
const base64=path=>readFileSync(path).toString("base64");
const out="dist/";
mkdirSync(out,{recursive:true});
const fontDir=process.env.FONT_DIR || ["/usr/share/fonts/truetype/liberation2","/usr/share/fonts/truetype/liberation"]
  .find(path=>existsSync(path+"/LiberationSans-Regular.ttf"));
if (!fontDir) throw Error("Install Liberation fonts or set FONT_DIR before building.");
const fonts={};
for (const family of ["Sans","Serif"]) for (const face of ["Regular","Bold","Italic","BoldItalic"]) {
  fonts[family+face]=new Uint8Array(readFileSync(fontDir+"/Liberation"+family+"-"+face+".ttf"));
}
writeFileSync(out+"fonts.zip",zipSync(fonts,{level:6}));
const notices=[];
const packages=JSON.parse(read("package-lock.json")).packages;
for (const [dir,pkg] of Object.entries(packages)) {
  if (!dir || pkg.dev || pkg.optional || !existsSync(dir)) continue;
  const license=readdirSync(dir).find(k=>/^LICENSE(\..+)?$/i.test(k));
  if (!license && dir === "node_modules/@nodable/entities") { notices.push("@nodable/entities "+pkg.version+"\n"+read("licenses/nodable.txt")); continue; }
  notices.push(dir.split("node_modules/").pop()+" "+pkg.version+"\n"+(license?read(dir+"/"+license):pkg.license));
}
const copyright=["fonts-liberation2","fonts-liberation"].map(folder=>"/usr/share/doc/"+folder+"/copyright").find(existsSync);
notices.push(read(copyright));
notices.push("MP3 encoding uses LAME (https://lame.sourceforge.io/) through the LGPL-3.0 module @breezystack/lamejs.\nSource at https://github.com/breezystack/lamejs\nThe unmodified encoder module can be replaced in the site build.");
for(const name of ["LGPL-3","GPL-3"]) notices.push(read("/usr/share/common-licenses/"+name));
writeFileSync(out+"notices.txt",notices.join("\n\n"));
const config={bundle:true,platform:"browser",target:"es2022",minify:true,legalComments:"inline",charset:"utf8"};
// Ream 1.38 treats an empty <a:ln/> on a Word picture as a 0.75 pt black rule.
// Catch that distinction at parse time. After parsing, an empty setting and an
// explicit black frame are indistinguishable. Keep the workaround local to pictures.
const wordPictures={
  name:"word-picture-outlines",
  setup(builder) {
    builder.onLoad({filter:/\/reamkit\/dist\/esm\/word\/drawing-parser\.js$/},({path})=>{
      const source=read(path);
      const start="function pictureOutline(line) {";
      if (source.split(start).length!==2) throw Error("Review the Word picture outline adapter for this Ream version.");
      return {contents:source.replace(start,start+"\n  if (line && Object.keys(line).length === 0) return;")};
    });
  }
};
await build({...config,entryPoints:["src/audio.js","src/engine.js"],outdir:out,plugins:[wordPictures]});
const app=(await build({...config,entryPoints:["src/app.js"],write:false})).outputFiles[0].text;
for (const name of ["pdf","pdf.worker"]) copyFileSync("node_modules/pdfjs-dist/build/"+name+".min.mjs",out+name+".mjs");
copyFileSync("node_modules/@breezystack/lamejs/dist/lamejs.js",out+"mp3.mjs");
const font=name=>base64("node_modules/@fontsource-variable/"+name+"/files/"+name+"-latin-wght-normal.woff2");
const css=read("src/style.css").replace("DMFONT",font("dm-sans")).replace("MANFONT",font("manrope"));
const page=read("src/index.html")
  .replace("/*styles*/",()=>css)
  .replace("/*app*/",()=>app.replace(/<\/script/gi,"<\\/script"))
  .replace('<pre id="licenses">',()=>'<pre id="licenses">'+read(out+"notices.txt").replaceAll("&","&amp;").replaceAll("<","&lt;"));
writeFileSync(out+"index.html",page.replace("<!--assets-->",""));
const embedded=["engine.js","audio.js","pdf.mjs","pdf.worker.mjs","mp3.mjs","fonts.zip"]
  .map(path=>'<script type="application/octet-stream" id="'+path+'">'+base64(out+path)+"</script>").join("\n");
const offline=page.replace("<!--assets-->",()=>embedded);
writeFileSync(out+"Switchfile.zip",zipSync({"Switchfile.html":new TextEncoder().encode(offline)}));
console.log("Built site and self-contained offline edition.");
