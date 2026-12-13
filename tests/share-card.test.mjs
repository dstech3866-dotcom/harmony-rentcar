import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {extname} from 'node:path';
import {test} from 'node:test';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const origin='http://localhost:18799';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.jpg':'image/jpeg'};
const mock=`
 export const imageBase='/fake/gallery/';
 const identity={app_metadata:{harmony_admin:true}};
 export function createClient(){
   return {
    auth:{getUser:async()=>({data:{user:identity}}),getSession:async()=>({data:{session:{access_token:'test'}}})},
    storage:{from:()=>({
     getPublicUrl:key=>({data:{publicUrl:imageBase+key}}),
     upload:async(key,blob)=>{
      if(key.endsWith('.json'))parent.fakeMetadata=JSON.parse(await blob.text());
      else parent.fakeImages[key]=blob;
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
  const server=createServer(async(req,res)=>{
    const reqPath=new URL(req.url,origin).pathname;
    try{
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
const seed={image:'inventory/kakao-preview/100.jpg',updatedAt:'2026-12-12T10:00:00.000Z',promoArtwork:{existing:'original.png'},kkomi:{photo:'',photos:{2:'legacy-photo'},photoMode:'manual',photoSlot:0,visible:false}};
async function open(browser,width){
  const page=await browser.newPage({viewport:{width,height:990},acceptDownloads:true});
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.clock.setFixedTime(new Date('2026-12-13T10:00:00Z'));
  await page.addInitScript(metadata=>{
    if(window===parent){
      window.fakeMetadata=metadata;window.fakeImages={};window.fakeTriggers=[];
      window.fakeCard={revision:1,settings:{sending:'horizontal',vertical:{title:'세로 기존',photos:['old photo']},horizontal:{title:'가로 기존'}}};
    }
    window.Kakao={isInitialized:()=>true,Share:{
      async uploadImage({file}){parent.sentBytes=file[0].size;return {infos:{original:{url:'https://test.kakaocdn.net/test.jpg'}}};},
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

test('representative replacement updates both share paths while preserving old image references',async t=>{
  const browser=await run(t);
  const {page,editor}=await open(browser,1440);
  const img=new URL('../quiz/kkomi.webp',import.meta.url).pathname;
  await editor.locator('#representative').setInputFiles(img);
  await editor.locator('#representative:enabled').waitFor();
  await editor.locator('#show-dog').check();
  await editor.locator('#dog-photo').setInputFiles(img);
  await editor.locator('#save:enabled').waitFor();
  await editor.locator('#save').click();
  await editor.getByText('일반 링크 이미지 갱신 요청 접수',{exact:false}).waitFor();
  const state=await page.evaluate(()=>({meta:fakeMetadata,settings:fakeCard.settings,triggers:fakeTriggers,images:Object.keys(fakeImages)}));
  assert.equal(state.triggers.length,1);
  assert.equal(state.settings.common.representative,state.meta.image);
  assert.deepEqual(state.images,[state.meta.image]);
  assert.deepEqual(state.meta.promoArtwork,seed.promoArtwork);
  assert.deepEqual(state.meta.kkomi.photos,seed.kkomi.photos);
  assert.equal(state.meta.kkomi.singlePhoto,true);
  const downloadEvent=page.waitForEvent('download');
  await editor.locator('#download-representative').click();
  assert.equal((await downloadEvent).suggestedFilename(),'harmony-representative.jpg');
  await page.close();
});
