import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFile, mkdtemp, rm} from 'node:fs/promises';
import {resolve, sep, extname, join} from 'node:path';
import {buildPages} from './build-pages.mjs';
import {connectBrowser} from './cdp-client.mjs';

const root = process.cwd();
const output = await mkdtemp(join(root, '.qa', 'update-'));
const legacyRef = process.argv[2] || 'e94a14a';
const git = (...args) => execFileSync('git', ['-c', 'safe.directory=' + root.replaceAll('\\', '/'), ...args]);
const legacyFiles = new Map();
for (const path of git('diff', '--name-only', legacyRef, '--', 'index.html', 'service-worker.js', 'src').toString().trim().split(/\r?\n/)) {
    if (!path) continue;
    if (legacyRef && git('ls-tree', legacyRef, '--', path).length) legacyFiles.set(path, git('show', legacyRef + ':' + path));
}
const files = new Map();
const options = [
    ['a', '1.0.0', 'silent'], ['b', '1.0.1', 'silent'], ['c', '1.1.0', 'optional'], ['d', '2.0.0', 'mandatory']
];
for (const [letter, version, updatePolicy] of options) {
    files.set(letter, await buildPages(join(output, letter), letter.repeat(40), {
        release: {version, updatePolicy}, includeOriginals: false, deployedAt: '2026-12-' + (10 + files.size) + 'T00:00:00Z'
    }));
}
const type = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.csv': 'text/csv', '.json': 'application/json',
    '.geojson': 'application/geo+json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
    '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2', '.md': 'text/markdown'
};
let deployment = 'legacy', broken = null, staleNavigation = null, hits = [];
const server = createServer(async (request, response) => {
    const target = new URL(request.url, 'http://localhost');
    if (target.pathname === '/') {
        response.writeHead(200, {'Content-Type': 'text/html', 'Cache-Control': 'no-store'});
        response.end('<!doctype html><title>Tree Walk QA</title>');
        return;
    }
    const path = decodeURIComponent(target.pathname).slice('/treewalk/'.length) || 'index.html';
    hits.push({path, search: target.search, cache: request.headers['cache-control'], deployment});
    const served = path === 'index.html' && staleNavigation ? staleNavigation : deployment;
    const directory = served === 'legacy' ? root : join(output, served);
    const file = resolve(directory, path);
    try {
        if (!target.pathname.startsWith('/treewalk/') || !file.startsWith(directory + sep) || path === broken) {
            throw Error('Asset not found');
        }
        let body = served === 'legacy' && legacyFiles.has(path) ? legacyFiles.get(path) : await readFile(file);
        if (served === 'legacy' && path === 'photos/optimized/manifest.json') {
            body = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(body)).slice(0, 2)));
        }
        response.writeHead(200, {
            'Content-Type': type[extname(path)] || 'application/octet-stream',
            'Cache-Control': path.startsWith('_assets/') ? 'public,max-age=3600' :
                path === 'index.html' ? 'no-cache' : 'public,max-age=300'
        });
        response.end(body);
    } catch {
        response.writeHead(404, {'Cache-Control': 'no-store'});
        response.end();
    }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const site = origin + '/treewalk/';
