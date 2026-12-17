/* Run against tools/preview.py with the isolated Chromium CDP profile. */
import assert from 'node:assert/strict';
import {connectBrowser} from './cdp-client.mjs';

const {call, evaluate, waitFor, close, errors} = await connectBrowser();
const origin = 'http://127.0.0.1:8765';
const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const ready = () => waitFor('typeof walkingReady!=="undefined" && walkingReady && !$("open-passport").disabled');
const resize = async (width, height, zoom = 100) => {
    await call('Emulation.setDeviceMetricsOverride', {width, height, mobile: width < 768, deviceScaleFactor: 1});
    await evaluate(`document.documentElement.style.fontSize="${zoom}%"; scheduleLayout()`);
    await waitFor('!layoutTimer');
};
const snapshot = () => evaluate(`({
    view:walkView, status:walk.status, target:walk.target, route:currentRoute.map(t=>t.key),
    visited:[...visitedStops], skipped:[...walk.skipped], tracking:locationTracker.isTracking()
})`);

try {
    await call('Page.navigate', {url: 'about:blank'});
    await call('Storage.clearDataForOrigin', {origin, storageTypes: 'all'});
    await call('Browser.setPermission', {origin, permission: {name:'geolocation'}, setting:'denied'});
    await call('Network.enable');
    await call('Network.setBlockedURLs', {urls: ['https://*']});
    await call('Page.navigate', {url: origin + '/?testVisits=1&passport-test'});
    await ready();
    await resize(390, 844);
    await evaluate('closeAboutModal(); showHome()');
    const plan = await snapshot();
    await click('#open-passport');
    assert.ok(await evaluate('$("tree-passport").open && $("passport-progress").value===0 && $("passport-progress").max===treeData.length'));
    assert.equal(await evaluate('document.activeElement.id'), 'close-passport');
    const id = await evaluate('Number(document.querySelector(".passport-tree").dataset.id)');
    await click('.passport-tree');
    assert.equal(await evaluate('activeTreeId'), id);
    await click('#tree-favourite');
    assert.equal(await evaluate('discoveries.size'), 0);
    await click('#detail-back');
    await click('[data-collection=favourites]');
    assert.equal(await evaluate('document.querySelectorAll(".passport-tree").length'), 1);
    await click('.passport-tree');
    await click('#bv-' + id);
    const date = await evaluate('walk.passport.dates.get(activeTreeId)');
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
    await click('#detail-back');
    assert.ok(await evaluate(`$('tree-passport').open && $('passport-progress').value===1 &&
        $('passport-families').textContent==='1' && $('passport-hearts').textContent==='1' &&
        document.activeElement.matches('.passport-tree[data-collected=true]')`));
    await click('#close-passport');
    assert.deepEqual(await snapshot(), plan);
    await call('Page.reload');
    await ready();
    assert.equal(await evaluate(`walk.passport.dates.get(${id})`), date);
    assert.ok(await evaluate(`walk.passport.favourites.has(${id})`));
    await click('#open-passport');
    await click('.passport-tree');
    await click('#tree-favourite');
    await click('#bv-' + id);
    await click('#detail-back');
    assert.ok(await evaluate('!walk.passport.dates.size && !$("passport-progress").value && !walk.passport.favourites.size'));
    await click('#close-passport');
    console.log('First visit, favourite, detail return, route preservation, reload and undo passed.');

    await evaluate('selectWalkMode("full",false,treeData.slice(0,2));startWalking();toggleVisited(walk.target)');
    await click('#walk-trees');
    const active = await snapshot();
    await click('#open-passport');
    await click('[data-collection=missing]');
    await click('.passport-tree');
    await click('#tree-favourite');
    await click('#detail-back');
    await click('#close-passport');
    assert.deepEqual(await snapshot(), active);
    await click('#close-browser');
    await evaluate('toggleVisited(walk.target)');
    await click('#summary-passport');
    assert.equal(await evaluate('$("passport-walks").textContent'), '1');
    await click('.passport-tree');
    await click('#detail-back');
    await click('#close-passport');
    assert.equal(await evaluate('walkView'), 'summary');
    await click('[data-summary-undo]');
    await click('#open-passport');
    assert.equal(await evaluate('$("passport-walks").textContent'), '0');
    await click('#close-passport');
    await evaluate('startWalking();toggleVisited(walk.target);newWalk();startWalking();toggleVisited(walk.target);undoWalkAction()');
    assert.equal(await evaluate('discoveries.size'), 2);
    await evaluate('showBrowser()');
    await click('#open-passport');
    assert.equal(await evaluate('$("passport-walks").textContent'), '1');
    console.log('Active walk, completion, undo, replacement and repeat visits passed.');

    await click('[data-collection=missing]');
    for (const [width, height, zoom] of [[320,568,100],[390,844,100],[667,375,100],[768,1024,100],
        [1440,900,100],[320,568,200],[640,360,200],[1440,900,200]]) {
        await resize(width, height, zoom);
        const result = await evaluate(`(()=>{
            const dialog=$('tree-passport'), body=$('passport-body'), box=dialog.getBoundingClientRect();
            const controls=[...dialog.querySelectorAll('button')];
            const close=$('close-passport').getBoundingClientRect();
            const hits=controls.filter(b=>b.offsetHeight<44||b.offsetWidth<44||b.scrollWidth>b.clientWidth+1);
            const last=controls.at(-1);
            last.scrollIntoView({block:'end',behavior:'instant'});
            const r=last.getBoundingClientRect();
            return {inside:box.left>=0&&box.top>=0&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1,
                overflow:body.scrollWidth>body.clientWidth+1,controls:hits.map(b=>b.textContent.trim()),
                reachable:last.contains(document.elementFromPoint(r.left+r.width/2,r.bottom-10)),
                close:$('close-passport').contains(document.elementFromPoint(close.left+22,close.top+22))};
        })()`);
        assert.deepEqual(result, {inside:true,overflow:false,controls:[],reachable:true,close:true}, width+'@'+zoom+' '+JSON.stringify(result));
    }
    await resize(390, 844);
    await evaluate('document.querySelectorAll(".passport-tree")[20].scrollIntoView({block:"center",behavior:"instant"})');
    const before = await evaluate('$("passport-body").scrollTop');
    await evaluate('document.querySelectorAll(".passport-tree")[20].click()');
    await click('#detail-back');
    assert.ok(Math.abs(await evaluate('$("passport-body").scrollTop') - before) < 3);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await waitFor('!$("tree-passport").open');
    assert.equal(await evaluate('document.activeElement.id'), 'open-passport');
    assert.deepEqual(errors, []);
    console.log('Eight layouts, enlarged text, touch targets, scroll restoration and Escape passed.');
} finally {
    await call('Browser.resetPermissions');
    close();
}
