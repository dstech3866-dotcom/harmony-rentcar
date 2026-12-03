// Only a dated, immutable card receives separate Open Graph metadata.
export function cardFor(url, now = Date.now()){
  const promo=url.searchParams.has('promo');
  const date=url.searchParams.get(promo?'promo':'quiz')||'';
  const card=url.searchParams.get('card')||'';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^9\d{39}$/.test(card))return null;
  const day=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(+day)||day.toISOString().slice(0,10)!==date||(!promo&&[0,6].includes(day.getUTCDay())))return null;
  const publishAt=Date.parse(date+'T07:00:00+09:00');
  return {date,card,promo,published:promo||now>=publishAt};
}
export const cardKey=card=>'inventory/kakao-preview/'+card+'.jpg';
