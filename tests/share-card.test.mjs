import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {extname,join} from 'node:path';
import {test} from 'node:test';
import sharp from 'sharp';
import og from '../netlify/edge-functions/kakao-og.ts';
import {dateOverlay,weeklyImage} from '../netlify/functions/kakao-weekly.mjs';
import {activeSlot,dateParts,days,originalKey} from '../kakao-kkomi/weekly.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const origin='http://localhost:18799';
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.webp':'image/webp','.jpg':'image/jpeg'};
const mock=`
 export const imageBase='/fake/gallery/';
 const identity={app_metadata:{harmony_admin:true}};
 export function createClient(){
   return {
    auth:{getUser:async()=>({data:{user:identity}}),getSession:async()=>({data:{session:{access_token:'test'}}})},
    storage:{from:()=>({
     getPublicUrl:key=>({data:{publicUrl:imageBase+key}}),
     upload:async(key,blob,options)=>{
      if(key.endsWith('.json'))parent.fakeMetadata=JSON.parse(await blob.text());
      else {
        if(options?.upsert!==false||parent.fakeImages[key])throw Error("immutable object write rejected");
        parent.fakeImages[key]=blob;
        const result=await fetch('/fixture-upload?key='+encodeURIComponent(key),{method:'POST',body:blob});
        if(!result.ok)throw Error('fixture upload failed');
      }
      return {};
     }
    })},
    from(table){
      if(table!=='harmony_kakao_share_settings')throw Error(table);
      let next, expected;
      const q={select:()=>q,eq:(key,value)=>{if(key==='revision')expected=value;return q;},update:value=>{next=value;return q;},
        async maybeSingle(){
          if(next){
            if(expected!==parent.fakeCard.revision)return {data:null};
            parent.fakeCard=structuredClone(next);
          }
          return {data:structuredClone(parent.fakeCard)};
        }};
      return q;
    }
   };
 }
 const fetchNative=window.fetch.bind(window);
 window.fetch=(input,opts)=>{
   if(String(input).startsWith('/.netlify/functions/kakao-weekly')){
     return fetchNative(input,{method:'POST',body:JSON.stringify(parent.fakeMetadata)});
   }
   const p=new URL(input,location.origin).pathname;
   if(p.endsWith('kakao-preview.json'))return Promise.resolve(Response.json(parent.fakeMetadata));
   if(p.includes('trigger-kakao-publish')){
     parent.fakeTriggers.push(JSON.parse(opts.body));return Promise.resolve(Response.json({ok:true}));
   }
   if(p.startsWith(imageBase)&&parent.fakeImages[p.slice(imageBase.length)])return Promise.resolve(new Response(parent.fakeImages[p.slice(imageBase.length)]));
   return fetchNative(input,opts);
 };
`;

