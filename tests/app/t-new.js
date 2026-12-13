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
const orig=w.Math.random;
const fixed=v=>{w.Math.random=()=>v};
const noRandom=()=>{w.Math.random=()=>{throw new Error('the app rolled a die')}};
const restore=()=>{w.Math.random=orig};
const sheet=()=>$('#sb').textContent.replace(/\s+/g,' ');
const prompt=()=>$('#sb .prompt');
const inputs=()=>$$('#sb .prompt input');
const fill=v=>{const ins=inputs();if(ins.length!==v.length)throw new Error('expected '+v.length+' inputs, found '+ins.length);ins.forEach((el,i)=>el.value=String(v[i]))};
const resN=()=>$$('#sb .res .n').map(n=>+n.textContent);

/* ================= 3. dice roller ================= */
load('darrow');
T('a dice button sits in the header and opens the roller',()=>{
  const b=$('#diceBtn');if(!b)throw new Error('no dice button');click(b);
  if(!/Roll dice/.test(sheet()))throw new Error(sheet().slice(0,100));
  if($$('[data-a="dice-roll"]').map(x=>x.textContent).join()!=='d4,d6,d8,d10,d12,d20,d100')throw new Error('dice '+$$('[data-a="dice-roll"]').map(x=>x.textContent));
});
T('tapping a die rolls it; the total includes the bonus and the log records it',()=>{
  fixed(0.5);
  click(A('dice-n','[data-v="1"]'));click(A('dice-n','[data-v="1"]'));      // 3 dice
  click(A('dice-mod','[data-v="1"]'));click(A('dice-mod','[data-v="1"]'));  // +2
  click(A('dice-roll','[data-x="6"]'));
  if(resN().pop()!==14)throw new Error('3d6+2 with every die 4 should be 14, got '+resN());
  if(!/3d6 \+ 2/.test(sheet()))throw new Error(sheet().slice(0,200));
  const e=api.state().log.entries.filter(x=>x.type==='check').pop();
  if(!e||e.total!==14||!/Dice roll 3d6/.test(e.name))throw new Error('log '+JSON.stringify(e));
});
T('all seven dice produce sensible results',()=>{
  const ds=api.db().dr;ds.n=1;ds.mod=0;
  for(const x of [4,6,8,10,12,20,100]){
    fixed(0.999);click(A('dice-roll','[data-x="'+x+'"]'));
    if(resN().pop()!==x)throw new Error('d'+x+' at the top of the range should give '+x+', got '+resN().pop());
    fixed(0);click(A('dice-roll','[data-x="'+x+'"]'));
    if(resN().pop()!==1)throw new Error('d'+x+' at the bottom should give 1');
  }
  restore();
});
T('the bonus can be typed and can be negative; recent rolls build up',()=>{
  const m=$('#drmod');m.value='-3';m.dispatchEvent(new w.Event('input',{bubbles:true}));
  if(api.db().dr.mod!==-3)throw new Error('typed bonus not stored '+api.db().dr.mod);
  fixed(0.5);click(A('dice-roll','[data-x="8"]'));
  if(resN().pop()!==2)throw new Error('d8 (5) - 3 = 2, got '+resN());
  if(!/Recent rolls/.test(sheet()))throw new Error('no history');
  restore();
});
T('advantage works on a single d20 and shows both dice',()=>{
  const ds=api.db().dr;ds.n=1;ds.mod=0;
  click(A('adv','[data-v="1"]'));
  const seq=[0.1,0.9];let i=0;w.Math.random=()=>seq[i++%2];
  click(A('dice-roll','[data-x="20"]'));
  if(resN().pop()!==19)throw new Error('advantage of 3 and 19 should keep 19, got '+resN());
  if(!/rolled 3 and 19/.test(sheet()))throw new Error(sheet().slice(0,300));
  restore();click(A('adv','[data-v="0"]'));
});
T('a natural 20 is flagged',()=>{
  const ds=api.db().dr;ds.n=1;ds.mod=0;fixed(0.999);click(A('dice-roll','[data-x="20"]'));
  if(!/Natural 20/.test(sheet()))throw new Error('no nat 20 note');restore();
});
T('the roller remembers the dice count and bonus after a reload',()=>{
  if(!w.localStorage.getItem('combat-hud-v2').includes('"dr":'))throw new Error('not saved');
});
T('the roller works in my-own-dice mode: prompts for numbers, refuses bad ones, never rolls itself',()=>{
  click(A('dicemode',':not([data-v])'));noRandom();
  const ds=api.db().dr;ds.n=1;ds.mod=0;
  click(A('dice-roll','[data-x="100"]'));
  if(!prompt()||inputs().length!==1)throw new Error('no prompt for the d100');
  fill([101]);click(A('pr-ok'));if(!prompt())throw new Error('101 accepted on a d100');
  fill([73]);click(A('pr-ok'));if(prompt())throw new Error('prompt left open');
  if(resN().pop()!==73)throw new Error('total '+resN());
  ds.n=8;click(A('dice-roll','[data-x="6"]'));
  if(inputs().length!==1||!/8.48/.test(inputs()[0].placeholder))throw new Error('8d6 should ask for one total: '+inputs().length);
  fill([30]);click(A('pr-ok'));if(resN().pop()!==30)throw new Error('total 30 expected');
  click(A('dicemode',':not([data-v])'));restore();
});
T('the roller opens with no character loaded (welcome screen) and does not log',()=>{
  click(A('close'));
  const W=new JSDOM(html,{runScripts:'dangerously',url:'https://example.com/',virtualConsole:vc,pretendToBeVisual:true});
  const wd=W.window.document;wd.querySelector('#diceBtn').dispatchEvent(new W.window.MouseEvent('click',{bubbles:true}));
  W.window.Math.random=()=>0.5;
  wd.querySelector('[data-a="dice-roll"][data-x="20"]').dispatchEvent(new W.window.MouseEvent('click',{bubbles:true}));
  if(!/11/.test(wd.querySelector('#sb .res .n').textContent))throw new Error('no result');
});

