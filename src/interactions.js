/** Replay only a deliberate Control-alone press/release; never claim browser editing chords. */
export function createControlReplay({isEnabled,getContext,onReplay}){
 let armed=false,blocked=false,context=null,composing=false;const keys=new Set();
 const reset=()=>{armed=false;blocked=false;context=null;keys.clear();};
 function keydown(event){
  if(event.key==='Control'){
   if(event.repeat){if(armed)blocked=true;return;}
   armed=true;context=getContext();blocked=composing||event.isComposing||event.altKey||event.shiftKey||event.metaKey||event.defaultPrevented||keys.size>0||!isEnabled();return;
  }
  keys.add(event.code||event.key);if(armed||event.ctrlKey)blocked=true;
 }
 function keyup(event){
  if(event.key!=='Control'){keys.delete(event.code||event.key);return;}
  const replay=armed&&!blocked&&!composing&&!event.isComposing&&!event.repeat&&!event.altKey&&!event.shiftKey&&!event.metaKey&&!event.defaultPrevented&&isEnabled()&&context===getContext();
  reset();if(replay)onReplay();
 }
 return {keydown,keyup,reset,pointerdown(){if(armed)blocked=true;},compositionstart(){composing=true;reset();},compositionend(){composing=false;reset();}};
}
/** Lightweight fade-in: route state and inputs change immediately, with no DOM cloning. */
export function createPageTransitions({document,matchMedia}={}){
 let animations=[];
 const reduced=()=>!!matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 function clear(){for(const animation of animations)try{animation.cancel();}catch{}animations=[];}
 function capture(){clear();}
 function enter(page){if(reduced()||!page||typeof page.animate!=='function'){clear();return;}clear();animations.push(page.animate([{opacity:.35,transform:'translateY(10px)'},{opacity:1,transform:'translateY(0)'}],{duration:190,easing:'cubic-bezier(0.22, 1, 0.36, 1)'}));}
 return {capture,enter,clear};
}
