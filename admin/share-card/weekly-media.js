import {activeSlot,colors,defaultSlot,defaults,newArtwork,newWeek,originalKey,slots,validWeeklyKey} from '/kakao-kkomi/weekly.mjs';
import {tint} from '/kakao-kkomi/tint.mjs';
import {composeBanner} from '/kakao-kkomi/compose.js';
import {imageBase} from '/admin/production-storage.js';

const labels={mon:'월요일',tue:'화요일',wed:'수요일',thu:'목요일',fri:'금요일',manual:'수동',base:'기본'};
const root='/kakao-kkomi/weekly/';
const byId=id=>document.getElementById(id);
const jpeg=canvas=>new Promise((resolve,reject)=>canvas.toBlob(
  blob=>blob?resolve(blob):reject(Error('이미지를 만들 수 없습니다.')),'image/jpeg',.94));

export function weeklyEditor({changed,announce}){
  const files=new Map();
  const mode=byId('weekly-mode'),select=byId('weekly-slot'),preview=byId('weekly-preview');
  const color=byId('weekly-color'),strength=byId('weekly-strength');
  const presets=byId('weekly-presets'),input=byId('weekly-file');
  for(const key of slots){
    select.add(new Option(labels[key],key));
    preview.add(new Option(labels[key],key));
  }
  const palette=[...colors,'#a16b20','#e1a328','#e78133','#b25d39','#5e7c33','#309d63','#007f76',
    '#0698a7','#267ca7','#2d4e9c','#533699','#9256a5','#a73674','#d15482','#a21c32',
    '#763c37','#637694','#515f5e','#696365'];
  const names=['골드','그린','퍼플','레드','블루','브론즈','앰버','오렌지','테라코타','올리브',
    '에메랄드','틸','청록','스카이','인디고','바이올렛','라벤더','마젠타','로즈','크림슨',
    '브라운','슬레이트','세이지','웜 그레이'];
  palette.forEach((preset,index)=>presets.add(new Option(names[index]+' '+preset,preset)));
  let saved,config,base,pendingFile;
  const slot=()=>config.slots[select.value];
  function sync(){
    mode.value=config.mode;
    color.value=slot().color;
    strength.value=slot().strength;
    presets.value=slot().color;
    byId('weekly-strength-value').value=strength.value+'%';
    byId('weekly-source').textContent=files.has(select.value)||slot().source?'개별 등록 이미지':slot().artwork==='keys'?'신규 대표 이미지':'원본 기반 이미지';
  }
  function init(metadata){
    saved=metadata.weekly;
    const initial=defaults();
    config={mode:saved?.mode||initial.mode,slots:Object.fromEntries(slots.map(key=>
      [key,{...defaultSlot(key),...saved?.slots?.[key]}]))};
    base=metadata.image;
    select.value='mon';
    sync();
  }
  select.onchange=()=>{preview.value=select.value;sync();changed(false);};
  preview.onchange=()=>changed(false);
  mode.onchange=()=>{config.mode=mode.value;preview.value='today';changed();};
  color.oninput=presets.onchange=strength.oninput=event=>{
    slot().color=event.target===presets?presets.value:color.value;
    slot().strength=event.target!==strength&&Number(strength.value)===0?100:Number(strength.value);
    preview.value=select.value;
    sync();
    changed();
  };
  input.onchange=async()=>{
    const file=input.files[0],key=select.value;
    input.value='';
    if(!file)return;
    const token=Symbol();
    pendingFile=token;
    changed(false);
    try{
      if(file.size>5000000||!/^image[/](jpeg|png|webp)$/.test(file.type))throw Error('5MB 이하 JPG·PNG·WebP를 선택하세요.');
      const bitmap=await createImageBitmap(file);
      const pixels=bitmap.width*bitmap.height;
      bitmap.close();
      if(pixels>18000000)throw Error('대표 이미지가 너무 큽니다.');
      if(pendingFile!==token)return;
      discard(key);
      files.set(key,{file,url:URL.createObjectURL(file)});
      config.slots[key].source='';
      delete config.slots[key].artwork;
      select.value=preview.value=key;
      sync();
      changed();
    }catch(error){announce(error.message);}
    finally{if(pendingFile===token)pendingFile=null;}
  };
  function discard(key){
    const old=files.get(key);
    if(old)URL.revokeObjectURL(old.url);
    files.delete(key);
  }
  byId('weekly-restore-slot').onclick=()=>{
    slot().strength=0;
    preview.value=select.value;
    sync();
    changed();
  };
  function applyPreset(make){
    pendingFile=null;
    for(const key of slots)discard(key);
    config=make();
    select.value='mon';preview.value='today';
    sync();
    changed();
  }
  byId('weekly-reset').onclick=()=>applyPreset(defaults);
  byId('weekly-new-set').onclick=()=>applyPreset(newWeek);
  const newSource=key=>root+'new/'+newArtwork[key];
  function raw(key,settings,staged){
    const entry=settings.slots[key];
    const custom=staged&&files.get(key)?.url;
    const source=custom||(validWeeklyKey(entry.source)?imageBase+entry.source:null);
    const preset=entry.artwork==='keys'&&newArtwork[key]?newSource(key):null;
    return {entry,source:source||preset||(base===originalKey?root+'original.jpg':imageBase+base),custom:!!(source||preset)};
  }
  async function art(key,settings=config,staged=true){
    const {entry,source,custom}=raw(key,settings,staged);
    if(!entry.strength)return source;
    const preset=defaultSlot(key);
    if(!custom&&base===originalKey&&entry.color===preset.color&&entry.strength===preset.strength)return root+key+'.jpg';
    const img=new Image();
    if(source.startsWith('https:'))img.crossOrigin='anonymous';
    img.src=source;
    await img.decode();
    const ratio=Math.min(1,1200/img.naturalWidth,1600/img.naturalHeight);
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    tint(pixels.data,canvas.width,canvas.height,entry.color,entry.strength,!custom&&base===originalKey);
    ctx.putImageData(pixels,0,0);
    return canvas.toDataURL('image/jpeg',.94);
  }
  async function download(source,name){
    try{
      const response=await fetch(await source);
      if(!response.ok)throw Error('이미지를 읽을 수 없습니다.');
      const url=URL.createObjectURL(await response.blob()),link=document.createElement('a');
      link.href=url;link.download=name;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(error){announce(error.message);}
  }
  byId('weekly-download').onclick=()=>{
    const key=select.value,{entry,source}=raw(key,config,true);
    const type=files.get(key)?.file.type.split('/')[1]||(source.startsWith('data:')?'jpg':source.split('.').at(-1));
    void download(art(key),'harmony-'+key+'.'+(entry.strength?'jpg':type==='jpeg'?'jpg':type));
  };
  byId('weekly-original').onclick=()=>void download(base===originalKey?root+'original.jpg':imageBase+base,'harmony-original.jpg');
  async function upload(client,blob){
    const extension=blob.type.split('/')[1].replace('jpeg','jpg');
    const path='inventory/kakao-preview/'+crypto.randomUUID()+'.'+extension;
    const {error}=await client.storage.from('gallery').upload(path,blob,
      {contentType:blob.type,upsert:false,cacheControl:'31536000'});
    if(error)throw Error(error.message);
    return path;
  }
  return {init,
    pending:()=>Boolean(pendingFile),
    preview:(now)=>art(preview.value==='today'?activeSlot(config,now):preview.value),
    outgoing:(now,weekly)=>art(activeSlot(weekly,now),weekly||defaults(),false),
    async stage(client,stock,all){
      const next=structuredClone(config);
      next.frames={...saved?.frames};
      for(const key of slots){
        const selected=files.get(key);
        const same=JSON.stringify(next.slots[key])===JSON.stringify(saved?.slots?.[key]);
        if(!all&&!selected&&same&&validWeeklyKey(next.frames[key]))continue;
        if(selected)next.slots[key].source=await upload(client,selected.file);
        const canvas=document.createElement('canvas');
        await composeBanner(canvas,await art(key),stock,new Date(),false);
        next.frames[key]=await upload(client,await jpeg(canvas));
      }
      return next;
    },
    commit(weekly){
      saved=weekly;
      config=structuredClone(weekly);
      for(const key of slots)discard(key);
      sync();
    }
  };
}
