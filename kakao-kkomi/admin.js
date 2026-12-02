import {initPromoArtwork} from './promo-artwork.js';
import {createClient,imageBase} from '/admin/production-storage.js';
import {defaults,portrait,readMetadata,updateMetadata,dispatchImage} from './store.js';
import {composeBanner} from './compose.js';
import {readShareQuiz,selectShareQuiz,publishShareCard} from './share-admin.js';
const client=createClient();
const $=id=>document.getElementById(id);
let quizConfig, shareQuiz, stockReady=false, shareReady=false, shareBusy=false;
let photos={}, slotPending=Promise.resolve(), slotError;
let resolvedPhoto='', pending, config, token, revision, baseUrl, draftRun=0, publishedRun=0, publishedUrl, poll;
const stamp=value=>String(value||'').replace(/[^A-Za-z0-9]/g,'').slice(0,60);
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function values(){
  return {visible:$('visible').checked,weekdayColors:$('weekday').checked,
    width:Number($('width').value),top:Number($('top').value),side:$('side').value,photo:resolvedPhoto,photos:{...photos},shareFormat:$('share-format').value,photoMode:$('photo-mode').value,photoSlot:Number($('photo-slot').value),backdrop:$('backdrop').value};
}
function copyState(){
  $('copy').disabled=shareBusy||($('share-format').value==='quiz'?!shareReady||config.shareFormat!=='quiz':!stockReady);
}
async function preview(){
  const run=++draftRun, draft=document.createElement('canvas');
  const isQuiz=$('share-format').value==='quiz';
  const upcoming=$('share-date').value==='next';
  $('share-date-field').hidden=!isQuiz;
  const entry=isQuiz?selectShareQuiz(quizConfig,$('share-date').value):null;
  shareReady=false;copyState();
  $('share-link-field').hidden=true;
  $('share-note').textContent=isQuiz
    ?entry?entry.date+' 퀴즈 게시분'+(upcoming?' · 한국시간 오전 7시 이후 발송하세요.':'')
      :'공개 가능한 퀴즈가 없습니다. 퀴즈 메뉴에서 게시 날짜와 표시 설정을 확인하세요.'
    :'기존 재고현황 이미지를 사용합니다.';
  if(isQuiz&&config.shareFormat!=='quiz')$('share-note').textContent+=' · 형식을 먼저 저장하세요.';
  try{
    await composeBanner(draft,baseUrl,entry?{...values(),visible:true}:values(),entry?new Date(entry.date+'T07:00:00+09:00'):new Date(),entry?.question);
    if(run!==draftRun)return;
    const canvas=$('arrangement');
    canvas.getContext('2d').drawImage(draft,0,0);
    shareQuiz=entry;shareReady=Boolean(entry);copyState();
    $('draft-status').textContent=(entry?.date||today())+' 한국시간 · '+($('weekday').checked?'요일별 색상':'관리자 지정 원본 색상');
  }catch(error){if(run===draftRun)$('draft-status').textContent='배치 미리보기 실패 · '+error.message;}
}
async function loadLive(){
  const run=++publishedRun, expected='HARMONY-KAKAO:'+today()+':'+stamp(revision);
  stockReady=false;copyState();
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
    stockReady=current;copyState();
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
    config=changed.kkomi;
    stockReady=false;copyState();
    $('published-status').textContent='새 이미지 생성 대기 중';
    $('status').textContent='설정 저장 완료 · 이미지 생성 요청 중';
    try{
      await dispatchImage(changed.image,token);
      $('status').textContent='설정 저장 완료 · 이미지 생성 요청 접수. 생성 후 게시 이미지 새로고침으로 확인하세요.';
    }catch(error){$('status').textContent='설정 저장 완료 · 생성 요청 실패: '+error.message+' · 다음 예약 실행에서 다시 생성합니다.';}
    waitForPublish();
    void preview();
  }catch(error){$('status').textContent='저장 실패 · '+error.message;}
  finally{controls.filter(control=>control!==$('copy')).forEach(control=>{control.disabled=false;});}
};
$('copy').onclick=async()=>{
  const isQuiz=$('share-format').value==='quiz';
  const entry=shareQuiz, timing=$('share-date').value;
  const canvas=$('arrangement');
  // Capture pixels at click time, before a background refresh can redraw them.
  const snapshot=document.createElement('canvas');
  snapshot.width=canvas.width;snapshot.height=canvas.height;
  snapshot.getContext('2d').drawImage(canvas,0,0);
  shareBusy=true;copyState();
  const link=(async()=>{
    if(isQuiz){
      const fresh=await readShareQuiz(client);
      const picked=selectShareQuiz(fresh,timing);
      if(!picked||picked.date!==entry?.date||picked.question!==entry.question){
        quizConfig=fresh;void preview();
        throw Error('게시 퀴즈가 변경되었습니다. 미리보기를 확인한 후 다시 복사하세요.');
      }
      return publishShareCard(client,snapshot,entry.date);
    }
    const url=new URL('/',location.origin);
    url.searchParams.set('kakao',[today(),stamp(revision),Date.now()].join('-'));
    return url.href;
  })();
  try{
    let copied=false;
    if(typeof ClipboardItem==='function'&&navigator.clipboard?.write){
      try{
        await navigator.clipboard.write([new ClipboardItem({'text/plain':link.then(url=>new Blob([url],{type:'text/plain'}))})]);
        copied=true;
      }catch{}
    }
    const url=await link;
    $('share-link').value=url;$('share-link-field').hidden=false;
    if(!copied){try{await navigator.clipboard.writeText(url);copied=true;}catch{}}
    $('status').textContent=copied?'발송용 링크를 복사했습니다.':'발송용 링크를 선택해 복사하세요.';
    if(!copied){$('share-link').focus();$('share-link').select();}
  }catch(error){$('status').textContent=error.message;}
  finally{shareBusy=false;copyState();}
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
  $('share-format').value=config.shareFormat==='quiz'?'quiz':'stock';
  try{quizConfig=await readShareQuiz(client);}catch{quizConfig=null;}
  $('share-format').addEventListener('change',async()=>{
    try{quizConfig=await readShareQuiz(client);}catch{quizConfig=null;}
    void preview();
  });
  setInterval(async()=>{
    if($('share-format').value!=='quiz'||document.hidden||shareBusy)return;
    try{
      const fresh=await readShareQuiz(client);
      const entry=selectShareQuiz(fresh,$('share-date').value);
      quizConfig=fresh;
      if(entry?.date!==shareQuiz?.date||entry?.question!==shareQuiz?.question)void preview();
    }catch{}
  },30000);
  $('visible').checked=config.visible;
  $('weekday').checked=config.weekdayColors;
  for(const id of ['side','width','top','backdrop'])$(id).value=config[id];
  $('settings').hidden=false;
  initPromoArtwork(client,metadata);
  $('status').textContent='저장된 사진 설정을 불러왔습니다.';
  preview();loadLive();
}catch(error){$('status').textContent=error.message;}
