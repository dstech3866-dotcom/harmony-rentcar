import {createClient,imageBase} from './production-storage.js';
import {pathFor,storageKey,validSlug} from '/channels/model.js';

const auth=createClient().auth;
const el=id=>document.getElementById(id);
const home='/';
const products=[['홈페이지',home],['신차렌트','/newcars/'],['중고렌트','/cars/'],
 ['신차리스','/newlease/'],['중고리스','/usedlease/'],['6·12개월 중고렌트','/used612/'],
 ['통합 최저가','/lowest/'],['보증금 분납','/deposit-installment/'],['연령별 차량','/age23/']];
const inventory=[['new','신차렌트','/newcars/'],['used','중고렌트','/cars/'],['newlease','신차리스','/newlease/'],['usedlease','중고리스','/usedlease/'],['used612','6·12개월 중고렌트','/used612/']];
const paths=new Map(inventory.map(([key,,address])=>[key,address]));
const legacy = name => '/?admin&integratedPanel='+name;
const sections=[
 ['차량 재고 통합 관리','/newcars/',[
  ['엑셀 · 차량 사진 및 안내',legacy('inventory')],
  ['V19.7 가격표','/v19-7/','/cars/']]],
 ['프로모션 및 배너 통합 관리',home,[
  ['프로모션 · 12월 C안',legacy('campaign')],['통합 배너','/admin/banner.html'],['홍보 채널 관리','/admin/channels.html'],
  ['대상 차량',legacy('targets')],
  ['6·12개월 고정 배너','/admin/used612-banner.html','/used612/']]],
 ['차량 계약 조건 통합 관리','/cars/',[
  ['상품·차종·차량별 조건','/admin/vehicle-conditions/'],
  ['기존 분납 관리자','/deposit-installment/?admin&integratedPanel=deposit','/deposit-installment/'],
  ['기존 연령 관리자','/age23/?admin&integratedPanel=age','/age23/']]],
 ['카카오톡 및 홍보 이미지 관리',home,[
  ['대표 이미지 · 색상',legacy('kakao')],['공유 이미지','images'],['꼬미의 오늘의 퀴즈','/quiz/admin.html'],['재고현황 링크 · 꼬미 사진','/kakao-kkomi/admin.html'],['카카오톡 공유 카드','/admin/share-card/card.html']]]
];
let section=0, tool=0, refreshTimer, layoutObserver, mutationObserver, imageRequest=0;
const editor=el('editor'), customer=el('customer');
let previewSlug=null, channelDraft=null, customerAddress=home;
let cardPreviewURL;
const shareCardTool=()=>sections[section][2][tool]?.[1]==='/admin/share-card/card.html';
const channelTool=()=>sections[section][2][tool]?.[1]==='/admin/channels.html';
const button=(label,cb)=>Object.assign(document.createElement('button'),{type:'button',textContent:label,onclick:cb});
function showCustomer(address){
 customerAddress=address;
 el('product').value=address;
 el('open-customer').href=address;
 const url=new URL(address,location.origin);
 url.searchParams.set('_preview',Date.now());
 if(channelTool())url.searchParams.set('channel_preview','1');
 customer.src=url.href;
}
window.addEventListener('message',event=>{
 if(event.origin!==location.origin||!channelTool())return;
 const {type,slug,value,focus}=event.data||{};
 if(typeof slug!=='string'||!validSlug(slug))return;
 if(event.source===editor.contentWindow){
  if(type==='harmony-channel-select'||(type==='harmony-channel-saved'&&slug===previewSlug)){
   if(slug!==previewSlug)channelDraft=null;
   previewSlug=slug;
   showCustomer(pathFor(slug));
  }else if(type==='harmony-channel-draft'&&slug===previewSlug){
   channelDraft={type,slug,value,focus};
   customer.contentWindow?.postMessage(channelDraft,location.origin);
  }
 }else if(event.source===customer.contentWindow&&type==='harmony-channel-ready'&&slug===previewSlug){
  if(channelDraft)customer.contentWindow?.postMessage(channelDraft,location.origin);
  else editor.contentWindow?.postMessage({type,slug},location.origin);
 }
});
function clearCardPreview(){
 if(!cardPreviewURL)return;
 el('shared-image').removeAttribute('src');
 el('large-image').removeAttribute('src');
 el('open-image').removeAttribute('href');
 el('image-dialog').close();
 URL.revokeObjectURL(cardPreviewURL);
 cardPreviewURL=null;
}
window.addEventListener('message',event=>{
 if(!shareCardTool()||event.origin!==location.origin||event.source!==editor.contentWindow)return;
 const {type,blob,direction,dateLabel,error,width,title,description,button,buttonLink}=event.data||{};
 if(type==='harmony-share-card-copy'){
  el('share-preview-title').textContent=title;
  const descriptionView=el('share-preview-description');
  descriptionView.textContent=description;
  descriptionView.hidden=!description;
  const buttonView=el('share-preview-button');
  buttonView.textContent=button;
  buttonView.hidden=!button;
  buttonView.href=buttonLink;
  el('share-preview-copy').hidden=false;
  return;
 }
 if(type==='harmony-share-card-size'&&Number.isFinite(width)&&width>0){
  el('customer-panel').style.setProperty('--share-card-image-width',width+'px');
  return;
 }
 if(type!=='harmony-share-card-preview'||!['horizontal','vertical'].includes(direction))return;
 el('kst-date').textContent=dateLabel+' · 한국시간';
 el('image-detail').textContent=(direction==='vertical'?'세로형 · 1200 × 1600':'가로형 · 1200 × 630')
  +(error?' · 이미지를 만들 수 없습니다.':blob?'':' · 이미지 생성 중');
 if(blob instanceof Blob&&blob.type==='image/jpeg'){
  const previousURL=cardPreviewURL;
  cardPreviewURL=URL.createObjectURL(blob);
  el('shared-image').src=cardPreviewURL;
  el('open-image').href=cardPreviewURL;
  if(el('image-dialog').open)el('large-image').src=cardPreviewURL;
  if(previousURL)URL.revokeObjectURL(previousURL);
 }else clearCardPreview();
});
const previewPanel=el('customer-panel');
function syncSharePanelScroll(){
 const tall=shareCardTool()&&previewPanel.offsetHeight>window.innerHeight-24;
 previewPanel.classList.toggle('share-card-preview-tall',tall);
}
new ResizeObserver(syncSharePanelScroll).observe(previewPanel);
window.addEventListener('resize',syncSharePanelScroll);
el('jump-share-preview').onclick=()=>{
 previewPanel.scrollIntoView({block:'start'});
 el('preview-title').focus({preventScroll:true});
};
el('jump-share-editor').onclick=()=>{
 const jump=el('jump-share-preview');
 jump.scrollIntoView({block:'start'});
 jump.focus({preventScroll:true});
};
function updatePreviewMode(keepCardPreview){
 const images=section===3&&tool!==2;
 el('preview-title').textContent=shareCardTool()?'카카오톡 공유 카드 미리보기':images?'실제 공유 이미지 미리보기':'실시간 고객 화면';
 el('image-view').hidden=!images;
 el('customer-controls').hidden=images;
 el('product').closest('label').hidden=channelTool();
 sizeCustomer();
 const cardPreview=shareCardTool();
 previewPanel.classList.toggle('share-card-preview',cardPreview);
 el('jump-share-preview').hidden=!cardPreview;
 el('jump-share-editor').hidden=!cardPreview;
 if(!cardPreview)previewPanel.style.removeProperty('--share-card-image-width');
 syncSharePanelScroll();
 el('image-kind').closest('label').hidden=cardPreview;
 if(cardPreview&&keepCardPreview)return;
 el('share-preview-copy').hidden=true;
 clearCardPreview();
 if(cardPreview){
  imageRequest++;
  el('shared-image').removeAttribute('src');
  el('open-image').removeAttribute('href');
  el('kst-date').textContent='';
  el('image-detail').textContent='카드 설정을 불러오는 중입니다.';
 }else if(images)void showImage();
 else imageRequest++;
}
function applyStockToEditor(){
 if(section!==0||tool!==0)return;
 const key=el('stock-product').value;
 if(key==='used612')return;
 const doc=editor.contentDocument;
 for(const id of ['inventoryKind','contentKind']){
  const select=doc?.getElementById(id);
  if(select&&[...select.options].some(option=>option.value===key)&&select.value!==key){
   select.value=key;select.dispatchEvent(new Event('change',{bubbles:true}));
  }
 }
}
function chooseTool(index){
 clearTimeout(refreshTimer);
 tool=index;
 previewSlug=channelTool()?'agency':null;
 channelDraft=null;
 const [,defaultPage,tools]=sections[section];
 const [,address,customerAddress]=tools[index];
 const key=el('stock-product').value;
 const destination=section===0&&index===0&&key==='used612'?legacy('short'):address;
 const sameEditor=editor.getAttribute('src')===destination;
 el('images').hidden=address!=='images';
 editor.hidden=address==='images';
 el('save-status').hidden=true;
 if(editor.hidden)editor.removeAttribute('src');
 else if(!sameEditor){editor.style.height='200px';editor.src=destination;}
 else applyStockToEditor();
 el('stock-picker').hidden=section!==0||index!==0;
 if(section===3&&index===3)el('image-kind').value='daily';
 if(section===3&&index===0)el('image-kind').value='og';
 Array.from(el('tools').children).forEach((child,i)=>child.setAttribute('aria-current',String(i===tool)));
 if(section!==3||index===2)showCustomer(section===0&&index===0?paths.get(key):customerAddress||defaultPage);
 updatePreviewMode(sameEditor);
}
function chooseSection(index){
 section=index;
 const [label,,tools]=sections[index];
 el('section-title').textContent=label;
 Array.from(el('menus').children).forEach((child,i)=>child.setAttribute('aria-current',String(i===section)));
 el('condition-picker').hidden=section!==2;
 el('condition-editor').value='0';
 el('tools').replaceChildren(...(section===2?[]:tools.map(([name],i)=>button(name,()=>chooseTool(i)))));
 chooseTool(index===1&&new URLSearchParams(location.search).get('tool')==='channels'?tools.findIndex(([,address])=>address==='/admin/channels.html'):0);
 history.replaceState(null,'','#menu-'+(section+1));
}
el('stock-product').append(...inventory.map(([key,label])=>new Option(label,key)));
el('stock-product').onchange=()=>chooseTool(0);
el('condition-editor').onchange=()=>chooseTool(Number(el('condition-editor').value));
editor.addEventListener('load',()=>{
 layoutObserver?.disconnect();mutationObserver?.disconnect();
 const doc=editor.contentDocument;
 if(!doc?.body||editor.hidden)return;
 const measure=()=>{
  const roots=doc.querySelectorAll('[data-integrated-root]');
  const nodes=roots.length?[...roots]:[...doc.body.children];
  const bottom=nodes.reduce((max,node)=>{
   if(!node.getClientRects().length)return max;
   const style=doc.defaultView.getComputedStyle(node);
   return Math.max(max,node.getBoundingClientRect().bottom+(parseFloat(style.marginBottom)||0));
  },0);
  if(bottom>0)editor.style.height=Math.ceil(bottom+14)+'px';
 };
 layoutObserver=new ResizeObserver(measure);
 layoutObserver.observe(doc.body);
 for(const root of doc.querySelectorAll('[data-integrated-root],main,img'))layoutObserver.observe(root);
 mutationObserver=new MutationObserver(measure);
 mutationObserver.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','style','class']});
 doc.addEventListener('change',event=>{
  if(section===2&&tool===0&&event.target.id==='product'&&paths.has(event.target.value))showCustomer(paths.get(event.target.value));
 });
 applyStockToEditor();
 measure();
});
function workspace(active){
 el('workspace').hidden=!active;
 el('menus').hidden=!active;
 el('login-panel').hidden=active;
 el('logout').hidden=!active;
 el('customer-home').hidden=!active;
 if(active)chooseSection(Math.max(0,sections.findIndex((_,i)=>location.hash==='#menu-'+(i+1))));
 else{clearCardPreview();editor.removeAttribute('src');customer.removeAttribute('src');}
}
const koreanDate=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'full'});
function updateDate(){el('kst-date').textContent=koreanDate.format(new Date())+' · 한국시간';}
async function showImage(){
 if(shareCardTool())return;
 updateDate();
 const request=++imageRequest, mode=el('image-kind').value;
 let path=mode==='vertical'?'/kakao-vertical-daily/latest.jpg':'/kakao-daily/latest.jpg';
 let detail=mode==='vertical'?'세로형 · 1200 × 1600':'가로형 · 1200 × 630';
 if(mode==='og'){
  detail='링크 대표 원본 · 1200 × 630';
  try{
   const root=imageBase;
   const result=await fetch(root+'inventory/kakao-preview.json',{cache:'no-store'});
   if(!result.ok)throw Error('메타 조회 실패');
   const {image}=await result.json();
   if(!/^inventory\/kakao-preview\/[0-9]+\.jpg$/.test(image))throw Error('이미지 경로 오류');
   path=root+image;
  }catch{detail='대표 원본 조회 실패 · 가로 공유 이미지 표시';}
 }
 if(request!==imageRequest||section!==3)return;
 const src=path+'?preview='+Date.now();
 el('image-detail').textContent=detail;
 el('shared-image').src=src;el('image-download').href=src;el('open-image').href=src;
 el('image-download').download=(mode==='vertical'?'kakao-vertical':'kakao-'+mode)+'.jpg';
 el('image-copy').dataset.url=mode==='og'?location.origin+'/':new URL(path,location.origin).href;
}
el('image-zoom').onclick=()=>{
 const image=el('shared-image');
 if(!image.complete||!image.naturalWidth)return;
 el('large-image').src=image.src;el('image-dialog').showModal();
};
setInterval(()=>{if(section===3&&tool!==2&&!document.hidden)void showImage();},60_000);
el('menus').append(...sections.map(([name],i)=>button(name,()=>chooseSection(i))));
el('product').append(...products.map(([name,url])=>new Option(name,url)));
el('product').onchange=()=>showCustomer(el('product').value);
el('refresh').onclick=()=>showCustomer(customerAddress);
el('zoom-customer').onclick=()=>{
 const address=customerAddress;
 el('customer-large').src=address;
 el('customer-dialog').showModal();
};
el('customer-dialog').addEventListener('close',()=>el('customer-large').removeAttribute('src'));
for(const name of ['desktop','mobile'])el(name).onclick=()=>{
 customer.classList.toggle('mobile',name==='mobile');
 sizeCustomer();
 for(const id of ['desktop','mobile'])el(id).setAttribute('aria-current',String(name===id));
};
const viewport=el('customer-viewport');
function sizeCustomer(){
 const {clientWidth,clientHeight}=viewport;
 if(!clientWidth)return;
 const width=customer.classList.contains('mobile')?Math.min(clientWidth,390):Math.max(clientWidth,channelTool()?1024:640);
 const scale=Math.min(1,clientWidth/width);
 customer.style.width=width+'px';
 customer.style.height=clientHeight/scale+'px';
 customer.style.transform='scale('+scale+')';
 customer.style.marginInline=Math.max(0,(clientWidth-width)/2)+'px';
}
new ResizeObserver(sizeCustomer).observe(viewport);
if(matchMedia('(max-width:760px)').matches)el('mobile').click();
async function refreshSession(){
 const {data,error}=await auth.getUser();
 const user=!error&&data?.user;
 const active=user?.app_metadata?.harmony_admin===true;
 workspace(active);
 el('login-status').textContent=user&&!active?'관리자 권한이 없는 계정입니다.':'';
 return active;
}
el('login').onsubmit=async event=>{
 event.preventDefault();
 const form=new FormData(event.currentTarget);
 const submit=event.submitter;
 if(submit)submit.disabled=true;
 try{
  const {error}=await auth.signInWithPassword({email:form.get('id').trim(),password:form.get('password')});
  if(error){workspace(false);el('login-status').textContent='로그인 정보를 확인해 주세요.';return;}
  await refreshSession();
 }catch{
  workspace(false);el('login-status').textContent='로그인 상태를 확인하지 못했습니다.';
 }finally{if(submit)submit.disabled=false;}
};
el('logout').onclick=async()=>{
 try{
  const result=await auth.signOut();
  if(result.error)throw Error(result.error.message);
  el('login').reset();workspace(false);
 }catch{el('logout').textContent='로그아웃 실패 · 다시 시도';}
};
el('image-kind').onchange=showImage;
el('image-copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(el('image-copy').dataset.url);el('image-status').textContent='공유 주소를 복사했습니다.';}
 catch{el('image-status').textContent=el('image-copy').dataset.url;}
};
el('image-rebuild').onclick=async()=>{
 const status=el('image-status'),button=el('image-rebuild');
 if(!confirm('기존 카카오톡 이미지 자동 생성 작업을 요청할까요?'))return;
 button.disabled=true;status.textContent='기존 자동 생성 요청 중…';
 try{
  const {data:identity,error}=await auth.getUser();
  if(error||identity?.user?.app_metadata?.harmony_admin!==true)throw Error('관리자 권한이 필요합니다.');
  const {data:session}=await auth.getSession();
  if(!session?.session?.access_token)throw Error('관리자 세션을 확인해 주세요.');
  const metadata=await fetch(imageBase+'inventory/kakao-preview.json',{cache:'no-store'});
  if(!metadata.ok)throw Error('대표 이미지 설정을 읽지 못했습니다.');
  const {image}=await metadata.json();
  if(!/^inventory\/kakao-preview\/[0-9]+\.jpg$/.test(image))throw Error('대표 이미지 경로를 확인해 주세요.');
  const response=await fetch('/.netlify/functions/trigger-kakao-publish',{
   method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+session.session.access_token},
   body:JSON.stringify({imagePath:image})
  });
  if(!response.ok)throw Error('자동 생성 요청을 완료하지 못했습니다. 기존 예약 작업을 확인해 주세요.');
  status.textContent='자동 생성 요청이 접수됐습니다. 완료 후 이미지가 갱신됩니다.';
 }catch(error){status.textContent=error.message;}
 finally{button.disabled=false;}
};
addEventListener('message',event=>{
 if(event.origin!==location.origin||event.source!==editor.contentWindow||event.data?.type!=='harmony-storage-write')return;
 const {customer:address,key,error,kind}=event.data;
 if(key===storageKey)return;
 const status=el('save-status');
 status.hidden=false;status.dataset.outcome=error?'error':'success';
 status.textContent=error?(kind==='remove'?'삭제 실패 · ':'저장 실패 · ')+error:kind==='remove'?'삭제 완료 · 고객 미리보기 갱신':'저장 완료 · 고객 미리보기 갱신';
 if(error)return;
 clearTimeout(refreshTimer);
 refreshTimer=setTimeout(()=>{
  if(section===3&&tool!==2){void showImage();return;}
  const selected=products.some(([,url])=>url===address)?address:el('product').value;
  if(key)showCustomer(selected);
 },350);
});
try{await refreshSession();}
catch{workspace(false);el('login-status').textContent='인증 서비스에 연결하지 못했습니다.';}
