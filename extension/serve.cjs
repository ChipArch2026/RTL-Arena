const http=require('node:http');
const {randomBytes}=require('node:crypto');
const reports=new Set();
function serve(content){
 return new Promise((resolve,reject)=>{
  const key='/report/'+randomBytes(16).toString('hex');
  const bytes=Buffer.from(content);
  let timer;
  const server=http.createServer((req,res)=>{
   const host='127.0.0.1:'+server.address()?.port;
   if(!['GET','HEAD'].includes(req.method)||req.headers.host!==host||req.url!==key){res.writeHead(404);res.end();return}
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'});
   res.end(req.method==='GET'?bytes:undefined);
  });
  const close=()=>{clearTimeout(timer);reports.delete(close);server.close();server.closeAllConnections?.()};
  server.on('error',reject);
  server.listen(0,'127.0.0.1',()=>{
   reports.add(close);if(reports.size>6)reports.values().next().value();
   timer=setTimeout(close,30*60*1000);timer.unref();
   resolve({url:'http://127.0.0.1:'+server.address().port+key,close});
  });
 });
}
module.exports={serve,stop:()=>{for(const close of [...reports])close()}};
