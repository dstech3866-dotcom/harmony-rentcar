import {activeEntry} from '../quiz/shared.js';
import {cardKey} from './share-route.mjs';

export async function readShareQuiz(client){
  const {data,error}=await client.from('harmony_quiz').select('config').eq('id',1).single();
  if(error||!data?.config)throw Error('퀴즈 설정을 읽을 수 없습니다.');
  return data.config;
}
export function selectShareQuiz(quiz, mode, now=Date.now()){
  if(!quiz?.visible)return null;
  if(mode==='current')return activeEntry(quiz.entries,now)||null;
  const cutoff=new Date(now+7200000).toISOString().slice(0,10);
  return quiz.entries.filter(entry=>entry.enabled!==false&&entry.date>cutoff)
    .sort((a,b)=>a.date.localeCompare(b.date))[0]||null;
}
export async function publishShareCard(client,canvas,date,kind='quiz'){
  const jpg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.93));
  if(!jpg)throw Error('발송 이미지를 만들 수 없습니다.');
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',await jpg.arrayBuffer()));
  const id='9'+BigInt('0x'+Array.from(hash.slice(0,16),x=>x.toString(16).padStart(2,'0')).join('')).toString().padStart(39,'0');
  const bucket=client.storage.from('gallery'), key=cardKey(id);
  const publicUrl=bucket.getPublicUrl(key).data.publicUrl;
  const stored=await fetch(publicUrl,{cache:'no-store'});
  if(!stored.ok){
    const {error}=await bucket.upload(key,jpg,{upsert:false,contentType:'image/jpeg',cacheControl:'31536000'});
    if(error){
      const retry=await fetch(publicUrl,{cache:'no-store'});
      if(!retry.ok)throw Error('발송 이미지 저장 실패 · '+error.message);
    }
  }
  const url=new URL('/',location.origin);
  url.searchParams.set(kind,date);
  url.searchParams.set('card',id);
  return url.href;
}
