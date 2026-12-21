import {datePalette} from '/kakao-kkomi/weekly.mjs';
import {createClient,imageBase} from '/admin/production-storage.js';
import {readMetadata,updateMetadata,validPath} from '/kakao-kkomi/store.js';
import {composeBanner,drawInventoryDate,isInventoryArtwork,inventoryArtHeight,inventoryDateHeight} from '/kakao-kkomi/compose.js';
import {commonFrom,stockSettings} from './media.js';
import {weeklyEditor} from './weekly-media.js';
const home = 'https://euphonious-babka-a95f32.netlify.app/';
const directions = ['horizontal', 'vertical'];
// The two daily generators paint these date pills on the default artwork.
const dailyArtwork = {
  horizontal:{pill:[218,542,764,78,35],buttonTop:400,buttonBottom:534},
  vertical:{pill:[251,1289,687,88,25],buttonTop:1170,buttonBottom:1312}
};
const palette = datePalette;
const legacyPalette = ['#20395b', '#674590', '#146b71', '#954628', '#31378e'];
const backgrounds = {spring:'#f9e4eb',summer:'#c9eef4',fall:'#f2dbbf',winter:'#dae8fa'};
const byId = id => document.getElementById(id);
const form = byId('fields');
const defaults = direction => ({
  title:'하모니렌트카 신차·중고차 재고현황', description:'신차 및 중고차 재고현황을 확인하세요.',
  button:'홈페이지 바로가기',imageLink:home,buttonLink:home,showDescription:true,showButton:true,
  image:'',originalHasDate:false,autoDate:true,dateSize:4,dateWeight:'700',dateColor:'#ffffff',dateX:50,
  dateY:direction==='vertical'?84:92, showDog:false,dogWidth:26,dogX:4,dogY:24,
  season:'',colors:[...palette]
});
const client=createClient();
const configTable='harmony_kakao_share_settings';
let revision=null, metadata, common, storedSettings, saving=false, linkDirty=false, weeklyDirty=false;
let previewVersion=0, previewURL, previewDay, previewQueued=false;
const decodedImages=new Map();
const photoReads=new WeakMap();
let editVersion=0, savedVersion=0, pendingFiles=0, shareVersion=0;
const draft=Object.fromEntries(directions.map(d=>[d,defaults(d)]));
async function readShared(){
  const {data,error}=await client.from(configTable).select('revision,settings').eq('id',1).maybeSingle();
  if(error||!data)throw Error(error?.message||'관리자 공용 설정을 불러올 수 없습니다.');
  return data;
}
const localImage = direction => direction==='vertical'?'/kakao-vertical-daily/latest.jpg':'/kakao-daily/latest.jpg';
const kst = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'full'});
const dateParts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
function kstDay(date){
  const parts=dateParts.formatToParts(date).filter(part=>part.type!=='literal');
  const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));
  return [values.year,values.month,values.day].join('-');
}
const safeURL = value => {
  try { const url=new URL(value); return /^https?:$/.test(url.protocol)?url.href:null; } catch { return null; }
};
const announce = text => { byId('status').textContent=text; };
const current = () => draft[byId('editing').value];
const weekly=weeklyEditor({announce,changed(isEdit=true){
  if(isEdit){weeklyDirty=true;edited();}
  else render();
}});

