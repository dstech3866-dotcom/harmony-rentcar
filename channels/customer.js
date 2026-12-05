import {channel,defaults,readChannels,slugFor} from './model.js';
const slug=slugFor(location.pathname);

function show(data){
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
}
async function initialize(){
 const css=document.createElement('link');css.rel='stylesheet';css.href='/channels/customer.css';document.head.append(css);
 const preview=new URLSearchParams(location.search).has('channel_preview')&&window.parent!==window;
 if(preview){
  window.addEventListener('message',event=>{
   if(event.origin===location.origin&&event.source===window.parent&&event.data?.type==='harmony-channel-draft'&&event.data.slug===slug)show(event.data.value);
  });
  window.parent.postMessage({type:'harmony-channel-ready',slug},location.origin);
 }else{
  try{const {channels}=await readChannels();show(Object.hasOwn(channels,slug)?channels[slug]:Object.hasOwn(defaults,slug)?defaults[slug]:null);}
  catch{show(Object.hasOwn(defaults,slug)?defaults[slug]:null);}
 }
}

if(slug&&!new URLSearchParams(location.search).has('admin')){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialize,{once:true});
 else void initialize();
}
