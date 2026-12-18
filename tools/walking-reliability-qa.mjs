import assert from 'node:assert/strict';
import {connectBrowser} from './cdp-client.mjs';

const c=await connectBrowser();
const {call,evaluate,waitFor}=c;
const url='http://127.0.0.1:8765/?testVisits=1';
const click=id=>evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
const ready=()=>waitFor('typeof walkingReady!=="undefined"&&walkingReady&&!!document.querySelector("#route-estimate .symbol-metric")',30000);
const network=offline=>call('Network.emulateNetworkConditions',{offline,latency:0,downloadThroughput:-1,uploadThroughput:-1});
const styledButtons=selector=>evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(button=>{
    const style=getComputedStyle(button);
    const label=button.querySelector('span');
    return {
        label:label?.textContent,
        visibleLabel:!!label?.getClientRects().length,
        icon:!!button.querySelector('.bi')?.getClientRects().length,
        filled:style.backgroundColor!=='rgba(0, 0, 0, 0)',
        primary:style.backgroundColor==='rgb(6, 99, 217)',
        touchTarget:button.offsetWidth>=44&&button.offsetHeight>=44,
        fits:button.scrollWidth<=button.clientWidth
    };
})`);
let install;
try{
    await call('Page.navigate',{url:'about:blank'});
    c.errors.length=0;
    await call('Storage.clearDataForOrigin',{origin:new URL(url).origin,storageTypes:'all'});
    await call('Network.enable');
    await call('Network.setBypassServiceWorker',{bypass:false});
    await network(false);
    install=await call('Page.addScriptToEvaluateOnNewDocument',{source:`
        window.__watch={count:0,active:new Map()};
        navigator.geolocation.watchPosition=(fix,fail)=>{
            const id=++__watch.count;__watch.active.set(id,{fix,fail});return id;
        };
        navigator.geolocation.clearWatch=id=>__watch.active.delete(id);
        window.__fix=(lat,lng,accuracy,age=0)=>[...__watch.active.values()].at(-1).fix({
            coords:{latitude:lat,longitude:lng,accuracy},timestamp:Date.now()-age
        });
    `});
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await call('Page.navigate',{url});await ready();
    assert.equal(await evaluate('maplibregl.getVersion()'),'5.24.0');
    assert.equal(await evaluate('__watch.count'),1);
    await evaluate('[...__watch.active.values()][0].fail({code:1})');
    assert.equal(await evaluate('locationTracker.isTracking()'),false);
    await click('start-walk');assert.ok(await evaluate('!document.getElementById("walk-location").open'));
    await click('gps-toggle');
    assert.equal(await evaluate('walk.status'),'active');
    assert.equal(await evaluate('__watch.active.size'),1);
    const initial=await evaluate('({target:walk.target,order:currentRoute.map(tree=>tree.id)})');
    await evaluate('const here=treeData[15];__fix(here.lat,here.lng,NaN);');
    assert.equal(await evaluate('userLoc'),null);
    await evaluate('__fix(here.lat,here.lng,85,1000)');
    assert.equal(await evaluate('document.body.dataset.gpsQuality'),'weak');
    assert.equal(await evaluate('walk.gpsPlanPending'),true);
    await evaluate('__fix(here.lat,here.lng,6)');
    assert.equal(await evaluate('walk.gpsPlanPending'),false);
    assert.equal(await evaluate('document.body.dataset.gpsQuality'),'good');
    assert.deepEqual(await evaluate('({target:walk.target,order:currentRoute.map(tree=>tree.id)})'),initial);

    await evaluate('Object.defineProperty(document,"hidden",{configurable:true,value:true});document.dispatchEvent(new Event("visibilitychange"));');
    assert.deepEqual(await evaluate('({status:walk.status,view:walkView,target:walk.target,watches:__watch.active.size,tick:walk.tick})'),
        {status:'active',view:'walking',target:initial.target,watches:0,tick:null});
    await evaluate('Object.defineProperty(document,"hidden",{configurable:true,value:false});document.dispatchEvent(new Event("visibilitychange"));');
    assert.equal(await evaluate('__watch.active.size'),1);
    await evaluate('[...__watch.active.values()].at(-1).fail({code:1})');
    assert.equal(await evaluate('__watch.active.size'),0);
    assert.equal(await evaluate('walk.status'),'active');
    assert.match(await evaluate('document.getElementById("app-status").textContent'),/denied/i);

    await click('pause-walk');
    assert.equal(await evaluate('walk.status'),'paused');
    assert.match(await evaluate('document.getElementById("start-walk").textContent'),/resume/i);
    assert.ok(await evaluate('document.activeElement.id==="start-walk"&&document.getElementById("walk-menu").hidden&&!document.getElementById("finish-walk").hidden'),'the card pauses directly and leaves Resume and Finish available');
    await click('start-walk');assert.equal(await evaluate('walk.status'),'active');
    await click('walk-trees');
    assert.ok(await evaluate('walkView==="browse"&&walk.status==="active"&&document.getElementById("walk-menu").hidden'));
    await click('close-browser');
    assert.ok(await evaluate('walkView==="walking"&&document.activeElement.id==="walk-trees"&&walk.status==="active"'));
    assert.deepEqual(await evaluate('({target:walk.target,order:currentRoute.map(tree=>tree.id)})'),initial,'browsing from the card preserves the walk');
    await evaluate('toggleVisited(walk.target);');
    const visited=await evaluate('[...visitedStops][0]');
    assert.ok(await evaluate(`discoveries.has(${visited})`));
    await evaluate('skipStop();undoWalkAction();');
    assert.equal(await evaluate('walk.skipped.size'),0);
    await evaluate('showBrowser();document.querySelector(".tree-card").click()');
    assert.equal(await evaluate('walkView'),'detail');
    const selected=await evaluate('activeTree.key');
    await evaluate('document.querySelector(".plant-resource").scrollIntoView();saveWalk()');
    await waitFor('!!navigator.serviceWorker.controller',60000);
    await call('Page.reload');await ready();
    await waitFor('walkView==="detail"');
    assert.deepEqual(await evaluate('({tree:activeTree.key, resources:!!document.querySelector(".plant-resource"),status:walk.status,watches:__watch.count})'),
        {tree:selected,resources:true,status:'paused',watches:1});

    await evaluate('showBrowser();document.querySelector("[data-filter=nearby]").click();');
    assert.ok(await evaluate('!document.getElementById("nearby-radius-row").hidden'));
    const coarse=await evaluate('document.querySelectorAll(".tree-row").length');
    await evaluate('const radius=document.getElementById("nearby-radius");radius.value=100;radius.dispatchEvent(new Event("change"))');
    assert.ok(await evaluate('document.querySelectorAll(".tree-row").length')<coarse);
    await evaluate('document.querySelector("[data-filter=all]").click();document.querySelector("[data-tree-locate]").click()');
    assert.equal(await evaluate('walkView'),'browse');
    assert.equal(await evaluate('sheetState'),'peek');
    await evaluate('document.getElementById("drag-handle-container").click()');
    assert.equal(await evaluate('sheetState'),'half');
    for(const [width,height,zoom] of [[320,640,1],[390,844,1],[640,360,1],[768,1024,1],[1440,960,1],[390,844,2],[640,360,2],[1440,900,2]]){
        await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});
        await evaluate(`document.documentElement.style.fontSize='${zoom*100}%';scheduleLayout();`);
        await waitFor('!layoutTimer');
        assert.ok(await evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+1'));
        assert.ok(await evaluate('!isSheetLayout()||uiPanel.offsetHeight<=visualViewport.height*.65+1'));
    }
    console.log('Location choice, weak and reliable fixes, background recovery, denial, visits, undo, restoration and eight layouts passed.');

    await waitFor('!!navigator.serviceWorker.controller',60000);
    await waitFor('!!map?.getSource("uow-paths")');
    await evaluate('showHome();saveWalk();');
    const photos=await evaluate('({large:imageVariant(treeData[0],"photo640"),preview:imageVariant(treeData[0],"photo320")})');
    await evaluate(`fetch(${JSON.stringify(photos.large)}).then(response=>response.arrayBuffer()).then(()=>true)`);
    assert.equal(await evaluate(`caches.match(${JSON.stringify(photos.large)}).then(Boolean)`),true);
    assert.equal(await evaluate(`caches.match(${JSON.stringify(photos.preview)}).then(Boolean)`),true);
    const target=await evaluate('walk.target');
    await network(true);
    await call('Page.reload');await ready();
    await waitFor('mapView.localStyle&&map?.getSource("uow-paths")&&map.getSource("uow-trees")');
    await waitFor('document.querySelector("#welcome-content h1")&&document.querySelector("#welcome-content a[href]")');
    assert.equal(await evaluate('walk.target'),target);
    assert.equal(await evaluate('treeData.length'),49);
    assert.ok(await evaluate(`discoveries.has(${visited})`));
    assert.ok(await evaluate('currentRoute.length>0&&campusNetwork.segments.length===923'));
    assert.equal(await evaluate('Object.keys(map.getStyle().sources).some(id=>!id.startsWith("uow-"))'),false);
    assert.equal(await evaluate('caches.keys().then(keys=>keys.some(key=>key.startsWith("uow-tree-walk-")))'),true);
    assert.equal(await evaluate('caches.match("src/icons/herbarium.svg").then(response=>!!response)'),true);
    await click('open-passport');
    assert.ok(await evaluate(`$('tree-passport').open && $('passport-count').textContent===discoveries.size+' / '+treeData.length &&
        !!document.querySelector('.passport-tree[data-id="${visited}"][data-collected=true]')`));
    await click('close-passport');
    console.log('Offline reload restored paths, trees, route and discoveries, and rendered cached Welcome Markdown.');

    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await waitFor('document.body.classList.contains("sheet-layout")');
    await click('start-walk');
    const route=await evaluate('currentRoute.map(tree=>tree.id)');
    const detour=await evaluate('treeData.find(tree=>!currentRoute.includes(tree)&&campusNetwork.distance(walkOrigin(),tree)>25).id');
    await evaluate(`activateTree(${detour})`);
    await click('tree-favourite');
    assert.equal(await evaluate(`walk.passport.favourites.has(${detour})`),true);
    await click('detail-walk');
    assert.deepEqual(await evaluate('({target:walk.target,returnTarget:walk.returnTarget,route:currentRoute.map(tree=>tree.id)})'),
        {target:detour,returnTarget:target,route});
    assert.ok(await evaluate('isTreeNavigation()&&$("walk-strip").hidden&&$("detail-back").title.includes("detour")'));
    await click('detail-back');
    assert.ok(await evaluate(`walk.target===${target}&&!walk.detour&&!isTreeNavigation()&&!$("walk-strip").hidden&&!visitedStops.has(${detour})`));
    await evaluate(`activateTree(${detour})`);await click('detail-walk');
    await click(`bv-${detour}`);
    assert.equal(await evaluate('walk.target'),target);
    assert.equal(await evaluate('walk.detour'),null);
    await evaluate('toggleVisited(walk.target)');
    const recorded=await evaluate('[...visitedStops]');
    const beforeFinish=await evaluate('JSON.stringify({status:walk.status,target:walk.target,visited:[...visitedStops],discoveries:[...discoveries]})');
    await waitFor(`(()=>{
        const button=document.getElementById('finish-walk'),bounds=button.getBoundingClientRect();
        return sheetState==='peek'&&button.parentElement.id==='walk-header-actions'&&bounds.height>=44&&
            document.elementFromPoint(bounds.left+bounds.width/2,bounds.top+bounds.height/2)?.closest('#finish-walk')===button;
    })()`);
    assert.equal(await evaluate('$("finish-walk").getAttribute("aria-label")'),'Finish walk');
    assert.ok((await styledButtons('#finish-walk')).every(button=>button.icon&&button.filled&&!button.primary&&button.touchTarget));
    await click('finish-walk');
    assert.equal(await evaluate('document.getElementById("finish-walk-confirm").open'),true);
    assert.deepEqual((await styledButtons('#finish-walk-confirm button')).map(button=>[button.label,button.primary]),
        [['Keep walking',false],['Finish walk',true]]);
    await evaluate('document.querySelector("#finish-walk-confirm [value=cancel]").click()');
    assert.equal(await evaluate('JSON.stringify({status:walk.status,target:walk.target,visited:[...visitedStops],discoveries:[...discoveries]})'),beforeFinish);
    await click('finish-walk');await evaluate('document.querySelector("#finish-walk-confirm [value=finish]").click()');
    await waitFor('walkView==="summary"');
    assert.equal(await evaluate('walk.finishReason'),'finished');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".completion-actions button")].map(e=>e.textContent.trim())'),['Continue exploring','New walk','Undo last visit']);
    for(const [width,height,zoom] of [[320,640,1],[320,640,2],[640,360,2],[768,1024,1],[1440,900,1]]){
        await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});
        await evaluate(`document.documentElement.style.fontSize='${zoom*100}%';scheduleLayout();`);
        await waitFor('!layoutTimer');
        const actions=await styledButtons('.completion-actions button');
        assert.deepEqual(actions.map(button=>button.primary),[true,false,false]);
        assert.ok(actions.every(button=>button.visibleLabel&&button.icon&&button.filled&&button.touchTarget&&button.fits),
            JSON.stringify({width,height,zoom,actions}));
    }
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.ok(await evaluate('[...document.querySelectorAll(".completion-stats strong")].every(e=>!/^0(?: |$)/.test(e.textContent))'));
    assert.deepEqual(await evaluate('[...visitedStops]'),recorded);
    assert.ok(await evaluate(`discoveries.has(${detour})`));

    await evaluate('newWalk();walk.returnToStart=true;selectWalkMode("single",false,[treeData.find(tree=>!discoveries.has(tree.id)&&campusNetwork.distance(walkOrigin(),tree)>25)])');
    await click('start-walk');
    const single=await evaluate('walk.target');
    assert.ok(await evaluate('isTreeNavigation()&&$("walk-strip").hidden&&$("finish-walk").hidden'));
    await click(`bv-${single}`);
    assert.deepEqual(await evaluate('({status:walk.status,view:walkView,returning:walk.returning})'),{status:'complete',view:'browse',returning:false});
    assert.ok(await evaluate(`discoveries.has(${single})&&document.querySelector('#app-status[data-category=success] button')`));
    assert.ok((await styledButtons('#app-status button')).every(button=>button.visibleLabel&&button.icon&&button.filled&&button.touchTarget));
    await evaluate('document.querySelector("#app-status button").click()');
    assert.ok(await evaluate(`walk.status==='paused'&&walk.target===${single}&&!discoveries.has(${single})`));

    await evaluate('walk.returnToStart=false;selectWalkMode("full",false,treeData.filter(tree=>campusNetwork.distance(walkOrigin(),tree)>25).slice(0,2));startWalking()');
    const skipped=await evaluate('walk.target');
    await click('skip-stop');
    await evaluate('toggleVisited(walk.target)');
    assert.ok(await evaluate('walk.status==="active"&&walkView==="walking"&&walk.target===null&&document.getElementById("walk-summary").hidden&&!document.getElementById("finish-walk").hidden'));
    await evaluate('pauseWalking()');
    assert.equal(await evaluate('$("start-walk").textContent.trim()'),'Resume walk');
    await evaluate('startWalking()');
    await evaluate(`undoWalkAction(${skipped});toggleVisited(${skipped})`);
    assert.ok(await evaluate('walk.status==="complete"&&walkView==="summary"&&document.querySelector(".completion-stats strong").textContent==="2 / 2"'));

    await evaluate('newWalk();walk.returnToStart=true;selectWalkMode("full",false,treeData.filter(tree=>campusNetwork.distance(walkOrigin(),tree)>25).slice(0,2));startWalking();toggleVisited(walk.target)');
    const last=await evaluate('walk.target');
    await click('nav-tree');await click(`bv-${last}`);
    assert.equal(await evaluate('walk.returning'),true);
    assert.match(await evaluate('document.getElementById("nav-name").textContent'),/return to start/i);
    await click('nav-primary');
    assert.equal(await evaluate('walk.status'),'complete');
    await evaluate('document.querySelector("#walk-summary [data-summary-undo]").click()');
    assert.deepEqual(await evaluate('({status:walk.status,target:walk.target,returning:walk.returning})'),
        {status:'paused',target:last,returning:false});

    await evaluate(`{
        exitSelectedWalk();walk.returnToStart=true;
        const destination=treeData.find(tree=>tree.name==='Blue Box');
        const origins=treeData.filter(tree=>tree.id!==walk.startId&&
            campusNetwork.distance(tree,destination)>45&&
            !WalkNavigation.outsideCampus({...tree,accuracy:8},campusPathBounds));
        window.treeRouteTest={destination,first:origins[0],second:origins.find(tree=>campusNetwork.distance(origins[0],tree)>60)};
        locationTracker.start({requestOrientation:false});
        __fix(treeRouteTest.first.lat,treeRouteTest.first.lng,8);
        activateTree(destination.id);findTreeOnMap(destination.id,false);
    }`);
    await waitFor('getDistance(map.getCenter().lat,map.getCenter().lng,treeRouteTest.destination.lat,treeRouteTest.destination.lng)<2');
    await click('detail-walk');
    await waitFor('getDistance(map.getCenter().lat,map.getCenter().lng,treeRouteTest.first.lat,treeRouteTest.first.lng)<2');
    const firstPath=await evaluate('JSON.stringify(currentPath)');
    assert.ok(await evaluate(`walk.mode==='single'&&walk.target===treeRouteTest.destination.id&&__watch.active.size===1&&
        JSON.stringify(currentPath)===JSON.stringify(walkingLeg(treeRouteTest.first,treeRouteTest.destination).path)`));
    assert.equal(await evaluate('routeEndpoints()[0].properties.label'),'End');
    assert.ok(await evaluate('walk.returnToStart&&mapView.data.get("uow-route-network").data.features.every(feature=>feature.properties.phase==="current")'));

    await evaluate('exitSelectedWalk();locationTracker.start({requestOrientation:false});activateTree(treeRouteTest.destination.id)');
    await click('detail-walk');
    assert.ok(await evaluate('walk.status==="active"&&currentPath===null&&waitingForTreeGPS()&&document.getElementById("nav-guidance").textContent.includes("Waiting for GPS")'));
    await evaluate('__fix(treeRouteTest.second.lat,treeRouteTest.second.lng,80,1000)');
    assert.ok(await evaluate('currentPath===null&&document.getElementById("nav-guidance").textContent.includes("Weak GPS")'));
    await evaluate('__fix(treeRouteTest.second.lat,treeRouteTest.second.lng,8)');
    await waitFor('getDistance(map.getCenter().lat,map.getCenter().lng,treeRouteTest.second.lat,treeRouteTest.second.lng)<2');
    assert.notEqual(await evaluate('JSON.stringify(currentPath)'),firstPath);
    assert.ok(await evaluate(`walk.target===treeRouteTest.destination.id&&visitedStops.size===0&&__watch.active.size===1&&
        JSON.stringify(currentPath)===JSON.stringify(walkingLeg(treeRouteTest.second,treeRouteTest.destination).path)`));
    await evaluate('locationTracker.stop()');
    assert.ok(await evaluate('!originUsesGPS()&&JSON.stringify(currentPath)===JSON.stringify(walkingLeg(treeById.get(walk.startId),treeRouteTest.destination).path)'));
    console.log('Walk to this tree uses the current or first reliable GPS fix, then restores the fallback when GPS is switched off.');
    console.log('Offline detour, preserved tour order, incomplete finish, optional return and undo after completion passed.');

    await evaluate(`(async()=>{
        window.beforeReset=true;
        selectWalkMode('full',false,treeData.filter(tree=>campusNetwork.distance(walkOrigin(),tree)>25).slice(0,2));
        startWalking();toggleVisited(walk.target);completeWalking('finished');
        localStorage.setItem('other-app-preference','keep');
        const cache=await caches.open('other-app-cache');
        await cache.put('other-app-data',new Response('keep'));
        customSettings.campusPaths=false;saveCustomSettings();
        walkingPreferences.autoCentreSelection=false;saveWalkingPreferences();
        mapView.setRouteVisible(false);saveLocationPreference(false);
        openAboutModal();closeAboutModal();saveWalk();
    })()`);
    assert.ok(await evaluate('walk.finishReason==="finished"&&visitedStops.size===1&&discoveries.size>0&&walkView==="summary"'));
    const savedWalk=await evaluate('localStorage.getItem(WALK_KEY)');
    let acceptReset=false;
    c.on('Page.javascriptDialogOpening',()=>void call('Page.handleJavaScriptDialog',{accept:acceptReset}));
    await click('map-tools-toggle');
    await evaluate('if(isSheetLayout()){$("tools-layers-tab").click();$("layer-more").open=true}else $("tools-advanced").open=true');
    await click('clear-photo-cache');
    assert.equal(await evaluate('localStorage.getItem(WALK_KEY)'),savedWalk,'cancelling keeps the current walk');
    acceptReset=true;
    await click('clear-photo-cache');
    await waitFor('window.beforeReset===undefined&&typeof walkingReady!=="undefined"&&walkingReady',30000);
    assert.ok(await evaluate(`walk.status==='preview'&&walk.mode==='quick'&&walk.elapsed===0&&walk.finishReason===null&&
        walk.passport.favourites.size===0&&walk.passport.dates.size===0&&walk.passport.previousWalks===0&&
        visitedStops.size===0&&discoveries.size===0&&walk.journal.length===0&&activeTreeId===null&&walkView==='home'&&
        customSettings.campusPaths&&walkingPreferences.autoCentreSelection&&mapView.settings.route&&locationEnabled&&
        Object.keys(localStorage).filter(key=>key.startsWith('uowTreeWalk')).every(key=>[WALK_KEY,'uowTreeWalkMapSettingsV1'].includes(key))&&
        localStorage.getItem('other-app-preference')==='keep'`),'reset starts a clean walk and restores default settings');
    assert.equal(await evaluate(`caches.match(${JSON.stringify(photos.large)}).then(Boolean)`),false);
    assert.equal(await evaluate(`caches.match(${JSON.stringify(photos.preview)}).then(Boolean)`),false);
    assert.ok(await evaluate('caches.match("other-app-data",{cacheName:"other-app-cache"}).then(Boolean)'));
    assert.ok(await evaluate('caches.match("src/icons/herbarium.svg").then(Boolean)'));
    assert.deepEqual(c.errors,[]);
    console.log('Clear cache cancels safely or resets visits, summaries, settings and all cached photos while offline.');
}finally{
    if(install)await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:install.identifier});
    await network(false);
    await call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});
    c.close();
}
