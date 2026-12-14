const seasons={spring:'spring',summer:'summer',fall:'autumn',winter:'winter'};

export function commonFrom(settings,metadata){
  const stock=metadata?.kkomi||{};
  const common=settings.common;
  const direction=settings.sending==='vertical'?'vertical':'horizontal';
  const card=settings[direction]||{};
  if(common)return {photo:'',showDog:false,weekdayColors:true,season:'',...common};

  const today=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',weekday:'short'}).format(new Date());
  const slot=Math.min(4,Math.max(0,['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(today)));
  const legacyPhoto=stock.photos?.[stock.photoMode==='auto'?slot:stock.photoSlot||0];
  return {
    photo:legacyPhoto||stock.photo||card.photos?.[slot]||'',
    showDog:Boolean(stock.visible||card.showDog),
    weekdayColors:stock.weekdayColors??true,
    season:Object.keys(seasons).find(key=>seasons[key]===stock.backdrop)||card.season||''
  };
}

export function stockSettings(previous,common,horizontal){
  return {...previous,
    singlePhoto:true,
    visible:common.showDog,
    weekdayColors:common.weekdayColors,
    photo:common.photo,
    side:Number(horizontal.dogX)<50?'left':'right',
    width:Math.max(180,Math.min(340,Math.round(Number(horizontal.dogWidth)*12))),
    top:Math.max(12,Math.min(130,Math.round(Number(horizontal.dogY)*6.3))),
    backdrop:seasons[common.season]||'lavender'
  };
}
