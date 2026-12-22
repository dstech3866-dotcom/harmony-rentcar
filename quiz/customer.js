import {createClient} from '/admin/production-storage.js';
import {styleOf,safeLink,linkTargets,artworkBucket,answerArtworkBucket,artworkType,vehicleOfferUrl} from './shared.js';

const root=document.getElementById('daily-quiz');
const client=createClient();
const $=id=>root.querySelector('[data-quiz='+id+']');
const query=new URLSearchParams(location.search).get('quiz');
const timestamp=query&&/^\d{4}-\d{2}-\d{2}$/.test(query)?Date.parse(query+'T00:00:00Z'):NaN;
const requested=Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===query?query:null;
let date, revision, refreshId=0, interaction=0, artKey, artUrl, artRequest=0;
let answerUrl, offerLink;
function renderVehicleOffer(raw){
  offerLink?.remove();offerLink=null;
  const href=vehicleOfferUrl(raw);if(!href)return;
  const params=new URL(href,location.origin).searchParams;
  const model=String(params.get('q')||params.get('promo')||'').normalize('NFC').trim();
  const isModel=/^[가-힣a-z0-9][가-힣a-z0-9\s-]{0,34}$/i.test(model)&&!/^\d{2,3}[가-힣]\d{4}$/.test(model.replace(/\s/g,''));
  const a=document.createElement('a');a.className='quiz-vehicle-offer';a.href=href;a.textContent=(isModel?model:'차량')+' 견적·재고 확인하기 →';
  $('links').append(a);offerLink=a;
}
async function read(args) {
  const rpc=args.p_reveal?'harmony_quiz_reveal_with_image':'harmony_quiz_current';
  const {data,error}=await client.rpc(rpc,args.p_reveal?{p_day:args.p_day}:args);
  if(error)throw Error(error.message);
  return data;
}
const reset=()=>{
  offerLink?.remove();offerLink=null;
  $('answer-dialog').close();
  $('answer-figure').hidden=true;
  $('answer-image').removeAttribute('src');
  $('answer-large').removeAttribute('src');
  $('answer-download').removeAttribute('href');
  $('answer-status').textContent='';
  $('explanation').hidden=false;
  if(answerUrl){URL.revokeObjectURL(answerUrl);answerUrl=null;}
  $('result').hidden=true;
  $('reveal').hidden=false;
  $('reveal').setAttribute('aria-expanded','false');
  $('status').textContent='';
};
function renderQuestion(question){
  const [prompt,...options]=question.split(/\s+(?=[①②③④⑤]\s*)/);
  $('question').textContent=prompt;
  $('options').hidden=!options.length;
  $('options').replaceChildren(...options.map(option=>{
    const li=document.createElement('li');
    li.textContent=option;
    return li;
  }));
}
async function refresh(){
  const id=++refreshId;
  try{
    const quiz=await read({p_reveal:false,p_day:requested});
    if(id!==refreshId)return;
    if(!quiz){date=null;interaction++;reset();setArtwork(null);root.hidden=true;return;}
    if(date!==quiz.date||revision!==quiz.revision){interaction++;reset();}
    date=quiz.date;
    revision=quiz.revision;
    setArtwork(quiz.art||null);
    $('date').textContent=date;
    renderQuestion(quiz.question);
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
async function showAnswerImage(key,shownDate,id){
  const type=artworkType(key);
  if(!type)return;
  const image=$('answer-image');
  $('answer-status').textContent='정답 이미지를 불러오는 중입니다.';
  try{
    const {data,error}=await client.storage.from(answerArtworkBucket).download(key);
    if(id!==interaction)return;
    if(error||!data)throw Error('정답 이미지 조회 실패');
    answerUrl=URL.createObjectURL(new Blob([data],{type}));
    image.src=answerUrl;
    await image.decode();
    if(id!==interaction)return;
    $('answer-large').src=answerUrl;
    $('answer-download').href=answerUrl;
    $('answer-download').download='kkomi-answer-'+shownDate+'.'+key.split('.').at(-1);
    $('answer-figure').hidden=false;
    if(offerLink)$('answer-figure').insertBefore(offerLink,$('answer-figure').querySelector('figcaption'));
    $('answer-status').textContent='';
  }catch{
    if(id!==interaction)return;
    if(answerUrl){URL.revokeObjectURL(answerUrl);answerUrl=null;}
    image.removeAttribute('src');
    $('explanation').hidden=false;
    $('answer-status').textContent='정답 이미지를 불러오지 못했습니다. 아래 텍스트 해설을 확인해 주세요.';
  }
}
$('answer-zoom').addEventListener('click',()=>{
  if(answerUrl)$('answer-dialog').showModal();
});
$('reveal').addEventListener('click',async()=>{
  const btn=$('reveal'), shownDate=date, id=++interaction;
  btn.disabled=true;
  try{
    const quiz=await read({p_reveal:true,p_day:shownDate});
    if(id!==interaction)return;
    if(!quiz){await refresh();return;}
    $('answer').textContent=quiz.answer;
    $('explanation').textContent=quiz.explanation;
    $('explanation').hidden=!!artworkType(quiz.answerArt);
    $('message').textContent=quiz.message||'';
    $('links').replaceChildren(...Object.entries(linkTargets).map(([key,[label,fallback]])=>{
      const link=document.createElement('a');
      link.textContent=label;
      link.href=safeLink(quiz.links?.[key],fallback);
      if(key==='promotion'){
        link.className='quiz-promotion-link';
        link.textContent='오늘의 신차 최저가';
        link.href='/lowest/?view=new-rent';
      }
      if(key==='prices'){
        link.textContent='오늘의 중고차 최저가';
        link.href='/lowest/?view=used-all';
      }
      return link;
    }));
    renderVehicleOffer(quiz.links?.vehicleOffer);
    $('result').hidden=false;
    btn.setAttribute('aria-expanded','true');
    btn.hidden=true;
    void showAnswerImage(quiz.answerArt,shownDate,id);
  }catch{$('status').textContent='정답을 불러오지 못했습니다. 다시 시도해 주세요.';}
  finally{btn.disabled=false;}
});
await refresh();
function refreshIfVisible(){if(!document.hidden)void refresh();}
// Align refreshes to the minute so a visible tab can switch at Korean midnight.
setTimeout(()=>{
  refreshIfVisible();
  setInterval(refreshIfVisible,60000);
},60000-Date.now()%60000);
document.addEventListener('visibilitychange',refreshIfVisible);
