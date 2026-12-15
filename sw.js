// Immutable static assets + cached navigation first. No blocking audio manifest.
const CACHE="frog-static-fast-v3-de602a445177",MEDIA='frog-static-media-v2',ROOT=new URL('./',self.location.href),SHELL=["student.html", "runtime/styles.0f75f70c3570785913322fee.css", "runtime/app.46886533eccf40e9515461b7.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "brand-logo.svg", "index.html", "mvp/9a313e53162138adf58e/shell.js", "mvp/9a313e53162138adf58e/session.js", "mvp/9a313e53162138adf58e/styles.css", "mvp/9a313e53162138adf58e/student.css", "mvp/9a313e53162138adf58e/student-study.js", "mvp/9a313e53162138adf58e/student-courses.js", "mvp/9a313e53162138adf58e/store.js", "mvp/9a313e53162138adf58e/roster.js"],APP="runtime/app.46886533eccf40e9515461b7.js";
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 // Reuse fingerprinted assets, but fetch the current HTML and portal modules
 // when upgrading the two-role site from a previous version.
 const mvp=SHELL[0]!=='index.html';
 await cache.addAll(SHELL.map(path=>new Request(new URL(path,ROOT),{
  cache:mvp&&(path.endsWith('.html')||path.startsWith('mvp/')||path==='manifest.webmanifest')?'reload':'default'
 })));await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const media=await caches.open(MEDIA);
 for(const name of await caches.keys()){
  if(name==='frog-static-v1-media'){
   const old=await caches.open(name);for(const request of await old.keys()){const response=await old.match(request);if(response)try{await media.put(request,response);}catch{}}
  }
  if(name.startsWith('frog-')&&name!==CACHE&&name!==MEDIA)await caches.delete(name);
 }
 await self.clients.claim();
})()));
self.addEventListener('message',event=>{
 if(event.data?.type==='FROG_CACHE_VERSION')event.ports[0]?.postMessage({cache:CACHE});
 if(event.data?.type==='FROG_ACTIVATE_UPDATE')event.waitUntil(self.skipWaiting());
});
async function valid(response,url){
 if(!response||response.status!==200)return false;
 const expected=new URL(url).pathname.match(/\/([0-9a-f]{64})\.mp3$/)?.[1];if(!expected)return true;
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');return hash===expected;
}
async function ranged(response,range){
 if(!range)return response;
 const bytes=await response.arrayBuffer(),m=/^bytes=(\d*)-(\d*)$/.exec(range);let a=m?.[1]?Number(m[1]):0,b=m?.[2]?Number(m[2]):bytes.byteLength-1;
 if(m&&!m[1]&&m[2]){a=Math.max(0,bytes.byteLength-Number(m[2]));b=bytes.byteLength-1;}
 if(!m||a>b||a>=bytes.byteLength)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${bytes.byteLength}`}});
 b=Math.min(b,bytes.byteLength-1);return new Response(bytes.slice(a,b+1),{status:206,headers:{'Content-Type':'audio/mpeg','Accept-Ranges':'bytes','Content-Range':`bytes ${a}-${b}/${bytes.byteLength}`,'Content-Length':String(b-a+1)}});
}
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==ROOT.origin||!url.pathname.startsWith(ROOT.pathname))return;
 const relative=decodeURIComponent(url.pathname.slice(ROOT.pathname.length));
 if(request.mode==='navigate'){
  const studentEntry=SHELL[0];
  if(studentEntry!=='index.html'&&relative!==studentEntry){
   if(['student/practice','student/practice/','student/practice/index.html'].includes(relative)){
    event.respondWith(fetch(request,{cache:'no-cache'}).catch(()=>
     Response.redirect(new URL(studentEntry+'#words',ROOT))
    ));
    return;
   }
   // The portal and teacher routes must receive their own HTML. Old student
   // bookmarks and the old installed start URL still work with no connection.
   if(['','index.html','student','student/','student/index.html','小蛙自习室.html'].includes(relative)){
    event.respondWith(fetch(request,{cache:'no-cache'}).catch(async()=>{
     if(relative===''||relative==='index.html'){
      const portal=await caches.match(new URL('index.html',ROOT),{cacheName:CACHE});
      if(portal)return portal;
     }
     return Response.redirect(new URL(studentEntry+url.search,ROOT));
    }));
   }
   return;
  }
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE),key=new URL(studentEntry,ROOT);
   const cached=await cache.match(key);
   if(cached){
    event.waitUntil((async()=>{try{const response=await fetch(request,{cache:'no-cache'});if(response.ok){const html=await response.clone().text();if(html.includes(APP))await cache.put(key,response);}}catch{}})());
    return cached;
   }
   const response=await fetch(request);if(response.ok)await cache.put(key,response.clone());return response;
  })());return;
 }
 if(SHELL.includes(relative)){
  event.respondWith((async()=>{const cache=await caches.open(CACHE);const hit=await cache.match(url.href);if(hit)return hit;const response=await fetch(request);if(response.ok)await cache.put(url.href,response.clone());return response;})());return;
 }
 if(!relative.startsWith('assets/')&&!relative.startsWith('audio/')&&!relative.startsWith('runtime/'))return;
 event.respondWith((async()=>{
  const cache=await caches.open(MEDIA);let response=await cache.match(url.href);
  if(!await valid(response,url.href)||request.cache==='reload'){
   response=await fetch(new Request(url.href,{cache:request.cache==='reload'?'reload':'default'}));if(!response.ok)return response;
   if(!await valid(response,url.href))return Response.error();
   try{await cache.put(url.href,response.clone());const keys=await cache.keys();for(const old of keys.slice(0,Math.max(0,keys.length-160)))await cache.delete(old);}catch{}
  }
  return relative.startsWith('audio/')?ranged(response,request.headers.get('Range')):response;
 })());
});
