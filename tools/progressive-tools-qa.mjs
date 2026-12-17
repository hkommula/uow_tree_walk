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
    assert.ok(await c.evaluate(`(()=>{
        const heading=document.querySelector('.tools-progress-heading'),a=heading.firstElementChild.getBoundingClientRect(),b=heading.lastElementChild.getBoundingClientRect();
        const estimate=getComputedStyle(document.querySelector('.tools-progress-estimate'));
        const stats=document.querySelector('.tools-progress-stats').getBoundingClientRect();
        return Math.abs(a.top+a.height/2-b.top-b.height/2)<1&&parseFloat(estimate.fontSize)>=12&&
            estimate.color==='rgb(184, 200, 221)'&&stats.top-heading.getBoundingClientRect().bottom>=10&&
            !!document.querySelector('#route-layer-label .lucide-route');
    })()`),'progress heading, readable estimates and route icon');
    assert.equal(await c.evaluate('document.getElementById("campus-map-style")'),null);
    assert.equal(await c.evaluate('document.getElementById("walk-pace")'),null);
    assert.equal(await c.evaluate('document.getElementById("arrival-threshold")'),null);
    assert.equal(await c.evaluate('ARRIVAL_DISTANCE'),30);
    assert.equal(await c.evaluate('walkingPreferences.speed'),55,'saved walking pace still informs estimates');
    assert.equal(await c.evaluate('getComputedStyle(document.querySelector(".tools-advanced-content")).backgroundColor'),'rgba(0, 0, 0, 0)');
    await c.waitFor('!locationTracker.isTracking()&&document.getElementById("app-status").textContent.includes("permission denied")');
    assert.equal(await c.evaluate('document.querySelector("#tools-walk-summary [data-summary-action]").textContent.trim()'),'Start walk');
    assert.equal(await c.evaluate('document.querySelector(".tools-progress-bar").getAttribute("aria-valuenow")'),'0');
    assert.equal(await c.evaluate('document.querySelector(".tools-progress-percent").textContent'),'0%');
    assert.ok(await c.evaluate(`(()=>{
        const track=document.querySelector('.tools-progress-bar');
        return track.getBoundingClientRect().height===3&&track.getBoundingClientRect().width>100&&!track.querySelector('svg');
    })()`));
    assert.ok(await c.evaluate(`(()=>{
        const panel=document.getElementById('map-tools'),tab=document.querySelector('#basemap input:checked+span');
        const primary=panel.querySelector('.primary'),secondary=[...panel.querySelectorAll('.summary-actions button:not(.primary)')];
        return getComputedStyle(panel).backdropFilter==='blur(3px)'&&
            [...panel.querySelectorAll('.tools-section-label')].every(heading=>getComputedStyle(heading).textTransform==='none')&&
            getComputedStyle(tab).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(tab,'::after').height==='2px'&&
            getComputedStyle(primary).backgroundColor==='rgb(237, 10, 0)'&&
            secondary.every(button=>getComputedStyle(button).backgroundColor==='rgba(0, 0, 0, 0)');
    })()`));
    await c.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
    assert.equal(await c.evaluate('getComputedStyle(document.getElementById("map-tools")).backdropFilter'),'none');
    assert.ok(await c.evaluate('getComputedStyle(document.getElementById("map-tools")).backgroundColor.startsWith("rgb(")'));
    await c.call('Emulation.setEmulatedMedia',{features:[]});

    assert.equal(await c.evaluate('document.querySelector(".tools-progress-count strong").textContent'),`0 / ${initial.route.length}`);
    assert.deepEqual(await c.evaluate('[...document.querySelectorAll(".tools-progress-estimate>span")].slice(0,3).map(e=>e.textContent)'),await c.evaluate('[document.getElementById("stat-dist").textContent,"·",document.getElementById("stat-time").textContent+" estimated"]'));
    assert.deepEqual(await snapshot(),initial,'opening tools does not start, pause or reset the walk');
    for(const [theme,pathColor] of [['light','#567d71'],['aerial','#b5d3c6'],['dark','#719b91']]){
        await c.evaluate(`mapView.setBasemap('${theme}')`);
        await c.waitFor(`mapView.ready&&map.getLayer("uow-paths-line")&&map.getPaintProperty("uow-paths-line","line-color")==="${pathColor}"`,30000);
    }
    for(const [width,height,font]of [[320,640,100],[375,812,100],[390,844,100],[430,932,100],[640,360,100],[768,1024,100],[1440,960,100],[320,640,200],[390,844,200],[640,360,200],[1440,960,200]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<900});
        await c.evaluate(`document.documentElement.style.fontSize='${font}%';closeUtility();document.getElementById('tools-advanced').open=false;document.getElementById('map-tools-toggle').click()`);await settle();
        const layout=await c.evaluate(`(()=>{
            const panel=document.getElementById('map-tools'),r=panel.getBoundingClientRect();
            const actions=[...panel.querySelectorAll('.summary-actions button')];
            const buttons=actions.map(button=>button.getBoundingClientRect());
            const singleLine=actions.every((action,index)=>{
                const text=document.createRange();text.selectNodeContents(action.querySelector('span'));
                const bounds=text.getBoundingClientRect();
                return (text.getClientRects().length===1||isSheetLayout()&&bounds.height<=buttons[index].height)&&bounds.left>=buttons[index].left-1&&bounds.right<=buttons[index].right+1;
            });
            const evenlySpaced=[...panel.querySelectorAll('.quick-map-controls .segmented-control,.quick-map-controls .dimension-control')].every(group=>{
                const items=[...group.querySelectorAll('label,button')].map(item=>item.getBoundingClientRect());
                return items.every(item=>Math.abs(item.top-items[0].top)<1&&Math.abs(item.width-items[0].width)<1);
            });
            return {overflow:panel.scrollWidth>panel.clientWidth||document.documentElement.scrollWidth>document.documentElement.clientWidth,
                bounds:r.left>=0&&r.right<=visualViewport.width+1&&r.top>=0&&r.bottom<=visualViewport.height+1,
                actionLayout:isSheetLayout()?buttons.every(b=>Math.abs(b.top-buttons[0].top)<1&&Math.abs(b.width-buttons[0].width)<1):buttons[0].left<=buttons[1].left+1&&buttons[0].right>=buttons[2].right-1&&buttons[0].bottom<=buttons[1].top,
                touch:buttons.every(button=>button.width>=44&&button.height>=44),singleLine,evenlySpaced,equalActions:Math.abs(buttons[1].width-buttons[2].width)<1};
        })()`);
        assert.ok(!layout.overflow&&layout.bounds&&layout.actionLayout&&layout.touch&&layout.singleLine&&layout.evenlySpaced&&layout.equalActions,`${width}@${font}: ${JSON.stringify(layout)}`);
        const columns=await c.evaluate(`(()=>{
            const summary=document.getElementById('tools-walk-summary');
            const progress=summary.querySelector('.tools-progress').getBoundingClientRect();
            const actions=summary.querySelector('.summary-actions').getBoundingClientRect();
            return {sideBySide:progress.right<actions.left&&progress.top<actions.bottom&&actions.top<progress.bottom,
                stacked:progress.bottom<actions.top&&Math.abs(progress.left-actions.left)<1};
        })()`);
        assert.ok(columns.sideBySide||columns.stacked,`${width}@${font}: progress and actions remain clearly separated`);
        if(width===1440&&font===100){
            assert.ok(columns.sideBySide,'desktop tools show two columns');
            assert.ok(await c.evaluate(`(()=>{
                const start=document.querySelector('#tools-walk-summary .new-walk-action'),done=start.nextElementSibling;
                const rule=getComputedStyle(start,'::after'),startText=start.querySelector('span').getBoundingClientRect();
                const doneIcon=done.querySelector('.bi').getBoundingClientRect();
                const divider=start.getBoundingClientRect().right-parseFloat(rule.insetInlineEnd)-parseFloat(rule.borderInlineEndWidth)/2;
                return Math.abs((divider-startText.right)-(doneIcon.left-divider))<1&&divider>startText.right&&divider<doneIcon.left;
            })()`),'the desktop divider sits midway between the visible action groups');
        }
        if(width===320)assert.ok(columns.stacked,'narrow tools keep full-width controls');
        assert.ok(await c.evaluate(`(()=>{
            const widthAndHeight=element=>{const r=element.getBoundingClientRect();return r.width>=44&&r.height>=44;};
            return [...document.querySelectorAll('#map-tools .map-heading-actions button,#map-tools .quick-map-controls label,#map-tools .dimension-control button,#tools-advanced>summary')].every(widthAndHeight);
        })()`),`${width}@${font}: map controls and disclosure keep 44px targets`);
        if(width===1440&&font===100)assert.ok(await c.evaluate('document.getElementById("map-tools").offsetHeight<visualViewport.height*.7'),'desktop is content-sized');
        if(font===100&&[390,1440].includes(width))await capture(width===390?'mobile':'desktop');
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
        assert.equal(await c.evaluate('document.querySelectorAll("#clear-photo-cache,#auto-centre-selection,#mode-2d,#mode-3d,#layer-route,#layer-buildings").length'),6,'controls have unique IDs');
        assert.deepEqual(await snapshot(),initial,'disclosure and resizing retain walk state');
        console.log(`${width}x${height}@${font}%: progressive layout, touch, keyboard disclosure and unchanged walk passed.`);
    }
    await c.evaluate('document.documentElement.style.fontSize=""');
    await c.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await c.evaluate('document.getElementById("auto-centre-selection").click()');
    assert.equal(await c.evaluate('walkingPreferences.autoCentreSelection'),false);
    await c.evaluate('document.querySelector("#layer-route input[value=off]").click();document.querySelector("#layer-buildings input[value=off]").click();document.getElementById("mode-3d").click()');await settle();
    assert.equal(await c.evaluate('mapView.settings.route'),false);assert.equal(await c.evaluate('mapView.settings.buildings'),false);
    assert.equal(await c.evaluate('document.getElementById("buildings-setting").hidden'),true);
    assert.equal(await c.evaluate('map.getLayoutProperty("uow-buildings-3d","visibility")'),'visible');
    await c.evaluate('document.getElementById("mode-2d").click()');assert.equal(await c.evaluate('mapView.settings.buildings'),false);
    await c.evaluate('document.querySelector("#tools-walk-summary [data-summary-action]").click()');
    assert.ok(await c.evaluate('!document.getElementById("walk-location").open'));
    assert.equal(await c.evaluate('walk.status'),'active');
    await c.evaluate('document.getElementById("map-tools-toggle").click()');await settle();
    assert.equal(await c.evaluate('document.querySelector("#tools-walk-summary [data-summary-action]").textContent.trim()'),'Pause');
    assert.equal(await c.evaluate('getComputedStyle(document.querySelector("#tools-walk-summary [data-summary-action]")).backgroundColor'),'rgba(0, 0, 0, 0)');
    await c.evaluate('window.focusedPrimary=document.querySelector("#tools-walk-summary [data-summary-action]");focusedPrimary.focus();toggleVisited(walk.target)');
    assert.equal(await c.evaluate('document.activeElement===focusedPrimary'),true,'live progress keeps action focus');
    assert.equal(await c.evaluate('Number(document.querySelector(".tools-progress-bar").getAttribute("aria-valuenow"))'),await c.evaluate('TreeWalkCore.progress(currentRoute,visitedStops,walk.skipped).percent'));
    assert.ok(await c.evaluate('document.querySelector(".tools-progress-percent").textContent===document.querySelector(".tools-progress-bar").getAttribute("aria-valuenow")+"%"'));
    await c.evaluate('focusedPrimary.click();document.getElementById("map-tools-toggle").click()');assert.equal(await c.evaluate('walk.status'),'paused');
    assert.equal(await c.evaluate('document.querySelector("#tools-walk-summary [data-summary-action]").textContent.trim()'),'Resume walk');
    assert.equal(await c.evaluate('getComputedStyle(document.querySelector("#tools-walk-summary [data-summary-action]")).backgroundColor'),'rgb(237, 10, 0)');
    const beforeDone=await snapshot();await c.evaluate('document.querySelector(\'#tools-walk-summary [aria-label^="Done"]\').click()');assert.deepEqual(await snapshot(),beforeDone,'Done preserves session');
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
    assert.deepEqual(c.errors,[]);console.log('Original Start/Pause/Resume/New/Done handlers, live progress focus, settings and saved progress passed.');
}finally{await c.call('Browser.resetPermissions');c.close();}
