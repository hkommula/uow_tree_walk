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
    assert.ok(await evaluate('$("tree-passport").open && $("passport-progress").getAttribute("aria-valuenow")==="0" && $("passport-count").textContent==="0 / "+treeData.length'));
    assert.equal(await evaluate('document.activeElement.id'), 'close-passport');
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".passport-ring-fill")).visibility'), 'hidden');
    assert.equal(await evaluate(`(async()=>{
        await $('share-passport').onclick();
        const image=await createImageBitmap(await fetch($('passport-download').href).then(response=>response.blob()));
        const height=image.height;
        image.close();
        await $('share-passport').onclick();
        return height;
    })()`),588,'empty passport exports its progress without empty stamp cells');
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
    assert.ok(await evaluate(`$('tree-passport').open && $('passport-count').textContent==='1 / '+treeData.length &&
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
    assert.ok(await evaluate('!walk.passport.dates.size && $("passport-progress").getAttribute("aria-valuenow")==="0" && !walk.passport.favourites.size'));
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
    const exportInfo = await evaluate(`(async()=>{
        Object.defineProperty(navigator,'canShare',{configurable:true,value:data=>data.files[0].type==='image/png'});
        Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.sharedPassport=data.files[0]}});
        await $('share-passport').onclick();
        const link=$('passport-download');
        const blob=await fetch(link.href).then(response=>response.blob());
        const bitmap=await createImageBitmap(blob);
        await $('passport-native-share').onclick();
        const preview=document.createElement('canvas');
        preview.width=1600;preview.height=210;
        const ctx=preview.getContext('2d');
        ctx.drawImage(bitmap,0,0);
        const hasArtwork=(x,y,w,h)=>ctx.getImageData(x,y,w,h).data.some((channel,index)=>index%4===0&&channel>100);
        const info={campus:hasArtwork(210,120,320,90),stampLogo:hasArtwork(1380,50,158,158),
            width:bitmap.width,height:bitmap.height,type:blob.type,name:window.sharedPassport.name,
            count:$('passport-count').textContent,download:link.download};
        bitmap.close();
        delete navigator.share;
        Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>false});
        await $('share-passport').onclick();
        await $('share-passport').onclick();
        info.fallback=$('passport-native-share').hidden&&!link.hidden;
        await $('share-passport').onclick();
        return info;
    })()`);
    assert.deepEqual(exportInfo,{campus:true,stampLogo:true,width:1600,height:892,type:'image/png',name:'UOW-Tree-Walk-Passport.png',
        count:await evaluate('"2 / "+treeData.length'),download:'UOW-Tree-Walk-Passport.png',fallback:true});
    console.log('PNG export, prepared file sharing and download fallback passed.');
    for (const [width, height, zoom] of [[320,568,100],[375,812,100],[390,844,100],[430,932,100],[667,375,100],[768,1024,100],
        [1440,900,100],[320,568,200],[640,360,200],[1440,900,200]]) {
        await resize(width, height, zoom);
        const result = await evaluate(`(()=>{
            const dialog=$('tree-passport'), body=$('passport-body'), box=dialog.getBoundingClientRect();
            const controls=[...dialog.querySelectorAll('button')].filter(button=>button.offsetWidth);
            const close=$('close-passport').getBoundingClientRect();
            const logo=dialog.querySelector('.passport-imprint').getBoundingClientRect();
            const heading=$('passport-title').getBoundingClientRect();
            const ring=$('passport-progress').getBoundingClientRect();
            const metrics=dialog.querySelector('.passport-bar .passport-metrics');
            const stats=[...metrics.children].map(stat=>stat.getBoundingClientRect());
            const bar=dialog.querySelector('.passport-bar');
            const columns=[...bar.children].map(col=>col.getBoundingClientRect());
            const brand=dialog.querySelector('.passport-brand');
            const visit=dialog.querySelector('.passport-visit');
            const arc=dialog.querySelector('.passport-ring-fill');
            const actions=dialog.querySelector('.passport-actions');
            const share=$('share-passport').getBoundingClientRect();
            const available=columns.slice(0,3).reduce((sum,col)=>sum+col.width,0);
            const labelFits=label=>{
                const range=document.createRange();
                range.selectNode(label.firstChild);
                const text=range.getBoundingClientRect(), cell=label.parentElement.getBoundingClientRect();
                return range.getClientRects().length===1&&text.left>=cell.left-1&&text.right<=cell.right+1;
            };
            const hits=controls.filter(b=>b.offsetHeight<44||b.offsetWidth<44||b.scrollWidth>b.clientWidth+1);
            const last=controls.at(-1);
            last.scrollIntoView({block:'end',behavior:'instant'});
            const r=last.getBoundingClientRect();
            return {inside:box.left>=0&&box.top>=0&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1,
                statColumns:stats.length===3&&stats.every((stat,i)=>!i||stat.top>=stats[i-1].bottom)&&
                    [...metrics.querySelectorAll('dt')].every(labelFits)&&metrics.scrollWidth<=metrics.clientWidth+1,
                separateLogo:logo.width>0&&logo.bottom<heading.top&&heading.right<=ring.left&&
                    ring.bottom<=$('passport-count').getBoundingClientRect().top&&visit.scrollWidth<=visit.clientWidth+1,
                compactHeader:columns.length===4&&[40,25,30].every((weight,i)=>Math.abs(columns[i].width-available*weight/95)<1)&&
                    Math.abs(actions.offsetWidth-Math.max(44,columns.reduce((sum,col)=>sum+col.width,0)*15/110))<1&&
                    share.left===close.left&&share.bottom<=close.top&&share.height>=44&&bar.offsetHeight<=100,
                arc:arc.getTotalLength()>89&&arc.getTotalLength()<90&&getComputedStyle(arc).strokeLinecap==='round'&&
                    getComputedStyle(arc).strokeWidth==='3px',
                overflow:body.scrollWidth>body.clientWidth+1,controls:hits.map(b=>b.textContent.trim()),
                reachable:last.contains(document.elementFromPoint(r.left+r.width/2,r.bottom-10)),
                close:$('close-passport').contains(document.elementFromPoint(close.left+22,close.top+22))};
        })()`);
        assert.deepEqual(result, {inside:true,statColumns:true,separateLogo:true,compactHeader:true,arc:true,overflow:false,controls:[],reachable:true,close:true}, width+'@'+zoom+' '+JSON.stringify(result));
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
    await evaluate('treeData.forEach(tree=>discoveries.add(tree.id));TreePassport.open()');
    assert.ok(await evaluate(`(async()=>{
        const progress=$('passport-progress');
        await $('share-passport').onclick();
        const image=await createImageBitmap(await fetch($('passport-download').href).then(response=>response.blob()));
        const rows=Math.ceil(treeData.length/4);
        const full=progress.getAttribute('aria-valuenow')==='100'&&image.width===1600&&image.height===588+rows*304+(rows-1)*24;
        image.close();
        $('tree-passport').close();
        return full;
    })()`),'full collection exports every earned stamp and 100 percent progress');
    assert.deepEqual(errors, []);
    console.log('Ten layouts, enlarged text, touch targets, scroll restoration and Escape passed.');
} finally {
    await call('Browser.resetPermissions');
    close();
}
