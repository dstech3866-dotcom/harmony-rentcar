(() => {
  'use strict';
  const project = 'https://gaygechqnvehajmsnvfb.supabase.co';
  const root = project + '/storage/v1/object/public/gallery/';
  const path = 'inventory/vehicle-conditions.json';
  const labels = {
    new: '신차렌트', used: '중고렌트', used612: '6·12개월 중고렌트',
    newlease: '신차리스', usedlease: '중고리스'
  };
  const badges = {age: '만 23세~26세 미만 가능', installment: '보증금 2회 분납 가능'};
  const ageNote = '월 렌트료 5만원 추가 · 계약 중 만 26세가 되어도 렌트료 유지';
  const ageModels = {
    현대: ['캐스퍼', '베뉴', '아반떼', '쏘나타', '코나', '투싼', 'i30', 'i40', '엑센트', '벨로스터'],
    기아: ['모닝', '레이', '프라이드', 'K3', 'K4', 'K5', '스토닉', '니로', '쏘울', '셀토스', '스포티지', '쏘렌토']
  };
  const compact = value => String(value ?? '').normalize('NFKC').replace(/[\s-]/g, '').toUpperCase();
  const modelName = car => compact(car.model).replace(/^(디올뉴|더올뉴|더뉴|올뉴|뉴)/, '').replace(/^포터2$/, '포터');
  const modelKey = (kind, car) => JSON.stringify([kind, compact(car.brand), modelName(car)]);
  const supports = (kind, rule) => Object.hasOwn(labels, kind) &&
    (rule === 'age' ? !kind.endsWith('lease') : rule === 'installment' && kind !== 'used612');
  const assetNumber = car => /^AST[A-Z0-9]+$/.test(compact(car.assetCode)) ? compact(car.assetCode) : '';
  const registration = car => /^\d{2,3}[가-힣]\d{4}$/.test(compact(car.plate)) ? compact(car.plate) : '';
  function identity(kind, car) {
    const asset = assetNumber(car);
    if (asset) return JSON.stringify([kind, 'asset', asset]);
    const plate = registration(car);
    const year = String(car.year ?? '').match(/(?:19|20)\d{2}/)?.[0];
    const brand = compact(car.brand);
    const model = modelName(car);
    return plate && brand && model && year ? JSON.stringify([kind, 'plate', plate, brand, model, year]) : '';
  }

  function identityCounts(kind, cars) {
    const counts = new Map();
    const plates = new Map();
    for (const car of cars) {
      const key = identity(kind, car);
      const plate = registration(car);
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
      if (plate) plates.set(plate, (plates.get(plate) || 0) + 1);
    }
    // The same plate is ambiguous even when asset codes or model metadata differ.
    for (const car of cars) {
      const key = identity(kind, car);
      const duplicates = plates.get(registration(car)) || 0;
      if (key && duplicates > 1) counts.set(key, Math.max(duplicates, counts.get(key)));
    }
    return counts;
  }

  function deposit(term) {
    const value = String(term?.deposit ?? '').replace(/[\s,원₩]/g, '');
    return /^\d+$/.test(value) ? Number(value) : NaN;
  }

  function designDefaults() {
    return {age:{pc:12.16,mobile:12.16,weight:700,color:'#164477',background:'#dbeafe'}, installment:{pc:12.16,mobile:12.16,weight:700,color:'#694509',background:'#ffe6a3'}};
  }
  function normalizeDesign(value) {
    const result = designDefaults();
    for (const rule of Object.keys(result)) {
      const source = value?.[rule];
      for (const key of ['pc','mobile']) if (typeof source?.[key] === 'number' && Number.isFinite(source[key]) && source[key]>=10 && source[key]<=24) result[rule][key]=source[key];
      if ([400,500,600,700,800,900].includes(source?.weight)) result[rule].weight=source.weight;
      for (const key of ['color','background']) if (typeof source?.[key]==='string' && /^#[0-9a-f]{6}$/i.test(source[key])) result[rule][key]=source[key];
    }
    return result;
  }
  function designChip(rule, config) {
    const d=normalizeDesign(config?.design)[rule];
    const label=badges[rule]+(rule==='age'?' (렌트료 5만원 추가)':'');
    return `<span class="vc-chip vc-${rule}" style="--vc-pc:${d.pc}px;--vc-mobile:${d.mobile}px;--vc-weight:${d.weight};--vc-color:${d.color};--vc-bg:${d.background}">${label}</span>`;
  }
  function defaults() {
    return {version: 1, visible: true, threshold: 1500000, models: {}, vehicles: {}, design: designDefaults()};
  }
  function validate(config) {
    if (config?.version !== 1 || typeof config.visible !== 'boolean' ||
      !Number.isSafeInteger(config.threshold) || config.threshold < 0 ||
      !config.models || !config.vehicles || Array.isArray(config.models) || Array.isArray(config.vehicles) ||
      typeof config.models !== 'object' || typeof config.vehicles !== 'object') {
      throw new Error('차량 조건 설정 형식이 올바르지 않습니다.');
    }
    return {...config, design: normalizeDesign(config.design)};
  }
  function qualifies(rule, kind, car, term, config, counts) {
    if (!supports(kind, rule)) return false;
    const key = identity(kind, car);
    const individual = counts?.get(key) === 1 ? config.vehicles[key]?.[rule] : undefined;
    if (typeof individual === 'boolean') return individual;
    const model = config.models[modelKey(kind, car)]?.[rule];
    if (typeof model === 'boolean') return model;
    if (rule === 'age') return (ageModels[compact(car.brand)] || []).some(name => compact(name) === modelName(car));
    const amount = deposit(term);
    const porter = kind.endsWith('lease') && modelName(car) === '포터' && amount === 1000000;
    return porter || amount >= config.threshold;
  }
  async function readConfig() {
    const response = await fetch(root + path + '?v=' + Date.now(), {
      cache: 'no-store', signal: AbortSignal.timeout(8000)
    });
    // Supabase Storage returns 404 or a legacy 400 with a 404 body for missing objects.
    if (response.status === 404 || (response.status === 400 &&
      String((await response.json().catch(() => ({}))).statusCode) === '404')) return defaults();
    if (!response.ok) throw new Error('차량 조건 설정을 읽지 못했습니다. HTTP ' + response.status);
    return validate(await response.json());
  }

  function chip(rule, suffix = '') {
    const description = rule === 'age'
      ? ' title="' + ageNote + '" aria-label="' + badges.age + suffix + ' · ' + ageNote + '"'
      : '';
    return '<span class="vc-chip vc-' + rule + '"' + description + '>' + badges[rule] + suffix + '</span>';
  }

  function modelMatches(rule, kind, cars, termsFor, config, counts) {
    const eligible = new Map();
    const inventory = new Set();
    let mixedTerms = false;
    for (const car of cars) {
      const key = registration(car) || assetNumber(car) || car;
      inventory.add(key);
      const terms = termsFor(car);
      const matched = terms.filter(term => qualifies(rule, kind, car, term, config, counts));
      if (!matched.length) continue;
      if (!eligible.has(key)) eligible.set(key, car);
      if (matched.length < terms.length) mixedTerms = true;
    }
    return {eligible, total: inventory.size, mixedTerms};
  }

  function groupBadges(kind, cars, termsFor, config, counts) {
    if (!config?.visible) return '';
    const html = Object.keys(badges).map(rule => {
      const {eligible, total, mixedTerms} = modelMatches(rule, kind, cars, termsFor, config, counts);
      if (!eligible.size) return '';
      const suffix = eligible.size < total ? ' · ' + eligible.size + '대' :
        mixedTerms ? ' · 일부 계약기간' : '';
      return chip(rule, suffix);
    }).join('');
    return html ? '<span class="vc-group">' + html + '</span>' : '';
  }

  function customerBadges(kind, headingCar, inventory, config, counts) {
    if (!config?.visible) return '';
    // Search, fuel and contract filters must not turn a partial model into an all-eligible model.
    const key = modelKey(kind, headingCar);
    const cars = inventory.filter(car => modelKey(kind, car) === key);
    const html = Object.keys(badges).map(rule => {
      if (!supports(kind, rule) || !cars.length) return '';
      const allEligible = cars.every(car => {
        const terms = car.terms?.length ? car.terms : [{}];
        return terms.every(term => qualifies(rule, kind, car, term, config, counts));
      });
      if (!allEligible) return '';
      return designChip(rule, config);
    }).join('');
    return html ? '<div class="vc-customer">' + html + '</div>' : '';
  }

  function rowBadges(kind, car, term, config, counts, rule) {
    return config?.visible && qualifies(rule, kind, car, term, config, counts) ? chip(rule) : '';
  }

  function connect(redraw) {
    const view = {config: null, counts: new Map()};
    let request = 0;
    async function refresh() {
      const current = ++request;
      const config = await readConfig().catch(() => null);
      if (current !== request || JSON.stringify(view.config) === JSON.stringify(config)) return;
      view.config = config;
      redraw();
    }
    window.addEventListener('focus', refresh);
    void refresh();
    return view;
  }

  window.VehicleConditions = {
    project, root, path, labels, badges, ageNote, modelKey, supports, identity, identityCounts,
    defaults, designDefaults, normalizeDesign, designChip, validate, qualifies, readConfig, groupBadges, rowBadges, customerBadges, connect
  };
})();
