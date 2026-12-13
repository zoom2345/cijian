import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {webcrypto} from 'node:crypto';
import {JSDOM,VirtualConsole} from './qa-dom.mjs';
import {createLearningLedger,buildDailyReport} from '../src/daily-insights.js';
import {renderDailyInsights} from '../src/daily-insights-ui.js';
import {createPageTransitions} from '../src/interactions.js';
import {createAccountLearningStorage} from '../src/cloud-storage.js';
import {APP_VERSION,BACKUP_FORMAT,BACKUP_VERSION} from '../src/learning-backup.js';

const rootURL=new URL('../',import.meta.url);
const appURL=new URL('../src/app.js',import.meta.url);
const readText=rel=>readFile(fileURLToPath(new URL(rel,rootURL)),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('buildDailyReport computes 7 consecutive calendar days of trend metrics without fabricating missing days',()=>{
 const storageMap=new Map();
 const storage={get length(){return storageMap.size;},key:i=>[...storageMap.keys()][i]??null,getItem:k=>storageMap.get(k)??null,setItem:(k,v)=>storageMap.set(k,String(v))};
 const day7=new Date(2026,11,12,12,0).getTime();
 const day5=new Date(2026,11,10,12,0).getTime();
 const ledger=createLearningLedger({storage,now:()=>day5});
 ledger.record({id:'e1',at:day5,mode:'spelling',itemId:'w1',label:'apple',kind:'answer',first:true,assisted:false,correct:true});
 ledger.record({id:'e2',at:day5+1000,mode:'spelling',itemId:'w2',label:'book',kind:'answer',first:true,assisted:false,correct:false});
 ledger.record({id:'e3',at:day7,mode:'meaning',itemId:'w3',label:'cat',kind:'answer',first:true,assisted:false,correct:true});
 const timeDays={'2026-12-10':180000,'2026-12-12':125000};
 const report=buildDailyReport(ledger.snapshot(),{at:day7,timeMs:125000,timeAvailable:true,timeDays,dueCount:3});
 assert.equal(report.trend7d.length,7);
 assert.equal(report.trend7d[0].day,'2026-12-06');
 assert.equal(report.trend7d[0].timeMs,null);
 assert.equal(report.trend7d[0].total,0);
 assert.equal(report.trend7d[4].day,'2026-12-10');
 assert.equal(report.trend7d[4].timeMs,180000);
 assert.equal(report.trend7d[4].total,2);
 assert.equal(report.trend7d[4].accuracy,50);
 assert.equal(report.trend7d[6].day,'2026-12-12');
 assert.equal(report.trend7d[6].isToday,true);
 assert.equal(report.trend7d[6].timeMs,125000);
 assert.equal(report.trend7d[6].accuracy,100);
});

test('renderDailyInsights displays 7-day trend cards and hides per-question metrics when unavailable',()=>{
 const dom=new JSDOM('<main></main>');
 try{
  const el=dom.window.document.querySelector('main');
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const trend7d=[
   {day:'2026-12-06',shortLabel:'12/6',isToday:false,timeMs:null,total:0,independentAttempts:0,independentCorrect:0,accuracy:null},
   {day:'2026-12-07',shortLabel:'12/7',isToday:false,timeMs:60000,total:2,independentAttempts:2,independentCorrect:1,accuracy:50},
   {day:'2026-12-08',shortLabel:'12/8',isToday:false,timeMs:0,total:0,independentAttempts:0,independentCorrect:0,accuracy:null},
   {day:'2026-12-09',shortLabel:'12/9',isToday:false,timeMs:120000,total:4,independentAttempts:4,independentCorrect:4,accuracy:100},
   {day:'2026-12-10',shortLabel:'12/10',isToday:false,timeMs:90000,total:1,independentAttempts:1,independentCorrect:0,accuracy:0},
   {day:'2026-12-11',shortLabel:'12/11',isToday:false,timeMs:null,total:0,independentAttempts:0,independentCorrect:0,accuracy:null},
   {day:'2026-12-12',shortLabel:'12/12',isToday:true,timeMs:240000,total:5,independentAttempts:5,independentCorrect:4,accuracy:80}
  ];
  renderDailyInsights({element:el,esc,report:{available:true,day:'2026-12-12',timeMs:240000,dueCount:0,total:5,independentAttempts:5,independentCorrect:4,accuracy:80,wrong:1,assisted:0,self:0,corrections:0,correctionCorrect:0,correctionCompleted:0,modes:[],priorities:[],partial:false,startedAt:new Date(2026,11,1,8).getTime(),trend7d}});
  assert.ok(el.querySelector('#daily-insights-trend'));
  assert.equal(el.querySelectorAll('[data-daily-trend-day]').length,7);
  assert.match(el.querySelector('[data-daily-trend-day="2026-12-12"]').textContent,/4分.*80%.*5 题.*12\/12 今天/);
  renderDailyInsights({element:el,esc,report:{available:false,day:'2026-12-12',timeMs:240000,dueCount:null,total:5,independentAttempts:5,independentCorrect:4,accuracy:80,wrong:1,assisted:0,self:0,corrections:0,correctionCorrect:0,correctionCompleted:0,modes:[],priorities:[],partial:true,startedAt:null,trend7d}});
  assert.doesNotMatch(el.querySelector('[data-daily-trend-day="2026-12-12"]').textContent,/80%/);
  assert.match(el.querySelector('[data-daily-trend-day="2026-12-12"]').textContent,/无法读取/);
  assert.match(el.querySelector('[data-daily-trend-day="2026-12-12"]').textContent,/4分/);
 }finally{dom.window.close();}
});

test('createPageTransitions avoids expensive cloneNode DOM duplication',()=>{
 let clones=0,animations=0,capturedKeyframes=null,capturedOptions=null;
 const page={cloneNode(){clones++;return page;},animate(keyframes,options){animations++;capturedKeyframes=keyframes;capturedOptions=options;return {cancel(){}};}};
 const transitions=createPageTransitions({document:{},matchMedia:()=>({matches:false})});
 transitions.capture(page);
 transitions.enter(page);
 assert.equal(clones,0);
 assert.equal(animations,1);
 assert.equal(capturedKeyframes[0].opacity,0.35);
 assert.equal(capturedKeyframes[0].transform,'translateY(10px)');
 assert.equal(capturedKeyframes[1].opacity,1);
 assert.equal(capturedKeyframes[1].transform,'translateY(0)');
 assert.equal(capturedOptions.duration,190);
});

test('cloud storage ignores timer lease churn, suppresses sub-30s timer flicker, and still batches 5-min auto-save & manual flush',async()=>{
 const TIMER='vocabulary.effective-practice.v1';
 let row={payload:{format:BACKUP_FORMAT,formatVersion:BACKUP_VERSION,exportedAt:'2026-12-12T00:00:00.000Z',appVersion:APP_VERSION,data:{storage:{[TIMER]:{version:1,days:{'2026-12-12':60000},lease:null}}}},updated_at:'t0'};
 let writes=0;
 const repo={
  read:async()=>JSON.parse(JSON.stringify(row)),
  write:async payload=>{writes++;row={payload:JSON.parse(JSON.stringify(payload)),updated_at:`t${writes}`};return {updated_at:row.updated_at};}
 };
 const storage=await createAccountLearningStorage({},'user-1',{repository:repo,saveDelay:30});
 const states=[];
 storage.onStatus(s=>states.push(s));
 // Lease-only write (same days, changed lease.until) must not arm save or mark pending
 storage.setItem(TIMER,JSON.stringify({version:1,days:{'2026-12-12':60000},lease:{owner:'tab1',token:'a',until:999999}}));
 assert.equal(storage.hasPendingCloud(),false);
 assert.equal(states.at(-1).state,'saved');
 // Sub-30s days tick keeps UI saved (no 1-second flicker) while arming 5-minute auto-save
 storage.setItem(TIMER,JSON.stringify({version:1,days:{'2026-12-12':65000},lease:{owner:'tab1',token:'b',until:1005000}}));
 assert.equal(storage.hasPendingCloud(),true);
 assert.equal(states.at(-1).state,'saved');
 await wait(50);
 assert.equal(writes,1);
 assert.equal(row.payload.data.storage[TIMER].days['2026-12-12'],65000);
 // Real learning record change immediately emits pending and clears on manual flushCloud
 storage.setItem('word-garden.custom.v1',JSON.stringify({version:1,words:[{id:'custom-1',english:'test',chinese:'测试'}]}));
 assert.equal(states.at(-1).state,'pending');
 await storage.flushCloud();
 assert.equal(writes,2);
 assert.equal(states.at(-1).state,'saved');
});

test('custom word caches stay synchronized on add and delete, and _headers defines immutable asset caching',async()=>{
 const headers=await readText('_headers');
 assert.match(headers,/\/audio\/\*[\s\S]*immutable/);
 assert.match(headers,/\/dictionary\/\*[\s\S]*immutable/);
 assert.match(headers,/\/vendor\/\*[\s\S]*immutable/);
 const html=await readText('index.html');
 const original=await readText('src/app.js');
 const bindings={},nativeFetch=globalThis.fetch;
 const localFetch=async value=>{
  const req=value instanceof URL?value:new URL(String(value),appURL);
  const bytes=await readFile(fileURLToPath(req));
  const text=bytes.toString('utf8');
  return {ok:true,status:200,headers:{get:()=>null},blob:async()=>new Blob([bytes]),json:async()=>JSON.parse(text),text:async()=>text};
 };
 globalThis.fetch=localFetch;
 try{
  for(const match of original.matchAll(/^import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?\r?$/gm)){
   const mod=await import(new URL(match[2],appURL));
   for(const spec of match[1].split(',')){const [name,alias]=spec.trim().split(/\s+as\s+/);bindings[alias||name]=mod[name];}
  }
 }finally{globalThis.fetch=nativeFetch;}
 const dom=new JSDOM(html,{url:'https://zoom2364.github.io/cijian/#custom',runScripts:'outside-only',virtualConsole:new VirtualConsole(),pretendToBeVisual:true});
 const w=dom.window;
 const backing=new Map();
 Object.assign(w,bindings,{fetch:localFetch,structuredClone,__WORD_GARDEN_NOW__:Date.now()});
 Object.defineProperty(w.crypto,'subtle',{value:webcrypto.subtle});
 w.crypto.randomUUID=()=>webcrypto.randomUUID();w.scrollTo=()=>{};w.confirm=()=>true;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 w.Worker=class{terminate(){}postMessage(){}};
 w.Audio=class{constructor(s){this.src=s;}async play(){}pause(){}};
 w.__CIJIAN_CLOUD_STORAGE__={getItem:k=>backing.get(k)??null,setItem:(k,v)=>backing.set(k,String(v)),removeItem:k=>backing.delete(k),key:i=>[...backing.keys()][i]??null,get length(){return backing.size;},snapshot:()=>Object.fromEntries(backing.entries()),isStale:()=>false,isPointerKey:()=>false};
 try{
  const src=original.replace(/^import\s*\{[^}]+\}\s*from\s*['"][^'"]+['"];?\r?\n/gm,'').replaceAll('import.meta.url',JSON.stringify(appURL.href));
  await w.eval('(async()=>{'+src+'\n})()');
  await settle();
  w.document.querySelector('[data-action="add-word"]').click();
  const form=w.document.querySelector('#custom-form');
  form.elements.english.value='serendipity';
  form.elements.chinese.value='意外发现';
  form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await settle();
  assert.match(w.document.querySelector('#page').textContent,/serendipity/);
  w.document.querySelector('[data-delete]').click();
  assert.doesNotMatch(w.document.querySelector('#page').textContent,/serendipity/);
 }finally{w.dispatchEvent(new w.Event('pagehide'));dom.window.close();}
});
