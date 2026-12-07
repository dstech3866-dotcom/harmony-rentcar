// Run with node --test tests/share-card.test.mjs and Playwright's Chromium installed.
// PLAYWRIGHT_PATH and CHROMIUM_PATH can point to existing local installations.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {extname} from 'node:path';
import {test} from 'node:test';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const adminHome = 'https://euphonious-babka-a95f32.netlify.app/';
const local = 'http://localhost:18799';
const contentTypes = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.webp':'image/webp'};
const stubSupabase = `
  export function createClient() {
    return {
      storage: {},
      auth: {getUser: async () => ({data: {user: {app_metadata: {harmony_admin: true}}}})},
      from(table) {
        if (table !== 'harmony_kakao_share_settings') throw Error('Unexpected table: ' + table);
        let next;
        const query = {
          select: () => query, eq: () => query,
          update: value => { next = value; return query; },
          async maybeSingle() {
            if (next) parent.testSettings = next;
            return {data: structuredClone(parent.testSettings)};
          },
        };
        return query;
      },
    };
  }
`;

async function openEditor(t) {
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, local).pathname;
    if (path === '/kakao-daily/latest.jpg' || path === '/kakao-vertical-daily/latest.jpg') {
      const fixture = path.replace('latest.jpg','2026-11-23.jpg');
      const body = await readFile(new URL('..' + fixture, import.meta.url));
      response.writeHead(200, {'Content-Type':'image/jpeg'});
      response.end(body);
      return;
    }
    try {
      const file = path.endsWith('/') ? path + 'index.html' : path;
      const body = await readFile(new URL('..' + file, import.meta.url));
      response.writeHead(200, {'Content-Type':contentTypes[extname(file)] || 'application/octet-stream'});
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(18799, resolve));
  t.after(() => server.close());
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (url.startsWith(local + '/')) return route.continue();
    if (url === 'https://esm.sh/@supabase/supabase-js@2') {
      return route.fulfill({contentType:'text/javascript', headers:{'access-control-allow-origin':'*'}, body:stubSupabase});
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    if (window === parent) window.testSettings = {revision:1, settings:{sending:'horizontal'}};
    window.uploads = [];
    window.sent = [];
    window.Kakao = {
      isInitialized: () => true,
      Share: {
        async uploadImage({file}) {
          const hash = await crypto.subtle.digest('SHA-256', await file[0].arrayBuffer());
          uploads.push(Array.from(new Uint8Array(hash)));
          if (window.pauseUpload) await new Promise(resolve => { window.resumeUpload = resolve; });
          return {infos:{original:{url:'https://test.kakaocdn.net/card.jpg'}}};
        },
        sendDefault: request => sent.push(request),
      },
    };
    Object.defineProperty(navigator, 'clipboard', {value:{
      writeText: async text => { window.copiedLink = text; },
    }});
  });
  await page.clock.install({time:new Date('2026-12-07T03:00:00Z')});
  await page.goto(local + '/admin/#menu-4');
  await page.getByRole('button', {name:'카카오톡 공유 카드', exact:true}).click();
  const editor = page.frameLocator('#editor');
  await editor.locator('#save:enabled').waitFor();
  return {page, editor};
}

async function preview(page, previous = null) {
  await page.waitForFunction(previous => {
    const right = document.querySelector('#shared-image');
    const left = document.querySelector('#editor').contentDocument?.querySelector('#image');
    return right.src.startsWith('blob:') && right.src !== previous && right.naturalWidth && left?.naturalWidth;
  }, previous);
  return page.evaluate(async () => {
    const image = document.querySelector('#shared-image');
    const left = document.querySelector('#editor').contentDocument.querySelector('#image');
    async function digest(url) {
      const bytes = await (await fetch(url)).arrayBuffer();
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
    }
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const colors = {blue:[0,0,255], green:[0,255,0], red:[255,0,0], magenta:[255,0,255], cyan:[0,255,255]};
    const bounds = {};
    for (const [name, rgb] of Object.entries(colors)) {
      let x = canvas.width, y = canvas.height, maxX = -1, maxY = -1, count = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (!rgb.every((value, channel) => Math.abs(value - pixels[i + channel]) < 45)) continue;
        const px = (i / 4) % canvas.width, py = Math.floor(i / 4 / canvas.width);
        x = Math.min(x, px);
        y = Math.min(y, py);
        maxX = Math.max(maxX, px);
        maxY = Math.max(maxY, py);
        count++;
      }
      bounds[name] = {x,y,width:maxX-x+1,height:maxY-y+1,count};
    }
    return {url:image.src, width:canvas.width, height:canvas.height, bounds,
      leftHash:await digest(left.src), hash:await digest(image.src),
      displayedWidth:image.getBoundingClientRect().width,
      displayedHeight:image.getBoundingClientRect().height,
      leftWidth:left.getBoundingClientRect().width,
      buttonPixel:canvas.height===1600?Array.from(ctx.getImageData(600,1284,1,1).data):null};
  });
}

