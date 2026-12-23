import {createClient} from '/admin/production-storage.js';
import {initial,mascot,linkTargets,mergeEntries,styleOf,safeLink,safeImage,artworkBucket,answerArtworkBucket,artworkTypes,artworkType,vehicleOfferFields,withVehicleOffer,refreshVehicleOfferLinks} from './shared.js';

const client=createClient();
const $=id=>document.getElementById(id);
const note=message=>{$('status').textContent=message;};
import {assetKey} from './themes.js';
const assetStore=client.storage.from(artworkBucket);
const answerAssetStore=client.storage.from(answerArtworkBucket);
const labelDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const artwork=[
  {id:'promo',field:'art',store:assetStore,form:'entry-image'},
  {id:'answer',field:'answerArt',store:answerAssetStore,form:'entry-answer-image'}
];
let config, revision, replacementImage, imageJob, saving=false;
const quizFields=['question','answer','explanation'];
for(const [key,[label]] of Object.entries(linkTargets)){
  const field=document.createElement('label');
  field.append(label);
  const input=document.createElement('input');
  input.id='link-'+key;
  field.append(input);
  $('links').append(field);
}
async function load(){
  const {data,error}=await client.from('harmony_quiz').select('config,revision').eq('id',1).single();
  if(error)throw Error(error.message);
  config={...initial,...data.config};
  revision=data.revision;
  $('mascot-preview').src=safeImage(config.image);
  $('visible').checked=config.visible;
  $('message').value=config.message||'';
  for(const [id,value] of Object.entries(styleOf(config.style)))$(id).value=value;
  for(const [key,[,url]] of Object.entries(linkTargets))$('link-'+key).value=config.links?.[key]||url;
  await refreshHistory();
  await selectDate(labelDate.format(new Date()));
}
function entryForDate(date){
  return config.entries.find(row=>row.date===date);
}
function publicationStatus(row,today=labelDate.format(new Date())){
  if(row.enabled===false)return '숨김';
  return row.date>today?'게시 예정':'게시';
}
function selectDate(date,keepDraft=false){
  const row=entryForDate(date);
  $('date').value=date;
  if(!keepDraft){
    for(const id of quizFields)$(id).value=row?.[id]||'';
    $('enabled').checked=row?.enabled!==false;
    const offer=vehicleOfferFields(row?.links?.vehicleOffer);
    $('vehicle-offer').value=offer.value;
    $('vehicle-offer-view').value=offer.view;
  }
  const status=row?publicationStatus(row):null;
  $('entry-status').textContent=!date?'게시일을 선택하세요.':status==='게시 예정'?status:
    status?'퀴즈 등록 · '+status:'퀴즈 미등록';
  $('artwork-dialog').close();
  $('artwork-large').removeAttribute('src');
  $('image-availability').hidden=!date||!!row;
  $('copy').disabled=!row;
  for(const item of artwork){
    const {id,field}=item;
    const key=assetKey(row?.[field]);
    if(keepDraft&&item.key===key)continue;
    item.key=key;
    item.request=null;
    if(item.url)URL.revokeObjectURL(item.url);
    item.url=null;
    const img=$(id+'-image');
    $(id+'-zoom').hidden=true;
    img.removeAttribute('src');
    $(id+'-file').value='';
    $(id+'-status').textContent=item.key?'등록됨':'미등록';
    $(id+'-save').textContent=item.key?'교체 저장':'등록 저장';
    if(key)void openArtwork(item,false);
  }
  syncControls();
}
$('date').onchange=()=>selectDate($('date').value);
function stepDate(days){
  const current=$('date').value||labelDate.format(new Date());
  const next=new Date(current+'T00:00:00Z');
  next.setUTCDate(next.getUTCDate()+days);
  selectDate(next.toISOString().slice(0,10));
}
$('previous-date').onclick=()=>stepDate(-1);
$('next-date').onclick=()=>stepDate(1);
function syncControls(){
  for(const id of ['date','previous-date','next-date'])$(id).disabled=saving;
  $('settings').querySelector('button.primary').disabled=saving;
  $('entry').querySelector('button.primary').disabled=saving||!$('date').value;
  const row=entryForDate($('date').value);
  for(const {id,key} of artwork){
    $(id+'-file').disabled=saving||!row;
    $(id+'-save').disabled=saving||!row||!$(id+'-file').files.length;
    $(id+'-download').disabled=saving||!key;
  }
}
async function openArtwork(item,download){
  const {id,key,store}=item;
  const date=$('date').value;
  if(!key)return;
  const status=$(id+'-status');
  try{
    if(!item.url){
      item.request??=store.download(key);
      const request=item.request;
      const {data,error}=await request;
      if(item.request!==request||$('date').value!==date)return;
      if(error||!data)throw Error('이미지를 불러오지 못했습니다. 다시 시도하세요.');
      item.url??=URL.createObjectURL(new Blob([data],{type:artworkType(key)}));
    }
    status.textContent='등록됨';
    if(download){
      const link=document.createElement('a');
      link.download='kkomi-'+id+'-'+date+'.'+key.split('.').at(-1);
      link.href=item.url;
      link.click();
    }else{
      const img=$(id+'-image');
      img.src=item.url;
      $(id+'-zoom').hidden=false;
    }
  }catch(error){
    if($('date').value===date&&item.key===key){
      item.request=null;
      status.textContent=error.message;
    }
  }
}
for(const item of artwork){
  $(item.id+'-file').onchange=syncControls;
  $(item.id+'-zoom').onclick=()=>{
    const image=$(item.id+'-image');
    if(!item.url)return;
    $('artwork-title').textContent=$('date').value+' · '+image.alt;
    $('artwork-large').alt=image.alt;
    $('artwork-large').src=item.url;
    $('artwork-dialog').showModal();
    $('artwork-dialog').scrollIntoView({block:'center'});
  };
  $(item.id+'-download').onclick=()=>openArtwork(item,true);
}
async function refreshHistory(){
  const {data,error}=await client.from('harmony_quiz_views').select('day,total');
  const counts=new Map((data||[]).map(row=>[row.day,row.total]));
  $('count-note').textContent=error?'확인 횟수를 불러오지 못했습니다.':'횟수는 정답 확인 요청 수입니다.';
  const today=labelDate.format(new Date());
  $('history').replaceChildren(...[...config.entries].reverse().map(row=>{
    const li=document.createElement('li'), text=document.createElement('span'), edit=document.createElement('button');
    text.textContent=row.date+' · '+publicationStatus(row,today)+' · '+(error?'—':counts.get(row.date)||0)+'회 · '+row.question;
    edit.type='button';edit.textContent='수정';
    edit.onclick=()=>{
      if($('date').disabled)return;
      void selectDate(row.date);
      $('entry-details').open=true;
      $('question').focus();
    };
    li.append(edit,text);
    return li;
  }));
}
async function save(next,refreshDate=false,keepDraft=false){
  const {data,error}=await client.from('harmony_quiz').update({config:next,revision:revision+1}).eq('id',1).eq('revision',revision).select('revision').maybeSingle();
  if(error)throw Error(error.message);
  if(!data)throw Error('다른 세션의 저장이 감지됐습니다. 새로고침 후 다시 시도하세요.');
  config=next;
  revision=data.revision;
  $('mascot-preview').src=safeImage(config.image);
  await refreshHistory();
  if(refreshDate)selectDate($('date').value,keepDraft);
  note('저장 완료 · 고객 홈페이지에 반영됩니다.');
}
function submit(id,run){
  $(id).onsubmit=async event=>{
    event.preventDefault();
    if(saving)return;
    saving=true;
    syncControls();
    note('저장 중…');
    try{await run();}
    catch(error){note('저장 실패 · '+error.message);}
    finally{saving=false;syncControls();}
  };
}
$('image').onchange=()=>{
  const file=$('image').files[0];
  if(!file)return;
  imageJob=(async()=>{
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5000000)throw Error('5MB 이하 PNG·JPG·WebP 이미지를 선택하세요.');
    const bitmap=await createImageBitmap(file);
    try{
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=400;
      const size=Math.min(bitmap.width,bitmap.height);
      canvas.getContext('2d').drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,400,400);
      const encoded=canvas.toDataURL('image/webp',0.82);
      if(safeImage(encoded)!==encoded)throw Error('이미지를 WebP로 변환하지 못했습니다.');
      return encoded;
    }finally{bitmap.close();}
  })();
  const pending=imageJob;
  pending.then(value=>{
    if(pending!==imageJob)return;
    replacementImage=value;
    note('이미지 준비 완료 · 표시·디자인·링크 저장을 누르세요.');
  },error=>{if(pending===imageJob)note(error.message);});
};
$('image-reset').onclick=()=>{imageJob=null;replacementImage=mascot;$('image').value='';note('기본 이미지로 변경하려면 표시·디자인·링크 저장을 누르세요.');};
submit('settings',async()=>{
  const image=imageJob?await imageJob:replacementImage||safeImage(config.image);
  const links={...config.links};
  for(const [key,[,fallback]] of Object.entries(linkTargets)){
    const value=$('link-'+key).value.trim();
    if(value&&!safeLink(value))throw Error('연결 주소는 사이트 내부 경로 또는 HTTPS 주소를 사용하세요.');
    links[key]=safeLink(value,fallback);
  }
  await save({...config,visible:$('visible').checked,message:$('message').value.trim(),image,links,entries:refreshVehicleOfferLinks(config.entries,links),style:styleOf({size:$('size').value,color:$('color').value,background:$('background').value})});
  imageJob=null;replacementImage=null;$('image').value='';
});
async function prepareArt(file){
  if(file.size>5000000)throw Error(file.name+' · 최대 5MB입니다.');
  const signature=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const ascii=new TextDecoder().decode(signature);
  const extension=ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WEBP'?'webp':
    signature[0]===137&&ascii.slice(1,4)==='PNG'?'png':
    signature[0]===255&&signature[1]===216&&signature[2]===255?'jpg':null;
  if(!extension||file.type!==artworkTypes[extension])throw Error(file.name+' · PNG·JPG·WebP 원본 파일을 선택하세요.');
  // Decode only for validation. The upload uses the exact original bytes.
  const bitmap=await createImageBitmap(file);
  bitmap.close();
  return {file,extension};
}
submit('entry',async()=>{
  const date=$('date').value, current=entryForDate(date);
  const text=Object.fromEntries(quizFields.map(id=>[id,$(id).value]));
  const row={...current,...text,date,enabled:$('enabled').checked};
  const entries=mergeEntries(config.entries,[row]).map(entry=>entry.date===date?withVehicleOffer({...current,...entry},config.links,$('vehicle-offer').value,$('vehicle-offer-view').value):entry);
  await save({...config,entries},true);
});
async function checkSeparateArtwork(file,id){
  const other=artwork.find(item=>item.id!==id);
  if(!other.key)return;
  const {data,error}=await (other.request??other.store.download(other.key));
  if(error||!data)throw Error('반대쪽 등록 이미지를 확인할 수 없습니다. 날짜를 다시 선택한 후 저장하세요.');
  if(file.size!==data.size)return;
  const [selected,registered]=await Promise.all([file.arrayBuffer(),data.arrayBuffer()]);
  const savedBytes=new Uint8Array(registered);
  if(new Uint8Array(selected).every((byte,index)=>byte===savedBytes[index])){
    throw Error('홍보 이미지와 정답·해설 이미지에 같은 원본을 저장할 수 없습니다.');
  }
}
for(const {id,field,form,store} of artwork){
  submit(form,async()=>{
    const date=$('date').value;
    if(!entryForDate(date))throw Error('이 날짜의 퀴즈를 먼저 저장하세요.');
    const selected=$(id+'-file').files[0];
    if(!selected)throw Error('저장할 이미지 파일을 선택하세요.');
    const {file,extension}=await prepareArt(selected);
    await checkSeparateArtwork(file,id);
    const key=crypto.randomUUID()+'.'+extension;
    const {error}=await store.upload(key,file,{contentType:file.type,upsert:false});
    if(error)throw Error('이미지 저장 실패 · '+error.message);
    const entries=config.entries.map(row=>row.date===date?{...row,[field]:key}:row);
    try{await save({...config,entries},true,true);}
    catch(error){throw Error(error.message+' · 새로고침하여 연결 상태를 확인하세요.');}
  });
}
$('copy').onclick=async()=>{
  const date=$('date').value;
  if(!entryForDate(date)){note('먼저 선택 날짜의 퀴즈를 저장하세요.');return;}
  const url=new URL('/',location.origin);
  url.searchParams.set('quiz',date);
  url.searchParams.set('answer','1');
  try{await navigator.clipboard.writeText(url.href);note('선택 날짜 정답 바로가기 링크를 복사했습니다.');}
  catch{note(url.href);}
};
try{
  const {data,error}=await client.auth.getUser();
  if(error||data?.user?.app_metadata?.harmony_admin!==true)throw Error('관리자 로그인이 필요합니다.');
  await load();
  $('workspace').hidden=false;
  note('저장된 퀴즈를 불러왔습니다.');
}catch(error){note(error.message);}
