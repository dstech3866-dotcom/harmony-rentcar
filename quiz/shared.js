import {assetKey,themeFor} from './themes.js';
export const mascot = '/quiz/kkomi.webp';
export const linkTargets = {
  promotion: ['특별 프로모션', '/#campaignDisplay'],
  prices: ['통합 가격표', '/lowest/'],
  recommended: ['신차 재고 확인', '/newcars/'],
  inventory: ['중고차 재고 확인', '/cars/']
};
export const initial = {
  visible: false, image: mascot, message: '', entries: [],
  style: {size: 19, color: '#17434a', background: '#edf7f4'},
  links: Object.fromEntries(Object.entries(linkTargets).map(([key,[,url]])=>[key,url]))
};
const dayMs = 86400000;
const limit = 400;
const color = (value, fallback) => /^#[a-f0-9]{6}$/i.test(value || '') ? value : fallback;
export function dateNumber(date) {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date+'T00:00:00Z') : NaN;
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0,10) !== date) throw Error('날짜 형식을 확인하세요.');
  return time / dayMs;
}
export function weekdays(date, count) {
  let n = dateNumber(date);
  if(!Number.isInteger(count)||count<1||count>31) throw Error('등록 개수는 1~31개여야 합니다.');
  const days = [];
  while (days.length < count) {
    const time = new Date(n++ * dayMs);
    if (![0,6].includes(time.getUTCDay())) days.push(time.toISOString().slice(0,10));
  }
  return days;
}
export function activeEntry(entries, now = Date.now()) {
  const cutoff = Math.floor((Number(now)+9*3600000)/dayMs);
  return entries.filter(x => {
    const n = dateNumber(x.date);
    return x.enabled !== false && ![0,6].includes(new Date(n*dayMs).getUTCDay()) && n <= cutoff && n >= cutoff-4;
  }).sort((a,b)=>b.date.localeCompare(a.date))[0];
}
export function safeLink(value, fallback='') {
  try {
    const s=String(value||'').trim();
    if (s.startsWith('/') && !s.startsWith('//') && !/[\\\s]/.test(s)) return s;
    const u=new URL(s);
    return u.protocol==='https:'&&!u.username&&!u.password ? u.href : fallback;
  } catch {return fallback;}
}
export function styleOf(value={}) {
  return {size:Math.max(14,Math.min(26,Number(value?.size)||19)),color:color(value?.color,initial.style.color), background:color(value?.background,initial.style.background)};
}
export function mergeEntries(existing, incoming) {
  const records = new Map(existing.map(x=>[x.date,x]));
  const dates = new Set();
  for (const row of incoming) {
    const n=dateNumber(row.date);
    if ([0,6].includes(new Date(n*dayMs).getUTCDay())) throw Error(row.date+'은 주말입니다.');
    if(dates.has(row.date)) throw Error(row.date+' 날짜가 일괄 자료에서 중복됩니다.');
    dates.add(row.date);
    const next={date:row.date,enabled:row.enabled!==false,theme:themeFor(row.theme)};
    const story=String(row.story||'').trim();
    if(story.length>40)throw Error(row.date+'의 카드 이야기는 40자 이하여야 합니다.');
    if(story)next.story=story;
    const art=assetKey(row.art);
    if(art)next.art=art;
    const answerArt=assetKey(row.answerArt);
    if(answerArt)next.answerArt=answerArt;
    for (const [key,max] of [['question',110],['answer',100],['explanation',450]]) {
      const value=String(row[key]||'').trim();
      if(!value||value.length>max) throw Error(row.date+'의 '+{question:'문제',answer:'정답',explanation:'해설'}[key]+'을 확인하세요.');
      next[key]=value;
    }
    records.set(row.date,next);
  }
  if(records.size>limit) throw Error('일정은 최대 '+limit+'건까지 저장할 수 있습니다.');
  const rows=[...records.values()].sort((a,b)=>a.date.localeCompare(b.date));
  const last=new Map();
  for(const row of rows){
    const question=row.question.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
    if(!question) throw Error(row.date+'의 문제 문구를 확인하세요.');
    const n=dateNumber(row.date);
    if(last.has(question) && n-last.get(question)<30) throw Error(row.date+'의 문제가 최근 30일 일정과 중복됩니다.');
    last.set(question,n);
  }
  return rows;
}
export function safeImage(value){
  return /^data:image\/webp;base64,[a-zA-Z0-9+/=]{1,300000}$/.test(value||'') ? value : safeLink(value,mascot);
}

export const artworkBucket='harmony-quiz-art';
export const answerArtworkBucket='harmony-quiz-answer-art';
export const artworkTypes={webp:'image/webp',png:'image/png',jpg:'image/jpeg'};
export const artworkType=key=>artworkTypes[assetKey(key).split('.').at(-1)];
