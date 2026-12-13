import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {webcrypto} from 'node:crypto';
import {JSDOM,VirtualConsole} from './qa-dom.mjs';

const appURL=new URL('../src/app.js',import.meta.url);
const rootURL=new URL('../',import.meta.url);
const workspaceKey='word-garden.workspace.v2';
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const readText=rel=>readFile(fileURLToPath(new URL(rel,rootURL)),'utf8');

async function localFetch(value){
 const requested=value instanceof URL?value:new URL(String(value),appURL);
 assert.equal(requested.protocol,'file:','regression tests must not fetch external resources');
 const bytes=await readFile(fileURLToPath(requested));
 const text=bytes.toString('utf8');
 return {ok:true,status:200,headers:{get:name=>name==='content-type'&&requested.pathname.endsWith('.mp3')?'audio/mpeg':null},blob:async()=>new Blob([bytes],{type:'audio/mpeg'}),json:async()=>JSON.parse(text),text:async()=>text};
}

async function appImports(source){
 const bindings={},nativeFetch=globalThis.fetch;
 globalThis.fetch=localFetch;
 try{
  for(const match of source.matchAll(/^import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?\r?$/gm)){
   const module=await import(new URL(match[2],appURL));
   for(const spec of match[1].split(',')){
    const [name,alias]=spec.trim().split(/\s+as\s+/);
    bindings[alias||name]=module[name];
   }
  }
 }finally{globalThis.fetch=nativeFetch;}
 return bindings;
}

async function bootApp({hash='#tasks',at=new Date(2026,11,11,20,0).getTime()}={}){
 const html=await readText('index.html');
 const original=await readText('src/app.js');
 const bindings=await appImports(original);
 const source=original.replace(/^import\s*\{[^}]+\}\s*from\s*['"][^'"]+['"];?\r?\n/gm,'').replaceAll('import.meta.url',JSON.stringify(appURL.href));
 const errors=[],vc=new VirtualConsole();
 vc.on('jsdomError',error=>errors.push(error.message));
 const dom=new JSDOM(html,{url:'https://zoom2364.github.io/cijian/'+hash,runScripts:'outside-only',virtualConsole:vc,pretendToBeVisual:true});
 const w=dom.window;
 let fakeNow=at,fakeMono=0,scrollCalls=0,flushCount=0,statusListener=null;
 const backing=new Map();
 const cloudStorage={
  getItem:k=>backing.get(k)??null,
  setItem:(k,v)=>{backing.set(k,String(v));statusListener?.({state:'pending',message:'待保存'});},
  removeItem:k=>{backing.delete(k);},
  key:i=>[...backing.keys()][i]??null,
  get length(){return backing.size;},
  snapshot:()=>Object.fromEntries(backing.entries()),
  isStale:()=>false,
  isPointerKey:()=>false,
  onStatus:fn=>{statusListener=fn;fn({state:'saved',message:'账号云端已就绪'});return ()=>{};},
  flushCloud:async()=>{flushCount++;statusListener?.({state:'saved',message:'已保存到账号云端'});return {ok:true};}
 };
 Object.assign(w,bindings,{fetch:localFetch,structuredClone});
 Object.defineProperty(w,'__WORD_GARDEN_NOW__',{get:()=>fakeNow});
 Object.defineProperty(w.performance,'now',{value:()=>fakeMono});
 Object.defineProperty(w.crypto,'subtle',{value:webcrypto.subtle});
 w.crypto.randomUUID=()=>webcrypto.randomUUID();
 w.scrollTo=()=>{scrollCalls++;};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.Worker=class{terminate(){}postMessage(){}};
 w.Audio=class{constructor(s){this.src=s;}async play(){}pause(){}};
 w.__CIJIAN_CLOUD_STORAGE__=cloudStorage;
 w.__CIJIAN_ACCOUNT__={username:'zyfz000111'};
 await w.eval('(async()=>{'+source+'\n})()');
 await settle();
 return {
  w,dom,errors,bindings,backing,cloudStorage,
  get scrollCalls(){return scrollCalls;},
  get flushCount(){return flushCount;},
  advanceTime(ms,{active=true}={}){if(active){w.document.dispatchEvent(new w.Event('pointerdown',{bubbles:true}));fakeMono+=ms;}fakeNow+=ms;},
  state:()=>JSON.parse(backing.get(workspaceKey)),
  close(){w.dispatchEvent(new w.Event('pagehide'));dom.window.close();}
 };
}

