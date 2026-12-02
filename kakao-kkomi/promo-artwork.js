import {readMetadata,updateMetadata} from './store.js';
import {publishShareCard} from './share-admin.js';
import {artworkBucket,artworkType} from '../quiz/shared.js';
import {assetKey} from '../quiz/themes.js';

const firstDay='2026-12-03';
const firstArtwork='/kakao-kkomi/intro-2026-12-03.webp';
const extensions={'image/webp':'webp','image/jpeg':'jpg','image/png':'png'};
const $=id=>document.getElementById(id);

async function shareCanvas(blob){
  const art=await createImageBitmap(blob);
  try{
    const canvas=document.createElement('canvas');
    canvas.width=1200;canvas.height=630;
    const c=canvas.getContext('2d');
    c.fillStyle='#e9f2fb';c.fillRect(0,0,1200,630);
    const scale=Math.min(590/art.width,606/art.height);
    const w=art.width*scale,h=art.height*scale;
    c.drawImage(art,(610-w)/2,(630-h)/2,w,h);
    c.fillStyle='#102e55';
    c.font='bold 34px "Malgun Gothic","Noto Sans CJK KR",sans-serif';
    c.fillText('하모니렌트카',650,170);
    c.font='bold 43px "Malgun Gothic","Noto Sans CJK KR",sans-serif';
    c.fillText('오늘의 홍보 소식',650,254);
    c.font='bold 28px "Malgun Gothic","Noto Sans CJK KR",sans-serif';
    c.fillText('신차·중고차 재고현황',650,328);
    c.fillStyle='#16736c';c.fillRect(650,377,475,75);
    c.fillStyle='#fff';c.fillText('홈페이지에서 재고 확인 →',675,425);
    return canvas;
  }finally{art.close();}
}

export function initPromoArtwork(client,metadata){
  const storage=client.storage.from(artworkBucket);
  let original, objectUrl, request=0, busy=false;
  const day=$('promo-day'), file=$('promo-file'), preview=$('promo-original'), download=$('promo-download');
  const status=$('promo-status'), copy=$('promo-copy'), save=$('promo-save');
  const controls=[day,file,copy,save];
  function setBusy(active){
    busy=active;
    controls.forEach(control=>{control.disabled=active;});
    copy.disabled=active||!original;
  }
  async function select(){
    const id=++request,date=day.value;
    original=null;copy.disabled=true;preview.hidden=true;download.hidden=true;$('promo-link-field').hidden=true;
    preview.removeAttribute('src');download.removeAttribute('href');
    if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}
    const key=assetKey(metadata.promoArtwork?.[date]);
    try{
      let blob;
      if(key){
        const {data,error}=await storage.download(key);
        if(error)throw Error(error.message);
        blob=new Blob([data],{type:artworkType(key)});
      }else if(date===firstDay){
        const response=await fetch(firstArtwork);
        if(!response.ok)throw Error('첫날 소개 이미지 응답 오류');
        blob=await response.blob();
      }
      if(id!==request)return;
      if(!blob){status.textContent='이 날짜에 등록된 홍보 이미지가 없습니다.';return;}
      original=blob;objectUrl=URL.createObjectURL(blob);
      preview.src=objectUrl;preview.hidden=false;
      download.href=objectUrl;download.download='harmony-promo-'+date+'.'+extensions[blob.type];download.hidden=false;
      status.textContent=date+' · '+(date===firstDay&&!key?'꼬미 첫날 소개 이미지':'등록된 홍보 이미지');
      copy.disabled=busy;
    }catch(error){if(id===request)status.textContent='원본을 불러오지 못했습니다 · '+error.message;}
  }
  day.onchange=()=>{file.value='';void select();};
  save.onclick=async()=>{
    const selected=file.files[0], date=day.value;
    if(!date||!selected){status.textContent='게시 날짜와 원본 이미지 파일을 선택하세요.';return;}
    const extension=extensions[selected.type];
    if(!extension||selected.size>5000000){status.textContent='5MB 이하 JPG·PNG·WebP 파일을 선택하세요.';return;}
    setBusy(true);
    try{
      const bitmap=await createImageBitmap(selected);
      bitmap.close();
      const key=crypto.randomUUID()+'.'+extension;
      const {error}=await storage.upload(key,selected,{contentType:selected.type,upsert:false});
      if(error)throw Error(error.message);
      const current=await readMetadata(client);
      metadata=await updateMetadata(client,{promoArtwork:{...current.promoArtwork,[date]:key}});
      file.value='';
      await select();
    }catch(error){status.textContent='등록하지 못했습니다 · '+error.message;}
    finally{setBusy(false);}
  };
  copy.onclick=async()=>{
    const blob=original,date=day.value;
    if(!blob)return;
    setBusy(true);
    const link=shareCanvas(blob).then(canvas=>publishShareCard(client,canvas,date,'promo'));
    try{
      let copied=false;
      if(typeof ClipboardItem==='function'&&navigator.clipboard?.write){
        try{
          await navigator.clipboard.write([new ClipboardItem({'text/plain':link.then(url=>new Blob([url],{type:'text/plain'}))})]);
          copied=true;
        }catch{}
      }
      const url=await link;
      const output=$('promo-link');output.value=url;$('promo-link-field').hidden=false;
      if(!copied){try{await navigator.clipboard.writeText(url);copied=true;}catch{}}
      const later=Date.now()<Date.parse(date+'T07:00:00+09:00');
      status.textContent=(copied?'홈페이지 통합 발송용 링크를 복사했습니다.':'아래 링크를 선택해 복사하세요.')+
        (later?' 미리보기는 게시일 오전 7시부터 표시됩니다.':'');
      if(!copied){output.focus();output.select();}
    }catch(error){status.textContent='링크를 만들지 못했습니다 · '+error.message;}
    finally{setBusy(false);}
  };
  $('promo-artwork').hidden=false;
  void select();
}
