// End-to-end: real app (jsdom) <-> local gateway emulator <-> real handler.js + dynalite.
const {JSDOM,VirtualConsole}=require('jsdom');const fs=require('fs');const path=require('path');
const html=fs.readFileSync(process.env.PAGE||path.join(__dirname,'../../index.html'),'utf8');
const C=n=>JSON.parse(fs.readFileSync(path.join(__dirname,'../fixtures',n+'-char.json'),'utf8'));
let fails=0,passes=0,errs=[];
async function T(n,f){try{await f()}catch(e){fails++;console.log('FAIL',n,'->',e.message);return}passes++;console.log('ok  ',n)}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f,ms,what){const t0=Date.now();while(Date.now()-t0<(ms||5000)){try{if(f())return}catch(e){}await sleep(40)}throw new Error('timed out waiting for '+(what||f.toString().slice(0,80)))}
let GW,GLOBAL_PREP;const sent=[];
function app(name,opts){
  opts=opts||{};const vc=new VirtualConsole();vc.on('jsdomError',e=>errs.push(name+': '+e.message));
  let api=null,sapi=null;const CNT={n:0,last:null,dead:null};
  const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://example.com/',virtualConsole:vc,pretendToBeVisual:true,beforeParse(w){
    w.__SESSION_URL=GW.url;w.__SHEET_TEST=a=>{api=a};w.__SHEET_TEST_SESS=a=>{sapi=a};
    if(opts.storage)Object.keys(opts.storage).forEach(k=>w.localStorage.setItem(k,opts.storage[k]));
    const S0=w.WebSocket.prototype.send;w.WebSocket.prototype.send=function(d){if(this===CNT.dead)return;sent.push({who:name,d:String(d)});return S0.call(this,d)};
    const W0=w.WebSocket;w.WebSocket=function(u,p){CNT.n++;const x=new W0(u,p);CNT.last=x;return x};w.WebSocket.prototype=W0.prototype;
  }});
  const w=dom.window,d=w.document;
  const A={name,w,d,get created(){return CNT.n},killSilently(){CNT.dead=CNT.last},api:()=>api,s:()=>sapi.st(),sapi:()=>sapi,
    $:s=>d.querySelector(s),$$:s=>[...d.querySelectorAll(s)],
    click(el){if(typeof el==='string')el=d.querySelector(el);if(!el)throw new Error(name+': missing element');el.dispatchEvent(new w.MouseEvent('click',{bubbles:true}))},
    sheet:()=>d.querySelector('#sb').textContent.replace(/\s+/g,' '),
    party:()=>d.querySelector('#party').textContent.replace(/\s+/g,' '),
    view:()=>d.querySelector('#view').textContent.replace(/\s+/g,' ')+' '+d.querySelector('#what').textContent,
    load(n){api.applyImport(C(n));this.click('[data-a="close"]');if(api.pick()){const b=d.querySelector('[data-a="pick"][data-id="'+api.db().active+'"]');if(b)this.click(b)}},
    openSession(){this.click('#menuBtn');this.click('[data-a="ss-open"]')},
    type(id,v){d.getElementById(id).value=v},
    storage:()=>{const o={};for(let i=0;i<w.localStorage.length;i++){const k=w.localStorage.key(i);o[k]=w.localStorage.getItem(k)}return o},
    close(){try{w.close()}catch(e){}}};
  return A;
}
(async()=>{
  GW=await require('./gw.js')({port:48100});
  let dm,ken,xina,code;
  await T('solo: no session means no party strip and no connection at all',async()=>{
    const solo=app('solo');solo.load('darrow');await sleep(200);
    if(!solo.$('#party').hidden)throw new Error('party strip visible');
    if(solo.created)throw new Error('a WebSocket was opened in solo mode');
    solo.click('[data-a="tab"][data-v="combat"]');solo.type('hpamt','5');solo.click('[data-a="dmg"]');await sleep(700);
    if(solo.created)throw new Error('damage in solo mode opened a connection');
    solo.close();
  });
  await T('DM: wrong passphrase is refused with a clear message',async()=>{
    dm=app('dm');dm.openSession();
    if(!/Run the game \(DM\)/.test(dm.sheet()))throw new Error(dm.sheet().slice(0,200));
    if(!/never leaves this device/.test(dm.sheet()))throw new Error('privacy note missing');
    dm.type('ssDm','Adam');dm.type('ssPass','nope');dm.click('[data-a="ss-host"]');
    await until(()=>/passphrase isn.t right/.test(dm.sheet()),5000,'bad passphrase message');
    if(dm.s().SS)throw new Error('session saved after failure');
  });
  await T('DM: hosting shows the join code, nobody joined yet, and the HP toggle',async()=>{
    dm.type('ssPass','correct horse battery');dm.click('[data-a="ss-host"]');
    await until(()=>dm.s().joined,5000,'DM welcome');
    code=dm.s().SS.code;if(!/^[A-Z2-9]{6}$/.test(code))throw new Error('code '+code);
    if(!dm.view().includes(code)||!/Nobody has joined yet/.test(dm.view())||!/DM screen/.test(dm.$('#who').textContent))throw new Error(dm.view().slice(0,300));
    if(dm.$('#sb').classList.contains('open')&&/Run the game/.test(dm.sheet()))throw new Error('host form still open');
    const st=JSON.parse(dm.storage()['combat-hud-session']);if(!st.hostToken||st.role!=='dm'||'passphrase' in st)throw new Error('stored '+Object.keys(st));
    if(/correct horse/.test(JSON.stringify(dm.storage())))throw new Error('passphrase stored on the device');
    if(!dm.$('#party').hidden)throw new Error('DM should get the DM screen, not the strip');
  });
  await T('player: a wrong code is refused, the right one joins and the DM sees the character',async()=>{
    ken=app('ken');ken.load('kenneth-emberford');ken.openSession();
    if(!/You.ll share Kenneth/.test(ken.sheet()))throw new Error(ken.sheet().slice(0,300));
    ken.type('ssCode','ZZZZ22');ken.click('[data-a="ss-join"]');
    await until(()=>/wasn.t found/.test(ken.sheet()),5000,'bad code message');
    ken.type('ssCode',code.slice(0,3).toLowerCase()+' '+code.slice(3));ken.click('[data-a="ss-join"]');
    await until(()=>ken.s().joined,5000,'player welcome');
    const hp=ken.api().state().play.hp,mx=ken.api().state().char.hpMax;
    await until(()=>dm.view().includes(hp+'/'+mx),5000,'DM party strip shows Kenneth with HP');
    if(!/\(you\)/.test(ken.party()))throw new Error('own chip '+ken.party());
  });
  await T('damage taken in the app reaches the DM with a feed line',async()=>{
    ken.click('[data-a="close"]');ken.click('[data-a="tab"][data-v="combat"]');
    const hp0=ken.api().state().play.hp;ken.type('hpamt','7');ken.click('[data-a="dmg"]');
    await until(()=>dm.view().includes((hp0-7)+'/'),5000,'DM sees new HP');
    await until(()=>dm.s().SNAP.feed.some(f=>/took 7 damage/.test(dm.sapi().feedText(f))),3000,'feed line');
    if(!/Kenneth Emberford took 7 damage/.test(dm.view()))throw new Error(dm.view().slice(-300));
  });
  await T('many quick changes are sent as a few updates, not one per tap',async()=>{
    const before=sent.filter(s=>s.who==='ken'&&/"t":"char"/.test(s.d)).length;
    for(let i=0;i<8;i++){ken.type('hpamt','1');ken.click('[data-a="heal"]')}
    await sleep(900);
    const after=sent.filter(s=>s.who==='ken'&&/"t":"char"/.test(s.d)).length;
    if(after-before>2)throw new Error((after-before)+' updates for 8 taps');
    const hp=ken.api().state().play.hp;await until(()=>dm.view().includes(hp+'/'),4000,'DM caught up');
  });
  await T('a second player joins; spell slots and concentration show for the DM',async()=>{
    xina=app('xina');xina.load('xina');xina.openSession();xina.type('ssCode',code);xina.click('[data-a="ss-join"]');
    await until(()=>xina.s().joined,5000,'xina joined');
    await until(()=>/Xina/.test(dm.view()),5000,'DM sees Xina');
    xina.click('[data-a="close"]');xina.click('[data-a="tab"][data-v="spells"]');
    const b=xina.$$('[data-a="spell"]').find(x=>/^\s*Heroism/.test(x.textContent));if(!b)throw new Error('no Heroism');xina.click(b);
    xina.click('[data-a="sp-cast"][data-l="1"]');xina.click('[data-a="close"]');
    await until(()=>dm.s().SNAP.feed.some(f=>/used a level 1 slot/.test(dm.sapi().feedText(f))&&/concentrating on Heroism/.test(dm.sapi().feedText(f))),5000,'slot + conc feed');
    await until(()=>/Concentrating on Heroism/.test(dm.view())&&/L1 3\/4/.test(dm.view()),3000,'DM party detail');
    if(!/Xina/.test(ken.party()))throw new Error('Kenneth should see Xina too');
  });
  await T('HP bar mode: players see percentages for others, exact for themselves; DM always exact',async()=>{
    dm.click('[data-a="ss-open"]');dm.click('[data-a="ss-hp"][data-v="bar"]');
    await until(()=>xina.s().SNAP.settings.hpView==='bar',4000,'xina got bar mode');
    const kd=xina.s().SNAP.chars.find(c=>c.seatId===ken.s().SS.seatId).data;
    if('hp' in kd||'temp' in kd||typeof kd.hpPct!=='number')throw new Error('xina can see exact HP '+JSON.stringify(kd).slice(0,120));
    if(!/%/.test(xina.party()))throw new Error('xina strip '+xina.party());
    if(!/\d+\/\d+/.test(ken.party().split('Xina')[0]))throw new Error('ken own chip should be exact: '+ken.party());
    ken.type('hpamt','3');ken.click('[data-a="dmg"]');
    await until(()=>xina.s().SNAP.feed.some(f=>xina.sapi().feedText(f)==='Kenneth Emberford took damage'),5000,'number-free feed for xina');
    await until(()=>dm.s().SNAP.feed.some(f=>/took 3 damage/.test(dm.sapi().feedText(f))),3000,'exact feed for DM');
    dm.click('[data-a="ss-hp"][data-v="exact"]');await until(()=>xina.s().SNAP.settings.hpView==='exact',4000,'back to exact');
  });
  await T('hostile text from the server is shown as plain text, never run as HTML',async()=>{
    const WebSocket=require('ws');const raw=new WebSocket(GW.url,{headers:{Origin:'https://example.com'}});
    await new Promise(r=>raw.on('open',r));
    raw.send(JSON.stringify({t:'join',code,name:'<img src=x onerror="window.top.__pwned=1"><b>bold</b>'}));
    await until(()=>dm.s().SNAP.seats.some(s=>/<img/.test(s.name||'')),4000,'DM got the raw seat name');
    if(dm.$('#view img')||dm.$('#sb img')||dm.$('#sb b')&&/bold/.test(dm.$('#sb b').textContent))throw new Error('markup was created');
    if(dm.w.__pwned)throw new Error('script ran');
    if(!dm.view().includes('<img src=x onerror'))throw new Error('the name should be shown literally: '+dm.view().slice(0,400));
    raw.close();
    await until(()=>!dm.s().SNAP.seats.find(s=>/<img/.test(s.name||'')).online,6000,'raw client offline');
  });
  await T('DM screen: add enemies from the form; hidden enemies and enemy stats never reach players',async()=>{
    dm.click('[data-a="close"]');
    dm.type('dmName','Goblin');dm.type('dmCount','3');dm.type('dmHp','7');dm.type('dmAc','15');dm.type('dmIb','2');dm.click('[data-a="dm-add"]');
    await until(()=>Object.keys(dm.s().SNAP.enc.npcs).length===3,4000,'3 goblins');
    const names=Object.values(dm.s().SNAP.enc.npcs).map(n=>n.name).sort().join();if(names!=='Goblin 1,Goblin 2,Goblin 3')throw new Error(names);
    if(dm.$('#dmName').value!=='')throw new Error('name not cleared');
    dm.type('dmName','Ogre');dm.type('dmHp','59');dm.type('dmAc','11');dm.type('dmIb','-1');dm.d.getElementById('dmHid').checked=true;dm.click('[data-a="dm-add"]');
    await until(()=>Object.keys(dm.s().SNAP.enc.npcs).length===4,4000,'ogre');
    if(!/Hidden from players/.test(dm.view()))throw new Error('DM should see the hidden marker');
    await until(()=>ken.s().SNAP.enc&&ken.s().SNAP.enc.order.length===3,4000,'ken sees 3 enemies');
    const kj=JSON.stringify(ken.s().SNAP.enc);if(/Ogre|"hp"|"ac"|"conds"/.test(kj))throw new Error('player got hidden or stat data: '+kj.slice(0,200));
    if(ken.$('#initbar').hidden||!/about to start/.test(ken.$('#initbar').textContent)||!ken.$('#initbar [data-a="in-open"].btn'))throw new Error('initbar '+ken.$('#initbar').textContent);
  });
  await T('players send initiative from the bar or by typing; the DM list updates',async()=>{
    ken.w.Math.random=()=>0.5;ken.click('#initbar .btn');if(!/Roll d20/.test(ken.sheet()))throw new Error(ken.sheet().slice(0,200));
    ken.click('[data-a="in-roll"]');const b=Number(ken.api().state().char.init)||0;
    await until(()=>dm.s().SNAP.enc.order.some(o=>o.ref==='s:'+ken.s().SS.seatId&&o.init===11+b),4000,'ken initiative at DM');
    ken.click('[data-a="close"]');
    xina.click('[data-a="tab"][data-v="combat"]');xina.click('#initbar [data-a="in-open"]');xina.type('inTotal','18');xina.click('[data-a="in-send"]');
    await until(()=>dm.s().SNAP.enc.order.some(o=>o.ref==='s:'+xina.s().SS.seatId&&o.init===18),4000,'xina initiative');
    xina.click('[data-a="close"]');
    const waiting=dm.$$('.dmlist.wait .dmname').map(x=>x.textContent).join('|');if(/Kenneth|Xina/.test(waiting))throw new Error('still waiting: '+waiting);
    if(ken.$('#initbar .btn'))throw new Error('roll button should go once sent');
  });
  await T('turns: the player is told when it is their turn; a hidden enemy\'s turn shows as the DM\'s turn',async()=>{
    dm.click('[data-a="dm-start"]');await until(()=>dm.s().SNAP.enc.active,4000,'combat started');
    const kref='s:'+ken.s().SS.seatId,ogre=Object.values(dm.s().SNAP.enc.npcs).find(n=>n.name==='Ogre');
    let sawKen=false,sawOgre=false;
    for(let i=0;i<6;i++){
      const e=dm.s().SNAP.enc;
      if(e.cur===kref){await until(()=>ken.s().SNAP.enc.cur===kref,3000,'ken cur');if(!/Your turn/.test(ken.$('#toast').textContent)&&!/Your turn/.test(ken.$('#initbar').textContent))throw new Error('no your-turn alert');if(!ken.$('#initbar').classList.contains('mine'))throw new Error('bar not highlighted');sawKen=true}
      if(e.cur==='n:'+ogre.id){await until(()=>ken.s().SNAP.enc.hiddenTurn,3000,'hidden turn');if(!/Now: the DM/.test(ken.$('#initbar').textContent))throw new Error('bar '+ken.$('#initbar').textContent);sawOgre=true}
      const before=e.rev;dm.click('[data-a="dm-next"]');await until(()=>dm.s().SNAP.enc.rev>before,3000,'next');
    }
    if(!sawKen||!sawOgre)throw new Error('did not reach both turns '+sawKen+' '+sawOgre);
    if(dm.s().SNAP.enc.round<2)throw new Error('round should have moved on');
  });
  await T('DM: damage, conditions, reveal and remove enemies from the DM screen',async()=>{
    const E=()=>dm.s().SNAP.enc,g1=Object.values(E().npcs).find(n=>n.name==='Goblin 1'),key='n_'+g1.id.replace(/[^A-Za-z0-9_-]/g,'_');
    dm.type('dmAmt_'+key,'5');dm.click('[data-a="dm-hp"][data-v="dmg"][data-id="'+g1.id+'"]');
    await until(()=>E().npcs[g1.id].hp===2,3000,'goblin hp 2');
    dm.click('[data-a="dm-open"][data-ref="n:'+g1.id+'"]');dm.click('[data-a="dm-cond"][data-id="'+g1.id+'"][data-v="Prone"]');
    await until(()=>E().npcs[g1.id].conds.includes('Prone'),3000,'prone');
    if(/Prone/.test(JSON.stringify(ken.s().SNAP.enc)))throw new Error('player saw a condition');
    const og=Object.values(E().npcs).find(n=>n.name==='Ogre');dm.click('[data-a="dm-open"][data-ref="n:'+og.id+'"]');dm.click('[data-a="dm-hide"][data-id="'+og.id+'"]');
    await until(()=>ken.s().SNAP.enc.order.some(o=>o.name==='Ogre'),3000,'ogre revealed to ken');
    const g3=Object.values(E().npcs).find(n=>n.name==='Goblin 3');dm.click('[data-a="dm-open"][data-ref="n:'+g3.id+'"]');
    dm.click('[data-a="dm-del"][data-id="'+g3.id+'"]');if(!/Tap again to remove/.test(dm.view()))throw new Error('no confirm');
    dm.click('[data-a="dm-del"][data-id="'+g3.id+'"]');await until(()=>!E().npcs[g3.id],3000,'g3 removed');
    if(ken.s().SNAP.enc.order.some(o=>o.name==='Goblin 3'))await until(()=>!ken.s().SNAP.enc.order.some(o=>o.name==='Goblin 3'),3000,'ken g3 gone');
  });
  await T('typing in the add-enemy form survives live updates',async()=>{
    dm.type('dmName','Wolf');dm.$('#dmName').focus();
    ken.click('#initbar [data-a="in-open"]');ken.type('inTotal','5');ken.click('[data-a="in-send"]');ken.click('[data-a="close"]');
    await until(()=>dm.s().SNAP.enc.order.some(o=>o.ref==='s:'+ken.s().SS.seatId&&o.init===5),3000,'update arrived');
    if(dm.$('#dmName').value!=='Wolf')throw new Error('typed text lost: '+dm.$('#dmName').value);
    if(dm.d.activeElement!==dm.$('#dmName'))throw new Error('focus lost');
    dm.type('dmName','');
  });
  await T('only play data is sent: no PDF text, features, story, gear or backups',async()=>{
    const chars=sent.filter(s=>/"t":"char"/.test(s.d)).map(s=>JSON.parse(s.d));
    if(!chars.length)throw new Error('nothing sent');
    const ok=['name','cls','level','hp','hpMax','temp','ac','slots','conditions','conc','death','spells','exhaustion','inspiration','speed'];
    chars.forEach(m=>{Object.keys(m.data).forEach(k=>{if(ok.indexOf(k)<0)throw new Error('unexpected field '+k)})});
    const all=sent.map(s=>s.d).join('\n');
    if(/backstory|Tara|Bloodwell|Owl Bear|PHB-2024|imported|proficiencies/i.test(all))throw new Error('sheet details leaked');
    const sz=Math.max(...chars.map(m=>Buffer.byteLength(JSON.stringify(m.data))));if(sz>3800)throw new Error('largest '+sz);
  });
  await T('connection drop: everyone shows Reconnecting, then rejoins; changes made while offline arrive',async()=>{
    GW.dropAll();
    await until(()=>/Reconnecting/.test(ken.party())&&/Reconnecting/.test(dm.view()),3000,'reconnecting state');
    ken.type('hpamt','2');ken.click('[data-a="heal"]');const hp=ken.api().state().play.hp;
    await until(()=>ken.s().joined&&dm.s().joined&&xina.s().joined,8000,'all rejoined');
    await until(()=>dm.view().includes(hp+'/'),5000,'offline change reached DM');
    if(dm.s().SS.code!==code||ken.s().SS.code!==code)throw new Error('code changed');
  });
  await T('reopening the app (same device) rejoins the same seat automatically',async()=>{
    const st=ken.storage();const kseat=ken.s().SS.seatId;const nSeats=dm.s().SNAP.seats.length;ken.close();
    await until(()=>dm.s().SNAP.seats.some(s=>s.seatId===kseat&&!s.online),4000,'ken offline');
    ken=app('ken2',{storage:st});
    try{await until(()=>ken.s().joined,6000,'auto rejoin')}catch(e){console.log('ken2 state',JSON.stringify({SS:ken.s().SS,ok:ken.s().ok,joined:ken.s().joined,msg:ken.s().msg,created:ken.created}),'gw socks',GW.socks.size, 'sent by ken2', JSON.stringify(sent.filter(x=>x.who==='ken2')).slice(0,300));throw e}
    if(ken.s().SS.seatId!==kseat)throw new Error('new seat instead of the old one');
    await until(()=>dm.s().SNAP.seats.some(s=>s.seatId===kseat&&s.online),4000,'ken online again');
    if(dm.s().SNAP.seats.length!==nSeats)throw new Error('extra seat created');
  });
  await T('coming back to the app after the connection silently died reconnects within seconds',async()=>{
    ken.killSilently();const n0=ken.created;
    ken.d.dispatchEvent(new ken.w.Event('visibilitychange'));
    await until(()=>ken.created>n0,7000,'a new connection after the probe timed out');
    await until(()=>ken.s().joined,6000,'rejoined');
    ken.type('hpamt','1');ken.click('[data-a="tab"][data-v="combat"]');ken.click('[data-a="heal"]');const hp=ken.api().state().play.hp;
    await until(()=>dm.view().includes(hp+'/'),5000,'updates flow again');
  });
  await T('Reconnect now on the session screen reconnects straight away',async()=>{
    ken.openSession();GW.dropAll();
    await until(()=>ken.$('[data-a="ss-reconnect"]'),2000,'Reconnect now shown while disconnected');
    const before=ken.created;ken.click('[data-a="ss-reconnect"]');
    if(ken.created!==before+1)throw new Error('tapping did not open a new connection immediately');
    await until(()=>ken.s().joined,6000,'joined again');
    if(ken.$('[data-a="ss-reconnect"]'))throw new Error('button should go once connected');
    ken.click('[data-a="close"]');await until(()=>dm.s().joined&&xina.s().joined,8000,'others back');
  });
  await T('a lost seat token drops the session cleanly with a message instead of looping',async()=>{
    const st=xina.storage();const o=JSON.parse(st['combat-hud-session']);o.seatToken='wrong';st['combat-hud-session']=JSON.stringify(o);
    const x2=app('x2',{storage:st});
    await until(()=>!x2.s().SS,6000,'session dropped');
    if(!/Left the session/.test(x2.$('#toast').textContent))throw new Error('toast '+x2.$('#toast').textContent);
    if(!x2.$('#party').hidden)throw new Error('strip still visible');x2.close();
  });
  await T('leaving needs two taps, clears the device and the others see you go',async()=>{
    xina.openSession();xina.click('[data-a="ss-leave"]');
    if(!xina.s().SS)throw new Error('first tap left already');if(!/Tap again/.test(xina.sheet()))throw new Error('no confirm');
    xina.click('[data-a="ss-leave"]');
    if(xina.s().SS||xina.storage()['combat-hud-session'])throw new Error('not cleared');
    if(!xina.$('#party').hidden)throw new Error('strip still there');
    await until(()=>!dm.s().SNAP.seats.some(s=>/Xina/.test(s.name)),4000,'Xina\'s seat freed at the DM');
    if(dm.s().SNAP.chars.some(c=>/Xina/.test(c.data.name)))throw new Error('Xina\'s character should be gone');
    xina.click('[data-a="tab"][data-v="combat"]');xina.type('hpamt','1');xina.click('[data-a="dmg"]');await sleep(700);
    if(xina.s().SS)throw new Error('rejoined by itself');
  });
  await T('end combat needs two taps and clears the turn order for everyone',async()=>{
    dm.click('[data-a="dm-end"]');if(!/Tap again to end/.test(dm.view()))throw new Error('no confirm');
    dm.click('[data-a="dm-end"]');await until(()=>!dm.s().SNAP.enc.active&&!dm.s().SNAP.enc.order.length,3000,'ended');
    await until(()=>ken.$('#initbar').hidden,3000,'ken bar gone');
  });
  await T('DM can remove a stuck player: two taps, the player is told and the seat is freed',async()=>{
    const v=app('victim');v.load('baz');v.openSession();v.type('ssCode',code);v.type('ssName','Stuck');v.click('[data-a="ss-join"]');
    await until(()=>v.s().joined,5000,'victim joined');
    await until(()=>dm.s().SNAP.seats.some(s=>s.name==='Stuck'),4000,'dm sees victim');
    const sid=v.s().SS.seatId;
    dm.click('[data-a="dm-tab"][data-v="party"]');dm.click('[data-a="dm-kick"][data-seat="'+sid+'"]');
    if(!/Tap again to remove/.test(dm.view()))throw new Error('no confirm');
    dm.click('[data-a="dm-kick"][data-seat="'+sid+'"]');
    await until(()=>!v.s().SS,5000,'victim removed');
    if(!/removed you/.test(v.$('#toast').textContent))throw new Error('toast '+v.$('#toast').textContent);
    await until(()=>!dm.s().SNAP.seats.some(s=>s.seatId===sid),4000,'seat gone at DM');
    dm.click('[data-a="dm-tab"][data-v="init"]');v.close();
  });
  await T('the session ending (expired) is handled: player told, session cleared',async()=>{
    const {DynamoDBClient}=require('@aws-sdk/client-dynamodb');const {DynamoDBDocumentClient,UpdateCommand}=require('@aws-sdk/lib-dynamodb');
    const doc=DynamoDBDocumentClient.from(new DynamoDBClient({endpoint:process.env.DDB_ENDPOINT}));
    await doc.send(new UpdateCommand({TableName:'hud',Key:{pk:'S#'+code,sk:'META'},UpdateExpression:'SET expiresAt = :e',ExpressionAttributeValues:{':e':1}}));
    ken.type('hpamt','1');ken.click('[data-a="dmg"]');
    await until(()=>!ken.s().SS,5000,'ken cleared');
    if(!/ended/.test(ken.$('#toast').textContent))throw new Error('toast '+ken.$('#toast').textContent);
  });
  await T('DM prep: build an encounter with no connection; it survives a reload',async()=>{
    const pd=app('prep');pd.load('darrow');pd.load('xina');
    pd.click('#menuBtn');if(!pd.$('#sb [data-a="dp-start"]'))throw new Error('no DM prep entry in the menu');
    pd.click('#sb [data-a="dp-start"]');if(pd.$('#who').textContent!=='DM prep')throw new Error('who '+pd.$('#who').textContent);
    pd.type('dmName','Bandit');pd.type('dmCount','2');pd.type('dmHp','11');pd.type('dmAc','12');pd.type('dmIb','1');pd.click('[data-a="dm-add"]');
    pd.type('dmName','Bandit Captain');pd.type('dmHp','65');pd.type('dmAc','15');pd.type('dmIb','3');pd.d.getElementById('dmHid').checked=true;pd.click('[data-a="dm-add"]');
    const L=pd.api().db().dmPrep.npcs;if(L.length!==3)throw new Error('prep '+L.length);
    if(L.map(x=>x.name).sort().join()!=='Bandit 1,Bandit 2,Bandit Captain')throw new Error(L.map(x=>x.name));
    if(!L.find(x=>x.name==='Bandit Captain').hidden)throw new Error('captain should be hidden');
    const cap=L.find(x=>x.name==='Bandit Captain');pd.click('[data-a="dp-open"][data-id="'+cap.id+'"]');pd.type('dpI_'+cap.id,'25');pd.click('[data-a="dp-save"][data-id="'+cap.id+'"]');
    if(cap.init!==25)throw new Error('init edit');
    const b2=L.find(x=>x.name==='Bandit 2');pd.click('[data-a="dp-open"][data-id="'+b2.id+'"]');pd.click('[data-a="dp-del"][data-id="'+b2.id+'"]');pd.click('[data-a="dp-del"][data-id="'+b2.id+'"]');
    if(pd.api().db().dmPrep.npcs.length!==2)throw new Error('remove');
    pd.type('dmName','Bandit');pd.type('dmHp','11');pd.click('[data-a="dm-add"]');
    if(!pd.api().db().dmPrep.npcs.some(x=>x.name==='Bandit 2'))throw new Error('numbering should carry on from the highest: '+pd.api().db().dmPrep.npcs.map(x=>x.name));
    if(pd.created)throw new Error('prep opened a connection');
    const st=pd.storage();pd.close();
    const p2=app('prep2',{storage:st});await sleep(200);
    if(p2.api().db().dmPrep.npcs.length!==3)throw new Error('lost on reload');
    if(!/Prepare an encounter \(3\)/.test(p2.view()))throw new Error('card count '+p2.view().slice(-200));
    GLOBAL_PREP=p2;
  });
  await T('starting a session sends the prepared enemies (hidden and edited values kept) and clears the list',async()=>{
    const p2=GLOBAL_PREP;p2.click('[data-a="dp-start"]');p2.click('[data-a="ss-open"]');p2.type('ssPass','correct horse battery');p2.click('[data-a="ss-host"]');
    await until(()=>p2.s().joined&&Object.keys((p2.s().SNAP.enc||{}).npcs||{}).length===3,6000,'prepared enemies arrived');
    const N=Object.values(p2.s().SNAP.enc.npcs),cap=N.find(n=>n.name==='Bandit Captain');
    if(!cap||!cap.hidden||cap.hpMax!==65||cap.ac!==15)throw new Error(JSON.stringify(cap));
    if(p2.s().SNAP.enc.order.find(o=>o.ref==='n:'+cap.id).init!==25)throw new Error('init not kept');
    if(p2.api().db().dmPrep.npcs.length)throw new Error('prep not cleared');
    if(p2.$('#who').textContent!=='DM screen')throw new Error('should be on the DM screen');
    p2.close();
  });
  await T('starting a session gives up after 15 seconds if the server never answers',async()=>{
    const {WebSocketServer}=require('ws');const mute=new WebSocketServer({port:48190});
    const real=GW.url;GW.url='ws://127.0.0.1:48190';const q=app('quiet');GW.url=real;
    q.openSession();q.type('ssPass','x');q.click('[data-a="ss-host"]');
    await sleep(2000);if(!/Starting a session/.test(q.sheet()))throw new Error('should be waiting');
    await until(()=>/didn.t answer/.test(q.sheet()),16000,'timeout message');
    if(q.s().SS||q.s().pend)throw new Error('left pending');q.close();mute.close();
  });
  console.log(errs.length?'ERRORS\n'+errs.slice(0,6).join('\n'):'',fails?fails+' FAILED':'ALL '+passes+' PASSED');
  [dm,ken,xina].forEach(a=>a&&a.close());GW.close();process.exit(fails?1:0);
})();