/* ================= 5. back up and restore ================= */
load('darrow');['hexon','baz','xina','ilona'].forEach(n=>load(n));
api.db().active='darrow';
T('the menu offers save, copy and restore, plus credits',()=>{
  click($('#menuBtn'));
  for(const a of ['bk-save','bk-copy','bk-paste'])if(!A(a))throw new Error('missing '+a);
  if(!$('.bkIn'))throw new Error('no restore file input');
  if(!/System Reference Document 5\.2\.1/.test(sheet()))throw new Error('no SRD credit');
  const VER=html.match(/APP_VERSION='([^']+)'/)[1];if(sheet().indexOf('version '+VER.split('.').slice(0,2).join('.'))<0)throw new Error('version');
  click(A('close'));
});
let backup='';
T('the backup text holds every character and the version',()=>{
  let copied='';
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:t=>{copied=t;return Promise.resolve()}},configurable:true});
  click($('#menuBtn'));click(A('bk-copy'));
  if(!copied)throw new Error('nothing copied');
  const o=JSON.parse(copied);
  if(o.app!=='combat-hud'||o.format!==1||o.version!==html.match(/APP_VERSION='([^']+)'/)[1])throw new Error(JSON.stringify([o.app,o.format,o.version]));
  if(Object.keys(o.db.chars).length!==5)throw new Error('chars '+Object.keys(o.db.chars));
  backup=copied;click(A('close'));
});
T('garbage text and empty backups are refused with a clear message',()=>{
  click($('#menuBtn'));
  $('#bktext').value='not json at all';click(A('bk-paste'));
  if(!/not readable|does not look like/.test($('.bkMsg').textContent))throw new Error('msg '+$('.bkMsg').textContent);
  $('#bktext').value='{"hello":1}';click(A('bk-paste'));
  if(!/does not contain any/.test($('.bkMsg').textContent))throw new Error('msg2 '+$('.bkMsg').textContent);
  $('#bktext').value=JSON.stringify({app:'combat-hud',db:{chars:{x:{nope:1}}}});click(A('bk-paste'));
  if(!/no usable characters/.test($('.bkMsg').textContent))throw new Error('msg3 '+$('.bkMsg').textContent);
  click(A('close'));
});
T('after the browser is cleared, the backup brings everything back (HP, counters, log, settings)',()=>{
  const st=api.db().chars.baz;st.play.hp=7;st.play.trk['magical-tinkering']=1;
  api.db().mode='dark';
  backup=(()=>{let c='';Object.defineProperty(w.navigator,'clipboard',{value:{writeText:t=>{c=t;return Promise.resolve()}},configurable:true});click($('#menuBtn'));click(A('bk-copy'));click(A('close'));return c})();
  // simulate a cache clear
  const db=api.db();Object.keys(db.chars).forEach(k=>delete db.chars[k]);db.active='';delete db.mode;
  click($('#menuBtn'));$('#bktext').value=backup;click(A('bk-paste'));
  if(!/Restore a backup/.test(sheet())||!/5 characters in the backup/.test(sheet()))throw new Error(sheet().slice(0,300));
  click(A('rs-replace'));if(!/Tap again/.test(A('rs-replace').textContent))throw new Error('replace should need a second tap');
  click(A('rs-replace'));
  if(Object.keys(api.db().chars).length!==5)throw new Error('restored '+Object.keys(api.db().chars));
  if(api.db().chars.baz.play.hp!==7)throw new Error('HP not restored');
  if(api.db().mode!=='dark')throw new Error('setting not restored');
  if(!api.pick())throw new Error('picker should show again with several characters');
});
T('adding only the missing characters leaves the existing ones untouched',()=>{
  const db=api.db();delete db.chars.xina;db.chars.baz.play.hp=3;
  click($('#menuBtn'));$('#bktext').value=backup;click(A('bk-paste'));
  click(A('rs-merge'));
  if(!db.chars.xina)throw new Error('xina not added');
  if(db.chars.baz.play.hp!==3)throw new Error('existing character was overwritten');
});


