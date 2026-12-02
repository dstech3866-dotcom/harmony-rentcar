 function load(src){
  const img=new Image();
  if(/^https?:/.test(src))img.crossOrigin='anonymous';
  img.src=src;
  return img.decode().then(()=>img);
 }
 function hsv(r,g,b){
  r/=255;g/=255;b/=255;
  const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
  const h=d?(max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4):0;
  return [(h*60+360)%360,max?d/max:0,max];
 }
 function rgb(h,s,v){
  const c=v*s,x=c*(1-Math.abs((h/60)%2-1)),m=v-c;
  const colors=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return colors.map(n=>Math.round((n+m)*255));
 }
 const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
 function contain(w,h,maxW,maxH){const scale=Math.min(maxW/w,maxH/h);return [Math.round(w*scale),Math.round(h*scale)];}
export async function composeBanner(canvas,sourceUrl,kkomi={},dateTime=new Date(), question=''){
  const source=await load(sourceUrl);
  const parts=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric',day:'numeric',weekday:'long'}).formatToParts(dateTime);
  const get=type=>parts.find(part=>part.type===type).value;
  const weekday=get('weekday');
  const art=document.createElement('canvas');art.width=1017;art.height=534;
  const a=art.getContext('2d',{willReadFrequently:true});
  a.drawImage(source,0,0,1017,534);
  let cropped=art;
  if(kkomi.visible){
   const pixels=a.getImageData(0,0,1017,534).data;
   const white=x=>{for(let y=0;y<534;y+=3){const i=(y*1017+x)*4;if(Math.min(pixels[i],pixels[i+1],pixels[i+2])<249)return false;}return true;};
   let l=0,r=0;
   while(l<152&&white(l))l++;
   while(r<152&&white(1016-r))r++;
   cropped=document.createElement('canvas');cropped.width=1017-l-r;cropped.height=534;
   cropped.getContext('2d').drawImage(art,l,0,cropped.width,534,0,0,cropped.width,534);
  }
  if(kkomi.weekdayColors){
   const hue=[168,215,268,144,345,205,186]['월화수목금토일'.indexOf(weekday[0])];
   const layer=cropped.getContext('2d');
   const pixels=layer.getImageData(0,0,cropped.width,534),d=pixels.data;
   for(let i=0;i<d.length;i+=4){
    const [h,s,v]=hsv(d[i],d[i+1],d[i+2]);
    if(h>=175&&h<=255&&s>=.13&&v>=.22){const color=rgb(hue,s,v);d[i]=color[0];d[i+1]=color[1];d[i+2]=color[2];}
   }
   layer.putImageData(pixels,0,0);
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
   const photo=await load((kkomi.photos||{})[kkomi.photoMode==='auto'?Math.min(4,'월화수목금토일'.indexOf(weekday[0])):kkomi.photoSlot]||kkomi.photo||'/kakao-kkomi/portrait.webp');
   const [w,h]=contain(photo.naturalWidth,photo.naturalHeight,width,522-y),px=x+(width-w)/2;
   ctx.save();ctx.beginPath();ctx.roundRect(px,y,w,h,20);ctx.clip();ctx.drawImage(photo,px,y,w,h);ctx.restore();
  }else ctx.drawImage(cropped,(1200-1017)/2,0);
  if(question){
   const stock=document.createElement('canvas');stock.width=1200;stock.height=534;
   stock.getContext('2d').drawImage(canvas,0,0,1200,534,0,0,1200,534);
   ctx.fillStyle='white';ctx.fillRect(0,0,1200,534);
   ctx.drawImage(stock,0,0,1200,534,170,0,860,383);
   ctx.fillStyle='#edf7f4';ctx.beginPath();ctx.roundRect(48,380,1104,152,18);ctx.fill();
   ctx.fillStyle='#11534a';ctx.textBaseline='middle';
   const font='"Malgun Gothic","Noto Sans CJK KR",sans-serif';
   ctx.font='bold 25px '+font;ctx.fillText('꼬미의 오늘의 퀴즈',76,407);
   ctx.font='bold 23px '+font;ctx.fillText('링크를 눌러 정답과 차량 재고 확인 →',715,407,400);
   ctx.fillStyle='#17233b';
   const normalized=question.replace(/\s+/gu,' ').trim();
   let lines=[];
   for(let size=36;size>=18;size-=2){
    ctx.font='bold '+size+'px '+font;
    lines=[''];
    for(const character of normalized){
     if(ctx.measureText(lines.at(-1)+character).width>1046)lines.push('');
     lines[lines.length-1]+=character;
    }
    if(lines.length<=3)break;
   }
   if(lines.length>3)throw Error('질문이 발송 이미지에 넣기에는 너무 깁니다.');
   lines.forEach((line,i)=>ctx.fillText(line.trim(),76,448+i*30));
  }
  ctx.fillStyle='#0a1a38';ctx.beginPath();ctx.roundRect(218,542,764,78,35);ctx.fill();
  ctx.font='bold 46px "Malgun Gothic","Noto Sans CJK KR",sans-serif';
  ctx.textBaseline='middle';
  const date=get('year')+'년 '+get('month')+'월 '+get('day')+'일 ';
  const left=600-(ctx.measureText(date).width+ctx.measureText(weekday).width)/2;
  ctx.fillStyle='white';ctx.fillText(date,left,581);
  ctx.fillStyle='#ffe600';ctx.fillText(weekday,left+ctx.measureText(date).width,581);
}
