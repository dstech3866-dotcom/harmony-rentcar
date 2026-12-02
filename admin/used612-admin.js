import {createClient,isMissing} from './production-storage.js';

const common='inventory/promo-banner.json';
const oldPath='inventory/used612-promo-banner.json';
const client=createClient(), storage=client.storage.from('gallery');
const el=id=>document.getElementById(id);
const form=el('fixed-form'), status=el('status');
let dirty=false,busy=false,loaded=false,baseline;
async function read(path) {
 const result=await storage.download(path,{}, {cache:'no-store'});
 if(result.error&&!isMissing(result.error))throw Error(result.error.message);
 return result.data?await result.data.text():null;
}
function parseCommon(raw){
 if(raw===null)return {version:2,banners:[]};
 const parsed=JSON.parse(raw);
 if(Array.isArray(parsed))return {version:2,banners:parsed};
 if(!Array.isArray(parsed?.banners))throw Error('기존 배너 저장 형식을 확인해 주세요.');
 return parsed;
}
async function authorized(){
 const {data,error}=await client.auth.getUser();
 if(error||data?.user?.app_metadata?.harmony_admin!==true)throw Error('관리자 권한 필요');
}
async function load(){
 loaded=false;
 const raw=await read(common), document=parseCommon(raw);
 let record=document.fixedUsed612;
 if(!Object.hasOwn(document,'fixedUsed612')){
  const previous=await read(oldPath);
  record=previous===null?null:JSON.parse(previous);
 }
 if(record&&(record.version!==1||record.id!=='fixed:used612'||record.placement!=='used612')){
  throw Error('기존 단기 배너 형식을 확인해 주세요.');
 }
 baseline=raw;loaded=true;
 el('visible').checked=record?.visible!==false;
 el('title').value=record?.title||'';
 el('benefit').value=record?.benefit||'';
}
async function write(state){
 const commit=async()=>{
  if(!loaded)throw Error('배너 설정을 다시 불러와 주세요.');
  await authorized();
  const current=await read(common);
  if(current!==baseline)throw Error('다른 관리자가 수정했습니다. 화면을 다시 열어 주세요.');
  const raw=JSON.stringify({...parseCommon(current),fixedUsed612:state,updatedAt:new Date().toISOString()});
  const result=await storage.upload(common,new Blob([raw],{type:'application/json'}),{
   upsert:current!==null,contentType:'application/json',cacheControl:'0'
  });
  if(result.error)throw Error(result.error.message);
  if(await read(common)!==raw){loaded=false;throw Error('저장한 상태가 조회 결과와 다릅니다. 다시 확인해 주세요.');}
  await load();
  if(parent!==window)parent.postMessage({type:'harmony-storage-write',key:common,customer:'/used612/',kind:'upload'},location.origin);
 };
 if(navigator.locks)await navigator.locks.request('harmony-promo-banner',commit);
 else await commit();
}
async function execute(action,message){
 if(busy)return;
 busy=true;status.textContent='처리 중…';
 for(const field of form.elements)field.disabled=true;
 try{await action();dirty=false;status.textContent=message;}
 catch(error){status.textContent='처리 실패 · '+error.message;}
 finally{busy=false;for(const field of form.elements)field.disabled=false;}
}
form.addEventListener('input',()=>{dirty=true;status.textContent='저장하지 않은 변경사항';});
addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=true;}});
form.onsubmit=event=>{
 event.preventDefault();
 const state={version:1,id:'fixed:used612',placement:'used612',visible:el('visible').checked,
  title:el('title').value.trim(),benefit:el('benefit').value.trim()};
 void execute(()=>write(state),'저장 완료');
};
el('restore').onclick=()=>{
 if(confirm('기존 고정 배너 디자인과 문구를 복원할까요?'))void execute(()=>write(null),'기존 기본값 복원 완료');
};
try{await authorized();await execute(load,'현재 저장값을 불러왔습니다.');}
catch(error){status.textContent=error.message;}