async function run(t){
  const images=new Map();
  const server=createServer(async(req,res)=>{
    const reqPath=new URL(req.url,origin).pathname;
    try{
      const requestBody=async()=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);return Buffer.concat(chunks);};
      if(reqPath==='/fixture-upload'){
        images.set(new URL(req.url,origin).searchParams.get('key'),await requestBody());
        res.end();return;
      }
      if(reqPath==='/.netlify/functions/kakao-weekly'){
        const metadata=JSON.parse(await requestBody());
        const output=await weeklyImage(new Request(origin+reqPath),{
          now:new Date('2026-12-13T10:00:00Z'),
          fetcher:async url=>url.includes('kakao-preview.json')?Response.json(metadata):
            new Response(images.get(new URL(url).pathname.split('/gallery/')[1]))
        });
        res.writeHead(output.status,Object.fromEntries(output.headers));
        res.end(Buffer.from(await output.arrayBuffer()));return;
      }
      if(reqPath.startsWith('/fake/gallery/')&&images.has(reqPath.slice('/fake/gallery/'.length))){
        res.writeHead(200,{'content-type':mime[extname(reqPath)]});res.end(images.get(reqPath.slice('/fake/gallery/'.length)));return;
      }
      if(reqPath==='/admin/production-storage.js'){
        res.writeHead(200,{'content-type':'text/javascript'});res.end(mock);return;
      }
      let file=reqPath.endsWith('/')?reqPath+'index.html':reqPath;
      if(file.startsWith('/fake/gallery/'))file='/kakao-daily/2026-11-23.jpg';
      if(file.endsWith('/latest.jpg'))file=file.replace('latest.jpg','2026-11-23.jpg');
      let body=await readFile(new URL('..'+file,import.meta.url));
      if(reqPath==='/kakao-daily/latest.jpg'){
        const stamp=String(seed.updatedAt).replace(/[^A-Za-z0-9]/g,'');
        body=Buffer.concat([Buffer.from('HARMONY-KAKAO:2026-12-13:'+stamp+'\n'),body]);
        // Decodable fallback artwork is served via the versioned local file path for SDK rendering.
        if(req.url.includes('preview='))file='/kakao-daily/2026-11-23.jpg';
        else body=await readFile(new URL('..'+file,import.meta.url));
      }
      res.writeHead(200,{'content-type':mime[extname(file)]||'application/octet-stream'});res.end(body);
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(18799,resolve));
  t.after(()=>server.close());
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  return browser;
}
const seed={image:originalKey,updatedAt:'2026-12-12T10:00:00.000Z',promoArtwork:{existing:'original.png'},kkomi:{photo:'',photos:{2:'legacy-photo'},photoMode:'manual',photoSlot:0,visible:false}};
async function open(browser,width){
  const page=await browser.newPage({viewport:{width,height:990},acceptDownloads:true});
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.clock.setFixedTime(new Date('2026-12-13T10:00:00Z'));
  await page.addInitScript(metadata=>{
    if(window===parent){
      window.fakeMetadata=JSON.parse(localStorage.getItem('fixture-meta')||'null')||metadata;window.fakeImages={};window.fakeTriggers=[];
      window.fakeCard=JSON.parse(localStorage.getItem('fixture-card')||'null')||{revision:1,settings:{sending:'horizontal',vertical:{title:'세로 기존',photos:['old photo']},horizontal:{title:'가로 기존'}}};
    }
    window.Kakao={isInitialized:()=>true,Share:{
      async uploadImage({file}){parent.sentBytes=file[0].size;parent.sdkBlob=file[0];return {infos:{original:{url:'https://test.kakaocdn.net/test.jpg'}}};},
      sendDefault(request){parent.sentCard=request;}
    }};
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{parent.copiedFinal=text;}}});
  },seed);
  await page.goto(origin+'/admin/#menu-4');
  assert.deepEqual(await page.locator('#tools button').allTextContents(),['꼬미 퀴즈 관리','카카오톡 공유 관리']);
  await page.getByRole('button',{name:'카카오톡 공유 관리',exact:true}).click();
  const editor=page.frameLocator('#editor');
  await editor.locator('#save:enabled').waitFor();
  return {page,editor};
}
async function size(page,w,h){
  const frame=page.frames().find(f=>f.url().includes('/share-card/card.html'));
  await frame.waitForFunction(([w,h])=>{const image=document.querySelector('#image');return image.naturalWidth===w&&image.naturalHeight===h},[w,h]);
}

