const path='inventory/kakao-preview.json';
export const portrait='/kakao-kkomi/portrait.webp';
export const defaults={visible:false,weekdayColors:false,width:280,top:24,side:'left',photo:'',backdrop:'lavender'};
export const validPath=value=>typeof value==='string'&&/^inventory\/kakao-preview\/[0-9]+\.jpg$/.test(value);
export async function readMetadata(client){
  const url=client.storage.from('gallery').getPublicUrl(path).data.publicUrl;
  const result=await fetch(url+'?revision='+crypto.randomUUID(),{cache:'no-store'});
  if(!result.ok)throw Error('기존 대표 이미지 설정을 읽지 못했습니다.');
  const data=await result.json();
  if(!validPath(data.image))throw Error('기존 대표 이미지 주소를 확인해 주세요.');
  return data;
}
export async function updateMetadata(client,changes){
  const write=async()=>{
    const current=await readMetadata(client);
    const last=Date.parse(current.updatedAt);
    const updatedAt=new Date(Math.max(Date.now(),Number.isFinite(last)?last+1:0)).toISOString();
    const next={...current,...changes,updatedAt};
    const blob=new Blob([JSON.stringify(next)],{type:'application/json'});
    const {error}=await client.storage.from('gallery').upload(path,blob,{contentType:'application/json',upsert:true,cacheControl:'0'});
    if(error)throw Error(error.message);
    const confirmed=await readMetadata(client);
    if(confirmed.updatedAt!==next.updatedAt||Object.keys(changes).some(key=>JSON.stringify(confirmed[key])!==JSON.stringify(next[key])))throw Error('저장 후 설정을 확인하지 못했습니다.');
    return confirmed;
  };
  return navigator.locks?navigator.locks.request('harmony-kakao-metadata',write):write();
}
export async function dispatchImage(imagePath,token){
  const response=await fetch('/.netlify/functions/trigger-kakao-publish',{
    method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({imagePath})
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||'자동 생성 요청에 실패했습니다.');
}
