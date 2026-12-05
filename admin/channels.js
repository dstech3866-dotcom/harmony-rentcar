import {createClient,isMissing} from './production-storage.js';
import {appearance,channel,defaults,emptyChannels,pathFor,readChannels,storageKey,validateChannels,validSlug} from '/channels/model.js';
const client=createClient();
const storage=client.storage.from('gallery');
const $=id=>document.getElementById(id);
const form=$('form'), select=$('select');
const embedded=window.parent!==window;
const labels={agency:'기존 홈페이지(에이전시용)',daangn:'당근 광고용'};
let revision, channels, pending, active, dirty=false, publication=0;
const status=message=>{$('status').textContent=message;};
const values=()=>channel(Object.fromEntries([...form.elements].filter(field=>field.name).map(field=>[field.name,field.type==='checkbox'?field.checked:field.value])));
function notify(type,extra={}){
 if(embedded)window.parent.postMessage({type,slug:active,...extra},location.origin);
}
function previewUpdate(focus=false){
 notify('harmony-channel-draft',{value:values(),focus});
}
function options(){
 select.replaceChildren(...Object.keys({...defaults,...channels}).map(key=>new Option(Object.hasOwn(labels,key)?labels[key]:key,key)));
 if(pending&&!Object.hasOwn(channels,pending))select.add(new Option(pending+' · 저장 대기',pending));
}
function open(slug){
 if(pending&&pending!==slug)pending=null;
 active=slug;dirty=false;options();select.value=slug;
 const value=channel(channels[slug]||defaults[slug]||appearance);
 for(const [key,item] of Object.entries(value)){
  if(key==='visible')form.elements[key].checked=item;
  else form.elements[key].value=item;
 }
 $('channel-url').value=new URL(pathFor(slug),location.origin).href;
 publication++;
 notify('harmony-channel-select');
 previewUpdate();
}
window.addEventListener('message',event=>{
 if(event.origin===location.origin&&event.source===window.parent&&event.data?.type==='harmony-channel-ready'&&event.data.slug===active)previewUpdate();
});
form.oninput=()=>{dirty=true;publication++;previewUpdate(true);};
select.onchange=()=>{
 if(dirty&&!window.confirm('저장하지 않은 변경 사항을 버릴까요?')){select.value=active;return;}
 open(select.value);
};
$('add').onclick=()=>{
 const slug=$('slug').value.trim().toLowerCase();
 if(!validSlug(slug)||Object.hasOwn(defaults,slug)||Object.hasOwn(channels,slug)){status('사용 가능한 새 주소 이름을 입력하세요.');return;}
 if(dirty&&!window.confirm('저장하지 않은 변경 사항을 버릴까요?'))return;
 pending=slug;open(slug);dirty=true;status('주소가 준비됐습니다. 문구를 입력하고 저장하세요.');
};
$('restore').onclick=()=>{
 for(const [key,value] of Object.entries(appearance))form.elements[key].value=value;
 dirty=true;publication++;previewUpdate(true);status('기본 디자인을 미리보고 있습니다. 저장하면 반영됩니다.');
};
$('copy').onclick=async()=>{
 const field=$('channel-url');
 try{await navigator.clipboard.writeText(field.value);status('채널 주소를 복사했습니다.');}
 catch{field.focus();field.select();status('선택된 채널 주소를 복사하세요.');}
};
async function authorize(){
 const {data,error}=await client.auth.getUser();
 if(error||data?.user?.app_metadata?.harmony_admin!==true)throw Error('관리자 권한이 필요합니다.');
}
async function readForAdmin(){
 const {data,error}=await storage.download(storageKey,{cacheNonce:crypto.randomUUID()},{cache:'no-store',signal:AbortSignal.timeout(8000)});
 if(error){
  if(isMissing(error))return emptyChannels();
  throw Error('관리자 설정을 불러오지 못했습니다. '+error.message);
 }
 return validateChannels(JSON.parse(await data.text()));
}
async function checkPublic(savedRevision){
 const id=++publication;
 for(const delay of [0,500,1500,3500]){
  if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
  if(id!==publication)return;
  const data=await readChannels(crypto.randomUUID()).catch(()=>null);
  if(id!==publication)return;
  if(data?.revision===savedRevision){status('저장했습니다. 고객 화면 반영도 확인했습니다.');return;}
 }
 status('저장했습니다. 고객 화면에는 이전 설정이 잠시 표시될 수 있습니다. 잠시 후 고객 페이지를 새로고침해 주세요.');
}
form.onsubmit=async event=>{
 event.preventDefault();
 const key=active,value=values();
 if(!value.title||!value.highlight){status('제목과 강조 문구를 입력하세요.');return;}
 if($('save').disabled)return;
 publication++;
 const locked=[...form.elements,select,$('slug'),$('add')].filter(e=>!e.disabled);
 locked.forEach(e=>e.disabled=true);
 try{
  await authorize();
  const write=async()=>{
   const current=await readForAdmin();
   if(current.revision!==revision)throw Error('다른 곳에서 변경했습니다. 새로고침한 후 다시 저장하세요.');
   const next={revision:crypto.randomUUID(),channels:{...current.channels,[key]:value}};
   const {error}=await storage.upload(storageKey,new Blob([JSON.stringify(next)],{type:'application/json'}),{upsert:true,contentType:'application/json',cacheControl:'0'});
   if(error)throw Error(error.message);
   return next;
  };
  const confirmed=await (navigator.locks?navigator.locks.request('harmony-promotion-channels',write):write());
  ({revision,channels}=confirmed);pending=null;dirty=false;options();select.value=key;
  notify('harmony-channel-saved');
  status('저장했습니다. 고객 화면 반영을 확인 중입니다.');
  void checkPublic(revision);
 }catch(error){status('저장 실패 · '+error.message);}
 finally{locked.forEach(e=>e.disabled=false);}
};
try{await authorize();({revision,channels}=await readForAdmin());open('agency');$('workspace').hidden=false;$('standalone').hidden=embedded;status('등록된 채널을 불러왔습니다.');}
catch(error){status(error.message);}
