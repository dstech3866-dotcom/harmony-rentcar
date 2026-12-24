/* Derived read-only view of the existing rendered rows. Never reads/writes server data. */
(() => {
  'use strict';
  const list = document.querySelector('#list');
  const zoom = document.querySelector('.zoom-controls');
  if (!list || !zoom || document.querySelector('#hMobileViewToggle')) return;
  const media = window.matchMedia('(max-width:650px)');
  let mode = 'simple', tableSnapshot = null, cards = null, selectedRow = null;
  const el = (tag, className, text) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const controls = el('div');
  controls.id = 'hMobileViewToggle';
  controls.setAttribute('role','group');
  controls.setAttribute('aria-label','모바일 가격표 보기 방식');
  controls.append(el('span','h-mobile-label','가격표 보기 방식'));
  const detailed = el('button','', '상세보기');
  const simple = el('button','', '간편보기');
  for (const b of [simple,detailed]) { b.type='button'; b.setAttribute('aria-controls','list'); controls.append(b); }
  zoom.parentNode.insertBefore(controls,zoom);
  const read = cell => cell?.textContent.trim() || '확인 필요';
  function clearSelection() {
    if(selectedRow) {
      selectedRow.classList.remove('h-mobile-selected-row');
      if(selectedRow.dataset.hMobileAddedTabindex==='1') {
        selectedRow.removeAttribute('tabindex'); delete selectedRow.dataset.hMobileAddedTabindex;
      }
      selectedRow=null;
    }
  }
  function fact(label,value) {
    const item=el('div','h-mobile-card-fact');
    item.append(el('dt','',label),el('dd','',value)); return item;
  }
  function makeCard(row) {
    const c = row.cells;
    const comparison=row.dataset.hLeaseComparison==='1';
    const model = c[3].cloneNode(true);
    model.querySelectorAll('.muted,.harmony-product-badge,.promo-mark,.h-lowest-conditions').forEach(n=>n.remove());
    const title = model.textContent.trim() || '차종 정보 확인';
    const product = c[3].querySelector('.harmony-product-badge')?.textContent.trim() || '렌트·리스';
    const category = ({
      '신차렌트':['new-rent','신차 렌트'],
      '중고렌트':['used-rent','중고차 렌트'],
      '신차리스':['new-lease','신차 리스'],
      '중고리스':['used-lease','중고차 리스']
    })[product.replace(/\s/g,'')] || ['unknown','상품 구분 확인 필요'];
    const card=el('article','h-mobile-card h-mobile-'+category[0]);
    const top=el('div','h-mobile-card-top');
    top.append(el('span','h-mobile-card-badge',category[1]),el('span','h-mobile-card-plate',read(c[0])));
    const isUsed=category[0].startsWith('used-');
    card.append(top,el('h3','h-mobile-card-title',title),el('p','h-mobile-card-meta',isUsed?read(c[2]):read(c[1])+' · '+read(c[2])));
    // Preserve the exact detailed row's styled contract badges separately from the title.
    // Comparison terms retain their own badges inside the cloned term list below.
    for (const source of c[3].querySelectorAll('.h-lowest-conditions')) {
      const conditions=source.cloneNode(true);
      conditions.style.margin='4px 0 9px';
      card.append(conditions);
    }
    const facts=el('dl','h-mobile-card-facts');
    if(isUsed)facts.append(fact('연식',read(c[1])),fact('현재 주행거리',read(c[6])));
    if(comparison){
      if(isUsed)card.append(facts);
      const terms=c[8].querySelector('.h-lease-term-list');
      if(terms)card.append(terms.cloneNode(true));
    }else{
      facts.append(fact('보증금',read(c[8])),fact('계약기간',read(c[9])));
      card.append(facts);
      const monthly=el('div','h-mobile-card-monthly');
      monthly.append(el('span','',product.includes('리스')?'월 리스료':'월 렌트료'),el('strong','',read(c[10])));
      card.append(monthly);
    }
    const options=el('div','h-mobile-card-options');
    options.append(el('div','h-mobile-card-options-label','옵션'),el('p','h-mobile-card-options-value',read(c[comparison?9:12])));
    card.append(options);
    const detail=el('button','h-mobile-card-detail','상세보기');
    detail.type='button';
    detail.setAttribute('aria-label',title+' 기존 상세 가격표 보기');
    detail.addEventListener('click',()=>{
      choose('detail');
      if(!row.isConnected)return;
      selectedRow=row;
      row.classList.add('h-mobile-selected-row');
      if(!row.hasAttribute('tabindex')){row.tabIndex=-1;row.dataset.hMobileAddedTabindex='1'}
      row.scrollIntoView({block:'center',inline:'nearest',behavior:'auto'});
      row.focus({preventScroll:true});
    });
    card.append(detail);
    return card;
  }
  function sync() {
    detailed.setAttribute('aria-pressed',String(mode==='detail'));
    simple.setAttribute('aria-pressed',String(mode==='simple'));
    list.dataset.hMobileView = mode;
    controls.dataset.hMobileView = mode;
    // Desktop and the default detailed mode don't construct extra card DOM.
    if(!media.matches || mode!=='simple'){
      if(cards?.isConnected)cards.remove();
      cards=null;tableSnapshot=null;
      return;
    }
    const table=list.querySelector('table.price-table');
    // Guard against a changed column layout: fall back to detailed rather than mislabeling values.
    const expected=['차량번호','연식','연료','차종 / 세부모델','외장 색상','내장 색상','주행거리','차량가격','보증금','계약기간','월 렌트료','만기 인수가','옵션내용'];
    const headers=table?[...table.querySelectorAll('thead th')].map(h=>h.textContent.trim()):[];
    if(!table){if(cards?.isConnected)cards.remove();cards=null;tableSnapshot=null;return}
    const comparisonHeaders=[...expected.slice(0,8),'48·60개월 조건 비교',expected[12]];
    const valid=expected.length===headers.length&&expected.every((h,i)=>h===headers[i]);
    const validComparison=comparisonHeaders.length===headers.length&&comparisonHeaders.every((h,i)=>h===headers[i]);
    if(!valid&&!validComparison){
      mode='detail';sync();return;
    }
    if(table===tableSnapshot && cards?.isConnected)return;
    if(cards?.isConnected)cards.remove();
    const rows=[...table.querySelectorAll('tbody tr')].filter(r=>r.cells.length===13||(r.dataset.hLeaseComparison==='1'&&r.cells.length===10&&r.cells[8].colSpan===4));
    if(!rows.length){mode='detail';sync();return}
    cards=el('section','h-mobile-price-cards');
    cards.setAttribute('aria-label','모바일 간편 가격표');
    const frag=document.createDocumentFragment();
    for(const row of rows)frag.append(makeCard(row));
    cards.append(frag);tableSnapshot=table;
    list.append(cards);
  }
  function choose(next){
    if(next!==mode)clearSelection();
    mode=next;sync();
  }
  detailed.addEventListener('click',()=>choose('detail'));
  simple.addEventListener('click',()=>choose('simple'));
  media.addEventListener('change',sync);
  // Existing search, product and condition filters call draw() and replace #list.
  // Observe only that container; a stable table reference prevents reinsertion loops.
  new MutationObserver(sync).observe(list,{childList:true});
  sync();
})();
