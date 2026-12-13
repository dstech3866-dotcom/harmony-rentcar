import {imageBase} from '/admin/production-storage.js';
import {updateMetadata,dispatchImage} from '/kakao-kkomi/store.js';

const seasons={spring:'spring',summer:'summer',fall:'autumn',winter:'winter'};
export const representativeURL=metadata=>imageBase+metadata.image;

export function commonFrom(settings,metadata){
  const stock=metadata?.kkomi||{};
  const common=settings.common;
  const direction=settings.sending==='vertical'?'vertical':'horizontal';
  const card=settings[direction]||{};
  if(common)return {photo:'',showDog:false,weekdayColors:true,season:'',...common};

  const today=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',weekday:'short'}).format(new Date());
  const slot=Math.min(4,Math.max(0,['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(today)));
  const legacyPhoto=stock.photos?.[stock.photoMode==='auto'?slot:stock.photoSlot||0];
  return {
    photo:legacyPhoto||stock.photo||card.photos?.[slot]||'',
    showDog:Boolean(stock.visible||card.showDog),
    weekdayColors:stock.weekdayColors??true,
    season:Object.keys(seasons).find(key=>seasons[key]===stock.backdrop)||card.season||''
  };
}

export function stockSettings(previous,common,horizontal){
  return {...previous,
    singlePhoto:true,
    visible:common.showDog,
    weekdayColors:common.weekdayColors,
    photo:common.photo,
    side:Number(horizontal.dogX)<50?'left':'right',
    width:Math.max(180,Math.min(340,Math.round(Number(horizontal.dogWidth)*12))),
    top:Math.max(12,Math.min(130,Math.round(Number(horizontal.dogY)*6.3))),
    backdrop:seasons[common.season]||'lavender'
  };
}

export async function prepareRepresentative(file){
  const bitmap=await createImageBitmap(file);
  try{
    if(bitmap.width*bitmap.height>18000000)throw Error('대표 이미지가 너무 큽니다.');
    const canvas=document.createElement('canvas');
    canvas.width=1200;
    canvas.height=630;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,1200,630);
    const scale=Math.min(1200/bitmap.width,630/bitmap.height);
    const w=scale*bitmap.width,h=scale*bitmap.height;
    ctx.drawImage(bitmap,(1200-w)/2,(630-h)/2,w,h);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));
    if(!blob)throw Error('대표 이미지를 만들 수 없습니다.');
    return blob;
  }finally{bitmap.close();}
}

export async function saveLinkMedia(client,metadata,common,horizontal,replacement){
  let image=metadata.image;
  if(replacement){
    image='inventory/kakao-preview/'+Date.now()+'.jpg';
    const {error}=await client.storage.from('gallery').upload(image,replacement,{contentType:'image/jpeg',upsert:false,cacheControl:'31536000'});
    if(error)throw Error(error.message);
  }
  const next=await updateMetadata(client,{image,kkomi:stockSettings(metadata.kkomi,common,horizontal)},metadata.updatedAt);
  return next;
}

export async function refreshLinkMedia(client,metadata){
  const {data}=await client.auth.getSession();
  if(!data?.session?.access_token)throw Error('관리자 세션이 만료됐습니다.');
  await dispatchImage(metadata.image,data.session.access_token);
}
