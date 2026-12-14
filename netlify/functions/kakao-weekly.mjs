import sharp from 'sharp';
import glyphs from '../../kakao-kkomi/weekly-date-glyphs.json' with {type:'json'};
import {activeSlot,dateParts,validWeeklyKey,weekdayDateColor} from '../../kakao-kkomi/weekly.mjs';

const base = 'https://gaygechqnvehajmsnvfb.supabase.co/storage/v1/object/public/gallery/';
const noCache = {'Cache-Control':'no-store, max-age=0'};
export function dateOverlay(now,weekdayColors){
  const {label,weekday}=dateParts(now);
  const scale=.046;
  const textWidth=[...label+weekday].reduce((width,c)=>width+glyphs[c][0]*scale,0);
  let x=600-textWidth/2;
  const paths=[...label+weekday].map((c,i)=>{
    const [width,path]=glyphs[c];
    const start=x;
    x+=width*scale;
    return path?`<path d="${path}" transform="translate(${start} 598) scale(${scale} -${scale})" fill="${i<label.length?'#fff':'#ffe600'}"/>`:'';
  }).join('');
  const fill=weekdayColors?weekdayDateColor(now):'#0a1a38';
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect x="218" y="542" width="764" height="78" rx="35" fill="${fill}"/>${paths}</svg>`);
}

export async function weeklyImage(request,{now=new Date(),fetcher=fetch}={}){
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
  try{
    const read=path=>fetcher(base+path,{signal:AbortSignal.timeout(4000),redirect:'error'});
    const response=await read('inventory/kakao-preview.json?revision='+crypto.randomUUID());
    if(!response.ok)throw Error('metadata unavailable');
    const {weekly,kkomi,updatedAt}=await response.json();
    const key=weekly?.frames?.[activeSlot(weekly,now)];
    if(!validWeeklyKey(key))return new Response(null,{status:404,headers:noCache});
    const source=await read(key);
    if(!source.ok)throw Error('artwork unavailable');
    const file=await sharp(Buffer.from(await source.arrayBuffer()),{limitInputPixels:1000000})
      .composite([{input:dateOverlay(now,kkomi?.weekdayColors)}]).jpeg({quality:92}).toBuffer();
    return new Response(request.method==='HEAD'?null:file,{headers:{...noCache,'Content-Type':'image/jpeg',
      'X-Harmony-Kakao-Day':dateParts(now).iso,
      'X-Harmony-Kakao-Revision':String(updatedAt||'').replace(/[^A-Za-z0-9]/g,'').slice(0,60)}});
  }catch{
    return new Response(null,{status:502,headers:noCache});
  }
}

export default request=>weeklyImage(request);
