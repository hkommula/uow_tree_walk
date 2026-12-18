import assert from 'node:assert/strict';
import {connectBrowser} from './cdp-client.mjs';

const {call,evaluate,waitFor,errors,close}=await connectBrowser();
const origin='http://127.0.0.1:8765/';
const settle=()=>new Promise(resolve=>setTimeout(resolve,850));
const camera=()=>evaluate('[...map.getCenter().toArray(),map.getZoom(),map.getBearing(),...Object.values(map.getPadding()),map.getCanvas().height]');
const size=(width,height)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});
async function load(query=''){
    await call('Page.navigate',{url:origin+query});
    await waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready&&!framing.settling&&!map.isMoving()');
}
try{
    await call('Page.addScriptToEvaluateOnNewDocument',{source:`
        localStorage.clear();
        navigator.geolocation.watchPosition=(ok,fail)=>{
            window.sendFix=(metres,accuracy,age=0)=>{
                const t=activeTree;
                ok({coords:{latitude:t.lat+metres/111194.926645,longitude:t.lng,accuracy},timestamp:Date.now()-age});
            };
            window.deny=()=>fail({code:1});
            return 1;
        };
    `});
    await size(390,844);
    await load();
    await evaluate('activateTree(treeData[0].id,{locate:true});window.visit=()=>document.querySelector(".popup-btns .pb");true');
    await settle();
    assert.ok(await evaluate('!testingVisits&&visit().disabled'));
    await evaluate('toggleVisited(activeTree.id)');
    assert.equal(await evaluate('discoveries.size'),0);
    assert.ok(await evaluate('$("detail-walk").disabled&&$("walk-availability").textContent.includes("Enable location")'));
    await evaluate(`{
        const [west,south,east,north]=CampusScene.bounds(mapView.boundary.geometry.coordinates);
        window.outsideFix={lat:north-.00005,lng:west+.00005,accuracy:5,timestamp:Date.now()-14000};
        locationTracker.options.onLocationFound(outsideFix);
        walkToTree(activeTreeId);
    }`);
    assert.ok(await evaluate('!CampusScene.contains([outsideFix.lng,outsideFix.lat],mapView.boundary.geometry)&&$("detail-walk").disabled&&$("walk-availability").textContent.includes("campus")&&walk.status==="preview"'));
    await evaluate('sendFix(5,75,12000)');
    assert.ok(await evaluate('$("detail-walk").disabled&&$("walk-availability").textContent.includes("accurate")'));
    await evaluate('sendFix(5,40,10000)');
    assert.ok(await evaluate('!$("detail-walk").disabled&&$("walk-availability").textContent===""'));
    assert.ok(await evaluate('visit().disabled&&visit().textContent.includes("Weak GPS")'));
    await evaluate('sendFix(85,5,8000)');
    assert.ok(await evaluate('visit().disabled&&visit().textContent.includes("55 m to go")&&$("visit-distance").textContent.includes("85 m")'));
    await evaluate('sendFix(25,5,6000)');
    assert.ok(await evaluate('!visit().disabled&&!discoveries.size'));
    await evaluate('userLoc.timestamp=Date.now()-16000;walkToTree(activeTreeId);visit().click()');
    assert.equal(await evaluate('discoveries.size'),0,'recheck fix at click time');
    assert.ok(await evaluate('walk.status==="preview"&&$("detail-walk").disabled'));
    await evaluate('sendFix(20,4,3000);visit().click();deny()');
    assert.ok(await evaluate('$("detail-walk").disabled'));
    assert.ok(await evaluate('discoveries.size===1&&!visit().disabled'));
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    assert.ok(await evaluate(`(()=>{
        $('map-tools-toggle').click();
        $('tools-walk-tab').click();
        return document.querySelector('.tools-progress-count strong').getAnimations().length===1;
    })()`),'a recorded visit celebrates when Walk is next visible');
    await settle();
    assert.ok(await evaluate(`renderWalkSummaries();
        document.querySelector('.tools-progress-count strong').getAnimations().length===0`),'statistics refresh leaves the count still');
    await evaluate('closeUtility()');
    await evaluate('visit().click()');
    assert.ok(await evaluate('!discoveries.size&&visit().disabled'));
    console.log('GPS absence, poor quality, 85 m, 25 m, expiry, denial and undo passed.');
    for(const [w,h] of [[320,568],[375,812],[390,844],[430,932],[640,360]]){
        await size(w,h);
        await evaluate('showHome()');
        await settle();
        assert.ok(await evaluate(`(()=>{
            const rect=id=>$(id).getBoundingClientRect();
            return Math.abs(rect("start-walk").top-rect("browser-trees-tab").top)<5&&
                rect("walk-mode").width>0&&rect("open-passport").height>=44&&
                uiPanel.scrollWidth<=uiPanel.clientWidth+1;
        })()`),'home '+w);
        await evaluate('activateTree(treeData.slice().sort((a,b)=>b.name.length-a.name.length)[0].id,{locate:true})');
        await settle();
        assert.ok(await evaluate('!$("plant-tab-overview")&&$("detail-walk").offsetHeight>=44&&visit().offsetHeight>=44&&$("tree-favourite").closest(".detail-nav")!==null&&uiPanel.scrollWidth<=uiPanel.clientWidth+1'),'reader '+w);
        await waitFor('!framing.settling&&!map.isMoving()');
        const before=await camera();
        await evaluate('setSheetState("expanded")');
        await settle();
        assert.deepEqual(await camera(),before,'expanded camera '+w);
        assert.ok(await evaluate('$("plant-resources").offsetHeight>0&&$("plant-overview").offsetHeight>0&&$("detail-share").offsetHeight>=44'));
        await evaluate('$("tree-gallery-image").focus();$("tree-gallery-image").dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight"}))');
        assert.ok(await evaluate('document.activeElement.id==="tree-gallery-image"&&document.querySelector(".gallery-pager input").value==="2"'));
        await evaluate('$("tree-gallery-image").click()');
        await waitFor('!lightboxImage.hidden&&lightboxImage.complete');
        await evaluate('closeLightbox()');
    }
    await size(1440,900);
    await settle();
    assert.ok(await evaluate('$("tree-favourite").closest(".detail-nav")!==null&&document.querySelector(".gallery-pager").offsetHeight&&$("detail-share").closest(".detail-nav")!==null'));
    await load('?testVisits=1');
    assert.ok(await evaluate('activateTree(treeData[1].id);!userLoc&&testingVisits&&!$("detail-walk").disabled&&!$("bv-"+activeTree.id).disabled'));
    await evaluate('$("bv-"+activeTree.id).click()');
    assert.equal(await evaluate('discoveries.size'),1);
    await load();
    assert.equal(await evaluate('testingVisits'),false);
    assert.deepEqual(errors,[]);
    console.log('Home, half and expanded reader, inline resources, gallery, fullscreen, desktop restoration and local opt-in passed.');
}finally{close();}
