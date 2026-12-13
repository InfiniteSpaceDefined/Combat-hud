// Local API Gateway WebSocket emulator: real handler.js + dynalite + a ws server.
const http=require('http'),path=require('path'),crypto=require('crypto');
module.exports=async function start(opts){
  opts=opts||{};const WSP=opts.port||48100,DDB=WSP+1,MG=WSP+2;
  Object.assign(process.env,{AWS_REGION:'eu-west-2',AWS_ACCESS_KEY_ID:'x',AWS_SECRET_ACCESS_KEY:'x',TABLE:'hud',
    DDB_ENDPOINT:'http://127.0.0.1:'+DDB,WS_ENDPOINT:'http://127.0.0.1:'+MG,ALLOWED_ORIGINS:opts.origins||'*',
    HOST_PASSPHRASE:opts.pass||'correct horse battery',MAX_SEATS:String(opts.seats||5),SESSION_HOURS:'24'});
  const dynalite=require('dynalite');const db=dynalite({createTableMs:0});await new Promise(r=>db.listen(DDB,r));
  const {DynamoDBClient,CreateTableCommand}=require('@aws-sdk/client-dynamodb');
  await new DynamoDBClient({endpoint:process.env.DDB_ENDPOINT}).send(new CreateTableCommand({TableName:'hud',BillingMode:'PAY_PER_REQUEST',
    AttributeDefinitions:[{AttributeName:'pk',AttributeType:'S'},{AttributeName:'sk',AttributeType:'S'}],KeySchema:[{AttributeName:'pk',KeyType:'HASH'},{AttributeName:'sk',KeyType:'RANGE'}]}));
  const H=require(path.join(__dirname,'../../server/handler.js'));
  const socks=new Map();
  const mg=http.createServer((q,s)=>{const id=decodeURIComponent(q.url.split('/@connections/')[1]||'');let b='';q.on('data',c=>b+=c);q.on('end',()=>{
    const w=socks.get(id);if(!w||w.readyState!==1){s.writeHead(410,{'x-amzn-errortype':'GoneException'});return s.end('{}')}
    w.send(b);s.writeHead(200);s.end()})});
  await new Promise(r=>mg.listen(MG,r));
  const {WebSocketServer}=require('ws');const wss=new WebSocketServer({noServer:true});
  const srv=http.createServer((q,s)=>{s.writeHead(404);s.end()});
  const ctx=(id,route)=>({connectionId:id,routeKey:route,domainName:'x',stage:'live'});
  let queue=Promise.resolve();const serial=f=>queue=queue.then(f).catch(e=>console.error('gw',e));
  srv.on('upgrade',async(req,sock,head)=>{
    const id=crypto.randomBytes(6).toString('base64url');
    const r=await H.handler({requestContext:ctx(id,'$connect'),headers:{Origin:req.headers.origin||''}});
    if(r.statusCode!==200){sock.write('HTTP/1.1 403 Forbidden\r\n\r\n');sock.destroy();return}
    wss.handleUpgrade(req,sock,head,w=>{socks.set(id,w);
      w.on('message',m=>serial(()=>H.handler({requestContext:ctx(id,'$default'),body:m.toString()})));
      w.on('close',()=>serial(async()=>{await H.handler({requestContext:ctx(id,'$disconnect')});socks.delete(id)}));});
  });
  await new Promise(r=>srv.listen(WSP,r));
  return {url:'ws://127.0.0.1:'+WSP,socks,dropAll(){for(const w of socks.values())w.terminate()},close(){for(const w of socks.values())w.terminate();srv.close();mg.close();db.close()}};
};
