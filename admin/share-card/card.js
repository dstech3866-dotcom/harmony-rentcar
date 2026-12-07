import {createClient} from '/admin/production-storage.js';
const home = 'https://euphonious-babka-a95f32.netlify.app/';
const directions = ['horizontal', 'vertical'];
const originalDateArea = {
  horizontal:{left:'17%',top:'85.5%',width:'66%',height:'14.5%'},
  vertical:{left:'20.5%',top:'79.9%',width:'58.5%',height:'7.4%'}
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
let saved={};
const draft=Object.fromEntries(directions.map(d=>[d,defaults(d)]));
async function readShared(){
  const {data,error}=await client.from(configTable).select('revision,settings').eq('id',1).maybeSingle();
  if(error||!data)throw Error(error?.message||'관리자 공용 설정을 불러올 수 없습니다.');
  return data;
}
const publicImage = direction => new URL(direction==='vertical'?'kakao-vertical-daily/latest.jpg':'kakao-daily/latest.jpg',home).href;
const localImage = direction => new URL(new URL(publicImage(direction)).pathname,location.origin).href;
const kst = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'full'});
const dayOnly = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const safeURL = value => {
  try { const url=new URL(value); return /^https?:$/.test(url.protocol)?url.href:null; } catch { return null; }
};
const announce = text => { byId('status').textContent=text; };
const current = () => draft[byId('editing').value];
const imageFile = file => new Promise((resolve,reject)=>{
  if(!file || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size>1500000){reject(Error('JPG·PNG·WebP 파일을 1.5MB 이하로 선택하세요.'));return;}
  const reader=new FileReader();
  reader.onload=()=>{const image=new Image(); image.onload=()=>resolve(reader.result);image.onerror=()=>reject(Error('이미지 파일을 열 수 없습니다.'));image.src=reader.result;};
  reader.onerror=()=>reject(Error('이미지 파일을 읽을 수 없습니다.'));
  reader.readAsDataURL(file);
});
weekdays.forEach((day,index)=>{
  const label=document.createElement('label');
  label.append(day+' 색상');
  const color=document.createElement('input');color.id='color'+index;color.type='color';
  color.oninput=()=>{current().colors[index]=color.value;render();};label.append(color);
  const photoLabel=document.createElement('label');photoLabel.append(day+' 꼬미 사진');
  const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp';
  const clear=document.createElement('button');clear.type='button';clear.textContent='기본 사진 사용';
  clear.onclick=()=>{current().photos[index]='';input.value='';render();};
  input.onchange=async()=>{const target=current();try{target.photos[index]=await imageFile(input.files[0]);render();}catch(e){announce(e.message);}};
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
function render(){
  const data=current(),direction=byId('editing').value;
  const date=new Date(byId('dateOverride').value?byId('dateOverride').value+'T12:00:00+09:00':Date.now());
  const kstDay=new Date(dayOnly.format(date)+'T00:00:00Z').getUTCDay();
  const index=kstDay===0||kstDay===6?4:kstDay-1;
  const img=byId('image'), art=byId('art'), photo=byId('dog'),stamp=byId('date');
  img.src=data.image||localImage(direction);
  const season=backgrounds[data.season];
  art.style.background=season||'';
  img.style.opacity=season?'.83':'1';
  art.href=safeURL(data.imageLink)||home;
  photo.hidden=!data.showDog;
  photo.src=data.photos[index]||'/kakao-kkomi/portrait.webp';
  Object.assign(photo.style,{width:data.dogWidth+'%',left:data.dogX+'%',top:data.dogY+'%'});
  const showDate=data.autoDate&&!(data.image&&data.originalHasDate);
  const cover=byId('date-cover');
  cover.hidden=!showDate||!!data.image;
  Object.assign(cover.style,originalDateArea[direction]);
  art.classList.toggle('custom-date',!!data.image&&showDate);
  stamp.hidden=!showDate;
  stamp.textContent=kst.format(date);
  Object.assign(stamp.style,{background:data.colors[index],color:data.dateColor,left:data.dateX+'%',top:data.dateY+'%',fontWeight:data.dateWeight,fontSize:(art.clientWidth*data.dateSize/100)+'px'});
  byId('title').textContent=data.title;
  byId('description').textContent=data.description;
  byId('description').hidden=!data.showDescription;
  byId('button').textContent=data.button;
  byId('button').hidden=!data.showButton;
  byId('button').href=safeURL(data.buttonLink)||home;
}
byId('editing').onchange=sync;
byId('sending').value=saved.sending==='vertical'?'vertical':'horizontal';
byId('dateOverride').oninput=render;
form.addEventListener('input',event=>{
  const field=event.target;
  if(!field.name)return;
  current()[field.name]=field.type==='checkbox'?field.checked:field.value;
  render();
});
form.onsubmit=event=>event.preventDefault();
byId('upload').onchange=async event=>{
  const target=current();
  try{target.image=await imageFile(event.target.files[0]);render();}catch(e){announce(e.message);}
};
byId('clearImage').onclick=()=>{current().image='';sync();};
byId('reset').onclick=()=>{draft[byId('editing').value]=defaults(byId('editing').value);sync();announce('기본값을 편집 화면에 불러왔습니다. 설정 저장을 누르면 확정됩니다.');};
byId('save').onclick=async()=>{
  if(revision===null){announce('공용 설정을 불러온 뒤 저장할 수 있습니다.');return;}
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
    clearPrepared();
    announce('팀 공용 설정을 저장했습니다.');
  }catch(error){announce(error.message);}
  finally{byId('save').disabled=false;}
};
for(const type of ['pc','mobile'])byId(type).onclick=()=>{
  byId('card').classList.toggle('mobile',type==='mobile');
  for(const mode of ['pc','mobile'])byId(mode).setAttribute('aria-pressed',String(type===mode));
  render();
};
byId('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(home);announce('기존 재고현황 홈페이지 링크를 복사했습니다.');}
  catch{announce('클립보드에 복사하지 못했습니다. '+home);}
};
const shareButton=byId('share');
const linkFor = value => {
  const url=safeURL(value);
  if(!url||new URL(url).origin!==new URL(home).origin)throw Error('카카오 공유 연결 주소는 등록된 하모니렌트카 운영 주소를 사용하세요.');
  return {webUrl:url,mobileWebUrl:url};
};
const loadImage=async src=>{
  const img=new Image();
  img.src=src;
  await img.decode();
  return img;
};
function dayIndex(date){
  const day=new Date(dayOnly.format(date)+'T00:00:00Z').getUTCDay();
  return day===0||day===6?4:day-1;
}
async function artwork(data,direction,date){
  const base=await loadImage(data.image||localImage(direction));
  const canvas=document.createElement('canvas');
  canvas.width=1200;
  canvas.height=direction==='vertical'?1600:630;
  const showDate=data.autoDate&&!(data.image&&data.originalHasDate);
  const width=canvas.width,height=canvas.height,strip=data.image&&showDate?height*.10:0;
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
  const index=dayIndex(date);
  if(data.showDog){
    const photo=await loadImage(data.photos[index]||'/kakao-kkomi/portrait.webp');
    const dogWidth=width*Number(data.dogWidth)/100;
    ctx.drawImage(photo,width*Number(data.dogX)/100,contentHeight*Number(data.dogY)/100,dogWidth,dogWidth*photo.naturalHeight/photo.naturalWidth);
  }
  if(showDate){
    if(!data.image){
      const area=originalDateArea[direction],fraction=value=>parseFloat(value)/100;
      ctx.fillStyle='#fff';
      ctx.fillRect(x+w*fraction(area.left),y+h*fraction(area.top),w*fraction(area.width),h*fraction(area.height));
    }
    const size=Math.min(width*Number(data.dateSize)/100,strip?strip*.68:height*.12);
    ctx.font=data.dateWeight+' '+size+'px system-ui, sans-serif';
    const label=kst.format(date);
    const bandHeight=strip||size*1.28,bandWidth=strip?width:Math.min(width,ctx.measureText(label).width+size);
    const left=strip?0:Math.max(0,Math.min(width-bandWidth,width*Number(data.dateX)/100-bandWidth/2));
    const top=strip?contentHeight:Math.max(0,Math.min(height-bandHeight,height*Number(data.dateY)/100-bandHeight/2));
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
    if(!window.Kakao)throw Error('카카오 SDK에 연결할 수 없습니다.');
    if(!Kakao.isInitialized())Kakao.init('d2c20faf9ec933c0794fb9284bc10a24');
    if(prepared){
      const today=dayOnly.format(new Date());
      if(prepared.day!==today){clearPrepared();throw Error('날짜가 바뀌었습니다. 다시 공유 이미지를 준비해 주세요.');}
      Kakao.Share.sendDefault(prepared.request);
      announce('공유창에서 나와의 채팅을 직접 선택하세요.');
      return;
    }
    shareButton.disabled=true;
    const {direction,data,revision:preparedRevision}=await snapshot();
    const date=new Date();
    const contentLink=linkFor(data.imageLink);
    const buttonLink=data.showButton?linkFor(data.buttonLink):null;
    if(!data.title.trim()||(data.showButton&&!data.button.trim()))throw Error('카드 제목과 표시할 버튼 문구를 입력하세요.');
    announce('저장한 설정으로 카카오 공유 이미지를 준비하고 있습니다.');
    const result=await artwork(data,direction,date);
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
    if((await snapshot()).revision!==preparedRevision)throw Error('저장 설정이 바뀌었습니다. 다시 준비해 주세요.');
    prepared={request,day:dayOnly.format(date)};
    shareButton.textContent='나와의 채팅으로 공유';
    announce((direction==='vertical'?'세로형':'가로형')+' 공유 준비 완료. 버튼을 한 번 더 눌러 공유창을 여세요.');
  }catch(error){announce(error.message||'카카오 공유 준비에 실패했습니다.');}
  finally{shareButton.disabled=false;}
};
new ResizeObserver(render).observe(byId('card'));
setInterval(render,60000);
(async()=>{
  byId('save').disabled=true;
  shareButton.disabled=true;
  try{
    const {data,error}=await client.auth.getUser();
    if(error||data?.user?.app_metadata?.harmony_admin!==true)throw Error('관리자 로그인이 필요합니다.');
    const row=await readShared();
    saved=row.settings; revision=row.revision;
    for(const direction of directions)draft[direction]={...defaults(direction),...saved[direction]};
    byId('sending').value=saved.sending==='vertical'?'vertical':'horizontal';
    sync();
    byId('save').disabled=false;
    shareButton.disabled=false;
  }catch(error){announce(error.message);}
})();
