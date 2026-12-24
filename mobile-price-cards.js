/* Mobile-only mirrored view. Every contract row is taken from the original table. */
(()=>{
'use strict';
const script=document.currentScript, product=script?.dataset.hProduct;
const category=({'new':['new-rent','신차 렌트'],'used':['used-rent','중고차 렌트'],'newlease':['new-lease','신차 리스'],'usedlease':['used-lease','중고차 리스'],'used612':['used-rent','중고차 6·12개월 렌트']})[product];
const list=document.querySelector('#list'),zoom=document.querySelector('.zoom-controls,.size-controls');
if(!category||!list||!zoom||document.querySelector('#hMobileViewToggle'))return;
const media=matchMedia('(max-width:650px)');
const expected=['차량번호','연식','연료','차종 / 세부모델','외장 색상','내장 색상','주행거리','차량가격','보증금','계약기간','월 렌트료','만기 인수가','옵션내용'];
let mode='simple',selected=null,covered=[];
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const controls=el('div');controls.id='hMobileViewToggle';controls.setAttribute('role','group');controls.setAttribute('aria-label','모바일 가격표 보기 방식');
controls.append(el('span','h-mobile-label','가격표 보기 방식'));
const simple=el('button','','간편보기'),detail=el('button','','상세보기');
for(const b of [simple,detail]){b.type='button';b.setAttribute('aria-controls','list');controls.append(b)}
zoom.before(controls);
const read=c=>c?.textContent.trim()||'확인 필요';
const cleanPlate=c=>[...c.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim()||'확인 필요';
const fact=(k,v)=>{const n=el('div','h-mobile-card-fact');n.append(el('dt','',k),el('dd','',v));return n};
// Resolve rowspan across all columns; abort on unexpected shape rather than hide original data.
function expandComparison(table){
 if(!product.endsWith('lease')||table.dataset.hLeaseComparison!=='1')return null;
 const headers=[...table.querySelectorAll('thead th')].map(h=>h.textContent.trim());
 if(headers.length!==10||headers.slice(0,8).some((h,i)=>h!==expected[i])||headers[8]!=='48·60개월 조건 비교'||headers[9]!==expected[12])return null;
 const out=[];
 for(const row of table.querySelectorAll('tbody tr')){
  if(row.cells.length!==10||[...row.cells].some(c=>c.rowSpan!==1||c.colSpan!==1))return null;
  const list=row.cells[8].querySelector('.h-lease-term-list');
  if(!list||!list.querySelector('.h-lease-term'))return null;
  const cells=[...Array.from(row.cells).slice(0,8),null,null,null,null,row.cells[9]];
  out.push({row,cells,comparison:list});
 }
 return out.length?out:null;
}
function expand(table){
 if(table.dataset.hLeaseComparison==='1')return expandComparison(table);
 if(table.querySelectorAll('thead th').length!==13||![...table.querySelectorAll('thead th')].every((h,i)=>h.textContent.trim()===expected[i]))return null;
 const active=Array(13).fill(null);const out=[];
 for(const row of table.querySelectorAll('tbody tr')){
  const cells=Array(13).fill(null);
  for(let i=0;i<13;i++)if(active[i]){cells[i]=active[i].cell;if(--active[i].remain===0)active[i]=null}
  let pos=0;
  for(const cell of row.cells){
   while(pos<13&&cells[pos])pos++;
   if(pos>=13||cell.colSpan!==1||cell.rowSpan<1)return null;
   cells[pos]=cell;
   if(cell.rowSpan>1)active[pos]={cell,remain:cell.rowSpan-1};
   pos++;
  }
  if(cells.some(c=>!c))return null;
  out.push({row,cells});
 }
 return out.length&&active.every(a=>!a)?out:null;
}
function clearSelection(){if(selected){selected.classList.remove('h-mobile-selected-row');if(selected.dataset.hMobileAddedTabindex==='1'){selected.removeAttribute('tabindex');delete selected.dataset.hMobileAddedTabindex}selected=null}}
function clearCards(){for(const {wrap,cards} of covered){wrap.classList.remove('h-mobile-card-covered');cards.remove()}covered=[]}
function makeCard({row,cells:c,comparison},wrap){
 const card=el('article','h-mobile-card h-mobile-'+category[0]);
 const top=el('div','h-mobile-card-top');top.append(el('span','h-mobile-card-badge',category[1]),el('span','h-mobile-card-plate',cleanPlate(c[0])));
 const modelCell=c[3].cloneNode(true);modelCell.querySelectorAll('.harmony-product-badge').forEach(n=>n.remove());
 const model=read(modelCell);let brand='',modelName='',groupConditions=null,foundModel=false;
 for(let n=wrap.previousElementSibling;n;n=n.previousElementSibling){
  if(!foundModel&&n.classList.contains('model-title')){
   foundModel=true;modelName=(n.firstChild?.textContent||'').replace(/\s*·\s*\d+대\s*$/,'').trim();
   groupConditions=n.querySelector('.vc-customer');
  }
  if(n.classList.contains('brand-title')){brand=read(n);break}
 }
 const title=[brand,modelName&&!model.includes(modelName)?modelName:'',model].filter(Boolean).join(' · ');
 const isUsed=category[0].startsWith('used-');
 card.append(top,el('h3','h-mobile-card-title',title),el('p','h-mobile-card-meta',isUsed?read(c[2]):read(c[1])+' · '+read(c[2])));
 // Simple view mirrors only the exact model group's confirmed customer badges.
 // Never infer eligibility from price or show badges from a neighboring model.
 if(groupConditions){
  const conditions=groupConditions.cloneNode(true);
  conditions.style.margin='4px 0 9px';
  conditions.style.justifyContent='flex-start';
  conditions.style.alignItems='flex-start';
  conditions.style.flexDirection='row';
  for(const chip of conditions.querySelectorAll('.vc-chip')){
   chip.style.fontSize='var(--vc-mobile, .76rem)';
   chip.style.maxWidth='100%';
   chip.style.whiteSpace='normal';
   chip.style.wordBreak='keep-all';
  }
  card.append(conditions);
 }
 const annotation=el('div','h-mobile-card-annotation');
 for(const n of c[0].querySelectorAll('.h-promo-label,.h-promo-vehicle-note,.vehicle-note'))annotation.append(n.cloneNode(true));
 if(annotation.childNodes.length)card.append(annotation);
 const facts=el('dl','h-mobile-card-facts');
 if(isUsed)facts.append(fact('연식',read(c[1])),fact('현재 주행거리',read(c[6])));
 if(comparison){
  if(isUsed)card.append(facts);
  card.append(comparison.cloneNode(true));
 }else{
  facts.append(fact('보증금',read(c[8])),fact('계약기간',read(c[9])));card.append(facts);
  const monthly=el('div','h-mobile-card-monthly');monthly.append(el('span','',product.endsWith('lease')?'월 리스료':'월 렌트료'),el('strong','',read(c[10])));card.append(monthly);
 }
 const options=el('div','h-mobile-card-options');options.append(el('div','h-mobile-card-options-label','옵션'),el('p','h-mobile-card-options-value',read(c[12])));card.append(options);
 const btn=el('button','h-mobile-card-detail','상세보기');btn.type='button';btn.setAttribute('aria-label',title+' '+(comparison?'계약기간별 비교':read(c[9]))+' 기존 상세 가격표 보기');
 btn.onclick=()=>{choose('detail');if(!row.isConnected)return;selected=row;row.classList.add('h-mobile-selected-row');if(!row.hasAttribute('tabindex')){row.tabIndex=-1;row.dataset.hMobileAddedTabindex='1'}row.scrollIntoView({block:'center',inline:'nearest'});row.focus({preventScroll:true})};card.append(btn);return card;
}
const observer=new MutationObserver(()=>{if(media.matches&&mode==='simple')sync()});
function sync(){
 observer.disconnect();
 try{
  simple.setAttribute('aria-pressed',String(mode==='simple'));detail.setAttribute('aria-pressed',String(mode==='detail'));
  list.dataset.hMobileView=mode;controls.dataset.hMobileView=mode;
  clearCards();
  if(!media.matches||mode!=='simple')return;
  for(const table of list.querySelectorAll('table.price-table')){
   const wrap=table.closest('.table-scroll'),rows=expand(table);
   if(!wrap||!rows)continue;
   const cards=el('section','h-mobile-price-cards');cards.setAttribute('aria-label','모바일 간편 가격표');
   for(const row of rows)cards.append(makeCard(row,wrap));
   wrap.after(cards);wrap.classList.add('h-mobile-card-covered');covered.push({wrap,cards});
  }
 }finally{observer.observe(list,{childList:true,subtree:true,characterData:true})}
}
function choose(next){if(next!==mode)clearSelection();mode=next;sync()}
simple.onclick=()=>choose('simple');detail.onclick=()=>choose('detail');media.addEventListener('change',sync);sync();
})();
