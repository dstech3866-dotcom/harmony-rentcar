import {createClient,imageBase} from '/admin/production-storage.js';
import {defaults,portrait,readMetadata,updateMetadata,dispatchImage} from './store.js';
import {composeBanner} from './compose.js';
const client=createClient();
const $=id=>document.getElementById(id);
let photos={}, slotPending=Promise.resolve(), slotError;
let resolvedPhoto='', pending, config, token, revision, baseUrl, draftRun=0, publishedRun=0, publishedUrl, poll;
const stamp=value=>String(value||'').replace(/[^A-Za-z0-9]/g,'').slice(0,60);
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function values(){
  return {visible:$('visible').checked,weekdayColors:$('weekday').checked,
    width:Number($('width').value),top:Number($('top').value),side:$('side').value,photo:resolvedPhoto,photos:{...photos},photoMode:$('photo-mode').value,photoSlot:Number($('photo-slot').value),backdrop:$('backdrop').value};
}
async function preview(){
  const run=++draftRun, draft=document.createElement('canvas');
  try{
    await composeBanner(draft,baseUrl,values(),new Date());
    if(run!==draftRun)return;
    const canvas=$('arrangement');
    canvas.getContext('2d').drawImage(draft,0,0);
    $('draft-status').textContent=today()+' 한국시간 · '+($('weekday').checked?'요일별 색상':'관리자 지정 원본 색상');
  }catch(error){if(run===draftRun)$('draft-status').textContent='배치 미리보기 실패 · '+error.message;}
}
async function loadLive(){
  const run=++publishedRun, expected='HARMONY-KAKAO:'+today()+':'+stamp(revision);
  $('copy').disabled=true;
  try{
    const response=await fetch('/kakao-daily/latest.jpg?preview='+crypto.randomUUID(),{cache:'no-store'});
    if(!response.ok)throw Error('게시 이미지를 읽지 못했습니다.');
    const blob=await response.blob();
    const prefix=new TextDecoder().decode(await blob.slice(0,2048).arrayBuffer());
    if(run!==publishedRun)return false;
    if(publishedUrl)URL.revokeObjectURL(publishedUrl);
    publishedUrl=URL.createObjectURL(blob);
    $('live').src=publishedUrl;
    const current=prefix.includes(expected);
    $('copy').disabled=!current;
    $('published-status').textContent=current?'현재 날짜와 저장 설정이 게시 이미지에 반영됐습니다.':'이전 게시 이미지 · 새 이미지가 생성되면 링크 복사가 활성화됩니다.';
    return current;
  }catch(error){if(run===publishedRun)$('published-status').textContent=error.message;return false;}
}
function waitForPublish(){
  clearTimeout(poll);
  let attempts=0;
  async function check(){if(!(await loadLive())&&++attempts<7)poll=setTimeout(check,8000);}
  void check();
}
$('refresh').onclick=()=>void loadLive();
function slotStatus(){ $('slot-status').textContent=['월','화','수','목','금'].map((d,i)=>d+' '+(photos[i]?'등록':'미등록')).join(' · '); }
const photoTypes=['image/webp','image/png','image/jpeg'];
const metadataPhotoLimit=350000;
async function readSlotPhoto(file){
  if(!photoTypes.includes(file.type)||file.size>20000000)throw Error('20MB 이하 JPG·PNG·WebP 사진을 선택하세요.');
  const bitmap=await createImageBitmap(file);
  try{
    if(bitmap.width*bitmap.height>40000000)throw Error('4천만 픽셀 이하 사진을 선택하세요.');
    if(file.size<=metadataPhotoLimit)return await dataUrl(file);
    // The publication job reads photos inline. Resize large uploads for that existing format.
    const scale=Math.min(1,900/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [.86,.72,.56,.4]){
      const photo=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));
      if(photo?.size<=metadataPhotoLimit)return await dataUrl(photo);
    }
    throw Error('게시용 사진을 만들 수 없습니다. 더 작은 사진을 선택하세요.');
  }finally{bitmap.close();}
}
function dataUrl(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(Error('사진 파일을 읽지 못했습니다.'));
    reader.readAsDataURL(blob);
  });
}
$('slot-file').onchange=()=>{
  const file=$('slot-file').files[0], slot=$('photo-slot').value;
  if(!file)return;
  slotPending=slotPending.then(async()=>{
    slotError=null;
    try{
      photos[slot]=await readSlotPhoto(file);
      slotStatus();
      $('status').textContent='요일 사진을 불러왔습니다. 저장 버튼을 눌러 등록하세요.';
      void preview();
    }catch(error){
      slotError=error;
      $('status').textContent='요일 사진 등록 실패 · '+error.message;
    }
  });
};
$('slot-delete').onclick=async()=>{
  const slot=$('photo-slot').value;
  await slotPending;
  slotError=null;
  delete photos[slot];
  $('slot-file').value='';
  slotStatus();
  $('status').textContent='삭제를 반영하려면 저장 버튼을 눌러 주세요.';
  void preview();
};
$('photo').onchange=()=>{
  const file=$('photo').files[0];
  if(!file)return;
  const task=(async()=>{
    if(!['image/webp','image/png','image/jpeg'].includes(file.type)||file.size>350000)throw Error('350KB 이하 JPG·PNG·WebP 사진을 선택하세요.');
    const bitmap=await createImageBitmap(file);
    try{if(bitmap.width*bitmap.height>12000000)throw Error('사진의 픽셀 수가 너무 큽니다.');}
    finally{bitmap.close();}
    return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
  })();
  pending=task;
  task.then(value=>{if(pending===task){resolvedPhoto=value;preview();}},error=>{if(pending===task)$('status').textContent=error.message;});
};
$('restore-photo').onclick=()=>{pending=null;resolvedPhoto='';$('photo').value='';preview();};
$('settings').addEventListener('input',event=>{if(event.target.id!=='photo')preview();});
$('settings').onsubmit=async event=>{
  event.preventDefault();
  const controls=[...$('settings').elements].filter(control=>!control.disabled);
  controls.forEach(control=>{control.disabled=true;});
  try{
    if(pending)resolvedPhoto=await pending;
    await slotPending;
    if(slotError)throw slotError;
    const changed=await updateMetadata(client,{kkomi:values()});
    revision=changed.updatedAt;
    $('copy').disabled=true;
    $('published-status').textContent='새 이미지 생성 대기 중';
    $('status').textContent='설정 저장 완료 · 이미지 생성 요청 중';
    try{
      await dispatchImage(changed.image,token);
      $('status').textContent='설정 저장 완료 · 이미지 생성 요청 접수. 생성 후 게시 이미지 새로고침으로 확인하세요.';
    }catch(error){$('status').textContent='설정 저장 완료 · 생성 요청 실패: '+error.message+' · 다음 예약 실행에서 다시 생성합니다.';}
    waitForPublish();
  }catch(error){$('status').textContent='저장 실패 · '+error.message;}
  finally{controls.filter(control=>control!==$('copy')).forEach(control=>{control.disabled=false;});}
};
$('copy').onclick=async()=>{
  const url=new URL('/',location.origin);
  url.searchParams.set('kakao',[today(),stamp(revision),Date.now()].join('-'));
  try{await navigator.clipboard.writeText(url.href);$('status').textContent='새 미리보기 링크를 복사했습니다.';}
  catch{$('status').textContent=url.href;}
};
try{
  const {data}=await client.auth.getUser();
  if(data?.user?.app_metadata?.harmony_admin!==true)throw Error('관리자 로그인이 필요합니다.');
  token=(await client.auth.getSession()).data.session?.access_token;
  if(!token)throw Error('관리자 세션을 확인해 주세요.');
  const metadata=await readMetadata(client);
  config={...defaults,...metadata.kkomi};
  revision=metadata.updatedAt;
  resolvedPhoto=config.photo;
  photos={...config.photos};$('photo-mode').value=config.photoMode||'manual';$('photo-slot').value=String(config.photoSlot??0);slotStatus();
  baseUrl=imageBase+metadata.image;
  $('visible').checked=config.visible;
  $('weekday').checked=config.weekdayColors;
  for(const id of ['side','width','top','backdrop'])$(id).value=config[id];
  $('settings').hidden=false;
  $('status').textContent='저장된 사진 설정을 불러왔습니다.';
  preview();loadLive();
}catch(error){$('status').textContent=error.message;}
