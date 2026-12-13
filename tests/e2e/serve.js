// Serves index.html on http://localhost:48300 wired to the local gateway emulator on ws://127.0.0.1:48400.
// Restart after editing index.html.
const http=require('http'),fs=require('fs'),path=require('path');
(async()=>{const GW=await require('./gw.js')({port:48400});
const page=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8').replace('<script>','<script>window.__SESSION_URL='+JSON.stringify(GW.url)+'</script><script>');
http.createServer((q,s)=>{s.writeHead(200,{'content-type':'text/html'});s.end(page)}).listen(48300,()=>console.log('ready: http://localhost:48300  passphrase: correct horse battery'));})();
