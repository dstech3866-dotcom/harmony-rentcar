import {weekdayDateColor} from './weekly.mjs';
 function load(src){
  const img=new Image();
  if(/^https?:/.test(src))img.crossOrigin='anonymous';
  img.src=src;
  return img.decode().then(()=>img);
 }
 const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
 function contain(w,h,maxW,maxH){const scale=Math.min(maxW/w,maxH/h);return [Math.round(w*scale),Math.round(h*scale)];}
export const inventoryArtWidth=1200;
export const inventoryArtHeight=567;
export const inventoryDateHeight=33;
export function isInventoryArtwork(image){
  return image.naturalWidth===inventoryArtWidth&&image.naturalHeight===inventoryArtHeight;
}
export function drawInventoryDate(ctx,label,{background,color='#fff',weight='700',size=24,weekday=''}){
  const footerTop=inventoryArtHeight;
  const padding=4;
  const lineHeight=inventoryDateHeight-2*padding;
  ctx.save();
  ctx.fillStyle=background;
  ctx.fillRect(0,footerTop,inventoryArtWidth,inventoryDateHeight);
  ctx.textBaseline='alphabetic';
  ctx.textAlign='left';
  let px=Math.max(12,Math.min(25,Math.floor(size)||24));
  let metrics;
  do{
    ctx.font=weight+' '+px+'px system-ui, sans-serif';
    metrics=ctx.measureText(label+weekday);
    if(metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent<=lineHeight)break;
    px--;
  }while(px>=12);
  const baseline=footerTop+padding+(lineHeight+metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2;
  const x=(inventoryArtWidth-metrics.width)/2;
  ctx.fillStyle=color;
  ctx.fillText(label,x,baseline);
  if(weekday){
    ctx.fillStyle='#ffe600';
    ctx.fillText(weekday,x+ctx.measureText(label).width,baseline);
  }
  ctx.restore();
}
export async function composeBanner(canvas,sourceUrl,kkomi={},dateTime=new Date(),drawDate=true){
  const source=await load(sourceUrl);
  const parts=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric',day:'numeric',weekday:'long'}).formatToParts(dateTime);
  const get=type=>parts.find(part=>part.type===type).value;
  const weekday=get('weekday');
  if(!kkomi.visible&&isInventoryArtwork(source)){
   canvas.width=inventoryArtWidth;
   canvas.height=inventoryArtHeight+inventoryDateHeight;
   const ctx=canvas.getContext('2d');
   ctx.fillStyle='#fff';
   ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(source,0,0);
   if(drawDate)drawInventoryDate(ctx,get('year')+'년 '+get('month')+'월 '+get('day')+'일 ',{
     background:kkomi.weekdayColors?weekdayDateColor(dateTime):'#0a1a38',weekday
   });
   return;
  }
  const art=document.createElement('canvas');art.width=1200;art.height=534;
  const a=art.getContext('2d',{willReadFrequently:true});
  const cover=Math.max(1200/source.naturalWidth,534/source.naturalHeight);
  const sw=source.naturalWidth*cover,sh=source.naturalHeight*cover;
  a.fillStyle='#fff';a.fillRect(0,0,1200,534);
  a.drawImage(source,(1200-sw)/2,(534-sh)/2,sw,sh);
  let cropped=art;
  if(kkomi.visible){
   const pixels=a.getImageData(0,0,1200,534).data;
   const white=x=>{for(let y=0;y<534;y+=3){const i=(y*1200+x)*4;if(Math.min(pixels[i],pixels[i+1],pixels[i+2])<249)return false;}return true;};
   let l=0,r=0;
   while(l<152&&white(l))l++;
   while(r<152&&white(1199-r))r++;
   cropped=document.createElement('canvas');cropped.width=1200-l-r;cropped.height=534;
   cropped.getContext('2d').drawImage(art,l,0,cropped.width,534,0,0,cropped.width,534);
  }
  canvas.width=1200;canvas.height=630;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,1200,630);
  if(kkomi.visible){
   const width=clamp(Number(kkomi.width)||280,180,340),y=clamp(Number(kkomi.top)||24,12,130);
   const left=kkomi.side!=='right',x=left?18:1182-width;
   ctx.fillStyle=({lavender:'#f1ecfb',spring:'#e9f5eb',summer:'#e7f4fa',autumn:'#f7eee2',winter:'#edf2fa'})[kkomi.backdrop]||'#f1ecfb';
   ctx.beginPath();ctx.roundRect(18,12,1164,510,22);ctx.fill();
   const start=left?x+width+5:18,end=left?1182:x-5;
   const [aw,ah]=contain(cropped.width,534,end-start,534);
   ctx.drawImage(cropped,left?start:end-aw,(534-ah)/2,aw,ah);
   const photo=await load(kkomi.photo||'/kakao-kkomi/portrait.webp');
   const [w,h]=contain(photo.naturalWidth,photo.naturalHeight,width,522-y),px=x+(width-w)/2;
   ctx.save();ctx.beginPath();ctx.roundRect(px,y,w,h,20);ctx.clip();ctx.drawImage(photo,px,y,w,h);ctx.restore();
  }else{
   // Expand the existing banner horizontally without cropping its text or vehicle.
   ctx.drawImage(cropped,0,0,1200,534);
  }
  if(!drawDate)return;
  ctx.fillStyle=kkomi.weekdayColors?weekdayDateColor(dateTime):'#0a1a38';
  ctx.beginPath();ctx.rect(0,542,1200,78);ctx.fill();
  ctx.font='bold 46px "Malgun Gothic","Noto Sans CJK KR",sans-serif';
  ctx.textBaseline='middle';
  const date=get('year')+'년 '+get('month')+'월 '+get('day')+'일 ';
  const left=600-(ctx.measureText(date).width+ctx.measureText(weekday).width)/2;
  ctx.fillStyle='white';ctx.fillText(date,left,581);
  ctx.fillStyle='#ffe600';ctx.fillText(weekday,left+ctx.measureText(date).width,581);
}
