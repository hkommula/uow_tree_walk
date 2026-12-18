/* Progressive Map Tools: real state, original controls, disclosure and layout. */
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
    assert.equal(await c.evaluate('document.getElementById("tools-advanced").open'),false);
    assert.equal(await c.evaluate('document.querySelector(".map-attribution").open'),false);
    await c.evaluate('$("tools-walk-tab").click()');
    assert.equal(await c.evaluate('document.querySelector(".tools-ring").getAttribute("aria-valuenow")'),'0');
    assert.equal(await c.evaluate('document.querySelector(".tools-progress-count strong").textContent'),`0/${initial.route.length}`);
    assert.deepEqual(await c.evaluate('[...document.querySelectorAll(".tools-ring-text [title]")].map(e=>e.textContent)'),await c.evaluate('[$("stat-dist").textContent,$("stat-time").textContent]'));
    assert.deepEqual(await snapshot(),initial,'opening tools does not start, pause or reset the walk');
    for(const [theme,pathColor] of [['light','#567d71'],['aerial','#b5d3c6'],['dark','#719b91']]){
        await c.evaluate(`mapView.setBasemap('${theme}')`);
        await c.waitFor(`mapView.ready&&map.getLayer("uow-paths-line")&&map.getPaintProperty("uow-paths-line","line-color")==="${pathColor}"`,30000);
    }
    for(const [width,height,font]of [[320,640,100],[375,812,100],[390,844,100],[430,932,100],[640,360,100],[768,1024,100],[1440,960,100],[320,640,200],[390,844,200],[640,360,200],[1440,960,200]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<900});
        await c.evaluate(`document.documentElement.style.fontSize='${font}%';closeUtility();document.getElementById('tools-advanced').open=false;document.getElementById('map-tools-toggle').click()`);await settle();
        const mobile=await c.evaluate('isSheetLayout()');
        if(mobile)await c.evaluate('$("tools-walk-tab").click()');
        const layout=await c.evaluate(`(()=>{
            const panel=$('map-tools'),r=panel.getBoundingClientRect();
            const buttons=[...panel.querySelectorAll('.summary-actions button')].map(b=>b.getBoundingClientRect());
            const progress=panel.querySelector('.tools-progress').getBoundingClientRect();
            const text=panel.querySelector('.tools-ring-text').getBoundingClientRect();
            const [left,right]=getComputedStyle($('tools-walk-summary')).gridTemplateColumns.split(' ').map(parseFloat);
            return {
                fits:panel.scrollWidth<=panel.clientWidth+1&&r.left>=0&&r.right<=innerWidth+1&&r.bottom<=visualViewport.height+1,
                ring:Math.abs(progress.width-progress.height)<1&&text.left>progress.left&&text.right<progress.right&&text.bottom<progress.bottom,
                actions:buttons.length===2&&buttons.every((b,i)=>b.width>=44&&b.height>=44&&b.left>progress.right&&(!i||buttons[i-1].bottom<b.top)),
                equal:Math.abs(left-right)<1
            };
        })()`);
        assert.ok(Object.values(layout).every(Boolean),JSON.stringify({width,height,font,layout}));
        if(font===100&&[390,1440].includes(width))await capture(width===390?'mobile':'desktop');
        if(mobile)await c.evaluate('$("tools-map-tab").click()');
        assert.ok(await c.evaluate('$("mode-3d").offsetHeight>=44&&!$("layer-buildings")&&!$("mode-2d")'));
        if(mobile){
            await c.evaluate('$("tools-layers-tab").click()');
            assert.ok(await c.evaluate('$("clear-photo-cache").offsetHeight>=44'));
            assert.deepEqual(await snapshot(),initial);
            continue;
        }
        await c.evaluate('document.querySelector("#tools-advanced>summary").focus()');
        await c.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',unmodifiedText:'\r',windowsVirtualKeyCode:13});await c.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await settle();
        assert.equal(await c.evaluate('document.getElementById("tools-advanced").open'),true);
        assert.ok(await c.evaluate('document.getElementById("clear-photo-cache").getClientRects().length>0'));
        assert.ok(await c.evaluate(`(()=>{
            const paths=document.querySelector('.campus-path-setting');
            return getComputedStyle(paths).color===getComputedStyle(document.querySelector('#tools-advanced .custom-row:not(.campus-path-setting)')).color&&
                getComputedStyle(paths.querySelector('input')).accentColor==='rgb(185, 221, 205)'&&
                getComputedStyle(document.querySelector('.tools-layer-options .layer-setting:last-child')).borderBottomWidth==='0px'&&
                getComputedStyle(document.querySelector('.map-attribution')).borderTopWidth==='1px'&&
                [...document.querySelectorAll('#tools-advanced :is(.custom-row,.layer-setting)')].every(row=>row.querySelector('i'))&&
                new Set([...document.querySelectorAll('#tools-advanced i')].map(icon=>getComputedStyle(icon).color)).size===1;
        })()`),'campus paths match the settings text, retain the sage checkbox, and attribution has one divider');
        const compactFields=await c.evaluate(`(()=>{
            const measure=document.createElement('canvas').getContext('2d');
            return ['clear-photo-cache','custom-welcome'].map(id=>{
                const control=document.getElementById(id), wrapper=control.parentElement;
                const style=getComputedStyle(control), bounds=control.getBoundingClientRect();
                const surface=getComputedStyle(wrapper,'::before'), arrow=getComputedStyle(wrapper,'::after');
                measure.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
                const options=control.options ? [...control.options].map(option=>option.text) : [control.value || control.textContent];
                const textWidth=Math.max(...options.map(value=>measure.measureText(value).width));
                const available=bounds.width-parseFloat(style.paddingInlineStart)-parseFloat(style.paddingInlineEnd);
                return {id,target:bounds.width>=44&&bounds.height>=44,singleLine:style.whiteSpace==='nowrap'&&textWidth<=available+1,
                    compact:Math.abs(parseFloat(surface.height)-${26*font/100})<1,
                    centred:!control.options || Math.abs(parseFloat(arrow.insetBlockStart)-bounds.height/2)<1};
            });
        })()`);
        assert.ok(compactFields.every(field=>field.target&&field.singleLine&&field.compact&&field.centred),`${width}@${font}: ${JSON.stringify(compactFields)}`);
        assert.equal(await c.evaluate('document.getElementById("map-tools").scrollWidth>document.getElementById("map-tools").clientWidth'),false);
        assert.equal(await c.evaluate('document.querySelectorAll("#clear-photo-cache,#auto-centre-selection,#mode-3d,#layer-route").length'),4,'controls have unique IDs');
        assert.deepEqual(await snapshot(),initial,'disclosure and resizing retain walk state');
        console.log(`${width}x${height}@${font}%: progressive layout, touch, keyboard disclosure and unchanged walk passed.`);
    }
    await c.evaluate('document.documentElement.style.fontSize=""');
    await c.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await c.evaluate('document.getElementById("auto-centre-selection").click()');
    assert.equal(await c.evaluate('walkingPreferences.autoCentreSelection'),false);
    await c.evaluate('document.querySelector("#layer-route input[value=off]").click();document.getElementById("mode-3d").click()');await settle();
    assert.equal(await c.evaluate('mapView.settings.route'),false);assert.equal(await c.evaluate('!!$("layer-buildings")'),false);
    assert.equal(await c.evaluate('!$("buildings-setting")'),true);
    assert.equal(await c.evaluate('map.getLayoutProperty("uow-buildings-3d","visibility")'),'visible');
    await c.evaluate('$("mode-3d").click()');await settle();assert.ok(await c.evaluate('!map.getLayer("uow-buildings-3d")'));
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
    assert.ok(await c.evaluate('Math.abs(parseFloat(document.querySelector(".tools-ring").style.getPropertyValue("--visited"))-100/currentRoute.length)<.01'));
    await c.evaluate('focusedPrimary.click();$("map-tools-toggle").click();$("tools-walk-tab").click()');
    assert.equal(await c.evaluate('walk.status'),'paused');
    assert.equal(await c.evaluate('document.querySelector("#tools-walk-summary [data-summary-action]").textContent.trim()'),'Resume');
    const beforeDone=await snapshot();await c.evaluate('closeUtility(true)');assert.deepEqual(await snapshot(),beforeDone,'Closing preserves session');
    await c.call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});
    await c.call('Page.reload',{ignoreCache:true});await c.waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready');
    assert.equal(await c.evaluate('walkingPreferences.autoCentreSelection'),false,'turning auto-centre off again survives a reload');
    assert.equal(await c.evaluate('ARRIVAL_DISTANCE'),30);assert.equal(await c.evaluate('mapView.settings.route'),false);assert.equal(await c.evaluate('visitedStops.size'),1);
    c.on('Page.javascriptDialogOpening',event=>void c.call('Page.handleJavaScriptDialog',{accept:/Replace this unfinished walk/.test(event.message)}));
    await c.evaluate('document.getElementById("map-tools-toggle").click();document.querySelector("#tools-walk-summary .new-walk-action").click()');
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