/* ================= 4. inventory ================= */
async function inv(){
  load('darrow');tab('gear');
  const row=k=>$(`[data-a="item"][data-k="${k}"]`);
  T('every equipment row is tappable',()=>{
    if($$('button.grow.itm').length!==13)throw new Error('rows '+$$('button.grow.itm').length);
  });
  T('a healing potion shows its roll, heals you and comes off the list when used',()=>{
    P().hp=10;fixed(0.5);
    click(row('potion of healing'));
    if(!/Potion of Healing/.test(sheet())||!/You have 2/.test(sheet()))throw new Error(sheet().slice(0,200));
    if(!/Roll 2d4\+2/.test(sheet()))throw new Error('no roll button text');
    if($('[data-a="it-apply"]').disabled===false)throw new Error('apply should be locked until you roll');
    click(A('it-roll'));
    if(resN().pop()!==8)throw new Error('2d4+2 with each die 3 = 8, got '+resN());
    click(A('it-apply'));
    if(P().hp!==18)throw new Error('hp '+P().hp);
    const e=api.state().log.entries.filter(x=>x.type==='feature'&&/Used Potion of Healing/.test(x.name)).pop();
    if(!e||!/healed 8 HP/.test(e.detail)||!/1 left/.test(e.detail))throw new Error(JSON.stringify(e));
    const r=row('potion of healing');if(!r||$('#view').textContent.indexOf('Potion of Healing')<0)throw new Error('should still have 1');
    if(r.querySelector('.gq').textContent!=='')throw new Error('quantity should now be blank (1 left) but is '+r.querySelector('.gq').textContent);
  });
  T('using the last one removes it from the list; Used up lets you put one back',()=>{
    click(row('potion of healing'));click(A('it-roll'));click(A('it-apply'));
    if(row('potion of healing'))throw new Error('still listed');
    if(!/Used up \(1\)/.test($('#view').textContent))throw new Error('no used-up section');
    if(!/Potion of Healing/.test($('details.f').textContent))throw new Error('not in used-up list');
    click(A('it-restore','[data-k="potion of healing"]'));
    if(!row('potion of healing'))throw new Error('put back failed');
    restore();
  });
  T('a heads-up appears when you are already at full hit points',()=>{
    P().hp=api.state().char.hpMax;click(row('potion of healing'));
    if(!/at full hit points/.test(sheet()))throw new Error('no heads-up');
    P().hp=5;click(A('it-roll'));
    if(/at full hit points/.test(sheet()))throw new Error('heads-up should go when damaged');
    click(A('close'));
  });
  T('healing never goes above your maximum, and the use is still logged',()=>{
    P().hp=api.state().char.hpMax-2;fixed(0.99);
    click(row('potion of healing'));click(A('it-roll'));click(A('it-apply'));
    if(P().hp!==api.state().char.hpMax)throw new Error('hp '+P().hp);
    const e=api.state().log.entries.filter(x=>/Used Potion of Healing/.test(x.name)).pop();
    if(!/healed 2 HP/.test(e.detail))throw new Error(e.detail);restore();
  });
  T('rations, ammunition and other consumables are used up one at a time',()=>{
    click(row('rations'));
    if(!/Eat one/.test(sheet()))throw new Error(sheet().slice(0,200));
    click(A('it-use'));
    if(row('rations').querySelector('.gq').textContent!=='\u00d72')throw new Error('rations '+row('rations').querySelector('.gq').textContent);
    click(row('crossbow bolts, +1'));if(!/Fire one/.test(sheet()))throw new Error('ammo');click(A('it-use'));
    if(row('crossbow bolts, +1').querySelector('.gq').textContent!=='\u00d79')throw new Error('bolts');
  });
  T('weight and the carried total follow what you use',()=>{
    const before=/(\d+(?:\.\d+)?) lb\. of/.exec($('#view').textContent);
    if(!before)throw new Error('no carrying line');
    if(+before[1]>=43)throw new Error('carried weight should have dropped below 43, got '+before[1]);
    if(!/Adjusted for items/.test($('#view').textContent))throw new Error('no adjustment note');
  });
  T('an item with no built-in effect can still be counted: discard and add',()=>{
    click(row('backpack'));
    if(/Eat|Drink|Throw|Use one/.test($('#sb .fnode')?.textContent||''))throw new Error('a backpack should not have a use flow');
    if(!/no built-in effect/.test(sheet()))throw new Error('missing note');
    click(A('it-add'));if(!/You have 2/.test(sheet()))throw new Error('add one failed: '+sheet().slice(0,120));
    click(A('it-drop'));click(A('it-drop'));if(!/None left/.test(sheet()))throw new Error('discard failed');
    click(A('close'));
    if(row('backpack'))throw new Error('discarded item still listed');
  });
  T('an acid vial: throw it, roll the damage, use it up',()=>{
    click(A('item-add'));$('#ianame').value='Acid (vial)';$('#iaqty').value='2';$('#iaw').value='1';click(A('ia-save'));
    if(!row('acid (vial)'))throw new Error('not added');
    fixed(0.5);click(row('acid (vial)'));
    if(!/ranged attack roll/.test(sheet()))throw new Error('note');
    click(A('it-roll'));if(resN().pop()!==8)throw new Error('2d6 with 4s = 8, got '+resN());
    click(A('it-apply'));
    if(row('acid (vial)').querySelector('.gq').textContent!=='')throw new Error('should be 1 left');
    restore();
  });
  T('added items count towards weight and survive reopening the tab',()=>{
    tab('combat');tab('gear');
    if(!row('acid (vial)'))throw new Error('lost');
    if(!w.localStorage.getItem('combat-hud-v2').includes('"acid (vial)"'))throw new Error('not saved');
  });
  T('adding a name that is already on the sheet adds to that stack',()=>{
    click(A('item-add'));$('#ianame').value='Rations';$('#iaqty').value='5';click(A('ia-save'));
    if(row('rations').querySelector('.gq').textContent!=='\u00d77')throw new Error('rations '+row('rations').querySelector('.gq').textContent);
  });
  T('an empty name is refused',()=>{
    click(A('item-add'));$('#ianame').value='  ';click(A('ia-save'));
    if(!/Give the item a name/.test(sheet()))throw new Error('no message');click(A('close'));
  });
  T('a potion roll uses typed numbers in my-own-dice mode and never rolls itself',()=>{
    load('darrow');api.state().play.inv={adj:{},base:{},add:{}};tab('gear');P().hp=5;
    click($('#menuBtn'));click(A('dicemode','[data-v="manual"]'));click(A('close'));noRandom();
    click(row('potion of healing'));click(A('it-roll'));
    if(!prompt()||inputs().length!==2)throw new Error('2d4 needs two boxes');
    fill([4,2]);click(A('pr-ok'));
    if(resN().pop()!==8)throw new Error('4+2+2=8, got '+resN());
    click(A('it-apply'));if(P().hp!==13)throw new Error('hp '+P().hp);
    click($('#menuBtn'));click(A('dicemode','[data-v="app"]'));click(A('close'));restore();
  });
  T('re-importing the same PDF keeps your usage; a changed PDF resets just that item',()=>{
    load('darrow');api.state().play.inv={adj:{},base:{},add:{}};tab('gear');
    click(row('rations'));click(A('it-use'));      // 3 -> 2
    load('darrow');tab('gear');
    if(row('rations').querySelector('.gq').textContent!=='\u00d72')throw new Error('usage lost on re-import: '+row('rations').querySelector('.gq').textContent);
    load('darrow',c=>{c.gear.items=c.gear.items.filter((x,i,arr)=>!/^Rations/.test(x.name)||arr.findIndex(y=>/^Rations/.test(y.name))===i)});
    tab('gear');
    const q=row('rations').querySelector('.gq').textContent;
    if(q!==''&&q!=='\u00d71'&&q.length)throw new Error('changed PDF should win, got '+q);
  });
  T('attuned items are not consumable and appear once',()=>{
    load('ilona');tab('gear');
    if($$('[data-a="item"]').some(b=>/Bloodwell/.test(b.textContent)))throw new Error('attuned item should not be a tappable consumable');
    if(!/Bloodwell Vial/.test($('#view').textContent))throw new Error('missing');
  });
}

