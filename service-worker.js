const release = /* release inventory */ null;
const scope = new URL(self.registration.scope);
const prefix = 'uow-tree-walk-' + scope.pathname + ':';
const buildId = release?.buildId ?? 'local-preview';
const shellPrefix = prefix + 'shell-';
const revision = shellPrefix + buildId + ':' + (release?.entry.hash ?? 'source');
const photoCache = prefix + 'photos';
const urlFor = path => new URL(path, scope).href;
const localShell = [
    'index.html', 'manifest.webmanifest', 'about.md', 'campus_paths.geojson', 'UOW_boundary.geojson',
    'src/map-aerial.webp', 'src/map-light.webp', 'src/map-dark.webp',
    'src/trees.csv', 'src/trees_links.json', 'photos/optimized/manifest.json',
    ...['design-tokens', 'walk', 'tree-card', 'midnight', 'editorial', 'glass', 'tree-passport'].map(name => 'src/' + name + '.css'),
    ...['campus-scene', 'campus-scene-worker', 'campus-routing', 'location-tracker', 'map-label-layout', 'map-theme',
        'map-view', 'walk-core', 'walk-session', 'walk-storage', 'walk-navigation', 'tree-reader', 'tree-passport', 'walk-experience',
        'app-updates', 'markdown'].map(name => 'src/' + name + '.js'),
    ...['polygon-clipping.min.js', 'papaparse.min.js', 'maplibre-gl.js', 'maplibre-gl.css', 'bootstrap-icons.min.css',
        'fonts/bootstrap-icons.woff2', 'marked.umd.js', 'purify.min.js'].map(name => 'src/vendor/' + name),
    ...['Montserrat.woff', 'Montserrat-Italic.woff', 'Montserrat Medium/0-255.pbf', 'Montserrat Medium/256-511.pbf',
        'Montserrat Medium/8192-8447.pbf'].map(name => 'src/fonts/' + name),
    ...['footprints.svg', 'chevron-down.svg', 'x.svg', 'route.svg', 'tree-pine.svg', 'circle.svg', 'circle-minus.svg',
        'circle-check.svg', 'tab-curve.svg', 'herbarium.svg', 'passport-campus.svg', 'app-192.png', 'app-512.png'].map(name => 'src/icons/' + name)
];
const localURLs = new Set(localShell.map(urlFor));
const immutable = /^_assets\/[a-f0-9]{64}\//;
const isPreview = path => /(?:^|\/)photos\/optimized\/[^/]+\.webp$/.test(path);
const entry = urlFor(release?.entry.url ?? 'index.html');
const previewMarker = urlFor('_releases/preview-warmup');
const appCaches = async () => (await caches.keys()).filter(key => key.startsWith(prefix));
let cacheReset, warming, photoGeneration = 0;
const clientBuilds = new Map();

async function verified(response, expected) {
    if (!response.ok) return false;
    const bytes = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('') === expected;
}

async function cachedByApp(url, keys) {
    for (const key of keys) {
        const cached = await caches.match(url, {cacheName: key});
        if (cached) return cached;
    }
}

async function installShell() {
    const previous = (await appCaches()).filter(key => key.startsWith(shellPrefix) && key !== revision);
    const cache = await caches.open(revision);
    if (!release) {
        await cache.addAll(localShell.map(path => new Request(urlFor(path), {cache: 'reload'})));
        return;
    }
    const assets = [[release.entry.url, release.entry.hash], ...release.assets];
    for (let i = 0; i < assets.length; i += 8) {
        const results = await Promise.allSettled(assets.slice(i, i + 8).map(async ([path, hash]) => {
            const url = urlFor(path);
            // Only this app's verified, content-addressed caches can supply an unchanged asset.
            const saved = immutable.test(path) && await cachedByApp(url, previous);
            const response = saved || await fetch(url, {cache: 'reload'});
            if (!saved && !await verified(response, hash)) throw Error('Incomplete release asset ' + path);
            await cache.put(url, response);
        }));
        const failure = results.find(result => result.status === 'rejected');
        if (failure) throw failure.reason;
    }
}

async function warmPreviews() {
    const generation = photoGeneration;
    const shell = await caches.open(revision);
    if (await shell.match(previewMarker)) return;
    await shell.put(previewMarker, new Response('started'));
    if (generation !== photoGeneration) return;
    const cache = await caches.open(photoCache);
    const media = release ? null : await caches.match(urlFor('photos/optimized/manifest.json'), {cacheName: revision});
    const previews = release?.previews ?? Object.values(await media.json())
        .flatMap(image => [image.photo160, image.photo320, image['320']]).filter(Boolean);
    for (let i = 0; i < previews.length && generation === photoGeneration; i += 6) {
        await Promise.allSettled(previews.slice(i, i + 6).map(async path => {
            const url = urlFor(path);
            if (!await cache.match(url)) await cache.add(url);
        }));
    }
}