async function change(editor, fields) {
  await editor.locator('#fields').evaluate((form, fields) => {
    for (const [name, value] of Object.entries(fields)) {
      const input = form.elements.namedItem(name) || form.querySelector('#' + name);
      if (input.type === 'checkbox') input.checked = value;
      else input.value = value;
      input.dispatchEvent(new Event('input', {bubbles:true}));
    }
  }, fields);
}

async function photo(page, editor, position, color) {
  const encoded = await page.evaluate(color => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 64, 64);
    return canvas.toDataURL().split(',')[1];
  }, color);
  await editor.locator(position).first().setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from(encoded,'base64')});
}

test('both directions render matching JPEGs, with live date and photo controls', {timeout:60_000}, async t => {
  const {page,editor} = await openEditor(t);
  for (const [direction,height] of [['horizontal',630],['vertical',1600]]) {
    const previous = await page.locator('#shared-image').getAttribute('src');
    await editor.locator('#editing').selectOption(direction);
    let image = await preview(page,direction==='vertical'?previous:null);
    assert.deepEqual([image.width,image.height],[1200,height]);
    assert.deepEqual(image.hash,image.leftHash);
    assert.ok(Math.abs(image.displayedWidth-image.leftWidth)<1);
    assert.ok(Math.abs(image.displayedHeight-image.displayedWidth*height/1200)<1);
    if(direction==='vertical'){
      const redButton = pixel => pixel[0]>90 && pixel[1]<40 && pixel[2]<60;
      assert.ok(redButton(image.buttonPixel),'default date must preserve the red CTA above its date pill');
      await change(editor,{dateSize:'9',dateY:'80'});
      image = await preview(page,image.url);
      assert.ok(redButton(image.buttonPixel),'moving or enlarging the date must preserve the CTA');
    }

    await photo(page,editor,'#upload','#aaaaaa');
    image = await preview(page,image.url);
    await change(editor,{dateSize:'3',dateWeight:'400',dateColor:'#ff0000',color0:'#0000ff',dateX:'35',dateY:'45'});
    const normal = await preview(page,image.url);
    assert.ok(normal.bounds.red.count > 0 && normal.bounds.blue.count > 0);
    await change(editor,{dateSize:'6'});
    const large = await preview(page,normal.url);
    assert.ok(large.bounds.blue.height > normal.bounds.blue.height * 1.5);
    await change(editor,{dateWeight:'900'});
    const bold = await preview(page,large.url);
    assert.ok(bold.bounds.red.count > large.bounds.red.count);
    await change(editor,{dateColor:'#00ff00',color0:'#ff00ff',dateX:'65',dateY:'65'});
    image = await preview(page,bold.url);
    assert.equal(image.bounds.red.count,0);
    assert.ok(image.bounds.green.count > 0);
    assert.ok(image.bounds.magenta.x > bold.bounds.blue.x + 100);
    assert.ok(image.bounds.magenta.y > bold.bounds.blue.y + 50);

    await change(editor,{showDog:true,dogWidth:'16',dogX:'5',dogY:'8'});
    image = await preview(page,image.url);
    await photo(page,editor,'#weekFields input[type=file]','#00ffff');
    image = await preview(page,image.url);
    assert.ok(image.bounds.cyan.count > 0);
    await change(editor,{dogWidth:'25',dogX:'30',dogY:'30'});
    const moved = await preview(page,image.url);
    assert.ok(moved.bounds.cyan.width > image.bounds.cyan.width);
    assert.ok(moved.bounds.cyan.x > image.bounds.cyan.x + 200 && moved.bounds.cyan.y > image.bounds.cyan.y + 90);
    await photo(page,editor,'#weekFields input[type=file]','#ff0000');
    image = await preview(page,moved.url);
    assert.equal(image.bounds.cyan.count,0);
    assert.ok(image.bounds.red.count > 0);
    await change(editor,{showDog:false});
    image = await preview(page,image.url);
    assert.equal(image.bounds.red.count,0);
    assert.deepEqual(image.hash,image.leftHash);

    await editor.locator('#sending').selectOption(direction);
    await editor.locator('#save').click();
    await editor.getByText('팀 공용 설정을 저장했습니다.').waitFor();
    await editor.locator('#share').click();
    await editor.getByRole('button',{name:'나와의 채팅으로 공유'}).waitFor();
    const frame = page.frames().find(frame => frame.url().includes('/share-card/card.html'));
    assert.deepEqual(await frame.evaluate(() => uploads.at(-1)),image.hash);
    await editor.locator('#share').click();
    assert.deepEqual(await frame.evaluate(() => sent.at(-1).content.imageUrl),'https://test.kakaocdn.net/card.jpg');

    await change(editor,{dateSize:'4'});
    image = await preview(page,image.url);
    await editor.getByRole('button',{name:'카카오톡 공유 준비'}).waitFor();
    await editor.locator('#share').click();
    await editor.getByText('변경한 설정을 먼저 저장해 주세요.').waitFor();
    await page.clock.fastForward(61_000);
    assert.equal(await page.locator('#shared-image').getAttribute('src'),image.url);
  }
  const frame = page.frames().find(frame => frame.url().includes('/share-card/card.html'));
  await editor.locator('#save').click();
  await editor.getByText('팀 공용 설정을 저장했습니다.').waitFor();
  await frame.evaluate(() => { window.pauseUpload = true; });
  await editor.locator('#share').click();
  await frame.waitForFunction(() => typeof window.resumeUpload === 'function');
  const previous = await page.locator('#shared-image').getAttribute('src');
  await change(editor,{dateSize:'5'});
  const edited = await preview(page,previous);
  await frame.evaluate(() => window.resumeUpload());
  await editor.locator('#share:enabled').waitFor();
  await editor.getByRole('button',{name:'카카오톡 공유 준비'}).waitFor();
  assert.equal(await page.locator('#shared-image').getAttribute('src'),edited.url);
  assert.equal(await frame.evaluate(() => sent.length),2);
  await editor.getByText('날짜 및 이미지 배치', {exact:true}).click();
  await editor.locator('#dateOverride').fill('2026-12-09');
  const dated = await preview(page,edited.url);
  assert.notDeepEqual(dated.hash,edited.hash);
  assert.deepEqual(dated.hash,dated.leftHash);
  await change(editor,{title:'Updated title',description:'Updated description',button:'Updated button'});
  await editor.getByText('Updated title',{exact:true}).waitFor();
  await page.getByText('Updated title',{exact:true}).waitFor();
  await page.getByText('Updated description',{exact:true}).waitFor();
  const previewButton = page.getByRole('link',{name:'Updated button'});
  await previewButton.waitFor();
  assert.equal(await previewButton.getAttribute('href'),adminHome);
  await change(editor,{showDescription:false,showButton:false});
  await page.locator('#share-preview-description').waitFor({state:'hidden'});
  await page.locator('#share-preview-button').waitFor({state:'hidden'});
  assert.equal(await page.locator('#shared-image').getAttribute('src'),dated.url);

  await editor.locator('#dateOverride').fill('2026-12-07');
  const currentDate = await preview(page,dated.url);
  await editor.locator('#fields').evaluate(form=>{
    const slider=form.elements.dateX;
    for(let x=15;x<=75;x++){
      slider.value=x;
      slider.dispatchEvent(new Event('input',{bubbles:true}));
    }
    const weight=form.elements.dateWeight;
    weight.value='400';
    weight.dispatchEvent(new Event('change',{bubbles:true}));
  });
  const latest = await preview(page,currentDate.url);
  assert.deepEqual(latest.hash,latest.leftHash);
  assert.ok(latest.bounds.magenta.x > currentDate.bounds.magenta.x + 40);
  await page.clock.fastForward(1000);
  assert.equal(await page.locator('#shared-image').getAttribute('src'),latest.url);
  await editor.locator('#copy').click();
  assert.equal(await editor.locator('body').evaluate(() => window.copiedLink),adminHome);
  await page.getByRole('button',{name:'공유 이미지',exact:true}).click();
  await page.locator('#image-kind').selectOption('vertical');
  await page.waitForFunction(() => document.querySelector('#shared-image').src.includes('/kakao-vertical-daily/latest.jpg?preview='));
  const daily = await page.locator('#shared-image').getAttribute('src');
  await page.clock.fastForward(61_000);
  const nextDaily = await page.locator('#shared-image').getAttribute('src');
  assert.match(nextDaily,/kakao-vertical-daily\/latest\.jpg\?preview=/);
  assert.notEqual(nextDaily,daily);
});

test('photo reads survive a direction switch without replacing the other draft', {timeout:20_000}, async t => {
  const {page,editor} = await openEditor(t);
  const image = await preview(page);
  const frame = page.frames().find(frame => frame.url().includes('/share-card/card.html'));
  await frame.evaluate(() => {
    const read = FileReader.prototype.readAsDataURL;
    window.pendingPreviewReads = [];
    FileReader.prototype.readAsDataURL = function(file) {
      pendingPreviewReads.push(() => read.call(this,file));
    };
  });
  await photo(page,editor,'#upload','#ff0000');
  await editor.locator('#editing').selectOption('vertical');
  await photo(page,editor,'#upload','#00ff00');
  await frame.evaluate(() => pendingPreviewReads.splice(0).reverse().forEach(finish => finish()));
  const vertical = await preview(page,image.url);
  assert.equal(vertical.height,1600);
  assert.ok(vertical.bounds.green.count>10000);
  await editor.locator('#editing').selectOption('horizontal');
  const horizontal = await preview(page,vertical.url);
  assert.equal(horizontal.height,630);
  assert.ok(horizontal.bounds.red.count>10000);
  assert.deepEqual(horizontal.hash,horizontal.leftHash);
});
