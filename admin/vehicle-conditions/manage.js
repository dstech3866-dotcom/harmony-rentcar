const rules = window.VehicleConditions;
let client;
const $ = id => document.getElementById(id);
const productLinks = {new: 'newcars', used: 'cars', used612: 'used612', newlease: 'newlease', usedlease: 'usedlease'};
const inventories = new Map();
let config;
let loadedConfig;
const prefs = [
  ['default', '기본값'], ['allow', '적용'], ['deny', '제외']
];

function node(tag, text, parent) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}
function option(select, value, label) {
  const element = node('option', label, select);
  element.value = value;
}

async function authorize() {
  const {data, error} = await client.auth.getUser();
  if (error || data.user?.app_metadata?.harmony_admin !== true) {
    throw new Error('관리자 센터에서 권한이 있는 계정으로 로그인해 주세요.');
  }
}

function ruleSelect(rule, mapping, key, name, parent, inheritedLabel) {
  const select = node('select', '', parent);
  select.setAttribute('aria-label', name);
  for (const [value, label] of prefs) option(select, value, value === 'default' ? inheritedLabel : label);
  const saved = mapping[key]?.[rule];
  select.value = typeof saved === 'boolean' ? (saved ? 'allow' : 'deny') : 'default';
  select.addEventListener('change', () => {
    const next = {...mapping[key]};
    if (select.value === 'default') delete next[rule];
    else next[rule] = select.value === 'allow';
    if (Object.keys(next).length) mapping[key] = next;
    else delete mapping[key];
    renderPreview();
  });
}

function currentModel() {
  const kind = $('product').value;
  const all = inventories.get(kind);
  const key = $('model').value;
  const items = all.filter(car => rules.modelKey(kind, car) === key);
  return {kind, key, items, counts: rules.identityCounts(kind, all)};
}

function renderPreview() {
  const {kind, items, counts} = currentModel();
  const preview = $('preview');
  preview.replaceChildren();
  if (!items.length) return;
  if (!config.visible) {
    node('p', '현재 고객 화면에서 모든 조건 표시를 숨깁니다.', preview);
    return;
  }
  const title = node('div', items[0].model + ' · ' + items.length + '대', preview);
  title.className = 'preview-title';
  const terms = car => car.terms?.length ? car.terms : [{}];
  title.insertAdjacentHTML('beforeend', rules.customerBadges(kind, items[0], inventories.get(kind), config, counts));

}

function renderDesignPreview() {
  for (const id of ['design-pc','design-mobile']) {
    const target=$(id); target.replaceChildren();
    for (const [name, kinds] of [['레이 · 3대',['age']],['투싼 · 5대',['age','installment']],['포터 · 12대',['installment']]]) {
      const title=node('div',name,target); title.className='preview-title model-title';
      title.insertAdjacentHTML('beforeend','<div class="vc-customer">'+kinds.map(rule=>rules.designChip(rule,config)).join('')+'</div>');
    }
  }
  renderPreview();
}
function renderDesignControls() {
  const target=$('design-controls'); target.replaceChildren();
  for (const rule of ['age','installment']) {
    const field=node('fieldset','',target); node('legend',rules.badges[rule],field);
    const controls=node('div','',field); controls.className='controls';
    for (const [key,label] of [['pc','PC 크기(px)'],['mobile','모바일 크기(px)'],['weight','굵기'],['color','글씨색'],['background','배경색']]) {
      const wrapper=node('label',label,controls);
      const input=node(key==='weight'?'select':'input','',wrapper);
      if(key==='weight') for(const w of [400,500,600,700,800,900]) option(input,String(w),String(w));
      else if(key==='pc'||key==='mobile'){input.type='number';input.min=10;input.max=24;input.step='any';input.required=true;}
      else input.type='color';
      input.value=config.design[rule][key];
      input.addEventListener('input',()=>{
        if(!input.validity.valid)return;
        config.design[rule][key]=['pc','mobile','weight'].includes(key)?Number(input.value):input.value;
        renderDesignPreview();
      });
    }
  }
  renderDesignPreview();
}
$('design-reset').addEventListener('click',()=>{config.design=rules.designDefaults();renderDesignControls();});
function carLabel(car) {
  return [car.plate || '등록 예정', car.assetCode, car.year, car.color].filter(Boolean).join(' · ');
}

function savedIdentity(key) {
  try {
    const parts = JSON.parse(key);
    return Array.isArray(parts) ? parts : [];
  } catch {
    return [];
  }
}

function showIdentityWarnings(kind, counts) {
  const warning = $('identity-warning');
  const cars = inventories.get(kind);
  const missing = cars.filter(car => !rules.identity(kind, car)).length;
  const duplicated = cars.filter(car => counts.get(rules.identity(kind, car)) > 1).length;
  const held = Object.keys(config.vehicles).filter(key => {
    const [product] = savedIdentity(key);
    return product === kind && counts.get(key) !== 1;
  });
  warning.replaceChildren();
  warning.hidden = !(missing || duplicated || held.length);
  if (warning.hidden) return;
  node('strong', '차량 식별 확인 필요', warning);
  node('p', '식별이 불확실한 차량에는 차종·자동 기준을 적용합니다. 저장된 차량별 예외는 보관하며 같은 식별자가 다시 한 대로 확인되면 적용합니다.', warning);
  if (missing || duplicated) node('p', '식별 정보 누락 ' + missing + '행 · 식별 정보 중복 ' + duplicated + '행', warning);
  if (held.length) {
    const details = node('details', '', warning);
    node('summary', '적용 보류 중인 저장 예외 ' + held.length + '건', details);
    const list = node('ul', '', details);
    for (const key of held) node('li', savedIdentity(key).slice(2).join(' · '), list);
  }
}