let c, other;
try {
    c = await connectBrowser();
    const call = (...args) => c.call(...args);
    const evaluate = (...args) => c.evaluate(...args);
    const waitFor = (...args) => c.waitFor(...args);
    const click = id => evaluate('document.getElementById(' + JSON.stringify(id) + ').click()');
    const openAbout = () => evaluate('openAboutModal()');
    const closeAbout = () => evaluate('closeAboutModal()');
    const ready = () => waitFor('typeof walkingReady !== "undefined" && walkingReady', 30000);
    const build = async letter => {
        await waitFor('typeof appRelease !== "undefined" && appRelease?.buildId === "' + letter.repeat(40) +
            '" && typeof walkingReady !== "undefined" && walkingReady', 60000);
    };
    const offline = value => call('Network.emulateNetworkConditions', {
        offline: value, latency: 0, downloadThroughput: -1, uploadThroughput: -1
    });
    const key = 'uow-tree-walk-/treewalk/:';
    const hasShell = letter => evaluate('caches.keys().then(keys => keys.some(key => key.startsWith("' + key + 'shell-' + letter.repeat(40) + ':")))');
    const configure = async client => {
        await client.call('Network.enable');
        await client.call('Network.setBypassServiceWorker', {bypass: false});
        await client.call('Network.setBlockedURLs', {urls: ['https://tiles.openfreemap.org/*', 'https://maps.six.nsw.gov.au/*']});
        await client.call('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, mobile: true, deviceScaleFactor: 1});
        await client.call('Page.addScriptToEvaluateOnNewDocument', {
            source: `if (location.protocol==='http:') localStorage.setItem('uowTreeWalkWelcomeSeen','true');
                const clock = performance.now.bind(performance);
                window.__updateTime = 0;
                performance.now = () => clock() + window.__updateTime;
                const timeout = window.setTimeout;
                window.setTimeout = (fn, delay, ...args) => {
                    if (delay > 295000 && delay <= 300000) window.__updatePoll = fn;
                    return timeout(fn, delay, ...args);
                };`
        });
    };
    await configure(c);
    await call('Page.navigate', {url: site+'?testVisits=1'});
    await ready();
    await waitFor('!!navigator.serviceWorker.controller', 60000);
    console.log('The legacy worker is controlling a cached Tree Walk.');
    await evaluate("closeAboutModal();selectWalkMode('full',false);startWalking();toggleVisited(currentRoute[0].id);saveWalkingPreferences();saveWalk();");
    const legacyVisit = await evaluate('JSON.parse(localStorage.getItem(WALK_KEY)).visited[0]');
    assert.ok(legacyVisit);
    await evaluate("caches.open('unrelated-app').then(cache => cache.put('unrelated',new Response('keep')))");
    deployment = 'a';
    await evaluate('void navigator.serviceWorker.getRegistration().then(registration => registration.update()).catch(console.error)');
    for (let i = 0; i < 150 && !await evaluate('navigator.serviceWorker.getRegistration().then(registration => !!registration.waiting)'); i++) {
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.equal(await evaluate('navigator.serviceWorker.getRegistration().then(registration => !!registration.waiting)'), true);
    assert.equal(await evaluate('walk.status'), 'active');
    const legacy = await call('Target.getTargetInfo');
    const fresh = await call('Target.createTarget', {url: 'about:blank'});
    const old = c;
    c = await connectBrowser(fresh.targetId);
    await configure(c);
    await call('Page.navigate', {url: origin + '/'});
    await call('Target.closeTarget', {targetId: legacy.targetInfo.targetId});
    old.close();
    const active = 'navigator.serviceWorker.getRegistration(' + JSON.stringify(site) + ').then(r=>r?.active?.state==="activated"&&!r.waiting)';
    for (let i = 0; i < 150 && !await evaluate(active); i++) await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal(await evaluate(active), true);
    await call('Page.navigate', {url: site});
    await build('a');
    await waitFor('!!navigator.serviceWorker.controller');
    assert.equal(await evaluate('walk.status'), 'paused');
    assert.equal(await evaluate('JSON.parse(localStorage.getItem(WALK_KEY)).visited[0]'), legacyVisit);
    assert.ok(await evaluate("caches.keys().then(keys => keys.includes('unrelated-app'))"));
    console.log('The legacy worker waits for the old tab to close, and the new build restores the saved walk.');

    await closeAbout();
    assert.ok(await evaluate(`[...discoveries].some(id=>treeById.get(id).key===${JSON.stringify(legacyVisit)} && !walk.passport.dates.has(id))`));
    await evaluate('activateTree([...discoveries][0]);document.getElementById("tree-favourite").click();returnFromTreeDetails();showHome()');
    assert.equal(await evaluate('walk.passport.favourites.size'), 1);
    await evaluate("navigator.serviceWorker.controller.postMessage({type:'client-build',buildId:appRelease.buildId})");
    const geo = files.get('a').urls.get('campus_paths.geojson');
    const glyph = [...files.get('a').urls].find(([path]) => path.endsWith('/0-255.pbf'))[1];
    assert.equal(geo, files.get('b').urls.get('campus_paths.geojson'));
    assert.equal(await evaluate("caches.match(appAsset('campus_paths.geojson')).then(r=>!!r)"), true);
    assert.equal(await evaluate('fetch(' + JSON.stringify(glyph) + ').then(response => response.ok)'), true);
    const unversionedCount = hits.filter(hit => hit.path === 'campus_paths.geojson').length;

    deployment = 'b';
    broken = files.get('b').inventory.entry.url;
    await evaluate("caches.open('unrelated-app').then(cache => cache.put('version.json',new Response('{}')))");
    await openAbout();
    await click('app-update-check');
    await waitFor("$('app-update-result').textContent.includes('1.0.1')");
    await click('app-update-about-apply');
    await waitFor("$('app-update-result').textContent.includes('Update failed')", 40000);
    assert.equal(await hasShell('b'), false);
    assert.equal(await evaluate('appRelease.version'), '1.0.0');
    assert.ok(hits.some(hit => hit.path === 'version.json' && hit.search.startsWith('?_=')));
    console.log('A cache-bypassing check detects an incomplete deploy and keeps the verified old shell.');

    broken = null;
    staleNavigation = 'a';
    hits = [];
    await closeAbout();
    await openAbout();
    await click('app-update-check');
    await waitFor("$('app-update-result').textContent.includes('1.0.1')");
    await closeAbout();
    await build('b');
    staleNavigation = null;
    assert.equal(await evaluate('JSON.parse(localStorage.getItem(WALK_KEY)).visited[0]'), legacyVisit);
    assert.ok(!hits.some(hit => hit.path === decodeURIComponent(geo)));
    assert.ok(unversionedCount > 0 && !hits.some(hit => hit.path === 'campus_paths.geojson'));
    console.log('A silent retry reuses unchanged cached assets and boots the verified new shell despite stale navigation HTML.');

    deployment = 'c';
    await waitFor('typeof window.__updatePoll === "function"');
    await evaluate('window.__updateTime += 300000;window.__updatePoll();void 0');
    await waitFor("!$('app-update').hidden");
    await click('app-update-later');
    assert.equal(await evaluate("$('app-update').hidden"), true);
    assert.equal(await evaluate('appRelease.version'), '1.0.1');
    await openAbout();
    await click('app-update-about-apply');
    await build('c');
    console.log('Feature updates can be dismissed and installed later from Welcome.');

    const background = await call('Target.createTarget', {url: 'about:blank'});
    other = await connectBrowser(background.targetId);
    await configure(other);
    await other.call('Page.navigate', {url: site});
    await other.waitFor('typeof appRelease !== "undefined" && appRelease.version === "1.1.0" && typeof walkingReady !== "undefined" && walkingReady');
    await call('Page.bringToFront');
    await closeAbout();
    await evaluate("walkingPreferences.autoCentreSelection=false;saveWalkingPreferences();startWalking();window.__sameDocument=true");
    deployment = 'd';
    await evaluate("window.__updateTime += 31000;document.dispatchEvent(new Event('resume'));void 0");
    await waitFor("$('app-update-message').textContent.includes('required')");
    assert.equal(await evaluate('walk.status'), 'active');
    assert.equal(await evaluate('window.__sameDocument'), true);
    await evaluate('pauseWalking()');
    await build('d');
    assert.equal(await evaluate('walk.status'), 'paused');
    assert.equal(await evaluate('walkingPreferences.autoCentreSelection'), false);
    assert.equal(await evaluate('JSON.parse(localStorage.getItem(WALK_KEY)).visited[0]'), legacyVisit);
    assert.equal(await evaluate("$('app-version').textContent"), 'v2.0.0');
    assert.equal(await other.evaluate('appRelease.version'), '1.1.0');
    assert.equal(await hasShell('c'), true);
    await call('Target.closeTarget', {targetId: background.targetId});
    other.close();
    other = null;
    for (let i = 0; i < 45 && (await hasShell('c') || await hasShell('a')); i++) {
        // Closing a target and unregistering its controlled client are asynchronous.
        await evaluate("navigator.serviceWorker.controller.postMessage({type:'client-build',buildId:appRelease.buildId})");
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.equal(await hasShell('a'), false);
    assert.equal(await hasShell('c'), false);
    assert.ok(await evaluate("caches.keys().then(keys => keys.includes('unrelated-app'))"));

    await offline(true);
    await call('Page.reload');
    await build('d');
    await evaluate('showHome()');
    await click('open-passport');
    assert.ok(await evaluate('$("tree-passport").open && $("passport-hearts").textContent==="1" && Number($("passport-progress").getAttribute("aria-valuenow"))>0'));
    await click('close-passport');
    await openAbout();
    await click('app-update-check');
    assert.match(await evaluate("$('app-update-result').textContent"), /Offline/);
    assert.equal(await evaluate('JSON.parse(localStorage.getItem(WALK_KEY)).visited[0]'), legacyVisit);
    await offline(false);
    console.log('A mandatory update waits for Pause, prunes obsolete app caches, and restores preferences and visits offline.');

    await call('Network.setBypassServiceWorker', {bypass: true});
    await call('Page.addScriptToEvaluateOnNewDocument', {
        source: "Object.defineProperty(navigator,'serviceWorker',{get:()=>undefined});"
    });
    deployment = 'a';
    await call('Page.navigate', {url: site});
    await build('a');
    await openAbout();
    deployment = 'b';
    await click('app-update-check');
    await waitFor("$('app-update-result').textContent.includes('1.0.1')");
    await click('app-update-about-apply');
    await build('b');
    assert.equal(await evaluate('JSON.parse(localStorage.getItem(WALK_KEY)).visited[0]'), legacyVisit);
    console.log('A browser with service workers unavailable verifies and applies a complete update over HTTP.');
    assert.deepEqual(c.errors.map(error => error.exception?.description || error.text), []);
} finally {
    other?.close();
    c?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(output, {recursive: true, force: true});
}
