import {bannerPresentation,isIntegrated,safeUrl} from './banner-fields.js';
const feed='https://gaygechqnvehajmsnvfb.supabase.co/storage/v1/object/public/gallery/inventory/promo-banner.json';

export function bannerCard(record) {
  const cfg=bannerPresentation(record), article=document.createElement('article');
  article.className='harmony-custom-banner';
  article.style.setProperty('--banner-size',cfg.fontSize+'px');
  article.style.setProperty('--banner-mobile-size',cfg.mobileSize+'px');
  article.style.fontWeight=cfg.weight;
  article.style.color=cfg.color;
  article.style.backgroundColor=cfg.background;
  const title=document.createElement('h2');
  title.textContent=record.title||'특별 프로모션';
  article.append(title);
  if(typeof record.subtitle==='string'&&record.subtitle){
    const subtitle=document.createElement('p');subtitle.textContent=record.subtitle;article.append(subtitle);
  }
  for(const key of ['benefit','note','extra']){
    if(typeof record[key]!=='string'||!record[key])continue;
    const line=document.createElement('p');
    line.textContent=record[key];
    article.append(line);
  }
  const legacyImage=typeof record.image==='string'&&record.image.length<=950000&&
    /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+={0,2}$/i.test(record.image);
  const imageUrl=legacyImage?record.image:safeUrl(record.image);
  if(imageUrl){
    const image=document.createElement('img');
    image.src=imageUrl;image.alt='';image.loading='lazy';image.style.maxWidth='100%';
    article.append(image);
  }
  if(cfg.button&&cfg.href){
    const link=document.createElement('a');
    link.className='harmony-custom-banner-action';
    link.textContent=cfg.button;
    link.href=cfg.href;
    link.style.color=cfg.buttonColor;
    link.style.backgroundColor=cfg.buttonBackground;
    article.append(link);
  }
  if(Array.isArray(record.models)&&/^(newcars|cars|newlease|usedlease)$/.test(record.category||'')){
    for(const model of record.models.filter(model=>typeof model==='string'&&model.trim()).slice(0,12)){
      const link=document.createElement('a');
      link.className='harmony-custom-banner-action';
      link.href='/'+record.category+'/?promo='+encodeURIComponent(model);
      link.textContent=model+' 보기';
      article.append(link);
    }
  }
  return article;
}

function isFixedAlias(record, fixed) {
  if(record.id==='fixed:used612')return true;
  if(!fixed?.href)return false;
  const title=value=>String(value||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
  if(!fixed.titles.some(value=>value&&title(value)===title(record.title)))return false;
  const href=bannerPresentation(record).href;
  if(!href)return false;
  const candidate=new URL(href,location.origin), original=new URL(fixed.href,location.origin);
  const sameSite=candidate.origin===original.origin||candidate.origin==='https://euphonious-babka-a95f32.netlify.app';
  const pathname=url=>url.pathname.replace(/(?:\/index\.html|\/)$/,'');
  return sameSite&&pathname(candidate)===pathname(original)&&
    candidate.searchParams.get('promo')===original.searchParams.get('promo');
}

const container=document.querySelector('[data-integrated-banners]');
if(container){
  try{
    const response=await fetch(feed,{cache:'no-store'});
    if(!response.ok)throw Error('Banner read failed');
    const {banners}=await response.json();
    if(Array.isArray(banners)){
      const place=container.dataset.integratedBanners;
      const fixed=place==='used612'?await (await import('./used612-promo.js')).fixedBannerReady:null;
      const visible=banners.filter(b=>isIntegrated(b)&&b.visible!==false&&bannerPresentation(b).locations.includes(place)&&!isFixedAlias(b,fixed));
      container.replaceChildren(...visible.map(bannerCard));
      container.hidden=visible.length===0;
    }
  }catch{ container.hidden=true; }
}