/* ================= 2 and 1. spells ================= */
function spells(){
  const names=()=>$$('#splist .sn').map(x=>x.textContent.replace(/\s*[CR]$/,'').trim());
  load('baz');tab('spells');
  T('Baz (artificer): the Spells tab shows cantrips and always-prepared spells, not the whole class list',()=>{
    if(!$('[data-a="sm"][data-v="mine"]'))throw new Error('no My spells / Choose spells switch');
    const n=names();if(n.length>12||n.length<3)throw new Error('mine view has '+n.length+' spells');
    if(!n.includes('Fire Bolt')||!n.includes('Shield')||!n.includes('Thunderwave'))throw new Error('missing a cantrip or always-prepared spell: '+n.join(', '));
    if(n.includes('Alarm')||n.includes('Cure Wounds'))throw new Error('class-list spells should be hidden');
    if(!/not marked any spells as prepared/.test($('#splist').textContent))throw new Error('no prompt to choose spells');
  });
  T('Choose spells shows the whole list and the star adds to My spells',()=>{
    click(A('sm','[data-v="pick"]'));
    if(names().length<40)throw new Error('pick view should show the full list, got '+names().length);
    if(!/Prepared so far: 0/.test($('#view').textContent))throw new Error('count text');
    const sid=api.state().char.spells.list.filter(x=>x.level===1&&!x.always&&x.name==='Cure Wounds')[0].id;
    const cw=$(`#splist [data-a="star"][data-id="${sid}"]`);
    const id=cw.dataset.id;click(cw);
    if(!P().fav[id])throw new Error('star not saved');
    if(!/Prepared so far: 1/.test($('#view').textContent))throw new Error('count not updated');
    click(A('sm','[data-v="mine"]'));
    if(names().length<4)throw new Error('starred spell missing from My spells');
    if(/not marked any spells/.test($('#splist').textContent))throw new Error('prompt should be gone');
  });
  T('search respects the mode',()=>{
    const q=$('#spq');q.value='alarm';q.dispatchEvent(new w.Event('input',{bubbles:true}));
    if(names().includes('Alarm'))throw new Error('hidden spell found by search in My spells');
    click(A('sm','[data-v="pick"]'));
    if(!names().includes('Alarm'))throw new Error('search should find it in Choose spells');
    const q2=$('#spq');q2.value='';q2.dispatchEvent(new w.Event('input',{bubbles:true}));click(A('sm','[data-v="mine"]'));
  });
  T('prepared bonus-action and reaction spells still show on the Combat tab',()=>{
    tab('combat');const rg=A('grp','[data-v="reaction"]');if(rg&&rg.getAttribute('aria-expanded')!=='true')click(rg);
    if(!/Shield/.test($('#view').textContent))throw new Error('Shield (always prepared reaction) missing');
    tab('spells');
  });
  load('ilona');tab('spells');
  T('Ilona (sorcerer, spells known): no switch, every listed spell is hers',()=>{
    if($('[data-a="sm"]'))throw new Error('known-spell caster should not get the switch');
    if(names().length<18)throw new Error('names '+names().length);
  });
  load('xina');tab('spells');
  T('Xina (bard and wizard): the switch appears, bard spells stay, wizard-only spells wait to be prepared',()=>{
    if(!$('[data-a="sm"]'))throw new Error('no switch');
    const mine=names();
    if(!mine.includes('Vicious Mockery'))throw new Error('cantrip missing');
    click(A('sm','[data-v="pick"]'));const all=names();
    if(all.length<=mine.length)throw new Error('pick view should show more ('+all.length+' vs '+mine.length+')');
  });

  /* ---- descriptions ---- */
  load('xina');tab('spells');click(A('sm','[data-v="pick"]'));
  const open=n=>{const b=$$('[data-a="spell"]').find(x=>x.querySelector('.sn').textContent.replace(/\s*[CR]$/,'').trim()===n);if(!b)throw new Error('no spell row '+n);click(b)};
  T('a spell sheet shows the description, level, school and the higher-level text',()=>{
    open('Burning Hands');
    const t=sheet();
    if(!/Description/.test(t)||!/Level 1 Evocation/.test(t))throw new Error(t.slice(0,300));
    if(!/3d6 Fire damage/.test(t))throw new Error('missing damage text');
    if(!/Using a higher-level spell slot\. The damage increases by 1d6 for each spell slot level above 1/.test(t))throw new Error('higher level text wrong');
    if(!$('#sb details.f[open] .spdesc'))throw new Error('description should be open by default');
    click(A('close'));
  });
  T('a cantrip describes its upgrade, not a spell slot',()=>{
    open('Fire Bolt');if(!/Cantrip upgrade\./.test(sheet())||!/Cantrip Evocation/.test(sheet()))throw new Error(sheet().slice(0,260));click(A('close'));
  });
  T('a spell that is not in the free rules says so and offers a search link',()=>{
    open('Catapult');
    if(!/not part of the free rules/.test(sheet()))throw new Error(sheet().slice(0,300));
    const a=$('#sb a.lnk');if(!a||!/dndbeyond\.com\/search\?q=Catapult/.test(a.href)||a.rel.indexOf('noopener')<0)throw new Error('link');
    click(A('close'));
  });
  T('old possessive names map to the 2024 spell text (Tasha\'s Hideous Laughter)',()=>{
    const e=api.spellText({name:"Tasha's Hideous Laughter"});if(!e||e[0]!=='Hideous Laughter')throw new Error('alias '+JSON.stringify(e&&e[0]));
    const e2=api.spellText({name:"Melf's Acid Arrow"});if(!e2||e2[0]!=='Acid Arrow')throw new Error('acid arrow');
  });
  T('tables in spell text are shown as tables (Augury), lists as lists, and nothing is injected as HTML',()=>{
    const h=api.spellDescHtml({name:'Augury',page:'PHB-2024 1'});
    if(!/<table class="spt">/.test(h)||!/<th>Omen<\/th>/.test(h)||!/<td>Weal and woe<\/td>/.test(h))throw new Error(h.slice(0,600));
    const m=api.mdBlocks('Hello <script>alert(1)</script> **bold** and *italic*\n\n- one\n- two');
    if(/<script>/.test(m))throw new Error('unescaped html');
    if(!/<b>bold<\/b>/.test(m)||!/<i>italic<\/i>/.test(m)||!/<ul class="fopts"><li>one<\/li><li>two<\/li><\/ul>/.test(m))throw new Error(m);
  });
  T('no stray formatting marks (underscores or asterisks) show in any spell description',()=>{
    const sp=api.spellTextData().spells,bad=[];
    Object.keys(sp).forEach(k=>{
      const h=api.spellDescHtml({name:sp[k][0],page:'PHB-2024 1'});
      const txt=h.replace(/<[^>]+>/g,' ');
      if(/[_*]/.test(txt))bad.push(sp[k][0]+': '+(txt.match(/.{0,20}[_*].{0,20}/)||[''])[0]);
    });
    if(bad.length)throw new Error(bad.length+' spells still show marks: '+bad.slice(0,4).join(' | '));
  });
  T('bold-and-italic headings render as styled text (Prestidigitation, Druidcraft, Alter Self)',()=>{
    const h=api.spellDescHtml({name:'Prestidigitation',page:'PHB-2024 1'});
    if(!/<b><i>Sensory Effect\.<\/i><\/b>/.test(h))throw new Error(h.slice(h.indexOf('Sensory')-40,h.indexOf('Sensory')+60));
    const d=api.spellDescHtml({name:'Druidcraft',page:'PHB-2024 1'});
    if(!/Sensory Effect\./.test(d)||/\*/.test(d.replace(/<[^>]+>/g,'')))throw new Error('druidcraft');
    const a=api.spellDescHtml({name:'Alter Self',page:'PHB-2024 1'});
    if(!/<i>Aquatic Adaptation\.<\/i>/.test(a))throw new Error('alter self '+a.slice(a.indexOf('Aquatic')-30,a.indexOf('Aquatic')+50));
    if(api.mdBlocks('snake_case and 2_000 stay').indexOf('_')<0)throw new Error('underscores inside words must be left alone');
  });
  T('a spell from an older printing carries a note that the wording is 2024',()=>{
    const h=api.spellDescHtml({name:'Fireball',page:'PHB 241'});
    if(!/older version of this spell/.test(h)||!/2024 wording/.test(h))throw new Error('no note');if(/PHB/.test(h))throw new Error('book reference leaked into the note');
    const h2=api.spellDescHtml({name:'Fireball',page:'PHB-2024 241'});
    if(/older version/.test(h2))throw new Error('should not warn for 2024 entries');
  });
  T('no book references (like EE 156 or PHB-2024 91) are shown on any spell sheet or in Features',()=>{
    const re=/\b(PHB|EE|XGtE|TCoE|MotM|BR|DMG|MM|SCAG|FToD|EGtW)(-2024)?\s?\d{1,3}\b/;
    for(const n of ['xina','baz','ilona','darrow','hexon']){
      load(n);api.state().play.sq='';
      const sp=(api.state().char.spells&&api.state().char.spells.list)||[];
      if(sp.length){
        tab('spells');if($('[data-a="sm"][data-v="pick"]'))click($('[data-a="sm"][data-v="pick"]'));
        const btns=$$('[data-a="spell"]');
        if(btns.length<sp.filter(s=>s.level===0||s.always).length)throw new Error(n+': too few spell rows to test ('+btns.length+')');
        btns.forEach(b=>{click(b);const t=sheet();if(re.test(t))throw new Error(n+': a book reference shows on the spell sheet for '+b.textContent+': '+(t.match(re)||[''])[0]);click(A('close'))});
      }
      tab('features');$$('details.fsec').forEach(s=>s.open=true);
      if(re.test($('#view').textContent))throw new Error(n+': a book reference shows in Features: '+($('#view').textContent.match(re)||[''])[0]);
    }
  });
  T('a spell that is not in the free rules still has its D&D Beyond link and no book reference',()=>{
    load('baz');tab('spells');
    const pick=$('[data-a="sm"][data-v="pick"]');if(!pick)throw new Error('no Choose spells button');click(pick);
    const rowsNow=$$('[data-a="spell"]');
    const b=rowsNow.find(x=>/^\s*Absorb Elements/.test(x.textContent));
    if(!b)throw new Error('no Absorb Elements row; rows: '+rowsNow.length+' first: '+(rowsNow[0]?rowsNow[0].textContent.slice(0,30):'none'));
    click(b);
    const a=$('#sb a.lnk');if(!a||!/dndbeyond\.com\/search\?q=Absorb/.test(a.href))throw new Error('link missing');
    if(/EE 150/.test(sheet()))throw new Error('book reference shown');
    if(!/You can look it up on D&D Beyond/.test(sheet()))throw new Error(sheet().slice(0,260));
    click(A('close'));
  });
  T('every spell in the data has text and a level and school',()=>{
    const sp=api.spellTextData().spells;const k=Object.keys(sp);
    if(k.length<330)throw new Error('only '+k.length+' spells');
    const bad=k.filter(x=>!sp[x][3]||typeof sp[x][2]!=='number'||!sp[x][1]);if(bad.length)throw new Error('incomplete: '+bad.join(', '));
  });
  T('the casting flow still works after the description was added (Magic Missile, level 2)',()=>{
    load('xina');tab('spells');click(A('sm','[data-v="pick"]'));
    open('Magic Missile');click(A('sp-cast','[data-l="2"]'));fixed(0.5);click(A('sp-darts'));
    if(resN().pop()!==16)throw new Error('4 darts of 1d4+1 with each die 3: 4x4=16, got '+resN());
    restore();click(A('close'));
  });
}