function renderModel() {
  const {kind, key, items, counts} = currentModel();
  showIdentityWarnings(kind, counts);
  const supported = Object.keys(rules.badges).filter(rule => rules.supports(kind, rule));
  $('bulk').replaceChildren();
  $('vehicle-head').replaceChildren();
  $('vehicles').replaceChildren();
  const header = node('tr', '', $('vehicle-head'));
  node('th', '차량', header);
  for (const rule of supported) {
    node('th', rules.badges[rule], header);
    if (key) {
      const label = node('label', rules.badges[rule], $('bulk'));
      ruleSelect(rule, config.models, key, '차종 ' + rules.badges[rule], label, '자동 기준');
    }
  }
  if (!items.length) node('td', '게시된 차량이 없습니다.', node('tr', '', $('vehicles')));
  for (const car of items) {
    const row = node('tr', '', $('vehicles'));
    const label = carLabel(car);
    const heading = node('td', label, row);
    node('small', (car.terms || []).map(term => term.months + '개월 ' + (term.deposit || '보증금 미확인')).join(' / '), heading);
    const id = rules.identity(kind, car);
    for (const rule of supported) {
      const cell = node('td', '', row);
      if (counts.get(id) !== 1) node('small', id ? '중복 식별자 · 개별 설정 보류' : '식별 정보 누락 · 개별 설정 보류', cell);
      else ruleSelect(rule, config.vehicles, id, label + ' ' + rules.badges[rule], cell, '차종/자동 기준');
    }
  }
  renderPreview();
}

function renderProduct() {
  const kind = $('product').value;
  const groups = new Map(inventories.get(kind).map(car => [rules.modelKey(kind, car), [car.brand, car.model].join(' ')]));
  $('model').replaceChildren();
  for (const [key, label] of [...groups].sort((a, b) => a[1].localeCompare(b[1], 'ko'))) option($('model'), key, label);
  $('published').href = '/' + productLinks[kind] + '/';
  renderModel();
}

async function readInventory(kind) {
  const response = await fetch(rules.root + 'inventory/' + kind + '.json?v=' + Date.now(), {
    cache: 'no-store', signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error(rules.labels[kind] + ' 재고를 읽지 못했습니다. HTTP ' + response.status);
  const data = await response.json();
  if (!Array.isArray(data.cars)) throw new Error(rules.labels[kind] + ' 재고 형식을 확인해 주세요.');
  return data.cars;
}

async function init() {
  const {createClient} = await import('https://esm.sh/@supabase/supabase-js@2').catch(() => {
    throw new Error('관리자 로그인 모듈을 불러오지 못했습니다. 연결 상태를 확인해 주세요.');
  });
  client = createClient(rules.project, 'sb_publishable_OFGuCgOffh-ofXnDu80eAA_9Z1wQclO');
  await authorize();
  config = await rules.readConfig();
  loadedConfig = JSON.stringify(config);
  await Promise.all(Object.keys(rules.labels).map(async kind => {
    inventories.set(kind, await readInventory(kind));
  }));
  for (const [kind, label] of Object.entries(rules.labels)) option($('product'), kind, label);
  $('visible').checked = config.visible;
  $('threshold').value = config.threshold;
  renderProduct();
  renderDesignControls();
  $('manager').hidden = false;
  $('status').textContent = '현재 게시된 재고와 조건을 불러왔습니다.';
}

$('product').addEventListener('change', renderProduct);
$('model').addEventListener('change', renderModel);
$('visible').addEventListener('change', () => {
  config.visible = $('visible').checked;
  renderPreview();
});
$('threshold').addEventListener('input', () => {
  if (!$('threshold').validity.valid) return;
  config.threshold = $('threshold').valueAsNumber;
  renderPreview();
});
$('manager').addEventListener('submit', async event => {
  event.preventDefault();
  if ($('save').disabled) return;
  const draft = structuredClone(config);
  $('save').disabled = true;
  $('status').textContent = '저장 중';
  try {
    await authorize();
    if (JSON.stringify(await rules.readConfig()) !== loadedConfig) {
      throw new Error('다른 화면에서 설정이 변경되었습니다. 새로고침한 뒤 다시 적용해 주세요.');
    }
    const previous = JSON.parse(loadedConfig).vehicles;
    const changes = [...new Set([...Object.keys(previous), ...Object.keys(draft.vehicles)])]
      .filter(key => JSON.stringify(previous[key]) !== JSON.stringify(draft.vehicles[key]));
    const products = [...new Set(changes.map(key => savedIdentity(key)[0]))];
    const fresh = new Map(await Promise.all(products.map(async kind => [kind, rules.identityCounts(kind, await readInventory(kind))])));
    if (changes.some(key => fresh.get(savedIdentity(key)[0])?.get(key) !== 1)) {
      throw new Error('재고가 변경되어 편집한 차량의 식별자를 확인할 수 없습니다. 기존 예외는 보관되어 있습니다. 새로고침 후 재고를 확인해 주세요.');
    }
    const payload = JSON.stringify(rules.validate({...draft, updatedAt: new Date().toISOString()}));
    const {error} = await client.storage.from('gallery').upload(rules.path, new Blob([payload], {type: 'application/json'}), {
      upsert: true, contentType: 'application/json', cacheControl: '0'
    });
    if (error) throw error;
    if (JSON.stringify(await rules.readConfig()) !== payload) throw new Error('저장한 값이 다시 조회되지 않습니다.');
    loadedConfig = payload;
    $('status').textContent = '설정 저장과 다시 불러오기 확인을 완료했습니다.';
  } catch (error) {
    $('status').textContent = '저장 확인 실패 · ' + error.message;
  } finally {
    $('save').disabled = false;
  }
});

init().catch(error => { $('status').textContent = error.message; });