test('unfinished 3-step remediation opens in-app #confirm-dialog with continue and abort actions',async()=>{
 const t=await bootApp();
 try{
  const target=t.bindings.BASE.find(w=>w.english&&w.chinese);
  t.w.document.querySelector('[data-view="spelling"]').click();
  t.w.document.querySelector(`[data-practice="${target.id}"]`).click();
  t.w.document.querySelector('#spell-input').value='wronganswer';
  t.w.document.querySelector('#spell-form').dispatchEvent(new t.w.Event('submit',{bubbles:true,cancelable:true}));
  assert.ok(t.state().session.remediation&&!t.state().session.remediation.done);
  t.w.document.querySelector('[data-view="meaning"]').click();
  t.w.document.querySelector('[data-action="module-start"]').click();
  const dialog=t.w.document.querySelector('#confirm-dialog');
  assert.equal(dialog.open,true);
  dialog.querySelector('#confirm-continue-remediation').click();
  assert.equal(dialog.open,false);
  assert.equal(t.w.location.hash,'#session');
  t.w.document.querySelector('[data-view="meaning"]').click();
  t.w.document.querySelector('[data-action="module-start"]').click();
  assert.equal(dialog.open,true);
  dialog.querySelector('#confirm-abort-remediation').click();
  assert.equal(dialog.open,false);
  assert.equal(t.state().session.remediation,undefined);
  assert.equal(t.state().session.items[0].skill,'meaning');
  assert.deepEqual(t.errors,[]);
 }finally{t.close();}
});

test('session timer tracks activeMs via practiceTimer and ignores wall-clock jumps while idle or blurred',async()=>{
 const t=await bootApp();
 try{
  const target=t.bindings.BASE[0];
  t.w.document.querySelector('[data-view="spelling"]').click();
  t.w.document.querySelector(`[data-practice="${target.id}"]`).click();
  assert.equal(t.w.document.querySelector('.session-top .timer').textContent,'0分钟');
  t.w.dispatchEvent(new t.w.Event('blur'));
  t.advanceTime(1371*60_000,{active:false});
  t.w.document.querySelector('[data-view="track"]').click();
  t.w.document.querySelector('[data-view="spelling"]').click();
  t.w.document.querySelector(`[data-practice="${target.id}"]`).click();
  assert.equal(t.w.document.querySelector('.session-top .timer').textContent,'0分钟');
  t.w.dispatchEvent(new t.w.Event('focus'));
  for(let i=0;i<25;i++)t.advanceTime(5000,{active:true});
  t.w.dispatchEvent(new t.w.Event('blur'));
  assert.equal(t.w.document.querySelector('.session-top .timer').textContent,'2分钟');
  assert.deepEqual(t.errors,[]);
 }finally{t.close();}
});

test('dictation and spelling hints mask target word and inflections before submission and reveal after',async()=>{
 const t=await bootApp();
 try{
  const target=t.bindings.BASE.find(w=>/^[A-Za-z]{3,}$/.test(w.english)&&w.memory?.example&&new RegExp(`\\b${w.english}`,'i').test(w.memory.example));
  assert.ok(target);
  t.w.document.querySelector('[data-view="spelling"]').click();
  t.w.document.querySelector(`[data-practice="${target.id}"]`).click();
  t.w.document.querySelector('[data-action="hint"]').click();
  const maskedText=t.w.document.querySelector('.hint-box').textContent;
  assert.ok(maskedText.includes('______'));
  assert.ok(!new RegExp(`\\b${target.english}(?:s|es|ed|d|ing|er|est)?\\b`,'i').test(maskedText));
  t.w.document.querySelector('#spell-input').value=target.english;
  t.w.document.querySelector('#spell-form').dispatchEvent(new t.w.Event('submit',{bubbles:true,cancelable:true}));
  assert.ok(t.w.document.querySelector('.hint-box').textContent.toLowerCase().includes(target.english.toLowerCase()));
  assert.deepEqual(t.errors,[]);
 }finally{t.close();}
});

