import {createClient} from './production-storage.js';
import {pathFor,storageKey,validSlug} from '/channels/model.js';
import {bindPasswordChange} from './password-change.js';

const auth=createClient().auth;
const el=id=>document.getElementById(id);
const passwordChange=bindPasswordChange(auth,document);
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
  ['꼬미 퀴즈 관리','/quiz/admin.html'],['카카오톡 공유 관리','/admin/share-card/card.html']]]
];
let section=0, tool=0, refreshTimer, layoutObserver, mutationObserver;
const editor=el('editor'), customer=el('customer');
let previewSlug=null, channelDraft=null, customerAddress=home;
const quizTool=()=>sections[section][2][tool]?.[1]==='/quiz/admin.html';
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
 editor.hidden=false;
 el('save-status').hidden=true;
 if(!sameEditor){editor.style.height='200px';editor.src=destination;}
 else applyStockToEditor();
 el('stock-picker').hidden=section!==0||index!==0;
 Array.from(el('tools').children).forEach((child,i)=>child.setAttribute('aria-current',String(i===tool)));
 if(section!==3||quizTool())showCustomer(section===0&&index===0?paths.get(key):customerAddress||defaultPage);
 el('customer-panel').hidden=shareCardTool();
 el('layout').classList.toggle('share-editor-only',shareCardTool());
 el('product').closest('label').hidden=channelTool();
 sizeCustomer();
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
 passwordChange.setActive(active);
 el('customer-home').hidden=!active;
 if(active)chooseSection(Math.max(0,sections.findIndex((_,i)=>location.hash==='#menu-'+(i+1))));
 else{editor.removeAttribute('src');customer.removeAttribute('src');}
}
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
addEventListener('message',event=>{
 if(shareCardTool()||event.origin!==location.origin||event.source!==editor.contentWindow||event.data?.type!=='harmony-storage-write')return;
 const {customer:address,key,error,kind}=event.data;
 if(key===storageKey)return;
 const status=el('save-status');
 status.hidden=false;status.dataset.outcome=error?'error':'success';
 status.textContent=error?(kind==='remove'?'삭제 실패 · ':'저장 실패 · ')+error:kind==='remove'?'삭제 완료 · 고객 미리보기 갱신':'저장 완료 · 고객 미리보기 갱신';
 if(error)return;
 clearTimeout(refreshTimer);
 refreshTimer=setTimeout(()=>{
  const selected=products.some(([,url])=>url===address)?address:el('product').value;
  if(key)showCustomer(selected);
 },350);
});
try{await refreshSession();}
catch{workspace(false);el('login-status').textContent='인증 서비스에 연결하지 못했습니다.';}
