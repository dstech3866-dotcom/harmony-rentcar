import sharp from 'sharp';
import glyphs from '../../kakao-kkomi/weekly-date-glyphs.json' with {type:'json'};
import {activeSlot,dateParts,validWeeklyKey,weekdayDateColor} from '../../kakao-kkomi/weekly.mjs';

const base = 'https://gaygechqnvehajmsnvfb.supabase.co/storage/v1/object/public/gallery/';
const noCache = {'Cache-Control':'no-store, max-age=0'};
export function dateOverlay(now,weekdayColors,top=542,height=78){
  const {label,weekday}=dateParts(now);
  const scale=.046;
  // Center the glyph artwork vertically in the selected date band.
  // Font paths span y=-83..838; account for the shorter 63px strip.
  const glyphHeight=755*scale;
  const baseline=top+Math.round((height-glyphHeight)/2+838*scale);
  const textWidth=[...label+weekday].reduce((width,c)=>width+glyphs[c][0]*scale,0);
  let x=600-textWidth/2;
  const paths=[...label+weekday].map((c,i)=>{
    const [width,path]=glyphs[c];
    const start=x;
    x+=width*scale;
    return path?`<path d="${path}" transform="translate(${start} ${baseline}) scale(${scale} -${scale})" fill="${i<label.length?'#fff':'#ffe600'}"/>`:'';
  }).join('');
  const fill=weekdayColors?weekdayDateColor(now):'#0a1a38';
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect x="0" y="${top}" width="1200" height="${height}" fill="${fill}"/>${paths}</svg>`);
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
    let frame=Buffer.from(await source.arrayBuffer());
    // Previously saved frames have a white margin around the 1017px artwork.
    // Widen only legacy frames with confirmed blank side columns; keep new frames intact.
    if(!kkomi?.visible){
      const {data,info}=await sharp(frame,{limitInputPixels:1000000}).removeAlpha().raw().toBuffer({resolveWithObject:true});
      if(info.width===1200&&info.height===630&&info.channels===3){
        const blank=x=>{for(let y=0;y<534;y+=2){const i=(y*1200+x)*3;if(Math.min(data[i],data[i+1],data[i+2])<240)return false;}return true;};
        let left=0,right=0;
        while(left<92&&blank(left))left++;
        while(right<92&&blank(1199-right))right++;
        if(left>=85&&right>=85){
          const art=await sharp(frame).extract({left:91,top:0,width:1017,height:534}).resize(1200,534,{fit:'fill'}).toBuffer();
          frame=await sharp({create:{width:1200,height:630,channels:3,background:'#fff'}}).composite([{input:art,left:0,top:0}]).png().toBuffer();
        }
      }
    }
    const dimensions=await sharp(frame,{limitInputPixels:1000000}).metadata();
    // Uploaded weekday artwork is 1200x567: keep every artwork pixel intact
    // and place the 63px date strip underneath instead of covering its bottom.
    const dateTop=dimensions.width===1200&&dimensions.height===567?567:542;
    const dateHeight=630-dateTop;
    // Extend the 1200x567 artwork to the full 1200x630 OG canvas before compositing.
    // Sharp rejects an overlay taller than the input, so extend by 63px first;
    // this preserves every source pixel without cropping.
    const canvas = dimensions.width===1200&&dimensions.height===567
      ? sharp(frame,{limitInputPixels:1000000}).extend({top:0,bottom:63,left:0,right:0,background:'#ffffff'})
      : sharp(frame,{limitInputPixels:1000000});
    const file=await canvas
      .composite([{input:dateOverlay(now,kkomi?.weekdayColors,dateTop,dateHeight)}]).jpeg({quality:92}).toBuffer();
    return new Response(request.method==='HEAD'?null:file,{headers:{...noCache,'Content-Type':'image/jpeg',
      'X-Harmony-Kakao-Day':dateParts(now).iso,
      'X-Harmony-Kakao-Revision':String(updatedAt||'').replace(/[^A-Za-z0-9]/g,'').slice(0,60)}});
  }catch{
    return new Response(null,{status:502,headers:noCache});
  }
}

export default request=>weeklyImage(request);