test('adaptive practiceSummary excluded avoids overlap with completed and tracking cards use scheduled wording',async()=>{
 const {practiceSummary}=await import('../src/adaptive.js');
 const bank={concepts:[{id:'c1',label:'C1'}],questions:[{id:'q1',module:'context',conceptId:'c1',wordId:'w1',prompt:'p1',options:['a','b'],answer:'a',explanationZh:'e'},{id:'q2',module:'context',conceptId:'c1',wordId:'w1',prompt:'p2',options:['a','b'],answer:'a',explanationZh:'e'}],excludedWordIds:['w1']};
 const root={version:1,modules:{context:{seen:['q1'],history:[],needs:{},verified:[],round:1,session:null}}};
 const summary=practiceSummary(root,bank,'context');
 assert.equal(summary.completed,1);
 assert.equal(summary.excluded,1);
 const t=await bootApp();
 try{
  t.w.document.querySelector('[data-view="track"]').click();
  assert.match(t.w.document.querySelector('#page').textContent,/已排期：短间隔 \d+项 · 跨天 \d+项/);
  assert.deepEqual(t.errors,[]);
 }finally{t.close();}
});

test('topbar #cloud-save-state button calls flushCloud and formats HH:MM timestamp',async()=>{
 const t=await bootApp();
 try{
  const button=t.w.document.querySelector('#cloud-save-state');
  assert.equal(button.tagName,'BUTTON');
  assert.match(button.textContent,/^云端已保存 \d{2}:\d{2}$/);
  t.cloudStorage.setItem('word-garden.custom.v1',JSON.stringify({version:1,words:[]}));
  assert.equal(button.textContent,'云端待保存 · 点击保存');
  button.click();
  await settle();
  assert.equal(t.flushCount,1);
  assert.match(button.textContent,/^云端已保存 \d{2}:\d{2}$/);
  assert.deepEqual(t.errors,[]);
 }finally{t.close();}
});

test('stale browser-only or device-fallback copy is absent and desktop layout rules are intact',async()=>{
 for(const rel of ['src/adaptive-ui.js','src/phrases-ui.js','src/custom-sentences.js','src/daily-insights-ui.js','src/backup-ui.js']){
  const text=await readText(rel);
  assert.ok(!/只保存在此浏览器|仅保存在本浏览器|仅保存在此浏览器|只使用此浏览器|手动选择设备后备|本浏览器的/.test(text),`unexpected stale copy in ${rel}`);
 }
 const appText=await readText('src/app.js');
 assert.ok(!/仅存此浏览器|清空本机学习进度|请检查浏览器存储/.test(appText));
 const css=await readText('styles.css');
 assert.ok(css.includes('grid-template-columns:248px minmax(0,1fr)'));
 assert.ok(css.includes('white-space:nowrap'));
 assert.ok(css.includes('overflow-wrap:break-word;word-break:normal'));
 assert.ok(css.includes('min-width:140px'));
 assert.ok(css.includes('.auth-brand strong,.auth-brand div span{display:block}'));
 const t=await bootApp();
 try{
  const navText=t.w.document.querySelector('#navigation').textContent;
  assert.ok(!navText.includes('⌁')&&!navText.includes('✎'));
  assert.ok(navText.includes('听听写训练')&&navText.includes('默默写训练'));
 }finally{t.close();}
});

