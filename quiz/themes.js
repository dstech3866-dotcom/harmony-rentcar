export const themes={
  christmas:{label:'크리스마스 트리',badge:'꼬미와 함께하는 크리스마스',accent:'#8a302f',panel:'#fcf1e8'},
  santa:{label:'산타가 지나간 밤',badge:'꼬미와 산타의 겨울밤',accent:'#244373',panel:'#eef3ff'},
  rudolph:{label:'루돌프의 숲',badge:'꼬미와 루돌프의 숲길',accent:'#775222',panel:'#fff1d9'},
  winter:{label:'겨울 드라이브',badge:'꼬미의 눈 내린 드라이브',accent:'#196268',panel:'#e8f6f7'},
};
export const themeNames=Object.keys(themes);
export const themeFor=(name,index=0)=>themeNames.includes(name)?name:themeNames[index%themeNames.length];
export const assetKey=value=>typeof value==='string'&&/^[0-9a-f-]{36}\.(?:webp|png|jpg)$/.test(value)?value:'';
