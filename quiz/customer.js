import {createClient} from '/admin/production-storage.js';
import {mascot,styleOf,safeLink,safeImage,linkTargets,artworkBucket,artworkType} from './shared.js';

const root=document.getElementById('daily-quiz');
const client=createClient();
const $=id=>root.querySelector('[data-quiz='+id+']');
const query=new URLSearchParams(location.search).get('quiz');
const timestamp=query&&/^\d{4}-\d{2}-\d{2}$/.test(query)?Date.parse(query+'T00:00:00Z'):NaN;
const requested=Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===query?query:null;
let date, revision, refreshId=0, interaction=0, artKey, artUrl, artRequest=0;
async function read(args) {
  const {data,error}=await client.rpc('harmony_quiz_current',args);
  if(error)throw Error(error.message);
  return data;
}
const reset=()=>{
  $('result').hidden=true;
  $('reveal').hidden=false;
  $('status').textContent='';
};
async function refresh(){
  const id=++refreshId;
  try{
    const quiz=await read({p_reveal:false,p_day:requested});
    if(id!==refreshId)return;
    if(!quiz){date=null;interaction++;setArtwork(null);root.hidden=true;return;}
    if(date!==quiz.date||revision!==quiz.revision){interaction++;reset();}
    date=quiz.date;
    revision=quiz.revision;
    setArtwork(quiz.art||null);
    $('date').textContent=date;
    $('question').textContent=quiz.question;
    const image=safeImage(quiz.image);
    if($('image').getAttribute('src')!==image)$('image').src=image;
    const style=styleOf(quiz.style);
    root.style.setProperty('--quiz-color',style.color);
    root.style.setProperty('--quiz-background',style.background);
    root.style.setProperty('--quiz-size',style.size+'px');
    root.hidden=false;
  }catch{
    // The customer homepage still works if quiz storage is unavailable.
  }
}
function setArtwork(key){
  if(key===artKey)return;
  artKey=key;
  artRequest++;
  if(artUrl){URL.revokeObjectURL(artUrl);artUrl=null;}
  $('art').removeAttribute('src');
  $('art-status').textContent='';
  $('art-detail').open=false;
  $('art-detail').hidden=!artworkType(key);
}
$('art-detail').addEventListener('toggle',async()=>{
  const key=artKey;
  if(!$('art-detail').open||artUrl||!artworkType(key))return;
  const token=++artRequest;
  try{
    const {data,error}=await client.storage.from(artworkBucket).download(key);
    if(token!==artRequest)return;
    if(error)throw error;
    artUrl=URL.createObjectURL(new Blob([data],{type:artworkType(key)}));
    $('art').src=artUrl;
    $('art-status').textContent='';
  }catch{if(token===artRequest)$('art-status').textContent='이미지를 불러오지 못했습니다. 다시 열어 주세요.';}
});
$('image').addEventListener('error',()=>{if($('image').getAttribute('src')!==mascot)$('image').src=mascot;});
$('reveal').addEventListener('click',async()=>{
  const btn=$('reveal'), shownDate=date, id=++interaction;
  btn.disabled=true;
  try{
    const quiz=await read({p_reveal:true,p_day:shownDate});
    if(id!==interaction)return;
    if(!quiz){await refresh();return;}
    $('answer').textContent=quiz.answer;
    $('explanation').textContent=quiz.explanation;
    $('message').textContent=quiz.message||'';
    $('links').replaceChildren(...Object.entries(linkTargets).map(([key,[label,fallback]])=>{
      const link=document.createElement('a');
      link.textContent=label;
      link.href=safeLink(quiz.links?.[key],fallback);
      return link;
    }));
    $('result').hidden=false;
    btn.hidden=true;
  }catch{$('status').textContent='정답을 불러오지 못했습니다. 다시 시도해 주세요.';}
  finally{btn.disabled=false;}
});
await refresh();
setInterval(()=>{if(!document.hidden)void refresh();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
