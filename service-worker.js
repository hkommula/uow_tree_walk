/* Deployments that change the offline shell must bump this revision. */
const scope=new URL(self.registration.scope);
const prefix='uow-tree-walk-'+scope.pathname+':';
const revision=prefix+'20261210-14';
const shell=[
    'index.html','manifest.webmanifest','about.md','campus_paths.geojson','UOW_boundary.geojson',
    'src/trees.csv','src/trees_links.json','photos/optimized/manifest.json',
    ...['design-tokens','walk','tree-card','midnight','editorial','glass'].map(name=>`src/${name}.css`),
    ...['campus-scene','campus-scene-worker','campus-routing','location-tracker','map-label-layout','map-theme','map-view',
        'walk-core','walk-session','walk-storage','walk-navigation','tree-reader','walk-experience','markdown'].map(name=>`src/${name}.js`),
    ...['polygon-clipping.min.js','papaparse.min.js','maplibre-gl.js','maplibre-gl.css','bootstrap-icons.min.css',
        'fonts/bootstrap-icons.woff2','marked.umd.js','purify.min.js'].map(name=>`src/vendor/${name}`),
    ...['Montserrat.woff','Montserrat-Italic.woff','Montserrat Medium/0-255.pbf','Montserrat Medium/256-511.pbf',
        'Montserrat Medium/8192-8447.pbf'].map(name=>`src/fonts/${name}`),
    ...['footprints.svg','chevron-down.svg','x.svg','route.svg','tree-pine.svg','circle.svg',
        'circle-minus.svg','circle-check.svg','herbarium.svg','app-192.png','app-512.png'].map(name=>`src/icons/${name}`)
];
const assetURLs=new Set(shell.map(path=>new URL(path,scope).href));
const isPhoto=url=>url.origin===scope.origin&&url.pathname.startsWith(scope.pathname)&&
    /^photos\/optimized\/[^/]+\.webp$/.test(url.pathname.slice(scope.pathname.length));

let cacheReset=null,cacheGeneration=0;
async function clearCachedData(){
    const keys=(await caches.keys()).filter(key=>key.startsWith(prefix));
    await Promise.all(keys.map(async key=>{
        const cache=await caches.open(key);
        // Another revision may be installing its own offline shell.
        const entries=(await cache.keys()).filter(request=>key===revision?!assetURLs.has(request.url):isPhoto(new URL(request.url)));
        await Promise.all(entries.map(request=>cache.delete(request)));
    }));
}
self.addEventListener('message',event=>{
    const reply=event.ports[0];
    if(event.data?.type!=='clear-cache'||!reply)return;
    if(!cacheReset){
        cacheGeneration++;
        cacheReset=clearCachedData().finally(()=>{cacheReset=null;});
    }
    event.waitUntil(cacheReset.then(()=>reply.postMessage({ok:true}),()=>reply.postMessage({ok:false})));
});
async function offlineThumbnails(cache){
    const response=await cache.match(new URL('photos/optimized/manifest.json',scope));
    const images=Object.values(await response.json());
    return images.flatMap(image=>[image.photo160,image.photo320,image['320']]).filter(Boolean).map(path=>new URL(path,scope).href);
}
self.addEventListener('install',event=>{
    event.waitUntil((async()=>{
        const cache=await caches.open(revision);
        await cache.addAll(shell.map(path=>new Request(new URL(path,scope),{cache:'reload'})));
        const thumbnails=await offlineThumbnails(cache);
        // Small offline previews are optional. One missing image must not
        // prevent activation of the campus map, app shell and tree data.
        for(let i=0;i<thumbnails.length;i+=4){
            await Promise.allSettled(thumbnails.slice(i,i+4).map(url=>cache.add(url)));
        }
    })());
});
self.addEventListener('activate',event=>{
    event.waitUntil((async()=>{
        const obsolete=(await caches.keys()).filter(key=>key.startsWith(prefix)&&key!==revision);
        await Promise.all(obsolete.map(key=>caches.delete(key)));
        await self.clients.claim();
    })());
});
self.addEventListener('fetch',event=>{
    const {request}=event,url=new URL(request.url);
    if(request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
    const relative=url.pathname.slice(scope.pathname.length);
    const entry=request.mode==='navigate'&&['','index.html'].includes(relative);
    const photo=isPhoto(url);
    const asset=new URL(url.pathname,url.origin).href;
    if(!entry&&!assetURLs.has(asset)&&!photo)return;
    const generation=cacheGeneration,canCache=photo&&!cacheReset;
    event.respondWith((async()=>{
        const cache=await caches.open(revision);
        const key=entry?new URL('index.html',scope):asset;
        const saved=await cache.match(key);
        if(saved)return saved;
        const response=await fetch(request);
        if(response.ok&&canCache&&generation===cacheGeneration){try{await cache.put(key,response.clone());}catch{}}
        return response;
    })());
});
