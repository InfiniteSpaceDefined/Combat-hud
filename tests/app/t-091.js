// 0.9.1: Extra Attack wording ("twice", "three times", digits)
const {JSDOM}=require('jsdom');const fs=require('fs');const path=require('path');const PAGEF=process.env.PAGE||path.join(__dirname,'../../index.html');let api,fails=0;
const dom=new JSDOM(fs.readFileSync(PAGEF,'utf8'),{runScripts:'dangerously',url:'https://example.com/',pretendToBeVisual:true,beforeParse(w){w.__SHEET_TEST=a=>{api=a}}});
const d=dom.window.document,click=e=>e.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));
const load=c=>{api.applyImport(c);click(d.querySelector('[data-a=close]'));const p=d.querySelector('[data-a=pick][data-id="'+api.db().active+'"]');if(p)click(p)};
const C=n=>JSON.parse(fs.readFileSync(path.join(__dirname,'../fixtures',n+'-char.json'),'utf8'));
function T(n,f){try{f();console.log('ok  ',n)}catch(e){fails++;console.log('FAIL',n,'->',e.message)}}
const withText=(txt,name)=>{const c=C('darrow');c.name=name;const f=c.features.find(x=>x.name==='Extra Attack');f.paras=[txt];f.text=txt;return c};
T('Kenneth ("attack twice") gets 2 attacks and the group says so',()=>{load(C('kenneth-emberford'));click(d.querySelector('[data-a=tab][data-v=combat]'));
  if(api.model().perAction!==2)throw new Error(api.model().perAction);if(!/2 attacks/.test(d.querySelector('[data-a=grp][data-v=attack]').textContent))throw new Error('label')});
T('"attack 2 times" (Darrow) still 2',()=>{load(C('darrow'));if(api.model().perAction!==2)throw new Error(api.model().perAction)});
T('"three times" gives 3, "two times" gives 2, "four times" gives 4',()=>{
  load(withText('You can attack three times instead of once whenever you take the Attack action on your turn.','T3'));if(api.model().perAction!==3)throw new Error('3: '+api.model().perAction);
  load(withText('You can attack two times instead of once.','T2'));if(api.model().perAction!==2)throw new Error('2');
  load(withText('You can attack four times instead of once.','T4'));if(api.model().perAction!==4)throw new Error('4')});
T('no Extra Attack (Xina) stays at 1',()=>{load(C('xina'));if(api.model().perAction!==1)throw new Error(api.model().perAction)});
console.log(fails?fails+' FAILED':'ALL PASSED');
