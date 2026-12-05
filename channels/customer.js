import {channel,defaults,readChannels,slugFor} from './model.js';
const slug=slugFor(location.pathname);

function show(data,focus=false){
 document.querySelector('#harmony-channel-message')?.remove();
 if(!data)return;
 const value=channel(data);
 if(!value.visible||!value.highlight)return;
 const section=document.createElement('section');
 section.id='harmony-channel-message';
 section.setAttribute('aria-labelledby','harmony-channel-title');
 section.style.cssText='max-width:1048px;margin:12px auto 0;padding:11px 16px;border:1px solid;border-radius:12px;overflow-wrap:anywhere';
 Object.assign(section.style,{backgroundColor:value.background,color:value.color,borderColor:value.border});
 const title=document.createElement('h2');title.id='harmony-channel-title';title.textContent=value.title;
 title.style.cssText='margin:0 0 3px;font-size:14px';
 const highlight=document.createElement('p');highlight.textContent=value.highlight;
 highlight.style.cssText='margin:0;line-height:1.35;font-size:var(--channel-size)';
 highlight.style.fontWeight=value.weight;
 section.style.setProperty('--channel-pc',value.pc+'px');
 section.style.setProperty('--channel-mobile',value.mobile+'px');
 const note=document.createElement('p');note.textContent=value.note;note.style.cssText='margin:4px 0 0;font-size:13px';
 section.append(title,highlight);
 if(value.note)section.append(note);
 const anchor=document.querySelector('body > header');
 if(anchor)anchor.after(section);
 if(focus)section.scrollIntoView({block:'nearest'});
}
async function initialize(){
 const css=document.createElement('link');css.rel='stylesheet';css.href='/channels/customer.css';document.head.append(css);
 const preview=new URLSearchParams(location.search).has('channel_preview')&&window.parent!==window;
 let hasDraft=false;
 if(preview){
  window.addEventListener('message',event=>{
   if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='harmony-channel-draft'||event.data.slug!==slug)return;
   hasDraft=true;
   show(event.data.value,event.data.focus===true);
  });
  window.parent.postMessage({type:'harmony-channel-ready',slug},location.origin);
 }
 const fallback=Object.hasOwn(defaults,slug)?defaults[slug]:null;
 let pending=false, loaded=false, revision;
 async function refresh(){
  if(pending||hasDraft)return;
  pending=true;
  try{
   // Reopening an old share URL must not reuse an earlier settings response.
   const nonce=globalThis.crypto?.randomUUID?.()??Date.now()+'-'+Math.random().toString(36).slice(2);
   const data=await readChannels(nonce);
   if(!hasDraft&&(!loaded||revision!==data.revision)){
    revision=data.revision;
    loaded=true;
    show(Object.hasOwn(data.channels,slug)?data.channels[slug]:fallback);
   }
  }catch{
   // During a transient outage keep the last successfully rendered setting.
   if(!hasDraft&&!loaded)show(fallback);
  }finally{pending=false;}
 }
 if(!preview){
  window.addEventListener('pageshow',event=>{if(event.persisted)void refresh();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
 }
 await refresh();
}

if(slug&&!new URLSearchParams(location.search).has('admin')){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialize,{once:true});
 else void initialize();
}
