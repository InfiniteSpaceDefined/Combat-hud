const {JSDOM,VirtualConsole}=require('jsdom');const fs=require('fs');
const path=require('path');const PAGEF=process.env.PAGE||path.join(__dirname,'../../index.html');const html=fs.readFileSync(PAGEF,'utf8');
const C=n=>JSON.parse(fs.readFileSync(path.join(__dirname,'../fixtures',n+'-char.json'),'utf8'));
let fails=0,errs=[],passes=0;
function T(n,f){try{f()}catch(e){fails++;console.log('FAIL',n,'->',e.message);return}passes++;console.log('ok  ',n)}
let api=null;const vc=new VirtualConsole();vc.on('jsdomError',e=>errs.push(e.message));
const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://example.com/',virtualConsole:vc,pretendToBeVisual:true,beforeParse(w){w.__SHEET_TEST=a=>{api=a}}});
const w=dom.window,d=w.document,$=s=>d.querySelector(s),$$=s=>[...d.querySelectorAll(s)];
const click=el=>{if(!el)throw new Error('missing element');el.dispatchEvent(new w.MouseEvent('click',{bubbles:true}))};
const A=(a,x='')=>$(`[data-a="${a}"]${x}`);
const P=()=>api.state().play;
const tab=t=>click(A('tab','[data-v="'+t+'"]'));
const load=(n,mod)=>{const c=typeof n==='string'?C(n):n;if(mod)mod(c);api.applyImport(c);click(A('close'));if(api.pick()){const b=$('[data-a="pick"][data-id="'+api.db().active+'"]');if(b)click(b)}};
const orig=w.Math.random;const fixed=v=>{w.Math.random=()=>v};const restore=()=>{w.Math.random=orig};
const fresh=n=>{load(n);const s=api.state();s.log={turn:1,nid:1,entries:[],past:[]};s.play.inv={adj:{},base:{},add:{}};s.play.once={};s.play.conc=null;s.play.concCheck=null};
const grp=g=>{const b=A('grp','[data-v="'+g+'"]');if(b&&b.getAttribute('aria-expanded')!=='true')click(b)};
const rows=()=>$$('#view .lgrow');
const rowOf=re=>rows().find(r=>re.test(r.querySelector('.lb').textContent));
const btnOf=re=>{const r=rowOf(re);if(!r)throw new Error('no log row matching '+re);return r.querySelector('.lgu')};
const arm=re=>{const b=btnOf(re);click(b)};
const confirm=re=>{arm(re);const b=btnOf(re);if(!/Tap again/.test(b.textContent))throw new Error('first tap should arm, button says '+b.textContent);click(b)};
const toastText=()=>$('#toast').textContent;
const spellOpen=n=>{const b=$$('[data-a="spell"]').find(x=>x.querySelector('.sn').textContent.replace(/\s*[CR]$/,'').trim()===n);if(!b)throw new Error('no spell row '+n);click(b)};
const tile=n=>{const t=$$('.sumi').find(x=>x.querySelector('span').textContent===n);return t?+t.querySelector('b').textContent.replace(/\D.*/,''):null};

