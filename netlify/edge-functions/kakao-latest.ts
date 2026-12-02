const SOURCE = 'https://gaygechqnvehajmsnvfb.supabase.co/storage/v1/object/public/gallery/inventory';
const images = new Map([
  ['/kakao-daily/latest.jpg','kakao-daily'],
  ['/kakao-vertical-daily/latest.jpg','kakao-vertical-daily'],
]);
const noCache = {
  'Cache-Control':'no-store, max-age=0',
  'CDN-Cache-Control':'no-store',
  'Netlify-CDN-Cache-Control':'no-store',
};

export default async (request: Request): Promise<Response> => {
  const folder = images.get(new URL(request.url).pathname);
  if (!folder) return new Response(null,{status:404,headers:noCache});
  if (request.method!=='GET'&&request.method!=='HEAD') {
    return new Response(null,{status:405,headers:{...noCache,Allow:'GET, HEAD'}});
  }
  const upstream = new URL(`${SOURCE}/${folder}/latest.jpg`);
  // Bypass any old image cached for the stable Storage object URL.
  upstream.searchParams.set('revision',crypto.randomUUID());
  try {
    const result = await fetch(upstream,{
      method:request.method,redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{Accept:'image/jpeg','Cache-Control':'no-cache'},
    });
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
