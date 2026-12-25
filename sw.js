const C='stk-v1',CDN='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
const FILES=['./','index.html','app.js','icon.svg','manifest.webmanifest',CDN];
self.oninstall=e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)));
self.onfetch=e=>{const u=new URL(e.request.url);
  if(e.request.method!=='GET'||(u.origin!==location.origin&&u.href!==CDN))return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const x=r.clone();caches.open(C).then(c=>c.put(e.request,x))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true})));
};