const imageFile = file => new Promise((resolve,reject)=>{
  if(!file || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size>1500000){reject(Error('JPG·PNG·WebP 파일을 1.5MB 이하로 선택하세요.'));return;}
  const reader=new FileReader();
  reader.onload=()=>loadImage(reader.result).then(()=>resolve(reader.result),()=>reject(Error('이미지 파일을 열 수 없습니다.')));
  reader.onerror=()=>reject(Error('이미지 파일을 읽을 수 없습니다.'));
  reader.readAsDataURL(file);
});
function sync(){
  const data=current();
  for(const field of form.querySelectorAll('[name]')){
    if(field.type==='checkbox')field.checked=data[field.name];else field.value=data[field.name];
  }
  render();
}
function publishPreview(blob,error=false,day=''){
  const image=byId('image');
  const previousURL=previewURL;
  previewURL=blob?URL.createObjectURL(blob):null;
  if(previewURL)image.src=previewURL;
  else image.removeAttribute('src');
  image.hidden=!previewURL;
  image.dataset.date=day;
  if(previousURL)URL.revokeObjectURL(previousURL);
  byId('preview-status').textContent=error?'공유 미리보기를 만들 수 없습니다.':'';

}
function renderCopy(data){
  byId('art').href=byId('preview-mode').value==='link'?home:(safeURL(data.imageLink)||home);
  byId('title').textContent=byId('preview-mode').value==='link'?'하모니렌트카 신차·중고차 재고현황':data.title;
  byId('description').textContent=data.description;
  byId('description').hidden=!data.showDescription||byId('preview-mode').value==='link';
  byId('button').textContent=data.button;
  byId('button').hidden=!data.showButton||byId('preview-mode').value==='link';
  const buttonLink=safeURL(data.buttonLink)||home;
  byId('button').href=buttonLink;

}
function render(){
  renderCopy(current());
  previewVersion++;
  queuePreview();
}
function queuePreview(){
  if(!common||previewQueued||pendingFiles)return;
  previewQueued=true;
  requestAnimationFrame(updatePreview);
}
async function updatePreview(){
  const version=previewVersion;
  try{
    if(pendingFiles)return;
    const direction=byId('editing').value;
    const now=new Date();
    previewDay=kstDay(now);
    if(!previewURL)byId('preview-status').textContent='공유 미리보기를 만드는 중입니다.';
    try{
      let file;
      if(byId('preview-mode').value==='link'){
        const canvas=document.createElement('canvas');
        await composeBanner(canvas,await weekly.preview(now),
          stockSettings(metadata.kkomi,common,draft.horizontal),now);
        file=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg'));
      }else{
        ({file}=await artwork({...cardData(direction),image:await weekly.preview(now),originalHasDate:false},direction,now,()=>version===previewVersion));
      }
      if(file&&version===previewVersion)publishPreview(file,false,kstDay(now));
    }catch{
      if(version===previewVersion)publishPreview(null,true);
    }
  }finally{
    previewQueued=false;
    if(version!==previewVersion)queuePreview();
  }
}
function edited(affectsImage=true){
  editVersion++;
  clearPrepared();
  if(affectsImage)render();
  else renderCopy(current());
}
async function readPhoto(input,target,apply){
  const file=input.files[0];
  if(!file)return;
  if(!photoReads.has(target))photoReads.set(target,new WeakMap());
  const reads=photoReads.get(target);
  const read={};
  reads.set(input,read);
  pendingFiles++;
  byId('save').disabled=true;
  edited();
  try{
    const value=await imageFile(file);
    if(reads.get(input)===read)apply(target,value);
  }catch(error){announce(error.message);}
  finally{
    pendingFiles--;
    if(!pendingFiles&&!saving&&revision!==null)byId('save').disabled=false;
    void render();
  }
}
byId('editing').onchange=()=>{clearPrepared();sync();};
byId('sending').onchange=()=>edited(false);
byId('preview-mode').onchange=()=>{render();};
function updateField(event){
  const field=event.target;
  if(!field.name)return;
  const value=field.type==='checkbox'?field.checked:field.value;
  if(current()[field.name]===value)return;
  current()[field.name]=value;
  if(byId('editing').value==='horizontal'&&['dogX','dogY','dogWidth'].includes(field.name))linkDirty=true;
  edited(!['title','description','button','imageLink','buttonLink','showDescription','showButton'].includes(field.name));
}
form.addEventListener('input',updateField);
form.addEventListener('change',updateField);
form.onsubmit=event=>event.preventDefault();
function cardData(direction,settings=null){
  const card=settings?{...defaults(direction),...settings[direction]}:draft[direction];
  const media=settings?commonFrom(settings,metadata):common;
  const key=validPath(settings?.common?.representative)?settings.common.representative:'';
  return {...card,...media,image:key?imageBase+key:card.image,originalHasDate:key?false:card.originalHasDate};
}
for(const [id,key] of [['show-dog','showDog'],['weekday-colors','weekdayColors'],['season','season']]){
  byId(id).onchange=event=>{
    linkDirty=true;
    common[key]=event.target.type==='checkbox'?event.target.checked:event.target.value;
    edited();
  };
}
byId('dog-photo').onchange=event=>readPhoto(event.target,common,(_,value)=>{
  if(value.length>466000){announce('공유용 꼬미 사진을 350KB 이하로 선택하세요.');return;}
  common.photo=value;
  linkDirty=true;
});
byId('copy-link').onclick=async()=>{
  if(!metadata)return;
  if(weeklyDirty||linkDirty){announce('변경한 설정을 먼저 저장해 주세요.');return;}
  const button=byId('copy-link');
  const today=kstDay(new Date());
  const revisionStamp=String(metadata.updatedAt||'').replace(/[^A-Za-z0-9]/g,'').slice(0,60);
  const url=new URL(home);
  url.searchParams.set('kakao',[today,revisionStamp,'wide2',Date.now()].join('-'));
  button.disabled=true;
  try{
    const path=metadata.weekly?'/.netlify/functions/kakao-weekly':'/kakao-daily/latest.jpg';
    const response=await fetch(path+'?preview='+crypto.randomUUID(),{cache:'no-store'});
    if(!response.ok)throw Error('일반 링크 이미지를 읽지 못했습니다.');
    if(metadata.weekly){
      if(response.headers.get('X-Harmony-Kakao-Day')!==today||
        response.headers.get('X-Harmony-Kakao-Revision')!==revisionStamp){
        throw Error('일반 링크 이미지 설정이 바뀌었습니다. 새로고침 후 다시 눌러 주세요.');
      }
    }else{
      const image=await response.blob();
      const prefix=new TextDecoder().decode(await image.slice(0,2048).arrayBuffer());
      if(!prefix.includes('HARMONY-KAKAO:'+today+':'+revisionStamp)){
        throw Error('현재 설정의 일반 링크 이미지를 생성 중입니다. 완료 후 다시 눌러 주세요.');
      }
    }
    try{await navigator.clipboard.writeText(url.href);announce('일반 공유 링크를 복사했습니다.');}
    catch{announce(url.href);}
  }catch(error){announce(error.message);}
  finally{button.disabled=false;}
};
byId('save').onclick=async()=>{
  if(revision===null){announce('공용 설정을 불러온 뒤 저장할 수 있습니다.');return;}
  if(saving||weekly.pending()||pendingFiles){announce('사진을 모두 읽은 뒤 저장해 주세요.');return;}
  const savingVersion=editVersion;
  for(const key of directions){
    if(!safeURL(draft[key].imageLink)||!safeURL(draft[key].buttonLink)){
      announce((key==='vertical'?'세로형':'가로형')+' 연결 주소를 http:// 또는 https://로 입력하세요.');return;
    }
  }
  const settings=structuredClone({...storedSettings,...draft,common,sending:byId('sending').value});
  if(new Blob([JSON.stringify(settings)]).size>6400000){announce('공용 저장 한도를 초과했습니다. 사진 파일 용량을 줄여 주세요.');return;}
  saving=true;
  const controls=Array.from(document.querySelectorAll('input,select,button')).filter(el=>!el.disabled);
  controls.forEach(el=>{el.disabled=true;});
  let linkSaved=false, cardSaved=false;
  try{
    const currentRow=await readShared();
    if(currentRow.revision!==revision)throw Error('팀원이 먼저 변경했습니다. 새로고침해 최신값을 확인해 주세요.');
    if(!metadata.weekly||weeklyDirty||linkDirty){
      const kkomi=stockSettings(metadata.kkomi,common,draft.horizontal);
      const next=await weekly.stage(client,kkomi,linkDirty);
      metadata=await updateMetadata(client,{weekly:next,kkomi},metadata.updatedAt);
      weekly.commit(next);
      weeklyDirty=false;
      linkSaved=true;
      linkDirty=false;
    }
    const {data,error}=await client.from(configTable).update({
      settings,revision:revision+1,updated_at:new Date().toISOString()
    }).eq('id',1).eq('revision',revision).select('revision').maybeSingle();
    if(error||!data)throw Error(error?.message||'팀원이 먼저 변경했습니다. 새로고침해 최신값을 확인해 주세요.');
    revision=data.revision;
    storedSettings=settings;
    savedVersion=savingVersion;
    cardSaved=true;
    clearPrepared();
    announce('설정을 저장했습니다.');
  }catch(error){
    announce(cardSaved?'설정 저장 완료 · 일반 링크 갱신 요청 실패: '+error.message:
      (linkSaved?'일반 링크 설정만 저장됨 · 카드 저장 실패: ':'저장 실패 · ')+error.message);
  }finally{
    saving=false;
    controls.forEach(el=>{el.disabled=false;});
    render();
  }
};
for(const type of ['pc','mobile'])byId(type).onclick=()=>{
  byId('card').classList.toggle('mobile',type==='mobile');
  for(const mode of ['pc','mobile'])byId(mode).setAttribute('aria-pressed',String(type===mode));
};
const shareButton=byId('share');
const linkFor = value => {
  const url=safeURL(value);
  if(!url||new URL(url).origin!==new URL(home).origin)throw Error('카카오 공유 연결 주소는 등록된 하모니렌트카 운영 주소를 사용하세요.');
  return {webUrl:url,mobileWebUrl:url};
};
function loadImage(src){
  if(decodedImages.has(src))return decodedImages.get(src);
  const image=new Image();
  if(/^https?:/.test(src))image.crossOrigin='anonymous';
  image.src=src;
  const decoded=image.decode().then(()=>image).catch(error=>{
    if(decodedImages.get(src)===decoded)decodedImages.delete(src);
    throw error;
  });
  if(decodedImages.size>=6)decodedImages.delete(decodedImages.keys().next().value);
  decodedImages.set(src,decoded);
  return decoded;
}
function dayIndex(date){
  const day=new Date(kstDay(date)+'T00:00:00Z').getUTCDay();
  return day===0||day===6?4:day-1;
}
async function artwork(data,direction,date,isCurrent=()=>true){
  const index=dayIndex(date);
  const [base,photo]=await Promise.all([
    loadImage(data.image||localImage(direction)),
    data.showDog?loadImage(data.photo||'/kakao-kkomi/portrait.webp'):null
  ]);
  if(!isCurrent())return {};
  const canvas=document.createElement('canvas');
  canvas.width=1200;
  const showDate=data.autoDate&&!(data.image&&data.originalHasDate);
  const exactArtwork=direction==='horizontal'&&Boolean(data.image)&&isInventoryArtwork(base);
  canvas.height=exactArtwork?inventoryArtHeight+(showDate?inventoryDateHeight:0):direction==='vertical'?1600:630;
  const width=canvas.width,height=canvas.height;
  const size=Math.min(width*Number(data.dateSize)/100,height*.18);
  const bandHeight=size*1.28;
  const strip=exactArtwork&&showDate?inventoryDateHeight:data.image&&showDate?Math.max(height*.10,bandHeight):0;
  const contentHeight=height-strip;
  const ctx=canvas.getContext('2d'),season=backgrounds[data.season];
  ctx.fillStyle=season||'#fff';
  ctx.fillRect(0,0,width,height);
  const fullBleedHorizontal=direction==='horizontal'&&Boolean(data.image)&&showDate;
  let x,y,w,h;
  if(exactArtwork){
    ctx.drawImage(base,0,0);
  }else if(fullBleedHorizontal){
    // Cover the horizontal card's image area without stretching; crop only the
    // vertical overflow so no seasonal/pink side gutters remain.
    const cover=Math.max(width/base.naturalWidth,contentHeight/base.naturalHeight);
    const drawWidth=base.naturalWidth*cover,drawHeight=base.naturalHeight*cover;
    ctx.globalAlpha=season?.83:1;
    ctx.drawImage(base,(width-drawWidth)/2,(contentHeight-drawHeight)/2,drawWidth,drawHeight);
    ctx.globalAlpha=1;
  }else{
    const scale=Math.min(width/base.naturalWidth,contentHeight/base.naturalHeight);
    w=base.naturalWidth*scale; h=base.naturalHeight*scale;
    x=(width-w)/2; y=(contentHeight-h)/2;
    ctx.globalAlpha=season?.83:1;
    ctx.drawImage(base,x,y,w,h);
    ctx.globalAlpha=1;
  }
  const template=!data.image&&showDate?dailyArtwork[direction]:null;
  if(template){
    const [pillX,pillY,pillWidth,pillHeight,radius]=template.pill;
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(w/width,h/height);
    ctx.beginPath();
    ctx.roundRect(pillX,pillY,pillWidth,pillHeight,radius);
    ctx.fillStyle='#0a1a38';
    ctx.fill();
    ctx.restore();
  }
  if(photo){
    const dogWidth=width*Number(data.dogWidth)/100;
    ctx.drawImage(photo,width*Number(data.dogX)/100,contentHeight*Number(data.dogY)/100,dogWidth,dogWidth*photo.naturalHeight/photo.naturalWidth);
  }
  const dateBackground=data.weekdayColors?(data.colors?.every((color,i)=>color===legacyPalette[i]) && data.colors.length===legacyPalette.length ? palette[index] : data.colors?.[index]||palette[index]):'#20395b';
  if(showDate&&exactArtwork){
    drawInventoryDate(ctx,kst.format(date),{background:dateBackground,color:data.dateColor,weight:data.dateWeight,size});
  }else if(showDate){
    ctx.font=data.dateWeight+' '+size+'px system-ui, sans-serif';
    const label=kst.format(date);
    const bandWidth=fullBleedHorizontal?width:Math.min(width,ctx.measureText(label).width+size);
    const left=fullBleedHorizontal?0:Math.max(0,Math.min(width-bandWidth,width*Number(data.dateX)/100-bandWidth/2));
    // Keep the default date in the reserved footer on uploaded artwork.
    const defaultY=direction==='vertical'?84:92;
    const centerY=strip?contentHeight+strip/2+height*(Number(data.dateY)-defaultY)/100:height*Number(data.dateY)/100;
    let top=Math.max(0,Math.min(height-bandHeight,centerY-bandHeight/2));
    if(template){
      const buttonTop=y+h*template.buttonTop/height;
      const buttonBottom=y+h*template.buttonBottom/height;
      if(top<buttonBottom&&top+bandHeight>buttonTop){
        const above=buttonTop-bandHeight;
        const below=Math.min(height-bandHeight,buttonBottom);
        top=below>=buttonBottom&&below-top<=top-above?below:above;
      }
    }
    ctx.fillStyle=dateBackground;
    ctx.fillRect(left,top,bandWidth,bandHeight);
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillStyle=data.dateColor;
    ctx.fillText(label,left+bandWidth/2,top+bandHeight/2,bandWidth-12);
  }
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.88));
  if(!blob)throw Error('공유 이미지를 만들지 못했습니다.');
  return {file:new File([blob],'harmony-'+direction+'.jpg',{type:blob.type}),width,height};
}
let prepared;
function clearPrepared(){
  shareVersion++;
  prepared=undefined;
  shareButton.textContent='카카오톡 공유 준비';
}
async function snapshot(){
  const row=await readShared();
  const direction=row.settings.sending==='vertical'?'vertical':'horizontal';
  const data=cardData(direction,row.settings);
  const latest=await readMetadata(client);
  return {direction,data,revision:row.revision,metadata:latest};
}
shareButton.onclick=async()=>{
  if(location.origin!==new URL(home).origin && location.origin!=='http://localhost:18799'){
    announce('실제 공유 준비는 등록된 localhost:18799의 전체 검증본에서 열어 주세요.');
    return;
  }
  try{
    if(weekly.pending()||saving||pendingFiles||editVersion!==savedVersion)throw Error('변경한 설정을 먼저 저장해 주세요.');
    if(!window.Kakao)throw Error('카카오 SDK에 연결할 수 없습니다.');
    if(!Kakao.isInitialized())Kakao.init('d2c20faf9ec933c0794fb9284bc10a24');
    if(prepared){
      const today=kstDay(new Date());
      if(prepared.day!==today){clearPrepared();throw Error('날짜가 바뀌었습니다. 다시 공유 이미지를 준비해 주세요.');}
      Kakao.Share.sendDefault(prepared.request);
      announce('공유창에서 나와의 채팅을 직접 선택하세요.');
      return;
    }
    shareButton.disabled=true;
    const version=shareVersion;
    const {direction,data,revision:preparedRevision,metadata:latest}=await snapshot();
    const date=new Date();
    if(latest.weekly){
      data.image=await weekly.outgoing(date,latest.weekly);
      data.originalHasDate=false;
    }
    const contentLink=linkFor(data.imageLink);
    const buttonLink=data.showButton?linkFor(data.buttonLink):null;
    if(!data.title.trim()||(data.showButton&&!data.button.trim()))throw Error('카드 제목과 표시할 버튼 문구를 입력하세요.');
    announce('저장한 설정으로 카카오 공유 이미지를 준비하고 있습니다.');
    const result=await artwork(data,direction,date);
    if(version!==shareVersion)throw Error('설정이 바뀌었습니다. 다시 준비해 주세요.');
    const files=new DataTransfer();
    files.items.add(result.file);
    const upload=await Kakao.Share.uploadImage({file:files.files});
    const originalURL=upload.infos?.original?.url;
    if(typeof originalURL!=='string'||!originalURL)throw Error('카카오 업로드 응답에 이미지 주소가 없습니다.');
    const imageURL=new URL(originalURL);
    if(imageURL.protocol==='http:'&&/(^|\.)kakaocdn\.net$/i.test(imageURL.hostname))imageURL.protocol='https:';
    if(imageURL.protocol!=='https:')throw Error('카카오 업로드 응답의 이미지 주소는 HTTPS를 지원해야 합니다.');
    const url=imageURL.href;
    const request={objectType:'feed',content:{
      title:data.title,imageUrl:url,imageWidth:result.width,imageHeight:result.height,link:contentLink,
      ...(data.showDescription&&data.description?{description:data.description}:{})
    },buttons:data.showButton?[{title:data.button,link:buttonLink}]:[]};
    const confirmed=await snapshot();
    if(confirmed.revision!==preparedRevision||confirmed.metadata.updatedAt!==latest.updatedAt||version!==shareVersion||kstDay(date)!==kstDay(new Date()))throw Error('저장 설정이 바뀌었습니다. 다시 준비해 주세요.');
    prepared={request,day:kstDay(date)};
    shareButton.textContent='나와의 채팅으로 공유';
    announce((direction==='vertical'?'세로형':'가로형')+' 공유 준비 완료. 버튼을 한 번 더 눌러 공유창을 여세요.');
  }catch(error){announce(error.message||'카카오 공유 준비에 실패했습니다.');}
  finally{shareButton.disabled=false;}
};
setInterval(()=>{
  if(revision!==null&&previewDay!==kstDay(new Date())){
    clearPrepared();
    decodedImages.delete(localImage('horizontal'));
    decodedImages.delete(localImage('vertical'));
    render();
  }
},1000);
(async()=>{
  const fields=[...document.querySelectorAll('input,select,button')];
  fields.forEach(field=>{field.disabled=true;});
  try{
    const {data,error}=await client.auth.getUser();
    if(error||data?.user?.app_metadata?.harmony_admin!==true)throw Error('관리자 로그인이 필요합니다.');
    const row=await readShared();
    const saved=row.settings;
    metadata=await readMetadata(client);
    weekly.init(metadata);
    revision=row.revision;
    storedSettings=saved;
    common=commonFrom(saved,metadata);
    byId('show-dog').checked=common.showDog;
    byId('weekday-colors').checked=common.weekdayColors;
    byId('season').value=common.season;
    savedVersion=editVersion;
    for(const direction of directions)draft[direction]={...defaults(direction),...saved[direction]};
    byId('sending').value=saved.sending==='vertical'?'vertical':'horizontal';
    sync();
    fields.forEach(field=>{field.disabled=false;});
  }catch(error){announce(error.message);}
})();
