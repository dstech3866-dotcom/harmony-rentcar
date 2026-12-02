import {createClient} from '/admin/production-storage.js';
import {initial,mascot,linkTargets,mergeEntries,weekdays,activeEntry,styleOf,safeLink,safeImage,artworkBucket,artworkTypes,artworkType} from './shared.js';

const client=createClient();
const $=id=>document.getElementById(id);
const note=message=>{$('status').textContent=message;};
import {themeFor,assetKey} from './themes.js';
const assetStore=client.storage.from(artworkBucket);
const basePack=new URL('./month-pack.json',import.meta.url);
const labelDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
let config, revision, replacementImage, imageJob, drawing=0, selectedCard, objectUrl;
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
  await renderToday();
}
async function refreshHistory(){
  const {data,error}=await client.from('harmony_quiz_views').select('day,total');
  const counts=new Map((data||[]).map(row=>[row.day,row.total]));
  $('count-note').textContent=error?'확인 횟수를 불러오지 못했습니다.':'횟수는 정답 확인 요청 수입니다.';
  $('history').replaceChildren(...[...config.entries].reverse().map(row=>{
    const li=document.createElement('li'), text=document.createElement('span'), edit=document.createElement('button');
    text.textContent=row.date+' · '+(row.enabled===false?'숨김':'게시')+' · '+(error?'—':counts.get(row.date)||0)+'회 · '+row.question;
    edit.type='button';edit.textContent='수정';
    edit.onclick=()=>{
      for(const id of ['date','question','answer','explanation'])$(id).value=row[id]||'';
      $('enabled').checked=row.enabled!==false;
      $('entry-art').value='';$('clear-art').checked=false;
      $('question').focus();
      void renderCard(row);
    };
    li.append(edit,text);
    return li;
  }));
}
async function save(next){
  const {data,error}=await client.from('harmony_quiz').update({config:next,revision:revision+1}).eq('id',1).eq('revision',revision).select('revision').maybeSingle();
  if(error)throw Error(error.message);
  if(!data)throw Error('다른 세션의 저장이 감지됐습니다. 새로고침 후 다시 시도하세요.');
  config=next;
  revision=data.revision;
  $('mascot-preview').src=safeImage(config.image);
  await refreshHistory();
  await renderToday();
  note('저장 완료 · 고객 홈페이지에 반영됩니다.');
}
function submit(id,run){
  $(id).onsubmit=async event=>{
    event.preventDefault();
    const buttons=[...$('workspace').querySelectorAll('button.primary')];
    if(buttons.some(b=>b.disabled))return;
    buttons.forEach(b=>b.disabled=true);
    note('저장 중…');
    try{await run();}
    catch(error){note('저장 실패 · '+error.message);}
    finally{buttons.forEach(b=>b.disabled=false);}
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
async function saveWithArt(entries,assignments){
  // Validate and decode the entire batch before any upload.
  const files=[];
  for(const [date,file] of assignments)files.push([date,await prepareArt(file)]);
  const uploaded=[];
  try{
    for(const [date,{file,extension}] of files){
      const key=crypto.randomUUID()+'.'+extension;
      const {error}=await assetStore.upload(key,file,{contentType:file.type,upsert:false});
      if(error)throw Error('홍보 이미지 저장 실패 · '+error.message);
      uploaded.push(key);entries.find(row=>row.date===date).art=key;
    }
    await save({...config,entries});
  }catch(error){
    // A lost response can occur after a successful write. Keep any uploaded
    // assets until their reference status can be checked on a fresh read.
    throw Error(error.message+(uploaded.length?' · 저장 상태를 확인하려면 새로고침하세요.':''));
  }
}
function batchAssignments(rows,files){
  const byName=new Map();
  for(const file of files){
    if(byName.has(file.name))throw Error('같은 이름의 이미지 파일이 두 개 있습니다.');
    byName.set(file.name,file);
  }
  const selected=new Map();
  for(const row of rows){
    const exact=[...byName.keys()].filter(name=>name.replace(/\.[^.]+$/,'')===row.date);
    if(!row.imageFile&&exact.length>1)throw Error(row.date+'에 해당하는 이미지가 두 개 이상입니다.');
    const name=row.imageFile||exact[0];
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
  if($('art-only').checked){
    if(file)throw Error('이미지만 교체할 때는 JSON 없이 날짜형 이미지 파일을 선택하세요.');
    const files=$('batch-art').files;
    if(!files.length||files.length>31)throw Error('교체할 이미지 1~31장을 선택하세요.');
    const entries=structuredClone(config.entries);
    await saveWithArt(entries,batchAssignments(entries,files));
    $('batch-art').value='';
    return;
  }
  if(file?.size>200000)throw Error('월간 JSON 파일은 200KB 이하여야 합니다.');
  const pack=file?JSON.parse(await file.text()):await (await fetch(basePack)).json();
  if(!Array.isArray(pack.entries))throw Error('JSON에 entries 배열이 필요합니다.');
  const explicit=pack.entries.some(row=>row.date);
  if(explicit&&!pack.entries.every(row=>row.date))throw Error('날짜를 지정할 때는 모든 문항에 date가 필요합니다.');
  if(!pack.entries.length||pack.entries.length>31)throw Error('월간 자료는 1~31건만 등록할 수 있습니다.');
  const dates=explicit?pack.entries.map(row=>row.date):weekdays($('start').value,pack.entries.length);
  const occupied=dates.find(date=>config.entries.some(row=>row.date===date));
  if(occupied)throw Error(occupied+'에 이미 등록된 퀴즈가 있습니다.');
  const rows=pack.entries.map((row,i)=>({...row,date:dates[i],theme:themeFor(row.theme,i),art:undefined}));
  const entries=mergeEntries(config.entries,rows);
  await saveWithArt(entries,batchAssignments(rows,$('batch-art').files));
  $('batch-art').value='';
});
submit('entry',async()=>{
  const row=Object.fromEntries(['date','question','answer','explanation','enabled'].map(id=>[id,id==='enabled'?$(id).checked:$(id).value]));
  const current=config.entries.find(x=>x.date===row.date);
  const file=$('entry-art').files[0];
  if(file&&$('clear-art').checked)throw Error('이미지 교체 또는 연결 해제 중 하나를 선택하세요.');
  row.theme=current?.theme;row.story=current?.story;
  row.art=$('clear-art').checked?undefined:current?.art;
  const entries=mergeEntries(config.entries,[row]);
  await saveWithArt(entries,file?[[row.date,file]]:[]);
  $('entry-art').value='';$('clear-art').checked=false;
});
async function renderCard(entry){
  const run=++drawing, preview=$('card');
  $('download').disabled=true;
  preview.hidden=true;preview.removeAttribute('src');
  if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}
  selectedCard=entry||null;
  const key=assetKey(entry?.art);
  $('card-date').textContent=entry?entry.date+' 게시분 · '+(key?'등록된 홍보 이미지 원본':'등록된 홍보 이미지가 없습니다.'):'현재 발송할 퀴즈가 없습니다.';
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
  if(!config.visible)return renderCard(activeEntry(config.entries));
  // Use the same publication clock and selection as the customer homepage.
  const {data,error}=await client.rpc('harmony_quiz_current',{p_reveal:false,p_day:null});
  if(error){
    await renderCard(null);
    $('card-date').textContent='고객 게시 퀴즈를 확인할 수 없습니다.';
    return;
  }
  return renderCard(data?config.entries.find(entry=>entry.date===data.date):null);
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