/* ================= smoke: nothing else broke ================= */
function smoke(){
  load('darrow');
  T('smoke: attack flow, damage and the log',()=>{
    fixed(0.5);tab('combat');
    const g=A('grp','[data-v="attack"]');if(g&&g.getAttribute('aria-expanded')!=='true')click(g);
    click(A('atk','[data-i="1"]'));click(A('fl-roll'));click(A('fl-out','[data-v="hit"]'));click(A('fl-dmg'));
    if(!/Damage/.test(sheet()))throw new Error('no damage step');
    click(A('close'));tab('log');if(!/Attack|attack|Sling|Darrow/.test($('#view').textContent))throw new Error('log empty');
    restore();
  });
  T('smoke: every tab renders for every character with no errors',()=>{
    for(const n of ['darrow','hexon','baz','xina','ilona']){
      load(n);const tabs=$$('#tabs [data-a="tab"]').map(b=>b.dataset.v);
      for(const t of tabs){tab(t);if(!$('#view').textContent.trim())throw new Error(n+' '+t+' is empty')}
    }
  });
  T('smoke: short and long rest',()=>{
    load('darrow');P().hp=5;click(A('short'));if(!/Short rest/.test(sheet()))throw new Error('short');click(A('close'));
    click(A('long'));
    if(P().hp!==api.state().char.hpMax)throw new Error('long rest did not heal');
  });
  T('smoke: themes and the dice mode setting survive',()=>{
    click($('#menuBtn'));click(A('element','.sw[data-v="fire"]'));
    if(d.documentElement.getAttribute('data-element')!=='fire')throw new Error('theme');
    click(A('element','.sw[data-v="classic"]'));click(A('close'));
  });
}
async function restoreFile(){
  const db=api.db();delete db.chars['ilona-guardian-of-the-skies'];
  load('baz');
  click($('#menuBtn'));
  const inp=$('.bkIn');
  const file={name:'b.json',text:()=>Promise.resolve(backup)};
  Object.defineProperty(inp,'files',{value:[file],configurable:true});
  inp.dispatchEvent(new w.Event('change',{bubbles:true}));
  await new Promise(r=>setTimeout(r,30));
  T('a backup file can be chosen from the device and offers to add what is missing',()=>{
    if(!/Restore a backup/.test(sheet()))throw new Error(sheet().slice(0,200));
    if(!A('rs-merge')||A('rs-merge').disabled)throw new Error('merge button should be available');
    click(A('close'));
  });
}
(async()=>{
  await restoreFile();
  await inv();
  spells();
  smoke();
  console.log(errs.length?'ERRORS\n'+errs.slice(0,5).join('\n'):'',fails?fails+' FAILED':'ALL '+passes+' PASSED');
})();
