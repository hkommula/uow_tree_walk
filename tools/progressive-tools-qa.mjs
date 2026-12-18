/* Progressive Map Tools: real state, original controls, tabs and layout. */
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connectBrowser} from './cdp-client.mjs';
const c=await connectBrowser(),settle=()=>c.evaluate('new Promise(r=>setTimeout(r,750))');
const snapshot=()=>c.evaluate('({route:currentRoute.map(t=>t.key),mode:walk.mode,target:walk.target,visited:[...visitedStops],skipped:[...walk.skipped],elapsed:walk.elapsed,tick:walk.tick,status:walk.status})');
const capture=async name=>writeFile(`.qa/progressive-tools-${name}.png`,Buffer.from((await c.call('Page.captureScreenshot',{format:'png'})).data,'base64'));
try{
    await c.call('Network.enable');
    await c.call('Network.setCacheDisabled',{cacheDisabled:true});
    await c.call('Browser.setPermission',{permission:{name:'geolocation'},setting:'denied',origin:'http://127.0.0.1:8765'});
    const init=await c.call('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.clear();
        localStorage.setItem('uowTreeWalkWalkingPreferences',JSON.stringify({version:2,speed:55,arrivalThreshold:60}));`});
    await c.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await c.call('Page.navigate',{url:'http://127.0.0.1:8765/?testVisits=1&progressive-tools'});
    await c.waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready',30000);
    await c.call('Page.removeScriptToEvaluateOnNewDocument',{identifier:init.identifier});
    await c.call('Network.setCacheDisabled',{cacheDisabled:false});
    const initial=await snapshot();
    await c.evaluate('document.getElementById("map-tools-toggle").click()');await settle();
    assert.ok(await c.evaluate('$("tools-tabs").childElementCount===2&&!$("tools-map").hidden&&!$("layer-route")&&!$("location-layer")'));
    assert.equal(await c.evaluate('document.querySelector(".map-attribution").open'),false);
    await c.evaluate('$("tools-walk-tab").click()');
    assert.equal(await c.evaluate('document.querySelector(".tools-ring").getAttribute("aria-valuenow")'),'0');
    assert.equal(await c.evaluate('document.querySelector(".tools-progress-count strong").textContent'),`0/${initial.route.length}`);
    assert.deepEqual(await c.evaluate('[...document.querySelectorAll(".tools-estimates>span:not(.sr-only)")].map(e=>e.textContent)'),await c.evaluate('[$("stat-dist").textContent,$("stat-time").textContent]'));
    assert.deepEqual(await snapshot(),initial,'opening tools does not start, pause or reset the walk');
    for(const [theme,pathColor] of [['light','#567d71'],['aerial','#b5d3c6'],['dark','#719b91']]){
        await c.evaluate(`mapView.setBasemap('${theme}')`);
        await c.waitFor(`mapView.ready&&map.getLayer("uow-paths-line")&&map.getPaintProperty("uow-paths-line","line-color")==="${pathColor}"`,30000);
    }
    for(const [width,height,font]of [[320,640,100],[375,812,100],[390,844,100],[430,932,100],[640,360,100],[768,1024,100],[1440,960,100],[320,640,200],[390,844,200],[640,360,200],[1440,960,200]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<900});
        await c.evaluate(`document.documentElement.style.fontSize='${font}%';closeUtility();document.getElementById('map-tools-toggle').click()`);await settle();
        await c.evaluate('$("tools-map-tab").focus()');
        await c.call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',windowsVirtualKeyCode:39});
        await c.call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',windowsVirtualKeyCode:39});
        assert.ok(await c.evaluate('document.activeElement===$("tools-walk-tab")&&!$("tools-walk-summary").hidden'));
        const layout=await c.evaluate(`(()=>{
            const panel=$('map-tools'),r=panel.getBoundingClientRect();
            const buttons=[...panel.querySelectorAll('.summary-actions button')].map(b=>b.getBoundingClientRect());
            const progress=panel.querySelector('.tools-ring').getBoundingClientRect();
            const text=panel.querySelector('.tools-ring-text').getBoundingClientRect();
            const [left,right]=getComputedStyle($('tools-walk-summary')).gridTemplateColumns.split(' ').map(parseFloat);
            return {
                fits:panel.scrollWidth<=panel.clientWidth+1&&r.left>=0&&r.right<=innerWidth+1&&r.bottom<=visualViewport.height+1,
                ring:Math.abs(progress.width*.92-progress.height)<1&&text.left>progress.left&&text.right<progress.right&&text.bottom<progress.bottom,
                actions:buttons.length===2&&buttons.every((b,i)=>b.width>=44&&b.height>=44&&b.left>progress.right&&(!i||buttons[i-1].bottom<b.top)),
                equal:Math.abs(left-right)<1
            };
        })()`);
        assert.ok(Object.values(layout).every(Boolean),JSON.stringify({width,height,font,layout}));
        if(font===100&&[390,1440].includes(width))await capture(width===390?'mobile':'desktop');
        assert.ok(await c.evaluate('["clear-photo-cache","custom-welcome"].every(id=>$(id).offsetHeight>=44&&$(id).scrollWidth<=$(id).clientWidth+1)'));
        await c.evaluate('$("tools-map-tab").click()');
        assert.ok(await c.evaluate(`(()=>{
            const boxes=[...document.querySelectorAll('#basemap label')].map(el=>el.getBoundingClientRect());
            const panel=$('map-tools'),controls=document.querySelector('.map-controls').getBoundingClientRect();
            return boxes.length===3&&boxes.every(b=>b.height>=44&&b.top===boxes[0].top&&Math.abs(b.width-boxes[0].width)<1)
                &&panel.scrollWidth<=panel.clientWidth+1&&(!isSheetLayout()||controls.bottom<=panel.getBoundingClientRect().top)
                &&$('mode-3d').offsetHeight>=44&&$('mode-2d').checked&&!$('layer-buildings');
        })()`),JSON.stringify({width,height,font}));
        assert.deepEqual(await snapshot(),initial,'tabs and resizing retain walk state');
        console.log(`${width}x${height}@${font}%: progressive layout, touch, keyboard tabs and unchanged walk passed.`);
    }
    await c.evaluate('document.documentElement.style.fontSize=""');
    await c.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await c.evaluate('document.getElementById("auto-centre-selection").click()');
    assert.equal(await c.evaluate('walkingPreferences.autoCentreSelection'),false);
    await c.evaluate('mapView.setRouteVisible(false);document.getElementById("mode-3d").click()');await settle();
    assert.equal(await c.evaluate('mapView.settings.route'),false);assert.equal(await c.evaluate('!!$("layer-buildings")'),false);
    assert.equal(await c.evaluate('!$("buildings-setting")'),true);
    assert.equal(await c.evaluate('map.getLayoutProperty("uow-buildings-3d","visibility")'),'visible');
    await c.evaluate('$("mode-2d").click();$("tools-walk-tab").click()');await settle();assert.ok(await c.evaluate('!map.getLayer("uow-buildings-3d")'));
    await c.evaluate('document.querySelector("#tools-walk-summary [data-summary-action]").click()');
    assert.ok(await c.evaluate('!document.getElementById("walk-location").open'));
    assert.equal(await c.evaluate('walk.status'),'active');
    await c.evaluate('document.getElementById("map-tools-toggle").click()');await settle();
    assert.equal(await c.evaluate('document.querySelector("#tools-walk-summary [data-summary-action]").textContent.trim()'),'Pause');
    await c.evaluate('$("tools-walk-tab").click()');
    assert.ok(await c.evaluate('document.querySelector("[data-tools-skip]")&&!!document.querySelector("[data-tools-finish]")'));
    await c.evaluate('window.focusedPrimary=document.querySelector("#tools-walk-summary [data-summary-action]");focusedPrimary.focus();toggleVisited(walk.target)');
    assert.equal(await c.evaluate('document.activeElement===focusedPrimary'),true,'live progress keeps action focus');
    assert.equal(await c.evaluate('Number(document.querySelector(".tools-ring").getAttribute("aria-valuenow"))'),1);
    assert.ok(await c.evaluate('Math.abs(parseFloat(document.querySelector(".tools-ring path:last-child").getAttribute("stroke-dasharray"))-100/currentRoute.length)<.01'));
    await c.evaluate('focusedPrimary.click();$("map-tools-toggle").click();$("tools-walk-tab").click()');
    assert.equal(await c.evaluate('walk.status'),'paused');
    assert.equal(await c.evaluate('document.querySelector("#tools-walk-summary [data-summary-action]").textContent.trim()'),'Resume');
    const beforeDone=await snapshot();await c.evaluate('closeUtility(true)');assert.deepEqual(await snapshot(),beforeDone,'Closing preserves session');
    await c.call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});
    await c.call('Page.reload',{ignoreCache:true});await c.waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready');
    assert.equal(await c.evaluate('walkingPreferences.autoCentreSelection'),false,'turning auto-centre off again survives a reload');
    assert.equal(await c.evaluate('ARRIVAL_DISTANCE'),30);assert.equal(await c.evaluate('mapView.settings.route'),false);assert.equal(await c.evaluate('visitedStops.size'),1);
    c.on('Page.javascriptDialogOpening',event=>void c.call('Page.handleJavaScriptDialog',{accept:/Replace this unfinished walk/.test(event.message)}));
    await c.evaluate('document.getElementById("map-tools-toggle").click();$("tools-walk-tab").click();document.querySelector("#tools-walk-summary .new-walk-action").click()');
    assert.equal(await c.evaluate('visitedStops.size'),0);assert.equal(await c.evaluate('discoveries.size'),1);assert.equal(await c.evaluate('walk.status'),'preview');
    await c.waitFor('document.activeElement.id==="start-walk"');
    assert.ok(await c.evaluate(`(()=>{
        const start=document.getElementById('start-walk'),planner=document.querySelector('.walk-planner');
        return walkView==='home'&&document.getElementById('route-options').open&&walk.mode==='quick'&&
            planner.nextElementSibling===start&&start.textContent==='Start walk'&&!start.disabled;
    })()`),'New walk opens Guided Walk with route choices and a focused Start walk');
    await c.evaluate('document.getElementById("walk-mode").value="casual";document.getElementById("walk-mode").dispatchEvent(new Event("change"))');
    assert.ok(await c.evaluate('walk.mode==="casual"&&walk.status==="preview"&&document.getElementById("route-options").open&&!document.getElementById("start-walk").disabled'),'changing the route keeps Start walk ready and waits for the user');
    await c.call('Browser.setPermission',{permission:{name:'geolocation'},setting:'granted',origin:'http://127.0.0.1:8765'});
    await c.call('Emulation.setGeolocationOverride',{latitude:-34.406,longitude:150.879,accuracy:8});
    await c.evaluate('closeUtility();document.getElementById("map-tools-toggle").click()');
    await c.waitFor('locationTracker.isTracking()&&locationTracker.getLocation()');
    const watch=await c.evaluate('locationTracker.watchId');
    await c.evaluate('document.getElementById("map-tools-toggle").click();document.getElementById("map-tools-toggle").click()');
    assert.equal(await c.evaluate('locationTracker.watchId'),watch,'reopening Map Tools reuses the active GPS watch');
    assert.equal(await c.evaluate('walk.status'),'preview');
    await c.evaluate('closeUtility();document.getElementById("start-walk").click()');
    assert.ok(await c.evaluate('walk.mode==="casual"&&walk.status==="active"&&walkView==="walking"'),'Start walk begins the chosen new route');
    assert.deepEqual(c.errors,[]);console.log('Original Start/Pause/Resume/New walk handlers, live progress focus, settings and saved progress passed.');
}finally{await c.call('Browser.resetPermissions');c.close();}
