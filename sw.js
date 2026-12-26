// Immutable static assets + cached navigation first. No blocking audio manifest.
const CACHE="frog-static-fast-v3-0978ed69438f",MEDIA='frog-static-media-v2',ROOT=new URL('./',self.location.href),SHELL=["student.html", "runtime/styles.0c032bb585e03d071a68f176.css", "runtime/app.3b3696d7503a63f9ff868c53.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "brand-logo.svg", "index.html", "student/practice/index.html", "student/lessons/index.html", "student/mistakes/index.html", "student/favorites/index.html", "student/mastered/index.html", "student/check-in/index.html", "student/settings/index.html", "mvp/74b84c7ba9d8400adc8e/shell.js", "mvp/74b84c7ba9d8400adc8e/session.js", "mvp/74b84c7ba9d8400adc8e/styles.css", "mvp/74b84c7ba9d8400adc8e/student.css", "mvp/74b84c7ba9d8400adc8e/student-study.js", "mvp/74b84c7ba9d8400adc8e/student-courses.js", "mvp/74b84c7ba9d8400adc8e/store.js", "mvp/74b84c7ba9d8400adc8e/roster.js", "mvp/74b84c7ba9d8400adc8e/study-room.css", "mvp/74b84c7ba9d8400adc8e/study-room-coast.webp", "mvp/74b84c7ba9d8400adc8e/study-room-english.webp", "mvp/74b84c7ba9d8400adc8e/study-room-data.js", "mvp/74b84c7ba9d8400adc8e/practice-data.js", "mvp/74b84c7ba9d8400adc8e/practice-cloze.js", "mvp/74b84c7ba9d8400adc8e/practice-items.js", "mvp/74b84c7ba9d8400adc8e/library-data.js", "mvp/74b84c7ba9d8400adc8e/questions.js", "mvp/74b84c7ba9d8400adc8e/words.js", "mvp/74b84c7ba9d8400adc8e/catalog.js", "mvp/74b84c7ba9d8400adc8e/practice.js", "mvp/74b84c7ba9d8400adc8e/practice-launch.js", "mvp/74b84c7ba9d8400adc8e/practice-keyboard.js", "mvp/74b84c7ba9d8400adc8e/library-student.js", "mvp/74b84c7ba9d8400adc8e/mistakes.js", "mvp/74b84c7ba9d8400adc8e/coursework.css", "mvp/74b84c7ba9d8400adc8e/question-view.js", "mvp/74b84c7ba9d8400adc8e/question-audio.js", "mvp/74b84c7ba9d8400adc8e/library-media.js", "mvp/74b84c7ba9d8400adc8e/study-interactions.js", "mvp/74b84c7ba9d8400adc8e/practice-sound.js", "mvp/74b84c7ba9d8400adc8e/sync.js", "mvp/74b84c7ba9d8400adc8e/sync-config.js", "mvp/74b84c7ba9d8400adc8e/checkin-data.js", "mvp/74b84c7ba9d8400adc8e/checkin.js", "mvp/74b84c7ba9d8400adc8e/student-settings.js", "mvp/74b84c7ba9d8400adc8e/voice-preference.js", "mvp/74b84c7ba9d8400adc8e/pronunciation.js", "mvp/74b84c7ba9d8400adc8e/accent-recordings.js", "mvp/74b84c7ba9d8400adc8e/teaching-materials.js", "mvp/74b84c7ba9d8400adc8e/teaching-materials-data.js", "mvp/74b84c7ba9d8400adc8e/phonics.js", "mvp/74b84c7ba9d8400adc8e/phonics-data.js", "mvp/74b84c7ba9d8400adc8e/textbook-course.js", "mvp/74b84c7ba9d8400adc8e/sentence-phonics.js", "mvp/74b84c7ba9d8400adc8e/sentence-phonics-view.js", "mvp/74b84c7ba9d8400adc8e/sentence-phonics-data.js", "assets/images/36b97bc711ad7a61f27d8a57f1ae908c2b663e717eaac64db87f27016c5c5273.webp", "assets/images/hero-11c889bd6177de8b308b1e54.webp", "assets/images/hero-eb3e4fd3cda1391dae9adfe0.webp"],APP="runtime/app.3b3696d7503a63f9ff868c53.js";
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
   const roomRoute=relative.match(/^student\/(practice|lessons|mistakes|favorites|mastered|check-in|settings)(?:\/(?:index\.html)?)?$/);
   if(roomRoute){
    event.respondWith(fetch(request,{cache:'no-cache'}).catch(async()=>{
     const folder='student/'+roomRoute[1]+'/';
     if(relative===folder.slice(0,-1))return Response.redirect(new URL(folder+url.search,ROOT));
     return await caches.match(new URL(folder+'index.html',ROOT),{cacheName:CACHE})
      || Response.redirect(new URL(studentEntry+'#home',ROOT));
    }));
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
