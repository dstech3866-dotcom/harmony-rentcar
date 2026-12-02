import {createClient} from './production-storage.js';
const panels={
 inventory:['inventoryAdmin','contentAdmin'],short:['shortAdmin'],campaign:['campaignManager','avantePromoAdmin','promoAdmin'],
 common:['hBannerAdmin'],targets:['hPromoSelector'],avante:['avantePromoAdmin'],
 friday:['promoAdmin'],kakao:['hColorPanel'],deposit:['adminPanel'],age:['adminPanel']
};
const name=new URLSearchParams(location.search).get('integratedPanel');
if(panels[name]){
 const {data}=await createClient().auth.getUser();
 if(data?.user?.app_metadata?.harmony_admin!==true){
  document.body.textContent='관리자 로그인 필요';
  document.documentElement.classList.remove('integrated-loading');
  throw Error('관리자 권한 필요');
 }
 const selected=panels[name].map(id=>document.getElementById(id)).filter(Boolean);
 const paths=new Set();
 for(const panel of selected)for(let node=panel;node&&node!==document.body;node=node.parentElement)paths.add(node);
 function restrict(parent){
  for(const child of parent.children){
   if(child.matches('script,style,link,template')||selected.includes(child))continue;
   if(paths.has(child)){
    child.classList.add('integrated-ancestor');
    restrict(child);
   }else child.classList.add('integrated-hidden');
  }
 }
 if(selected.length)restrict(document.body);
 for(const panel of selected)panel.dataset.integratedRoot='';
 if(name==='inventory'){
  for(const id of ['inventoryKind','contentKind']){
   const select=document.getElementById(id);
   (select?.closest('label')||select)?.classList.add('integrated-hidden');
  }
 }
 if(name==='campaign'){
  const campaign=document.getElementById('campaignManager');
  for(const [id,label] of [['avantePromoAdmin','아반떼 기존 배너'],['promoAdmin','블랙프라이데이 기존 배너']]){
   const panel=document.getElementById(id);
   if(!campaign||!panel)continue;
   const group=document.createElement('details');
   group.className='integrated-promo-details';
   const title=document.createElement('summary');
   title.textContent=label;
   group.append(title,panel);
   campaign.append(group);
  }
 }
 if(name==='targets')document.getElementById('hBannerAdmin')?.classList.add('integrated-hidden');
}

document.documentElement.classList.remove('integrated-loading');