test('custom-sentences hides duplicate close button, answer-focus skips scrollIntoView, and go scrolls to top',async()=>{
 const t=await bootApp();
 try{
  const before=t.scrollCalls;
  t.w.document.querySelector('[data-view="custom-sentences"]').click();
  assert.ok(t.scrollCalls>before);
  assert.equal(t.w.document.querySelector('#custom-sentence-close'),null);
  assert.deepEqual(t.errors,[]);
 }finally{t.close();}
 const {createAnswerFocus}=await import('../src/answer-focus.js');
 const dom=new JSDOM('<div id="page"><input id="spell-input"></div>',{pretendToBeVisual:true});
 let scrolled=0;
 const input=dom.window.document.querySelector('#spell-input');
 input.getBoundingClientRect=()=>({height:40,top:-100,bottom:-60});
 input.scrollIntoView=()=>{scrolled++;};
 const focus=createAnswerFocus({window:dom.window,document:dom.window.document});
 focus.begin('a');focus.finish('a');
 assert.equal(scrolled,0);
 focus.destroy();dom.window.close();
});

test('auth-gate uses novalidate and displays Chinese validation errors',async()=>{
 const html=await readText('index.html');
 const src=(await readText('src/auth-gate.js')).replace(/^import .*\n/gm,'');
 const dom=new JSDOM(html,{url:'https://zoom2364.github.io/cijian/',runScripts:'outside-only'});
 try{
  dom.window.supabaseClientFor=()=>({auth:{getSession:async()=>({data:{session:null},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}});
  await dom.window.eval('(async()=>{'+src+'\n})()');
  await settle();
  const form=dom.window.document.querySelector('#account-login'),status=dom.window.document.querySelector('#login-status');
  assert.equal(form.hasAttribute('novalidate'),true);
  form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(status.textContent,'请输入账号。');
  dom.window.document.querySelector('#login-username').value='ab';
  form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(status.textContent,'账号长度需为 4 至 32 个字符。');
  dom.window.document.querySelector('#login-username').value='bad-user!';
  form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(status.textContent,'账号仅支持英文字母、数字和下划线。');
  dom.window.document.querySelector('#login-username').value='zyfz000111';
  form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(status.textContent,'请输入密码。');
  dom.window.document.querySelector('#login-password').value='123';
  form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(status.textContent,'密码长度至少为 6 个字符。');
 }finally{dom.window.close();}
});

test('account settings password form validates input in Chinese and calls client.auth.updateUser',async()=>{
 const {CLOUD_SYNC_SECTION,bindCloudSyncUI}=await import('../src/cloud-sync.js');
 const dom=new JSDOM(`<dialog open>${CLOUD_SYNC_SECTION}</dialog>`,{url:'https://zoom2364.github.io/cijian/'});
 try{
  const updated=[];
  const dialog=dom.window.document.querySelector('dialog');
  dom.window.supabase={createClient:()=>({auth:{updateUser:async payload=>{updated.push(payload);return {data:{user:{id:'u1'}},error:null};},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};
  dom.window.__CIJIAN_ACCOUNT__={username:'zyfz000111'};
  bindCloudSyncUI({dialog,storage:{flushCloud:async()=>({ok:true}),onStatus:fn=>{fn({state:'saved',message:'账号云端已就绪'});return ()=>{};}}});
  const form=dialog.querySelector('#cloud-password-form'),status=dialog.querySelector('#cloud-password-status');
  form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(status.textContent,'请输入新密码。');
  dialog.querySelector('#cloud-new-password').value='12345';
  form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(status.textContent,'新密码长度至少为 6 个字符。');
  dialog.querySelector('#cloud-new-password').value='newpass123';
  dialog.querySelector('#cloud-confirm-password').value='mismatch123';
  form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(status.textContent,'两次输入的新密码不一致，请重新核对。');
  dialog.querySelector('#cloud-confirm-password').value='newpass123';
  form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  await settle();
  assert.deepEqual(updated,[{password:'newpass123'}]);
  assert.equal(status.textContent,'密码已更新，下次登录请使用新密码。');
  assert.equal(dialog.querySelector('#cloud-new-password').value,'');
  assert.equal(dialog.querySelector('#cloud-confirm-password').value,'');
 }finally{dom.window.close();}
});
