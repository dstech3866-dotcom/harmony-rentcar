import {createClient} from '/admin/production-storage.js';
import {initial,mascot,linkTargets,mergeEntries,weekdays,activeEntry,styleOf,safeLink,safeImage,artworkBucket,answerArtworkBucket,artworkTypes,artworkType} from './shared.js';

const client=createClient();
const $=id=>document.getElementById(id);
const note=message=>{$('status').textContent=message;};
import {themeFor,assetKey} from './themes.js';
const assetStore=client.storage.from(artworkBucket);
const answerAssetStore=client.storage.from(answerArtworkBucket);
const basePack=new URL('./month-pack.json',import.meta.url);
const labelDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
let config, revision, replacementImage, imageJob, drawing=0, todayRequest=0, selectedCard, objectUrl;
let answerPreviewUrl, answerPreviewRequest=0;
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
function selectDate(date){
  todayRequest++;
  const row=entryForDate(date);
  $('date').value=date;
  for(const id of quizFields)$(id).value=row?.[id]||'';
  $('enabled').checked=row?.enabled!==false;
  $('entry-status').textContent=row?(row.enabled===false?'퀴즈 등록 · 숨김':'퀴즈 등록 · 게시'):
    (date?'퀴즈 미등록':'게시일을 선택하세요.');
  $('entry-image').hidden=!row;
  $('entry-answer-image').hidden=!row;
  $('image-availability').hidden=!date||!!row;
  $('entry-art').value='';
  $('clear-art').checked=false;
  $('clear-art-option').hidden=!assetKey(row?.art);
  $('entry-answer-art').value='';
  const answerKey=assetKey(row?.answerArt);
  answerPreviewRequest++;
  if(answerPreviewUrl){URL.revokeObjectURL(answerPreviewUrl);answerPreviewUrl=null;}
  $('answer-art-preview').hidden=true;
  $('answer-art-preview').removeAttribute('src');
  $('answer-art-status').textContent=answerKey?'정답 이미지 등록':'정답 이미지 미등록';
  $('answer-art-view').hidden=!answerKey;
  return renderCard(row,date);
}
$('date').onchange=()=>void selectDate($('date').value);
$('answer-art-view').onclick=async()=>{
  const key=assetKey(entryForDate($('date').value)?.answerArt);
  if(!key||answerPreviewUrl)return;
  const request=++answerPreviewRequest;
  try{
    const {data,error}=await answerAssetStore.download(key);
    if(request!==answerPreviewRequest)return;
    if(error||!data)throw Error('이미지 조회 실패');
    answerPreviewUrl=URL.createObjectURL(new Blob([data],{type:artworkType(key)}));
    $('answer-art-preview').src=answerPreviewUrl;
    $('answer-art-preview').hidden=false;
    $('answer-art-status').textContent='정답 이미지 등록';
  }catch{
    if(request===answerPreviewRequest)$('answer-art-status').textContent='등록된 이미지를 불러오지 못했습니다. 다시 눌러 주세요.';
  }
};
async function refreshHistory(){
  const {data,error}=await client.from('harmony_quiz_views').select('day,total');
  const counts=new Map((data||[]).map(row=>[row.day,row.total]));
  $('count-note').textContent=error?'확인 횟수를 불러오지 못했습니다.':'횟수는 정답 확인 요청 수입니다.';
  $('history').replaceChildren(...[...config.entries].reverse().map(row=>{
    const li=document.createElement('li'), text=document.createElement('span'), edit=document.createElement('button');
    text.textContent=row.date+' · '+(row.enabled===false?'숨김':'게시')+' · '+(error?'—':counts.get(row.date)||0)+'회 · '+row.question;
    edit.type='button';edit.textContent='수정';
    edit.onclick=()=>{
      if($('date').disabled)return;
      void selectDate(row.date);
      $('question').focus();
    };
    li.append(edit,text);
    return li;
  }));
}
async function save(next,refreshDate=false){
  const {data,error}=await client.from('harmony_quiz').update({config:next,revision:revision+1}).eq('id',1).eq('revision',revision).select('revision').maybeSingle();
  if(error)throw Error(error.message);
  if(!data)throw Error('다른 세션의 저장이 감지됐습니다. 새로고침 후 다시 시도하세요.');
  config=next;
  revision=data.revision;
  $('mascot-preview').src=safeImage(config.image);
  await refreshHistory();
  if(refreshDate)await selectDate($('date').value);
  note('저장 완료 · 고객 홈페이지에 반영됩니다.');
}
function submit(id,run){
  $(id).onsubmit=async event=>{
    event.preventDefault();
    const buttons=[...$('workspace').querySelectorAll('button.primary')];
    if(buttons.some(b=>b.disabled))return;
    const controls=[...buttons,$('date'),$('today'),$('entry-art'),$('clear-art'),$('entry-answer-art'),$('batch-answer-art')];
    todayRequest++;
    controls.forEach(control=>control.disabled=true);
    note('저장 중…');
    try{await run();}
    catch(error){note('저장 실패 · '+error.message);}
    finally{controls.forEach(control=>control.disabled=false);}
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
  const links={};
  for(const [key,[,fallback]] of Object.entries(linkTargets)){
    const value=$('link-'+key).value.trim();
    if(value&&!safeLink(value))throw Error('연결 주소는 사이트 내부 경로 또는 HTTPS 주소를 사용하세요.');
    links[key]=safeLink(value,fallback);
  }
  await save({...config,visible:$('visible').checked,message:$('message').value.trim(),image,links,style:styleOf({size:$('size').value,color:$('color').value,background:$('background').value})});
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
async function saveWithArt(entries,assignments,answers=[]){
  // Validate and decode the entire batch before any upload.
  const files=[];
  for(const [date,file] of assignments)files.push({date,field:'art',store:assetStore,...await prepareArt(file)});
  for(const [date,file] of answers)files.push({date,field:'answerArt',store:answerAssetStore,...await prepareArt(file)});
  const uploaded=[];
  try{
    for(const {date,field,store,file,extension} of files){
      const key=crypto.randomUUID()+'.'+extension;
      const {error}=await store.upload(key,file,{contentType:file.type,upsert:false});
      if(error)throw Error(date+' 이미지 저장 실패 · '+error.message);
      uploaded.push(key);entries.find(row=>row.date===date)[field]=key;
    }
    await save({...config,entries},true);
  }catch(error){
    // A lost response can occur after a successful write. Keep any uploaded
    // assets until their reference status can be checked on a fresh read.
    throw Error(error.message+(uploaded.length?' · 저장 상태를 확인하려면 새로고침하세요.':''));
  }
}
function batchAssignments(rows,files,fileField='imageFile'){
  const byName=new Map();
  for(const file of files){
    if(byName.has(file.name))throw Error('같은 이름의 이미지 파일이 두 개 있습니다.');
    byName.set(file.name,file);
  }
  const selected=new Map();
  for(const row of rows){
    const exact=[...byName.keys()].filter(name=>name.replace(/\.[^.]+$/,'')===row.date);
    if(!row[fileField]&&exact.length>1)throw Error(row.date+'에 해당하는 이미지가 두 개 이상입니다.');
    const name=row[fileField]||exact[0];
    if(!name)continue;
    const file=byName.get(name);
    if(!file)throw Error(row.date+'에서 지정한 이미지 파일을 찾을 수 없습니다 · '+name);
    selected.set(row.date,file);
  }
  const used=new Set([...selected.values()].map(file=>file.name));
  if(used.size!==byName.size)throw Error('날짜 또는 JSON 항목과 연결되지 않은 이미지가 있습니다.');
  return selected;
}
submit('bulk',async()=>{
  const file=$('batch').files[0];
  const files=$('batch-art').files;
  const answerFiles=$('batch-answer-art').files;
  const textOnly=$('text-only').checked;
  if(textOnly&&(!file||files.length||answerFiles.length||$('art-only').checked)){
    throw Error('기존 날짜의 퀴즈를 업데이트할 때는 JSON만 선택하세요.');
  }
  if($('art-only').checked){
    if(file)throw Error('이미지만 교체할 때는 JSON 없이 날짜형 이미지 파일을 선택하세요.');
    if((!files.length&&!answerFiles.length)||files.length>31||answerFiles.length>31)throw Error('이미지 종류별로 최대 31장을 선택하세요.');
    const entries=structuredClone(config.entries);
    const dates=entries.map(({date})=>({date}));
    await saveWithArt(entries,batchAssignments(dates,files),batchAssignments(dates,answerFiles,'answerImageFile'));
    $('batch-art').value='';$('batch-answer-art').value='';
    return;
  }
  if(file?.size>200000)throw Error('월간 JSON 파일은 200KB 이하여야 합니다.');
  const pack=file?JSON.parse(await file.text()):await (await fetch(basePack)).json();
  if(!Array.isArray(pack.entries))throw Error('JSON에 entries 배열이 필요합니다.');
  const explicit=pack.entries.some(row=>row.date);
  if(explicit&&!pack.entries.every(row=>row.date))throw Error('날짜를 지정할 때는 모든 문항에 date가 필요합니다.');
  if(!pack.entries.length||pack.entries.length>31)throw Error('월간 자료는 1~31건만 등록할 수 있습니다.');
  const dates=explicit?pack.entries.map(row=>row.date):weekdays($('start').value,pack.entries.length);
  const occupied=dates.find(date=>entryForDate(date));
  if(occupied&&!textOnly)throw Error(occupied+'에 이미 등록된 퀴즈가 있습니다.');
  const rows=pack.entries.map((row,i)=>{
    const date=dates[i], current=entryForDate(date);
    if(current&&textOnly){
      return {...current,question:row.question,answer:row.answer,explanation:row.explanation};
    }
    return {...row,date,theme:themeFor(row.theme,i),art:undefined,answerArt:undefined};
  });
  const entries=mergeEntries(config.entries,rows);
  // Preserve all existing non-text fields exactly when updating a date.
  const savedEntries=textOnly?entries.map(row=>{
    const current=entryForDate(row.date);
    if(!current||!dates.includes(row.date))return row;
    const {question,answer,explanation}=row;
    return {...current,question,answer,explanation};
  }):entries;
  const answers=textOnly?new Map():batchAssignments(rows,answerFiles,'answerImageFile');
  if(answerFiles.length&&answers.size!==rows.length)throw Error('모든 퀴즈 날짜에 정답 이미지를 한 장씩 연결하세요.');
  await saveWithArt(savedEntries,textOnly?[]:batchAssignments(rows,files),answers);
  $('batch-art').value='';$('batch-answer-art').value='';
  $('text-only').checked=false;
});
submit('entry',async()=>{
  const date=$('date').value, current=entryForDate(date);
  const text=Object.fromEntries(quizFields.map(id=>[id,$(id).value]));
  const row={...current,...text,date,enabled:$('enabled').checked};
  await saveWithArt(mergeEntries(config.entries,[row]),[]);
});
submit('entry-image',async()=>{
  const date=$('date').value, current=entryForDate(date);
  if(!current)throw Error('이 날짜의 퀴즈를 먼저 등록하세요.');
  const file=$('entry-art').files[0];
  const clear=$('clear-art').checked;
  if(file&&clear)throw Error('이미지 교체 또는 연결 해제 중 하나를 선택하세요.');
  if(!file&&!clear)throw Error('저장할 홍보 이미지 파일을 선택하세요.');
  const row={...current};
  if(clear)delete row.art;
  const entries=config.entries.map(entry=>entry.date===date?row:entry);
  await saveWithArt(entries,file?[[date,file]]:[]);
});
submit('entry-answer-image',async()=>{
  const date=$('date').value;
  if(!entryForDate(date))throw Error('이 날짜의 퀴즈를 먼저 등록하세요.');
  const file=$('entry-answer-art').files[0];
  if(!file)throw Error('저장할 정답·해설 이미지 파일을 선택하세요.');
  await saveWithArt(config.entries.map(row=>row.date===date?{...row}:row),[],[[date,file]]);
});
async function renderCard(entry,date){
  const run=++drawing, preview=$('card');
  $('download').disabled=true;
  preview.hidden=true;preview.removeAttribute('src');
  if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}
  selectedCard=entry||null;
  $('copy').disabled=!selectedCard;
  const key=assetKey(entry?.art);
  $('card-date').textContent=date?date+' · '+(key?'홍보 이미지 등록':'홍보 이미지 미등록'):'게시일을 선택하세요.';
  if(!key)return;
  const {data,error}=await assetStore.download(key);
  if(run!==drawing)return;
  if(error){$('card-date').textContent+=' · 이미지를 불러오지 못했습니다.';return;}
  objectUrl=URL.createObjectURL(new Blob([data],{type:artworkType(key)}));
  preview.src=objectUrl;
  preview.hidden=false;
  $('download').disabled=false;
}
async function renderToday(){
  const request=++todayRequest;
  const today=labelDate.format(new Date());
  if(!config.visible)return selectDate(activeEntry(config.entries)?.date||today);
  // Use the same publication clock and selection as the customer homepage.
  const {data,error}=await client.rpc('harmony_quiz_current',{p_reveal:false,p_day:null});
  if(request!==todayRequest)return;
  if(error){
    note('고객 게시 퀴즈를 확인할 수 없습니다.');
    return;
  }
  return selectDate(data?.date||today);
}
$('today').onclick=()=>void renderToday().catch(error=>note(error.message));
$('download').onclick=()=>{
  if(!selectedCard||!objectUrl)return;
  const link=document.createElement('a');
  link.download='kkomi-quiz-'+selectedCard.date+'.'+selectedCard.art.split('.').at(-1);
  link.href=objectUrl;
  link.click();
};
$('copy').onclick=async()=>{
  const url=new URL('/#daily-quiz',location.origin);
  if(selectedCard)url.searchParams.set('quiz',selectedCard.date);
  try{await navigator.clipboard.writeText(url.href);note('홈페이지 링크를 복사했습니다.');}
  catch{note(url.href);}
};
try{
  const {data,error}=await client.auth.getUser();
  if(error||data?.user?.app_metadata?.harmony_admin!==true)throw Error('관리자 로그인이 필요합니다.');
  await load();
  $('start').value=weekdays(labelDate.format(new Date()),1)[0];
  $('workspace').hidden=false;
  note('저장된 퀴즈를 불러왔습니다.');
}catch(error){note(error.message);}
