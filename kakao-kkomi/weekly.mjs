export const datePalette = Object.freeze(['#805600','#137044','#7443a7','#a5253c','#1749a6']);
export const weekdayDateColor = date => datePalette[['월','화','수','목','금'].indexOf(dateParts(date).weekday[0])] || datePalette[4];
export const days = ['mon','tue','wed','thu','fri'];
export const slots = [...days,'manual','base'];
export const colors = ['#c28922','#168654','#804ab5','#c43649','#1464d3'];
export const newArtwork = Object.freeze({
  mon:'01_Monday_Gold.jpg', tue:'02_Tuesday_Green.jpg', wed:'03_Wednesday_Purple.jpg',
  thu:'04_Thursday_Red.jpg', fri:'05_Friday_Blue.jpg'
});
export const originalKey = 'inventory/kakao-preview/1796947809908.jpg';
export const defaultSlot = key => ({color:colors[days.indexOf(key)] || '#1464d3',
  strength:days.includes(key)?100:0, source:''});
export const defaults = () => ({
  mode:'auto', slots:Object.fromEntries(slots.map(key=>[key,defaultSlot(key)]))
});
export const newWeek = () => {
  const config=defaults();
  for(const day of days)Object.assign(config.slots[day],{artwork:'keys',strength:0});
  return config;
};
export const dateParts = date => {
  const kst = new Date(date.getTime()+9*3600000);
  const [year,month,day] = kst.toISOString().slice(0,10).split('-');
  return {iso:[year,month,day].join('-'), label:year+'년 '+Number(month)+'월 '+Number(day)+'일 ',
    weekday:'일월화수목금토'[kst.getUTCDay()]+'요일', slot:days[kst.getUTCDay()-1] || 'base'};
};
export function activeSlot(config,date) {
  if(config?.mode==='manual')return 'manual';
  return config?.mode==='auto'?dateParts(date).slot:'base';
}
export const validWeeklyKey = key => typeof key==='string' &&
  /^inventory\/kakao-preview\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(key);