async function clearCachedData() {
    const shell = await caches.open(revision);
    await shell.put(previewMarker, new Response('cleared'));
    await caches.delete(photoCache);
    const legacy = (await appCaches()).filter(key => key !== photoCache && !key.startsWith(shellPrefix));
    await Promise.all(legacy.map(async key => {
        const cache = await caches.open(key);
        const entries = (await cache.keys()).filter(request => isPreview(new URL(request.url).pathname));
        await Promise.all(entries.map(request => cache.delete(request)));
    }));
}

async function pruneCaches() {
    const keys = (await appCaches()).filter(key => key !== revision && key !== photoCache);
    if (!keys.length || self.registration.installing || self.registration.waiting) return;
    const windows = (await self.clients.matchAll({type: 'window', includeUncontrolled: true}))
        .filter(client => client.url.startsWith(scope.href));
    const keep = new Set();
    for (const client of windows) {
        if (!clientBuilds.has(client.id)) {
            // A legacy, suspended or newly opening tab can still need its original shell.
            client.postMessage({type: 'report-build'});
            return;
        }
        keep.add(clientBuilds.get(client.id));
    }
    const obsolete = keys.filter(key => !key.startsWith(shellPrefix) ||
        !keep.has(key.slice(shellPrefix.length).split(':')[0]));
    await Promise.all(obsolete.map(key => caches.delete(key)));
}

self.addEventListener('install', event => {
    const requested = new URL(self.location.href).searchParams.get('build');
    if (requested && requested !== buildId) {
        event.waitUntil(Promise.reject(Error('Tree Walk release is still publishing')));
        return;
    }
    event.waitUntil((async () => {
        const alreadyExists = await caches.has(revision);
        try { await installShell(); }
        catch (error) {
            if (!alreadyExists) await caches.delete(revision);
            throw error;
        }
    })());
});
self.addEventListener('activate', event => {
    event.waitUntil(self.clients.claim());
    event.waitUntil(pruneCaches().catch(() => {}));
    // Preview downloads can outlast activation without delaying navigation fetches.
});
self.addEventListener('message', event => {
    const reply = event.ports[0];
    const message = event.data;
    if (message?.type === 'identify-build') reply?.postMessage({buildId});
    if (message?.type === 'activate-build' && message.buildId === buildId) {
        event.waitUntil(self.skipWaiting());
    }
    if (message?.type === 'client-build' && event.source?.id && /^(local-preview|[a-f0-9]{40})$/.test(message.buildId)) {
        clientBuilds.set(event.source.id, message.buildId);
        event.waitUntil(pruneCaches().catch(() => {}));
    }
    if (message?.type === 'warm-previews' && !cacheReset) {
        warming ??= warmPreviews().catch(() => {}).finally(() => { warming = null; });
        event.waitUntil(warming);
    }
    if (message?.type === 'clear-cache' && reply) {
        if (!cacheReset) {
            photoGeneration++;
            cacheReset = clearCachedData().finally(() => { cacheReset = null; });
        }
        event.waitUntil(cacheReset.then(() => reply.postMessage({ok: true}), () => reply.postMessage({ok: false})));
    }
});

async function navigate(request) {
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 4500);
    try {
        const response = await fetch(request, {cache: 'no-cache', signal: abort.signal});
        if (release ? await verified(response, release.entry.hash) : response.ok) return response;
    } catch {
        // An offline, partial or differently cached deployment uses this worker's complete shell.
    } finally {
        clearTimeout(timeout);
    }
    return await caches.match(entry, {cacheName: revision}) || Response.error();
}

async function readPreview(request, url, path) {
    if (cacheReset) return fetch(request);
    const cache = await caches.open(photoCache);
    const saved = await cache.match(url);
    if (saved) return saved;
    if (!immutable.test(path) && release) {
        const legacy = await cachedByApp(url, (await appCaches()).filter(key => key !== revision && key !== photoCache));
        if (legacy) return legacy;
    }
    const response = await fetch(request);
    if (response.ok && response.headers.get('Content-Type')?.startsWith('image/')) {
        try { await cache.put(url, response.clone()); } catch {}
    }
    return response;
}

async function readAsset(request, url, path) {
    const current = await caches.match(url, {cacheName: revision});
    if (release || immutable.test(path)) {
        if (current) return current;
        const previous = await cachedByApp(url, (await appCaches()).filter(key => key !== revision && key !== photoCache));
        if (previous) return previous;
        return fetch(request);
    }
    // Local previews can edit source files and still fall back to their offline shell.
    try {
        const response = await fetch(request);
        if (response.ok || !current) return response;
    } catch (error) {
        if (!current) throw error;
    }
    return current;
}

self.addEventListener('fetch', event => {
    const {request} = event, url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
    const path = url.pathname.slice(scope.pathname.length);
    if (request.mode === 'navigate' && ['', 'index.html'].includes(path)) {
        event.respondWith(navigate(request));
        return;
    }
    // version.json, release inventories and third-party map resources use the normal network.
    url.search = '';
    if (isPreview(path)) event.respondWith(readPreview(request, url.href, path));
    else if (localURLs.has(url.href) || immutable.test(path)) event.respondWith(readAsset(request, url.href, path));
});
