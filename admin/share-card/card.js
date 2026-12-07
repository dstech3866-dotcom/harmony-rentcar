import {createClient} from '/admin/production-storage.js';
const home = 'https://euphonious-babka-a95f32.netlify.app/';
const directions = ['horizontal', 'vertical'];
// The two daily generators paint these date pills on the default artwork.
const dailyArtwork = {
  horizontal:{pill:[218,542,764,78,35],buttonTop:400,buttonBottom:534},
  vertical:{pill:[251,1289,687,88,25],buttonTop:1170,buttonBottom:1312}
};
const weekdays = ['월요일', '화요일', '수요일', '목요일', '금요일'];
const palette = ['#20395b', '#674590', '#146b71', '#954628', '#31378e'];
const backgrounds = {spring:'#f9e4eb',summer:'#c9eef4',fall:'#f2dbbf',winter:'#dae8fa'};
const byId = id => document.getElementById(id);
const form = byId('fields');
const defaults = direction => ({
  title:'하모니렌트카 신차·중고차 재고현황', description:'신차 및 중고차 재고현황을 확인하세요.',
  button:'홈페이지 바로가기',imageLink:home,buttonLink:home,showDescription:true,showButton:true,
  image:'',originalHasDate:false,autoDate:true,dateSize:4,dateWeight:'700',dateColor:'#ffffff',dateX:50,
  dateY:direction==='vertical'?84:92, showDog:false,dogWidth:26,dogX:4,dogY:24,
  season:'',colors:[...palette],photos:Array(5).fill('')
});
const client=createClient();
const configTable='harmony_kakao_share_settings';
let revision=null;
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
const imageFile = file => new Promise((resolve,reject)=>{
  if(!file || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size>1500000){reject(Error('JPG·PNG·WebP 파일을 1.5MB 이하로 선택하세요.'));return;}
  const reader=new FileReader();
  reader.onload=()=>loadImage(reader.result).then(()=>resolve(reader.result),()=>reject(Error('이미지 파일을 열 수 없습니다.')));
  reader.onerror=()=>reject(Error('이미지 파일을 읽을 수 없습니다.'));
  reader.readAsDataURL(file);
});
weekdays.forEach((day,index)=>{
  const label=document.createElement('label');
  label.append(day+' 색상');
  const color=document.createElement('input');color.id='color'+index;color.type='color';
  color.oninput=color.onchange=()=>{
    if(current().colors[index]===color.value)return;
    current().colors[index]=color.value;
    edited();
  };
  label.append(color);
  const photoLabel=document.createElement('label');photoLabel.append(day+' 꼬미 사진');
  const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp';
  const clear=document.createElement('button');clear.type='button';clear.textContent='기본 사진 사용';
  clear.onclick=()=>{const target=current();target.photos[index]='';input.value='';photoReads.get(target)?.delete(input);edited();};
  input.onchange=()=>readPhoto(input,current(),(target,value)=>{target.photos[index]=value;});
  photoLabel.append(input,clear);byId('weekFields').append(label,photoLabel);
});
function sync(){
  const data=current();
  for(const field of form.querySelectorAll('[name]')){
    if(field.type==='checkbox')field.checked=data[field.name];else field.value=data[field.name];
  }
  weekdays.forEach((_,i)=>{byId('color'+i).value=data.colors[i];});
  byId('upload').value='';
  render();
}
function publishPreview(blob,direction,dateLabel,error=false){
  const image=byId('image');
  const previousURL=previewURL;
  previewURL=blob?URL.createObjectURL(blob):null;
  if(previewURL)image.src=previewURL;
  else image.removeAttribute('src');
  image.hidden=!previewURL;
  if(previousURL)URL.revokeObjectURL(previousURL);
  byId('preview-status').textContent=error?'공유 미리보기를 만들 수 없습니다.':'';
  if(window.parent!==window){
    window.parent.postMessage({type:'harmony-share-card-preview',blob,direction,dateLabel,error},location.origin);
  }
}
function renderCopy(data){
  byId('art').href=safeURL(data.imageLink)||home;
  byId('title').textContent=data.title;
  byId('description').textContent=data.description;
  byId('description').hidden=!data.showDescription;
  byId('button').textContent=data.button;
  byId('button').hidden=!data.showButton;
  const buttonLink=safeURL(data.buttonLink)||home;
  byId('button').href=buttonLink;
  if(window.parent!==window){
    window.parent.postMessage({
      type:'harmony-share-card-copy',
      title:data.title,
      description:data.showDescription?data.description:'',
      button:data.showButton?data.button:'',
      buttonLink
    },location.origin);
  }
}
function render(){
  renderCopy(current());
  previewVersion++;
  queuePreview();
}
function queuePreview(){
  if(previewQueued||pendingFiles)return;
  previewQueued=true;
  requestAnimationFrame(updatePreview);
}
async function updatePreview(){
  const version=previewVersion;
  try{
    if(pendingFiles)return;
    const direction=byId('editing').value;
    const data=structuredClone(current());
    const override=byId('dateOverride').value;
    const now=new Date();
    previewDay=kstDay(now);
    const date=override?new Date(override+'T12:00:00+09:00'):now;
    const dateLabel=kst.format(date);
    if(!previewURL)byId('preview-status').textContent='공유 미리보기를 만드는 중입니다.';
    try{
      const {file}=await artwork(data,direction,date,()=>version===previewVersion);
      if(file&&version===previewVersion)publishPreview(file,direction,dateLabel);
    }catch{
      if(version===previewVersion)publishPreview(null,direction,dateLabel,true);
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
  edited();
  try{
    const value=await imageFile(file);
    if(reads.get(input)===read)apply(target,value);
  }catch(error){announce(error.message);}
  finally{
    pendingFiles--;
    void render();
  }
}
byId('editing').onchange=()=>{clearPrepared();sync();};
byId('sending').onchange=()=>edited(false);
byId('dateOverride').oninput=byId('dateOverride').onchange=()=>{clearPrepared();render();};
function updateField(event){
  const field=event.target;
  if(!field.name)return;
  const value=field.type==='checkbox'?field.checked:field.value;
  if(current()[field.name]===value)return;
  current()[field.name]=value;
  edited(!['title','description','button','imageLink','buttonLink','showDescription','showButton'].includes(field.name));
}
form.addEventListener('input',updateField);
form.addEventListener('change',updateField);
form.onsubmit=event=>event.preventDefault();
byId('upload').onchange=event=>readPhoto(event.target,current(),(target,value)=>{target.image=value;});
byId('clearImage').onclick=()=>{
  const target=current(),input=byId('upload');
  target.image='';
  input.value='';
  photoReads.get(target)?.delete(input);
  edited();
};
byId('reset').onclick=()=>{draft[byId('editing').value]=defaults(byId('editing').value);editVersion++;clearPrepared();sync();announce('기본값을 편집 화면에 불러왔습니다. 설정 저장을 누르면 확정됩니다.');};
byId('save').onclick=async()=>{
  if(revision===null){announce('공용 설정을 불러온 뒤 저장할 수 있습니다.');return;}
  if(pendingFiles){announce('사진을 모두 읽은 뒤 저장해 주세요.');return;}
  const savingVersion=editVersion;
  for(const key of directions){
    if(!safeURL(draft[key].imageLink)||!safeURL(draft[key].buttonLink)){
      announce((key==='vertical'?'세로형':'가로형')+' 연결 주소를 http:// 또는 https://로 입력하세요.');return;
    }
  }
  const settings=structuredClone({...draft,sending:byId('sending').value});
  if(new Blob([JSON.stringify(settings)]).size>6400000){announce('공용 저장 한도를 초과했습니다. 사진 파일 용량을 줄여 주세요.');return;}
  byId('save').disabled=true;
  try{
    const {data,error}=await client.from(configTable).update({
      settings,revision:revision+1,updated_at:new Date().toISOString()
    }).eq('id',1).eq('revision',revision).select('revision').maybeSingle();
    if(error||!data)throw Error(error?.message||'팀원이 먼저 변경했습니다. 새로고침해 최신값을 확인해 주세요.');
    revision=data.revision;
    savedVersion=savingVersion;
    clearPrepared();
    announce('팀 공용 설정을 저장했습니다.');
  }catch(error){announce(error.message);}
  finally{byId('save').disabled=false;}
};
const previewImage=byId('image');
if(window.parent!==window){
  new ResizeObserver(([entry])=>{
    const width=entry.contentRect.width;
    if(width>0)window.parent.postMessage({type:'harmony-share-card-size',width},location.origin);
  }).observe(previewImage);
}
for(const type of ['pc','mobile'])byId(type).onclick=()=>{
  byId('card').classList.toggle('mobile',type==='mobile');
  for(const mode of ['pc','mobile'])byId(mode).setAttribute('aria-pressed',String(type===mode));
};
byId('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(home);announce('기존 재고현황 홈페이지 링크를 복사했습니다.');}
  catch{
    const field=document.createElement('textarea');
    field.value=home;
    field.readOnly=true;
    field.style.cssText='position:fixed;top:0;left:0;opacity:0';
    document.body.append(field);
    field.select();
    let copied=false;
    try{copied=document.execCommand('copy');}
    catch{}
    finally{field.remove();byId('copy').focus({preventScroll:true});}
    announce(copied?'기존 재고현황 홈페이지 링크를 복사했습니다.':'클립보드에 복사하지 못했습니다. '+home);
  }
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
    data.showDog?loadImage(data.photos[index]||'/kakao-kkomi/portrait.webp'):null
  ]);
  if(!isCurrent())return {};
  const canvas=document.createElement('canvas');
  canvas.width=1200;
  canvas.height=direction==='vertical'?1600:630;
  const showDate=data.autoDate&&!(data.image&&data.originalHasDate);
  const width=canvas.width,height=canvas.height;
  const size=Math.min(width*Number(data.dateSize)/100,height*.18);
  const bandHeight=size*1.28;
  const strip=data.image&&showDate?Math.max(height*.10,bandHeight):0;
  const contentHeight=height-strip;
  const ctx=canvas.getContext('2d'),season=backgrounds[data.season];
  ctx.fillStyle=season||'#fff';
  ctx.fillRect(0,0,width,height);
  const scale=Math.min(width/base.naturalWidth,contentHeight/base.naturalHeight);
  const w=base.naturalWidth*scale,h=base.naturalHeight*scale;
  const x=(width-w)/2,y=(contentHeight-h)/2;
  ctx.globalAlpha=season?.83:1;
  ctx.drawImage(base,x,y,w,h);
  ctx.globalAlpha=1;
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
  if(showDate){
    ctx.font=data.dateWeight+' '+size+'px system-ui, sans-serif';
    const label=kst.format(date);
    const bandWidth=Math.min(width,ctx.measureText(label).width+size);
    const left=Math.max(0,Math.min(width-bandWidth,width*Number(data.dateX)/100-bandWidth/2));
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
    ctx.fillStyle=data.colors[index];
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
  const data={...defaults(direction),...row.settings[direction]};
  return {direction,data,revision:row.revision};
}
shareButton.onclick=async()=>{
  if(location.origin!==new URL(home).origin && location.origin!=='http://localhost:18799'){
    announce('실제 공유 준비는 등록된 localhost:18799의 전체 검증본에서 열어 주세요.');
    return;
  }
  try{
    if(pendingFiles||editVersion!==savedVersion)throw Error('변경한 설정을 먼저 저장해 주세요.');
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
    const {direction,data,revision:preparedRevision}=await snapshot();
    const date=new Date();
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
    if((await snapshot()).revision!==preparedRevision||version!==shareVersion||kstDay(date)!==kstDay(new Date()))throw Error('저장 설정이 바뀌었습니다. 다시 준비해 주세요.');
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
},60000);
(async()=>{
  byId('save').disabled=true;
  shareButton.disabled=true;
  try{
    const {data,error}=await client.auth.getUser();
    if(error||data?.user?.app_metadata?.harmony_admin!==true)throw Error('관리자 로그인이 필요합니다.');
    const row=await readShared();
    const saved=row.settings; revision=row.revision;
    savedVersion=editVersion;
    for(const direction of directions)draft[direction]={...defaults(direction),...saved[direction]};
    byId('sending').value=saved.sending==='vertical'?'vertical':'horizontal';
    sync();
    byId('save').disabled=false;
    shareButton.disabled=false;
  }catch(error){announce(error.message);}
})();