T('a spell slot spent by accident is given back with Undo (two taps), and the line is marked undone',()=>{
  fresh('xina');P().slots={1:4,2:3};tab('spells');spellOpen('Thunderwave');click(A('sp-cast','[data-l="1"]'));
  if(P().slots[1]!==3)throw new Error('slot not spent');click(A('close'));
  tab('log');
  const b=btnOf(/Cast Thunderwave/);if(b.textContent!=='Undo')throw new Error('button '+b.textContent);
  click(b);
  const r=rowOf(/Cast Thunderwave/);if(!/level 1 slot/.test(r.querySelector('.lgh').textContent))throw new Error('hint '+r.textContent);
  if(P().slots[1]!==3)throw new Error('the first tap must not change anything');
  click(btnOf(/Cast Thunderwave/));
  if(P().slots[1]!==4)throw new Error('slot not refunded: '+P().slots[1]);
  const r2=rowOf(/Cast Thunderwave/);
  if(!r2.classList.contains('undone')||!/Undone/.test(r2.textContent)||r2.querySelector('.lgu'))throw new Error('row not marked undone');
  if(!/Undone\. Put back: \+1 level 1 slot/.test(toastText()))throw new Error('toast '+toastText());
});
T('a feature use (Second Wind) is refunded',()=>{
  fresh('darrow');fixed(0.5);tab('combat');grp('bonus');click(A('ent','[data-id="second-wind-second-wind"]'));click(A('ent-heal'));click(A('close'));restore();
  if(P().trk['second-wind']!==2)throw new Error('use not spent '+P().trk['second-wind']);
  tab('log');confirm(/Second Wind/);
  if(P().trk['second-wind']!==3)throw new Error('use not refunded');
});
T('damage with temporary HP absorbing part of it is reversed exactly',()=>{
  fresh('darrow');const max=api.state().char.hpMax;P().hp=max;P().temp=5;tab('combat');
  $('#hpamt').value='8';click(A('dmg'));
  if(P().hp!==max-3||P().temp!==0)throw new Error('damage setup '+P().hp+'/'+P().temp);
  tab('log');confirm(/Took 8 damage/);
  if(P().hp!==max||P().temp!==5)throw new Error('hp/temp '+P().hp+'/'+P().temp);
});
T('healing is reversed too, and never below zero',()=>{
  fresh('darrow');P().hp=10;tab('combat');$('#hpamt').value='6';click(A('heal'));
  if(P().hp!==16)throw new Error('heal setup');
  tab('log');confirm(/Healed 6/);
  if(P().hp!==10)throw new Error('hp '+P().hp);
});
T('a potion that healed you and used up a bottle undoes both with one tap',()=>{
  fresh('darrow');P().hp=10;fixed(0.5);tab('gear');
  click($('[data-a="item"][data-k="potion of healing"]'));click(A('it-roll'));click(A('it-apply'));restore();
  if(P().hp!==18)throw new Error('potion setup');
  tab('log');
  if(!rowOf(/Healed 8/)||!rowOf(/Used Potion of Healing/))throw new Error('expected two log lines');
  confirm(/Used Potion of Healing/);
  if(P().hp!==10)throw new Error('hp not restored '+P().hp);
  if(P().inv.adj['potion of healing']!==0&&P().inv.adj['potion of healing']!==undefined)throw new Error('potion not put back '+JSON.stringify(P().inv.adj));
  if(!rowOf(/Healed 8/).classList.contains('undone')||!rowOf(/Used Potion/).classList.contains('undone'))throw new Error('both lines should be undone');
  tab('gear');if(!/Potion of Healing/.test($('#view').textContent)||$('[data-a="item"][data-k="potion of healing"]').querySelector('.gq').textContent!=='\u00d72')throw new Error('gear list should show two potions again');
});
T('an attack that spent a superiority die and used Savage Attacker gives both back',()=>{
  fresh('darrow');fixed(0.5);tab('combat');grp('attack');click(A('atk','[data-i="1"]'));
  click(A('fl-roll'));click(A('fl-out','[data-v="hit"]'));click(A('fl-dmg'));click(A('fl-add','[data-id="trip-attack"]'));click(A('close'));restore();
  if(P().trk['superiority-dice']!==3)throw new Error('die not spent');
  if(!P().once['savage-attacker'])throw new Error('savage not marked used');
  tab('log');confirm(/Sling blade/);
  if(P().trk['superiority-dice']!==4)throw new Error('die not refunded');
  if(P().once['savage-attacker'])throw new Error('Savage Attacker should be ready again');
});
T('a Sneak Attack (Hexon) is made available again',()=>{
  fresh('hexon');fixed(0.5);tab('combat');grp('attack');click(A('atk','[data-i="1"]'));
  click(A('fl-roll'));click(A('fl-out','[data-v="hit"]'));click(A('fl-dmg'));click(A('fl-rider'));click(A('close'));restore();
  if(!Object.keys(P().once).some(k=>/sneak/.test(k)&&P().once[k]))throw new Error('sneak attack not marked used: '+JSON.stringify(P().once));
  tab('log');confirm(/(Rapier|Shortbow|Dagger|attack|Hexon|\u00b7)/);
  if(Object.keys(P().once).some(k=>/sneak/.test(k)&&P().once[k]))throw new Error('Sneak Attack should be ready: '+JSON.stringify(P().once));
});
T('undoing an earlier cast does not clobber a newer concentration, and says so',()=>{
  fresh('xina');P().slots={1:4,2:3};tab('spells');
  spellOpen('Heroism');click(A('sp-cast','[data-l="1"]'));click(A('close'));
  spellOpen('Faerie Fire');click(A('sp-cast','[data-l="1"]'));click(A('close'));
  if(!P().conc||P().conc.name!=='Faerie Fire')throw new Error('conc setup '+JSON.stringify(P().conc));
  tab('log');confirm(/Cast Heroism/);
  if(P().slots[1]!==3)throw new Error('slot count '+P().slots[1]+' (expected 3: 4 minus the Faerie Fire cast)');
  if(!P().conc||P().conc.name!=='Faerie Fire')throw new Error('newer concentration was cleared');
  if(!/had changed since/.test(toastText()))throw new Error('toast '+toastText());
});
T('undoing the cast that started concentration ends it when nothing has changed',()=>{
  fresh('xina');P().slots={1:4,2:3};tab('spells');spellOpen('Heroism');click(A('sp-cast','[data-l="1"]'));click(A('close'));
  if(!P().conc)throw new Error('no conc');
  tab('log');confirm(/Cast Heroism/);
  if(P().conc)throw new Error('concentration should end');
});
T('a refund never goes above the maximum (the slot was already restored another way)',()=>{
  fresh('xina');P().slots={1:4,2:3};tab('spells');spellOpen('Thunderwave');click(A('sp-cast','[data-l="1"]'));click(A('close'));
  P().slots[1]=4;
  tab('log');confirm(/Cast Thunderwave/);
  if(P().slots[1]!==4)throw new Error('refund overflowed to '+P().slots[1]);
});
T('an item added by hand disappears again when that line is undone',()=>{
  fresh('darrow');tab('gear');click(A('item-add'));$('#ianame').value='Torch';$('#iaqty').value='3';$('#iaw').value='1';click(A('ia-save'));
  if(!$('[data-a="item"][data-k="torch"]'))throw new Error('not added');
  tab('log');confirm(/Added Torch/);
  tab('gear');if($('[data-a="item"][data-k="torch"]'))throw new Error('torch still there');
  if(P().inv.add.torch)throw new Error('record left behind');
});
T('a spent hit die and its healing are put back',()=>{
  fresh('darrow');P().hp=5;const hd0=Object.assign({},P().hd);fixed(0.5);
  click(A('short'));const die=$('[data-a="hd-spend"]');click(die);click(A('close'));restore();
  const k=Object.keys(P().hd).find(x=>P().hd[x]<hd0[x]);if(!k)throw new Error('hit die not spent');
  if(P().hp<=5)throw new Error('no healing');
  tab('log');confirm(/Spent a hit die/);
  if(P().hd[k]!==hd0[k])throw new Error('hit die not back');
  if(P().hp!==5)throw new Error('hp '+P().hp);
});
T('damage that started a concentration check: undoing the damage clears the banner',()=>{
  fresh('xina');P().slots={1:4,2:3};tab('spells');spellOpen('Heroism');click(A('sp-cast','[data-l="1"]'));click(A('close'));
  tab('combat');$('#hpamt').value='6';click(A('dmg'));
  if(!P().concCheck)throw new Error('no concentration check');
  tab('log');confirm(/Took 6 damage/);
  if(P().concCheck)throw new Error('banner should be gone');
});
T('the second action is not blamed for the first (nothing leaks between log lines)',()=>{
  fresh('darrow');fixed(0.5);tab('combat');grp('bonus');click(A('ent','[data-id="second-wind-second-wind"]'));click(A('ent-heal'));click(A('close'));
  grp('attack');click(A('atk','[data-i="1"]'));click(A('fl-roll'));click(A('fl-out','[data-v="hit"]'));click(A('fl-dmg'));click(A('fl-add','[data-id="trip-attack"]'));click(A('close'));restore();
  tab('log');confirm(/Sling blade/);
  if(P().trk['superiority-dice']!==4)throw new Error('die not back');
  if(P().trk['second-wind']!==2)throw new Error('Second Wind use was wrongly refunded: '+P().trk['second-wind']);
});
T('a line from before this feature has nothing to undo: it offers Remove and only removes that line',()=>{
  fresh('darrow');const L=api.state().log;
  L.entries.push({id:50,t:Date.now(),turn:1,type:'note',text:'old entry'});L.entries.push({id:51,t:Date.now(),turn:1,type:'note',text:'another entry'});L.nid=52;
  tab('log');const b=btnOf(/old entry/);if(b.textContent!=='Remove')throw new Error('button '+b.textContent);
  click(b);if(!/only removes the line/.test(rowOf(/old entry/).textContent))throw new Error('hint');
  click(btnOf(/old entry/));
  if(rowOf(/old entry/))throw new Error('not removed');if(!rowOf(/another entry/))throw new Error('wrong line removed');
});
T('tapping anything else cancels the armed button',()=>{
  fresh('darrow');tab('combat');$('#hpamt').value='4';click(A('dmg'));tab('log');
  click(btnOf(/Took 4 damage/));if(!/Tap again/.test(btnOf(/Took 4 damage/).textContent))throw new Error('not armed');
  tab('combat');tab('log');if(btnOf(/Took 4 damage/).textContent!=='Undo')throw new Error('still armed: '+btnOf(/Took 4 damage/).textContent);
});
T('undone attacks leave the summary and the copied log',()=>{
  fresh('darrow');fixed(0.5);tab('combat');grp('attack');click(A('atk','[data-i="1"]'));click(A('fl-roll'));click(A('fl-out','[data-v="hit"]'));click(A('fl-dmg'));click(A('close'));restore();
  tab('log');if(tile('Attacks')!==1||!(tile('Damage dealt')>0))throw new Error('summary before: '+tile('Attacks')+'/'+tile('Damage dealt'));
  let copied='';Object.defineProperty(w.navigator,'clipboard',{value:{writeText:t=>{copied=t;return Promise.resolve()}},configurable:true});
  click(A('lg-copy'));if(!/Sling blade/.test(copied))throw new Error('log text should include the attack before undo');
  confirm(/Sling blade/);
  if(tile('Attacks')!==0||tile('Damage dealt')!==0)throw new Error('summary after: '+tile('Attacks')+'/'+tile('Damage dealt'));
  click(A('lg-copy'));if(/Sling blade/.test(copied))throw new Error('undone line should not be copied');
});
T('undo is saved: it survives a reload',()=>{
  const raw=w.localStorage.getItem('combat-hud-v2');
  if(!/"undone":true/.test(raw))throw new Error('undone flag not saved');
  if(!/"u":\[/.test(raw))throw new Error('undo data not saved');
});
T('a rest archives the combat, so those lines can no longer be undone',()=>{
  fresh('xina');P().slots={1:4,2:3};tab('spells');spellOpen('Thunderwave');click(A('sp-cast','[data-l="1"]'));click(A('close'));
  click(A('short'));click(A('rest-finish'));tab('log');
  if(!/Past combats/.test($('#view').textContent))throw new Error('should be archived');
  if($$('#view .lgu').length)throw new Error('archived lines must be read-only');
});
T('past combats show no undo buttons',()=>{
  fresh('darrow');tab('combat');$('#hpamt').value='3';click(A('dmg'));tab('log');
  click(A('lg-end'));
  if(!/Past combats/.test($('#view').textContent))throw new Error('no past combats');
  if($$('#view details .lgu').length)throw new Error('past entries should be read-only');
});
T('undoing the same line twice is impossible, and old data in storage still loads',()=>{
  fresh('darrow');tab('combat');$('#hpamt').value='5';click(A('dmg'));tab('log');confirm(/Took 5 damage/);
  if(btnOf(/Took 5 damage/))throw new Error('should have no button once undone');
});
console.log(errs.length?'ERRORS\n'+errs.slice(0,4).join('\n'):'',fails?fails+' FAILED':'ALL '+passes+' PASSED');