test('single share menu preserves URL and SDK workflows on PC and mobile',async t=>{
  const browser=await run(t);
  for(const width of [1440,390]){
    const {page,editor}=await open(browser,width);
    assert.equal(await page.locator('#customer-panel').isVisible(),false);
    assert.equal(await editor.getByRole('button',{name:'설정 저장',exact:true}).count(),1);
    await size(page,1200,630);
    await editor.locator('#weekly-slot').selectOption('mon');
    await editor.locator('#preview-mode').selectOption('link');
    await editor.locator('#weekly-preview').selectOption('today');
    const frame=page.frames().find(item=>item.url().includes('/share-card/card.html'));
    await editor.locator('#image[data-date="2026-12-13"]').waitFor();
    const prior=await editor.locator('#image').getAttribute('src');
    await page.clock.setFixedTime(new Date('2026-12-13T15:00:00Z'));
    await frame.waitForFunction(src=>document.querySelector('#image').src!==src&&
      document.querySelector('#image').naturalWidth===1200&&
      document.querySelector('#image').dataset.date==='2026-12-14',prior);
    if(process.env.HARMONY_EVIDENCE){
      await editor.locator(width===390?'#mobile':'#pc').click();
      await frame.locator('main').screenshot({path:join(process.env.HARMONY_EVIDENCE,
        width===390?'Harmony_Admin_Mobile.png':'Harmony_Admin_PC.png')});
    }
    await page.clock.setFixedTime(new Date('2026-12-13T10:00:00Z'));
    await editor.locator('#preview-mode').selectOption('sdk');
    await editor.locator('#copy-link').click();
    await editor.getByText('일반 공유 링크를 복사했습니다.',{exact:true}).waitFor();
    assert.match(await page.evaluate(()=>copiedFinal),/netlify\.app\/\?kakao=2026-12-13/);
    await editor.locator('#editing').selectOption('vertical');
    await size(page,1200,1600);
    await editor.locator('#sending').selectOption('vertical');
    await editor.locator('[name=title]').fill('최종 세로 카드');
    await editor.locator('#preview-mode').selectOption('link');
    await size(page,1200,630);
    await editor.locator('#save').click();
    await editor.getByText('설정을 저장했습니다.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>fakeTriggers.length),0);
    const stored=await page.evaluate(()=>fakeCard.settings);
    assert.equal(stored.vertical.title,'최종 세로 카드');
    assert.equal(stored.horizontal.title,'가로 기존');
    assert.deepEqual(stored.vertical.photos,['old photo']);
    await editor.locator('#share').click();
    await editor.getByRole('button',{name:'나와의 채팅으로 공유'}).waitFor();
    await editor.locator('#share').click();
    assert.equal(await page.evaluate(()=>sentCard.content.imageHeight),1600);
    assert.ok(await page.evaluate(()=>sentBytes>0));
    assert.equal(await editor.locator('body').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
    await page.close();
  }
});


test('weekday uploads, custom color, saved reload and original download',async t=>{
  const browser=await run(t);
  const {page,editor}=await open(browser,1440);
  const img=new URL('../quiz/kkomi.webp',import.meta.url).pathname;
  await editor.locator('#weekly-slot').selectOption('tue');
  await editor.locator('#weekly-file').setInputFiles(img);
  await editor.getByText('개별 등록 이미지',{exact:true}).waitFor();
  await editor.locator('#weekly-download').click();
  await editor.locator('#weekly-slot').selectOption('manual');
  await editor.locator('#weekly-mode').selectOption('manual');
  await editor.locator('#weekly-color').fill('#e78133');
  await editor.locator('#weekly-strength').fill('42');
  await editor.locator('#show-dog').check();
  await editor.locator('#dog-photo').setInputFiles(img);
  await editor.locator('#save:enabled').click();
  await editor.getByText('설정을 저장했습니다.',{exact:true}).waitFor();
  const state=await page.evaluate(()=>({meta:fakeMetadata,settings:fakeCard.settings,images:Object.keys(fakeImages)}));
  assert.equal(state.meta.image,originalKey);
  assert.equal(state.meta.weekly.mode,'manual');
  assert.equal(state.meta.weekly.slots.manual.color,'#e78133');
  assert.equal(state.meta.weekly.slots.manual.strength,42);
  assert.match(state.meta.weekly.slots.tue.source,/\.webp$/);
  assert.equal(state.images.length,8);
  assert.deepEqual(state.meta.promoArtwork,seed.promoArtwork);
  assert.equal(state.meta.kkomi.visible,true);
  await editor.locator('#copy-link').click();
  await editor.getByText('일반 공유 링크를 복사했습니다.',{exact:true}).waitFor();
  await page.evaluate(()=>{
    localStorage.setItem('fixture-meta',JSON.stringify(fakeMetadata));
    localStorage.setItem('fixture-card',JSON.stringify(fakeCard));
  });
  await page.reload();
  await page.getByRole('button',{name:'카카오톡 공유 관리',exact:true}).click();
  await editor.locator('#weekly-mode option:checked[value="manual"]').waitFor({state:'attached'});
  await editor.locator('#save:enabled').waitFor();
  assert.equal(await editor.locator('#weekly-mode').inputValue(),'manual');
  await editor.locator('#weekly-slot').selectOption('manual');
  assert.equal(await editor.locator('#weekly-strength').inputValue(),'42');
  const downloaded=page.waitForEvent('download');
  await editor.locator('#weekly-original').click();
  assert.deepEqual(await readFile(await (await downloaded).path()),
    await readFile(new URL('../kakao-kkomi/weekly/original.jpg',import.meta.url)));
  await editor.locator('#weekly-restore-slot').click();
  assert.equal(await editor.locator('#weekly-strength').inputValue(),'0');
  await editor.locator('#weekly-reset').click();
  assert.equal(await editor.locator('#weekly-mode').inputValue(),'auto');
  await editor.locator('#weekly-slot').selectOption('tue');
  await editor.getByText('원본 기반 이미지',{exact:true}).waitFor();
});

test('request-time KST rollover and OG JPEG generation',async()=>{
  const frameKeys={};
  const images=new Map();
  for(const slot of [...days,'base','manual']){
    const filename=slot==='base'?'original':slot==='manual'?'fri':slot;
    const key='inventory/kakao-preview/'+crypto.randomUUID()+'.jpg';
    frameKeys[slot]=key;
    images.set(key,await readFile(new URL('../kakao-kkomi/weekly/'+filename+'.jpg',import.meta.url)));
  }
  const metadata={weekly:{mode:'auto',frames:frameKeys},updatedAt:'2026-12-14T00:00:00Z'};
  let selected;
  const fixture=async url=>{
    if(url.includes('kakao-preview.json'))return Response.json(metadata);
    selected=new URL(url).pathname.split('/gallery/')[1];
    return new Response(images.get(selected));
  };
  for(const [stamp,key] of [
    ['2026-12-13T14:59:59.999Z','base'],['2026-12-13T15:00:00.000Z','mon'],
    ['2026-12-14T14:59:59.999Z','mon'],['2026-12-14T15:00:00.000Z','tue'],
    ['2026-12-15T15:00:00.000Z','wed'],['2026-12-16T15:00:00.000Z','thu'],
    ['2026-12-17T15:00:00.000Z','fri'],['2026-12-18T15:00:00.000Z','base'],
    ['2026-12-19T15:00:00.000Z','base']
  ]){
    const now=new Date(stamp);
    const response=await weeklyImage(new Request(origin),{now,fetcher:fixture});
    assert.equal(response.status,200);
    assert.equal(selected,frameKeys[key]);
    assert.equal(response.headers.get('x-harmony-kakao-day'),dateParts(now).iso);
    const bytes=Buffer.from(await response.arrayBuffer());
    const {width,height}=await sharp(bytes).metadata();
    assert.deepEqual([width,height],[1200,630]);
    const {data,info}=await sharp(bytes).removeAlpha().raw().toBuffer({resolveWithObject:true});
    const pixel=(x,y)=>[...data.subarray((y*info.width+x)*info.channels,(y*info.width+x)*info.channels+3)];
    // The real Kakao OG output must paint the date strip edge-to-edge, not leave
    // the previous 10px white gutters visible at either side.
    assert.deepEqual(pixel(0,550),[10,26,56]);
    assert.deepEqual(pixel(1199,550),[10,26,56]);
  }
  for(const [mode,key] of [['manual','manual'],['base','base']]){
    metadata.weekly.mode=mode;
    assert.equal(activeSlot(metadata.weekly,new Date('2026-12-14T05:00Z')),key);
    assert.equal((await weeklyImage(new Request(origin),{fetcher:fixture})).status,200);
    assert.equal(selected,frameKeys[key]);
  }
  const native=globalThis.fetch;
  globalThis.fetch=fixture;
  try{
    const next=()=>Promise.resolve(new Response('<head><meta property="og:image" content="old"></head>',
      {headers:{'content-type':'text/html'}}));
    const result=await og(new Request(origin+'/?kakao=test'),{next});
    assert.match(await result.text(),/og:image.*kakao-weekly\?revision=/);
    const future=await og(new Request(origin+'/?quiz=2099-12-14&card=9000000000000000000000000000000000000000'),{next});
    assert.equal(future.status,425);
    delete metadata.weekly;
    const legacy=await og(new Request(origin),{next});
    assert.match(await legacy.text(),/kakao-daily\/latest\.jpg/);
  }finally{globalThis.fetch=native;}
});

test('integrated key artwork saves immutable frames and serves the weekday set with no administrator session',async t=>{
  const browser=await run(t);
  const {page,editor}=await open(browser,1440);
  await editor.locator('#weekly-new-set').click();
  await editor.getByText('신규 대표 이미지',{exact:true}).waitFor();
  for(const day of days){
    await editor.locator('#weekly-slot').selectOption(day);
    assert.equal(await editor.locator('#weekly-strength').inputValue(),'0');
  }
  await editor.locator('#save').click();
  await editor.getByText('설정을 저장했습니다.',{exact:true}).waitFor();
  const snapshot=await page.evaluate(async()=>{
    const imageBytes={};
    for(const [key,data] of Object.entries(fakeImages))imageBytes[key]=Array.from(new Uint8Array(await data.arrayBuffer()));
    return {metadata:fakeMetadata,row:fakeCard,imageBytes};
  });
  assert.equal(snapshot.metadata.image,originalKey);
  assert.deepEqual(snapshot.metadata.promoArtwork,seed.promoArtwork);
  assert.equal(Object.keys(snapshot.imageBytes).length,7);
  const {metadata}=snapshot;
  const keys=metadata.weekly.frames;
  for(const [i,day] of [...days,'base','base'].entries()){
    let selected;
    const now=new Date(Date.UTC(2026,11,13+i,15));
    const fetcher=async url=>{
      if(url.includes('kakao-preview.json'))return Response.json(metadata);
      selected=new URL(url).pathname.split('/gallery/')[1];
      return new Response(Uint8Array.from(snapshot.imageBytes[selected]));
    };
    const response=await weeklyImage(new Request(origin),{now,fetcher});
    assert.equal(response.status,200);
    assert.equal(selected,keys[day]);
    assert.equal(response.headers.get('X-Harmony-Kakao-Day'),dateParts(now).iso);
    if(process.env.HARMONY_EVIDENCE){
      const {writeFile}=await import('node:fs/promises');
      await writeFile(join(process.env.HARMONY_EVIDENCE,`OG-${i+1}-${day}.jpg`),Buffer.from(await response.arrayBuffer()));
    }
  }
  await editor.locator('#weekly-reset').click();
  await editor.getByText('원본 기반 이미지',{exact:true}).waitFor();
  await editor.locator('#save').click();
  await editor.getByText('설정을 저장했습니다.',{exact:true}).waitFor();
  await page.waitForFunction(()=>fakeMetadata.weekly.slots.mon.artwork===undefined);
  const restored=await page.evaluate(()=>({metadata:fakeMetadata,keys:Object.keys(fakeImages)}));
  assert.equal(restored.metadata.image,originalKey);
  assert.ok(Object.keys(snapshot.imageBytes).every(key=>restored.keys.includes(key)));
  assert.equal(restored.metadata.weekly.slots.mon.artwork,undefined);
  await page.close();
});


test('1200x567 Kakao artwork stays intact above the full-width date strip',async()=>{
  const key='inventory/kakao-preview/'+crypto.randomUUID()+'.jpg';
  const artwork=await sharp({create:{width:1200,height:567,channels:3,background:'#123456'}}).jpeg().toBuffer();
  const metadata={weekly:{mode:'manual',frames:{manual:key}},updatedAt:'2026-12-21T00:00:00Z'};
  const fetcher=async url=>url.includes('kakao-preview.json')?Response.json(metadata):new Response(artwork);
  const response=await weeklyImage(new Request(origin),{now:new Date('2026-12-21T03:00:00Z'),fetcher});
  assert.equal(response.status,200);
  const bytes=Buffer.from(await response.arrayBuffer());
  const {width,height}=await sharp(bytes).metadata();
  assert.deepEqual([width,height],[1200,630]);
  const {data,info}=await sharp(bytes).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const pixel=(x,y)=>[...data.subarray((y*info.width+x)*info.channels,(y*info.width+x)*info.channels+3)];
  assert.deepEqual(pixel(600,566),[18,52,86]);
  assert.deepEqual(pixel(0,567),[10,26,56]);
  assert.deepEqual(pixel(1199,567),[10,26,56]);
});


test('date glyphs are vertically centered in both legacy and extended date bands',()=>{
  const legacy=dateOverlay(new Date('2026-12-21T03:00:00Z'),undefined,542,78).toString();
  const extended=dateOverlay(new Date('2026-12-21T03:00:00Z'),undefined,567,63).toString();
  assert.match(legacy,/translate\\([^ ]+ 598\\)/);
  assert.match(extended,/translate\\([^ ]+ 616\\)/);
});
