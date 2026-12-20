const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
module.exports=async function serve(){
 const server=http.createServer((req,res)=>{
   const name=req.url==="/"? "index.html":req.url.slice(1);
   if(!/^[a-zA-Z0-9.]+$/.test(name) || !/\.(m?js|html|zip|txt)$/.test(name))return res.writeHead(404).end();
   const type={js:"text/javascript",mjs:"text/javascript",html:"text/html",zip:"application/zip",txt:"text/plain"}[path.extname(name).slice(1)];
   res.setHeader("Content-Type",type);
   res.end(fs.readFileSync(path.join(__dirname,"../dist",name)));
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 return {url:"http://127.0.0.1:"+server.address().port+"/",close:()=>server.close()};
};
