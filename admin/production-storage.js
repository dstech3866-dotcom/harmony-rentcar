import {createClient as createSupabaseClient} from 'https://esm.sh/@supabase/supabase-js@2';

const project = 'https://gaygechqnvehajmsnvfb.supabase.co';
const publicKey = 'sb_publishable_OFGuCgOffh-ofXnDu80eAA_9Z1wQclO';
export const imageBase = project + '/storage/v1/object/public/gallery/';
export const isMissing = error => ['404','NoSuchKey','not_found'].includes(String(error.statusCode||error.status||error.code)) ||
  /not found|does not exist/i.test(error.message||'');
let client;
const customerPaths = {new:'/newcars/',used:'/cars/',newlease:'/newlease/',usedlease:'/usedlease/',used612:'/used612/'};
function notify(key,result,kind) {
  const match = /^inventory\/(new|used|newlease|usedlease|used612)\.json$/.exec(key);
  const customer = match ? customerPaths[match[1]] : key==='inventory/used612-promo-banner.json' ? '/used612/' : undefined;
  if (parent!==window) parent.postMessage({type:'harmony-storage-write',key,customer,error:result.error?.message,kind},location.origin);
}
export function createClient(url=project,key=publicKey) {
  if (client) return client;
  client = createSupabaseClient(url,key);
  const storage = client.storage;
  // Supabase exposes storage through a getter, so wrap the returned client rather than assigning it.
  const wrappedStorage = new Proxy(storage,{
    get(target,property) {
      if (property!=='from') {
        const value=Reflect.get(target,property,target);
        return typeof value==='function'?value.bind(target):value;
      }
      return bucket => new Proxy(target.from(bucket),{
        get(files,method) {
          const operation=Reflect.get(files,method,files);
          if (method!=='upload' && method!=='remove') return typeof operation==='function'?operation.bind(files):operation;
          return async (...args)=>{
            const result=await operation.apply(files,args);
            notify(Array.isArray(args[0])?args[0][0]:args[0],result,method);
            return result;
          };
        }
      });
    }
  });
  client = new Proxy(client,{
    get(target,property) {
      if (property==='storage') return wrappedStorage;
      const value=Reflect.get(target,property,target);
      return typeof value==='function'?value.bind(target):value;
    }
  });
  return client;
}
