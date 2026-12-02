import {createClient,isMissing} from './production-storage.js';
import {pages,bannerPresentation,safeUrl,isLegacySpecial} from '../banner-fields.js';
import {bannerCard} from '../banner-view.js';

const $=id=>document.getElementById(id);
const client=createClient();
const store=client.storage.from('gallery');
const path='inventory/promo-banner.json';
const form=$('banner-form'), status=$('status'), controls=$('controls');
let snapshot, records=[], selected=null, busy=false, dirty=false, loaded=false;

async function requireAdmin(){
  const {data,error}=await client.auth.getUser();
  if(error||data?.user?.app_metadata?.harmony_admin!==true)throw Error('관리자 권한이 필요합니다.');
}
async function read(){
  const {data,error}=await store.download(path,{}, {cache:'no-store'});
  if(error){
    if(isMissing(error))return {raw:null,document:{version:2,banners:[]}};
    throw Error(error.message);
  }
  const raw=await data.text();
  const parsed=JSON.parse(raw);
  const document=Array.isArray(parsed)?{version:2,banners:parsed}:parsed;
  if(!document||!Array.isArray(document.banners))throw Error('기존 배너 데이터 형식을 확인해 주세요.');
  return {raw,document};
}
function field(name){return form.elements.namedItem(name);}
function draft(){
  const current=records.find(b=>b.id===selected)||{};
  const config=Object.fromEntries(['fontSize','mobileSize','weight','color','background','buttonColor','buttonBackground','button','href'].map(name=>[name,field(name).value]));
  config.locations=[...$('locations').querySelectorAll('input:checked')].map(node=>node.value);
  const category=config.locations.find(place=>place!=='home')||current.category||'newcars';
  const record={...current,title:field('title').value.trim(),subtitle:field('subtitle').value.trim(),category,integrated:config};
  return {...record,integrated:bannerPresentation(record)};
}
function paintPreview(){
  const card=bannerCard(draft());
  card.querySelectorAll('a').forEach(link=>link.removeAttribute('href'));
  $('preview').replaceChildren(card);
}
function fill(record){
  selected=record?.id??null;
  dirty=false;
  const config=bannerPresentation(record||{});
  field('title').value=record?.title||'';
  field('subtitle').value=record?.subtitle||'';
  for(const name of ['fontSize','mobileSize','weight','color','background','buttonColor','buttonBackground','button','href']) field(name).value=config[name];
  for(const checkbox of $('locations').querySelectorAll('input')) checkbox.checked=config.locations.includes(checkbox.value);
  $('toggle').hidden=!record;
  $('toggle').textContent=record?.visible===false?'재게시':'숨김';
  $('delete').hidden=!record;
  paintPreview();
}
function button(label,run,title=label){
  const node=document.createElement('button');
  node.type='button';node.textContent=label;node.onclick=run;node.title=title;
  return node;
}
function list(){
  const editable=records.filter(b=>!isLegacySpecial(b));
  $('items').replaceChildren(...editable.map((b,index)=>{
    const row=document.createElement('li');
    row.className='banner-list-row';
    const details=document.createElement('div');
    details.className='banner-list-details';
    const edit=button(b.title||'제목 없는 배너',()=>{if(!dirty||confirm('편집 중인 내용을 버릴까요?'))fill(b);});
    edit.className='banner-list-title';
    const information=document.createElement('div');
    information.className='banner-list-info';
    const state=document.createElement('span');
    state.className='banner-list-state';
    state.dataset.visible=String(b.visible!==false);
    state.textContent=b.visible===false?'숨김':'게시 중';
    const locations=document.createElement('span');
    const labels=bannerPresentation(b).locations.map(place=>pages.get(place));
    locations.textContent='게시 위치: '+(labels.join(' · ')||'없음');
    information.append(state,locations);
    details.append(edit,information);
    const order=document.createElement('div');
    order.className='banner-list-order';
    row.append(details,order);
    for(const [offset,label] of [[-1,'위로'],[1,'아래로']]){
      const target=editable[index+offset];
      const move=button(label,()=>action(async()=>{
        if(dirty)throw Error('편집 중인 내용을 먼저 저장해 주세요.');
        const next=[...records],a=next.indexOf(b),c=next.indexOf(target);
        [next[a],next[c]]=[next[c],next[a]];
        await persist(next);list();
      }),b.title+' '+label);
      move.disabled=!target;
      order.append(move);
    }
    return row;
  }));
}
async function load(){
  loaded=false;
  await requireAdmin();
  snapshot=await read();
  records=snapshot.document.banners;
  loaded=true;
  list();fill(records.find(b=>b.id===selected&&!isLegacySpecial(b))||null);
  status.textContent='저장된 배너를 불러왔습니다.';
}
async function persist(next){
  if(!loaded)throw Error('저장된 배너를 다시 불러와 주세요.');
  const save=async()=>{
    await requireAdmin();
    const current=await read();
    if(current.raw!==snapshot.raw)throw Error('다른 관리자가 수정했습니다. 다시 불러온 후 편집해 주세요.');
    const document={...current.document,banners:next,updatedAt:new Date().toISOString()};
    const raw=JSON.stringify(document);
    const {error}=await store.upload(path,new Blob([raw],{type:'application/json'}),{upsert:current.raw!==null,contentType:'application/json',cacheControl:'0'});
    if(error)throw Error(error.message);
    const confirmed=await read();
    if(confirmed.raw!==raw){loaded=false;throw Error('저장 직후 다른 변경이 감지됐습니다. 다시 불러와 주세요.');}
    snapshot=confirmed;records=confirmed.document.banners;
    status.textContent='저장 후 불러오기 확인 완료';
  };
  if(navigator.locks)await navigator.locks.request('harmony-promo-banner',save);
  else await save();
}
async function action(run){
  if(busy)return;
  busy=true;status.textContent='처리 중…';
  const elements=[...controls.querySelectorAll('button,input,select')];
  const states=elements.map(el=>el.disabled);
  elements.forEach(el=>el.disabled=true);
  try{await run();}
  catch(error){status.textContent='처리 실패 · '+error.message;}
  finally{elements.forEach((el,i)=>el.disabled=states[i]);busy=false;}
}
for(const [name,label] of pages){
  const wrapper=document.createElement('label'), box=document.createElement('input');
  box.type='checkbox';box.value=name;wrapper.append(box,label);$('locations').append(wrapper);
}
$('reload').onclick=()=>{if(!dirty||confirm('편집 중인 내용을 버릴까요?'))void action(load);};
$('new').onclick=()=>{if(!dirty||confirm('편집 중인 내용을 버릴까요?'))fill(null);};
form.addEventListener('input',()=>{dirty=true;status.textContent='편집 중 · 저장 버튼으로 반영';paintPreview();});
form.onsubmit=event=>{
  event.preventDefault();
  void action(async()=>{
    const entry=draft();
    if(!entry.title||!entry.integrated.locations.length)throw Error('제목과 게시 위치를 설정해 주세요.');
    if(isLegacySpecial(entry))throw Error('기존 전용 배너 메뉴에서 관리해 주세요.');
    if(field('href').value.trim()&&!safeUrl(field('href').value))throw Error('링크는 사이트 상대 경로 또는 HTTPS 주소를 사용해 주세요.');
    const next=selected?records.map(b=>b.id===selected?entry:b):[...records,{...entry,id:'integrated-'+crypto.randomUUID(),visible:true}];
    const id=selected||next.at(-1).id;
    await persist(next);list();fill(records.find(b=>b.id===id));
  });
};
$('toggle').onclick=()=>void action(async()=>{
  if(dirty)throw Error('편집 중인 내용을 먼저 저장해 주세요.');
  const current=records.find(b=>b.id===selected);
  if(!current)return;
  const id=selected;
  await persist(records.map(b=>b.id===id?{...b,visible:b.visible===false}:b));
  list();fill(records.find(b=>b.id===id));
});
$('delete').onclick=()=>{
  if(!selected||!confirm('선택한 배너를 삭제할까요?'))return;
  void action(async()=>{await persist(records.filter(b=>b.id!==selected));list();fill(null);});
};
try{
  await requireAdmin();
  controls.hidden=false;
  await action(load);
}catch(error){status.textContent=error.message;}
