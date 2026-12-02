const banner=document.querySelector('.h-common-promo');
const root='https://gaygechqnvehajmsnvfb.supabase.co/storage/v1/object/public/gallery/inventory/';
async function read(name){
 const response=await fetch(root+name,{cache:'no-store'});
 return response.ok?response.json():null;
}
const originalTitle=banner?.querySelector('.h-promo-title')?.textContent||'';
export const fixedBannerReady=(async()=>{
 if(!banner)return null;
 try{
  const settings=await read('promo-banner.json');
  const value=settings&&Object.hasOwn(settings,'fixedUsed612')
   ? settings.fixedUsed612
   : await read('used612-promo-banner.json');
  if(value?.version===1&&value.id==='fixed:used612'&&value.placement==='used612'&&
     typeof value.visible==='boolean'&&typeof value.title==='string'&&typeof value.benefit==='string'){
   if(value.title.trim())banner.querySelector('.h-promo-title').textContent=value.title;
   if(value.benefit.trim())banner.querySelector('.h-promo-benefit').textContent=value.benefit;
   if(!value.visible){banner.hidden=true;banner.style.display='none';}
  }
 }catch{
  // Preserve the original fixed markup when no valid override can be read.
 }
 return {titles:[originalTitle,banner.querySelector('.h-promo-title')?.textContent||''],href:banner.getAttribute('href')};
})();
