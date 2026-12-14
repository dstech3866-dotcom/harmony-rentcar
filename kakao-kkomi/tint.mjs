// Replace hue on blue/cyan artwork while preserving highlights and dark lettering.
function hsl(r,g,b) {
  r/=255; g/=255; b/=255;
  const hi=Math.max(r,g,b),lo=Math.min(r,g,b),delta=hi-lo,l=(hi+lo)/2;
  if(!delta)return [0,0,l];
  const h=hi===r?(g-b)/delta:hi===g?2+(b-r)/delta:4+(r-g)/delta;
  return [(h+6)%6*60,delta/(1-Math.abs(2*l-1)),l];
}
export function tint(pixels,width,height,color,strength,protectLogo=false) {
  if(!/^#[\da-f]{6}$/i.test(color)||!strength)return;
  const [h,s]=hsl(...color.slice(1).match(/../g).map(pair=>parseInt(pair,16)));
  for(let i=0;i<pixels.length;i+=4){
    const offset=i/4,x=offset%width/width,y=Math.floor(offset/width)/height;
    if(protectLogo&&y<.175&&x>.37&&x<.63)continue;
    const [original,saturation,light]=hsl(pixels[i],pixels[i+1],pixels[i+2]);
    if(original<175||original>253||saturation<.15||light<.19)continue;
    const c=(1-Math.abs(2*light-1))*Math.min(saturation,s);
    const secondary=c*(1-Math.abs((h/60)%2-1)),m=light-c/2;
    const rgb=h<60?[c,secondary,0]:h<120?[secondary,c,0]:h<180?[0,c,secondary]:
      h<240?[0,secondary,c]:h<300?[secondary,0,c]:[c,0,secondary];
    const blend=Math.min(100,strength)/100;
    for(let channel=0;channel<3;channel++){
      pixels[i+channel]+=(255*(rgb[channel]+m)-pixels[i+channel])*blend;
    }
  }
}
