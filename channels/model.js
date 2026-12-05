export const storageKey='inventory/promotion-channels.json';
export const storageUrl='https://gaygechqnvehajmsnvfb.supabase.co/storage/v1/object/public/gallery/'+storageKey;
export const appearance={pc:23,mobile:18,weight:800,color:'#173655',background:'#eef5fb',border:'#c4d9ee'};
export const defaults={
 agency:{...appearance,title:'자격조건',highlight:'본인 명의 휴대전화가 있으시면 신용 상태와 관계없이 상담 가능합니다',note:'연령·운전면허 등 기본 계약 조건 충족 시 계약 진행 가능',visible:true},
 daangn:{...appearance,title:'장기렌트 맞춤 상담',highlight:'합리적인 월 렌트료, 전국 비대면 계약 상담',note:'신차·중고차 즉시출고 안내',visible:true}
};
export const validSlug=slug=>/^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/.test(slug);
export const pathFor=slug=>slug==='agency'?'/':slug==='daangn'?'/daangn/':'/channel/'+slug+'/';
export function slugFor(path){
 if(path==='/'||path==='/index.html')return 'agency';
 const match=/^\/(?:channel\/([a-z0-9-]+)|(daangn))\/?$/.exec(path);
 if(!match)return null;
 const slug=match[1]||match[2];
 return validSlug(slug)&&(!match[1]||!Object.hasOwn(defaults,slug))?slug:null;
}
const range=(value,min,max,fallback)=>Number.isFinite(Number(value))?Math.round(Math.max(min,Math.min(max,Number(value)))):fallback;
export function channel(value={}){
 const clean={visible:value.visible!==false};
 for(const [key,max] of Object.entries({title:40,highlight:120,note:180}))clean[key]=typeof value[key]==='string'?value[key].trim().slice(0,max):'';
 for(const [key,min,max] of [['pc',14,40],['mobile',12,32],['weight',400,900]])clean[key]=range(value[key],min,max,appearance[key]);
 for(const key of ['color','background','border'])clean[key]=/^#[\da-f]{6}$/i.test(value[key]||'')?value[key]:appearance[key];
 return clean;
}
export const emptyChannels=()=>({revision:null,channels:{}});
export function validateChannels(data){
 if(!data||typeof data.revision!=='string'||!data.channels||typeof data.channels!=='object'||Array.isArray(data.channels))throw Error('홍보 채널 설정 형식이 올바르지 않습니다.');
 return data;
}
export async function readChannels(cacheNonce){
 const url=new URL(storageUrl);
 if(cacheNonce)url.searchParams.set('cacheNonce',cacheNonce);
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),8000);
 try{
  const response=await fetch(url,{cache:'no-store',signal:controller.signal});
  if(!response.ok){
   const error=await response.json().catch(()=>null);
   if(response.status===404||error?.code==='NoSuchKey'||error?.error==='not_found')return emptyChannels();
   throw Error('홍보 채널 설정을 읽지 못했습니다.');
  }
  return validateChannels(await response.json());
 }finally{clearTimeout(timer);}
}
