export const pages = new Map([
  ['home','메인'],['newcars','신차렌트'],['cars','중고렌트'],
  ['newlease','신차리스'],['usedlease','중고리스'],['used612','6·12개월 중고렌트']
]);
export const isLegacySpecial = record => /^(avante2026|blackfriday)$/i.test(record?.id||'') ||
  /블랙프라이데이|black\s*friday/i.test(record?.title||'');
export const isIntegrated = record => record?.integrated?.version === 1 && !isLegacySpecial(record);
const color = (value,fallback) => /^#[0-9a-f]{6}$/i.test(value||'') ? value : fallback;
const text = (value,limit) => typeof value==='string' ? value.trim().slice(0,limit) : '';
const sizes = (value,fallback) => Number.isFinite(Number(value)) ? Math.min(34,Math.max(12,Number(value))) : fallback;
export function safeUrl(raw) {
  const value = text(raw,2048);
  if (!value || /[\\\u0000-\u0020]/.test(value)) return '';
  try {
    if (value.startsWith('/') && !value.startsWith('//')) return value;
    const url = new URL(value);
    return url.protocol==='https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}
export function bannerPresentation(record) {
  const config=record.integrated||{};
  const category=pages.has(record.category)&&record.category!=='home'?record.category:'newcars';
  const selected=Array.isArray(config.locations)?config.locations.filter(place=>pages.has(place)):['home',category];
  return {
    version:1,
    locations:[...new Set(selected)],
    fontSize:sizes(config.fontSize,20),
    mobileSize:sizes(config.mobileSize,17),
    weight:[400,500,600,700,800,900].includes(Number(config.weight))?Number(config.weight):700,
    color:color(config.color,'#173b60'),
    background:color(config.background,'#f5faff'),
    buttonColor:color(config.buttonColor,'#ffffff'),
    buttonBackground:color(config.buttonBackground,'#23606b'),
    button:text(config.button??'재고 확인',40),
    href:safeUrl(config.href??('/'+category+'/?promo='+encodeURIComponent(record.model||'')))
  };
}
