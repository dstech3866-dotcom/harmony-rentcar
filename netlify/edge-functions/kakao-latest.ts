const SOURCE = 'https://gaygechqnvehajmsnvfb.supabase.co/storage/v1/object/public/gallery/inventory';
const imagePath = /^\/(kakao-daily|kakao-vertical-daily)\/(latest|\d{4}-\d{2}-\d{2})\.jpg$/;
const noCache = {
  'Cache-Control':'no-store, max-age=0',
  'CDN-Cache-Control':'no-store',
  'Netlify-CDN-Cache-Control':'no-store',
};

export default async (request: Request, context?: {next(): Promise<Response>}): Promise<Response> => {
  const match = imagePath.exec(new URL(request.url).pathname);
  if (!match) return context ? context.next() : new Response(null,{status:404,headers:noCache});
  const [, folder, image] = match;
  if (request.method!=='GET'&&request.method!=='HEAD') {
    return new Response(null,{status:405,headers:{...noCache,Allow:'GET, HEAD'}});
  }
  const upstream = new URL(`${SOURCE}/${folder}/${image}.jpg`);
  // Bypass any old image cached for the stable Storage object URL.
  upstream.searchParams.set('revision',crypto.randomUUID());
  try {
    const result = await fetch(upstream,{
      method:request.method,redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{Accept:'image/jpeg','Cache-Control':'no-cache'},
    });
    if (image !== 'latest' && (result.status === 404 || result.status === 400)) {
      // Supabase returns 400 with a 404 payload for missing public objects.
      const missing = result.status === 404 || (request.method === 'GET' &&
        await result.json().then(body => String(body.statusCode) === '404', () => false));
      if (missing && context) return context.next();
      if (missing) return new Response(null,{status:404,headers:noCache});
      // HEAD has no response body, so ask the static layer for its dated-file result.
      if (request.method === 'HEAD' && context) return context.next();
    }
    if (result.status!==200||!/^image\/jpeg(?:;|$)/i.test(result.headers.get('Content-Type')||'')) {
      return new Response(null,{status:502,headers:noCache});
    }
    return new Response(request.method==='HEAD'?null:result.body,{
      status:200,headers:{...noCache,'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff'},
    });
  } catch {
    return new Response(null,{status:502,headers:noCache});
  }
};
