/* Native camera viewport, mandatory 3D scene and compact-summary regression. */
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connectBrowser} from './cdp-client.mjs';
const c=await connectBrowser();
const settle=()=>c.evaluate('new Promise(r=>setTimeout(r,1000))');
const assertCentre=async label=>{
    if(await c.evaluate('isSheetLayout()&&!$("map-tools").hidden')){
        assert.ok(await c.evaluate('Math.abs($("map-tools").getBoundingClientRect().bottom-visualViewport.height-visualViewport.offsetTop)<1'));
        return;
    }
    await c.waitFor(`(()=>{const actual=map.getPadding(),wanted=getMapPadding();return Object.keys(wanted).every(side=>Math.abs(actual[side]-wanted[side])<1);})()`,3000);
    const state=await c.evaluate(`(()=>{const p=getMapPadding(),canvas=map.getCanvas(),point=map.project(map.getCenter());return {actual:[point.x,point.y],expected:[(p.left+canvas.clientWidth-p.right)/2,(p.top+canvas.clientHeight-p.bottom)/2],padding:map.getPadding(),wanted:p}})()`);
    assert.ok(Math.hypot(state.actual[0]-state.expected[0],state.actual[1]-state.expected[1])<1,`${label}: ${JSON.stringify(state)}`);
    for(const key of Object.keys(state.wanted))assert.ok(Math.abs(state.padding[key]-state.wanted[key])<1,`${label}: ${key}: ${JSON.stringify(state)}`);
    const obstruction=await c.evaluate(`(()=>{
        const canvas=map.getCanvas(),rect=canvas.getBoundingClientRect(),p=map.project(map.getCenter());
        // Fitting every tree can place a geographic name over the centre.
        // The native canvas must be directly under it, free of controls or panels.
        const element=document.elementsFromPoint(rect.left+p.x,rect.top+p.y)
            .find(el=>!el.closest('.tree-focus-label'));
        return element===canvas?null:element?.outerHTML.slice(0,180)||'outside viewport';
    })()`);
    assert.equal(obstruction,null,`${label}: centre must be unobstructed canvas`);
    const sheet=await c.evaluate(`(()=>{
        const tools=document.getElementById('map-tools'),panel=!tools.hidden?tools:uiPanel;
        return {limited:isSheetLayout()&&(panel===uiPanel||tools.dataset.placement==='bottom'),height:panel.getBoundingClientRect().height,
            viewport:visualViewport.height,limit:.85};
    })()`);
    if(sheet.limited)assert.ok(sheet.height<=sheet.viewport*sheet.limit+1,`${label}: mobile panel exceeds its height limit`);
};
const split=()=>c.evaluate(`(()=>{
    const area=map.getContainer().getBoundingClientRect(),canvas=map.getCanvas().getBoundingClientRect();
    const sheet=uiPanel.getBoundingClientRect(), viewport=visualViewport;
    const tree=map.project([activeTree.lng,activeTree.lat]), centre=map.project(map.getCenter());
    return {map:area.height,sheet:sheet.height,viewport:viewport.height,seam:area.bottom-sheet.top,
        bottom:sheet.bottom-viewport.offsetTop-viewport.height,canvas:canvas.height,mapCentre:map.getCenter().toArray(),
        zoom:map.getZoom(),tree:activeTreeId,offset:Math.hypot(tree.x-centre.x,tree.y-centre.y),dragging:isDragging,
        safe:parseFloat(getComputedStyle(uiPanel).paddingBottom)};
})()`);
try{
    const init=await c.call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.clear();localStorage.setItem("uowTreeWalkMapSettingsV1",JSON.stringify({basemap:"dark"}))'});
    await c.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await c.call('Page.navigate',{url:'http://127.0.0.1:8765/?viewport'});
    await c.waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready&&map.getSource("openmaptiles")',30000);
    await c.call('Page.removeScriptToEvaluateOnNewDocument',{identifier:init.identifier});
    await settle();
    assert.equal(await c.evaluate('document.querySelectorAll("button[aria-controls=map-tools]").length'),1);
    assert.equal(await c.evaluate('!!document.querySelector("#custom-toggle,#menu-settings")'),false);
    assert.equal(await c.evaluate('!!map.getLayer("uow-campus-boundary-line")'),false);
    await c.call('Emulation.setSafeAreaInsetsOverride',{insets:{top:44,bottom:34,left:0,right:0}});
    await c.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    await c.evaluate('showBrowser();activateTree(treeData[0].id);findTreeOnMap(activeTreeId,false)');await settle();
    // Locate waits for sheet motion. Capture the baseline after its camera move.
    await c.waitFor('!map.isMoving()&&getDistance(map.getCenter().lat,map.getCenter().lng,activeTree.lat,activeTree.lng)<1');
    const initialSplit=await split();
    assert.ok(Math.abs(initialSplit.sheet-initialSplit.viewport*.45)<1&&Math.abs(initialSplit.map-initialSplit.viewport)<=2.1);
    assert.ok(initialSplit.safe>=34&&Math.abs(initialSplit.bottom)<1&&Math.abs(initialSplit.seam-initialSplit.sheet)<=1.1);
    assert.ok(await c.evaluate('getMapPadding().top>=44'),'camera respects the top safe area');
    const grip=await c.evaluate(`(()=>{const r=dragHandleContainer.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await c.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[grip]});
    let priorSheetHeight=initialSplit.sheet;
    for(const offset of [32,120,290]){
        await c.call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:grip.x,y:grip.y-offset}]});
        await c.waitFor(`uiPanel.offsetHeight>${priorSheetHeight+10}`);
        const view=await split();
        assert.ok(view.dragging&&view.map===initialSplit.map&&Math.abs(view.map-view.canvas)<=1.1&&view.offset<1,JSON.stringify(view));
        assert.deepEqual(view.mapCentre,initialSplit.mapCentre,'dragging keeps the geographic camera');
        assert.equal(view.zoom,initialSplit.zoom);assert.equal(view.tree,initialSplit.tree);
        priorSheetHeight=view.sheet;
    }
    await c.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await settle();
    const snapped=await split();
    assert.ok(!snapped.dragging&&Math.abs(snapped.sheet-snapped.viewport*.85)<1&&snapped.map===initialSplit.map&&snapped.offset<1);
    await c.call('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,bottom:0,left:0,right:0}});
    await c.call('Emulation.setTouchEmulationEnabled',{enabled:false});
    console.log('45% default, safe areas, fixed canvas through expansion and selected camera passed.');
    for(const [width,height]of [[320,640],[375,812],[390,844],[430,932],[640,360],[768,1024],[1440,960]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<900});
        await c.evaluate('closeUtility();showHome()');await settle();await assertCentre(`${width}: home`);
        const focus=await c.evaluate('map.getCenter().toArray()');
        const before=await c.evaluate('[map.getPadding(),map.getZoom(),map.getBearing()]');
        await c.evaluate('document.getElementById("map-tools-toggle").click()');await settle();await assertCentre(`${width}: inspector`);
        if(width<768)assert.deepEqual(await c.evaluate('[map.getPadding(),map.getZoom(),map.getBearing()]'),before);
        assert.deepEqual(await c.evaluate('map.getCenter().toArray()'),focus,'opening preserves geographic view');
        assert.ok(await c.evaluate(`(()=>{
            if(isSheetLayout())$('tools-layers-tab').click();
            const disclosure=$(isSheetLayout()?'layer-more':'tools-advanced');
            disclosure.open=true;
            const field=document.getElementById('clear-photo-cache').getBoundingClientRect();
            disclosure.open=false;
            return field.height>=44&&field.width>=44;
        })()`),'the cache action retains its touch target');
        if(width===1440)assert.ok(await c.evaluate('map.getPadding().right>map.getPadding().left'),'desktop inspector reserves the right side');
        await c.evaluate('closeUtility()');await settle();await assertCentre(`${width}: closed`);
        assert.deepEqual(await c.evaluate('map.getCenter().toArray()'),focus,'dismissal preserves geographic view');
        await c.evaluate('startWalking();openWalkingDetails();findTreeOnMap(walk.target,false)');await settle();await assertCentre(`${width}: tree reading`);
        const target=await c.evaluate('map.project([targetTree().lng,targetTree().lat])');
        const projected=await c.evaluate('map.project(map.getCenter())');
        assert.ok(Math.hypot(target.x-projected.x,target.y-projected.y)<1,'selected tree centred in available map');
        assert.equal(await c.evaluate('document.getElementById("walk-menu-toggle").parentElement.className'),'detail-nav');
        await c.evaluate('document.getElementById("walk-menu-toggle").click()');await settle();await assertCentre(`${width}: walk menu`);
        await c.evaluate('closeUtility()');
        await c.evaluate('returnFromTreeDetails()');await settle();await assertCentre(`${width}: overview`);
        await c.evaluate('pauseWalking();showWalkSummary()');await settle();
        const grid=await c.evaluate(`(()=>{const el=document.querySelector('#walk-summary .summary-grid');return {columns:getComputedStyle(el).gridTemplateColumns.split(' ').length,values:[...el.querySelectorAll('strong')].map(e=>e.getBoundingClientRect().top),labels:[...el.querySelectorAll('div>span')].filter(e=>e.parentElement.parentElement===el).map(e=>e.getBoundingClientRect().top)}})()`);
        assert.equal(grid.columns,3);assert.ok(grid.values.every(y=>Math.abs(y-grid.values[0])<1));assert.ok(grid.labels.every(y=>Math.abs(y-grid.labels[0])<1));
        console.log(`${width}x${height}: free-area centre, unchanged geography, tree focus and 2×3 summary passed.`);
    }
    await c.evaluate('document.getElementById("map-tools-toggle").click();document.querySelector("#layer-buildings input[value=off]").click();document.getElementById("mode-3d").click()');await settle();
    assert.equal(await c.evaluate('map.getLayoutProperty("uow-buildings-3d","visibility")'),'visible');
    assert.equal(await c.evaluate('document.getElementById("buildings-setting").hidden'),true);
    assert.equal(await c.evaluate('mapView.settings.buildings'),false,'2D preference is retained separately');
    await assertCentre('3D');
    for(const mode of ['aerial','light','dark']){
        await c.evaluate(`mapView.setBasemap('${mode}')`);await c.waitFor(`mapView.ready&&mapView.basemap==='${mode}'`);await settle();
        assert.equal(await c.evaluate('map.getLayoutProperty("uow-buildings-3d","visibility")'),'visible');
        assert.equal(await c.evaluate('!!map.getLayer("uow-campus-boundary-line")'),false);
        await assertCentre(`${mode}: 3D`);
    }
    await c.evaluate('document.getElementById("mode-2d").click()');await settle();
    assert.equal(await c.evaluate('document.getElementById("buildings-setting").hidden'),false);
    assert.equal(await c.evaluate('map.getLayoutProperty("uow-buildings-fill","visibility")'),'none','returning to 2D restores Off');
    await writeFile('.qa/viewport-tools-desktop.png',Buffer.from((await c.call('Page.captureScreenshot',{format:'png'})).data,'base64'));
    await c.evaluate('closeUtility();showWalkSummary()');
    await c.call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});await settle();
    await writeFile('.qa/viewport-summary-mobile.png',Buffer.from((await c.call('Page.captureScreenshot',{format:'png'})).data,'base64'));
    for(const width of [320,375,430]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
        await c.evaluate('document.documentElement.style.fontSize="200%";closeUtility();document.getElementById("map-tools-toggle").click()');await settle();
        await assertCentre(`${width}: enlarged inspector`);
        assert.equal(await c.evaluate('document.getElementById("map-tools").scrollWidth>document.getElementById("map-tools").clientWidth'),false);
        await c.evaluate('document.documentElement.style.fontSize="";closeUtility()');
    }
    for(const [width,height]of [[320,640],[390,844],[640,360]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
        await c.evaluate('document.documentElement.style.fontSize="200%";startWalking();openWalkingDetails()');await settle();
        await assertCentre(`${width}: enlarged reading sheet`);
        assert.ok(await c.evaluate('document.querySelector(".detail-scroll").clientHeight>0'),'enlarged reading retains a scroll viewport');
        await c.evaluate('document.querySelector(".detail-scroll").scrollTop=document.querySelector(".detail-scroll").scrollHeight');
        assert.ok(await c.evaluate('document.querySelector(".detail-scroll").scrollTop>0'),'full details remain scrollable');
        await c.evaluate('document.documentElement.style.fontSize=""');
    }
    assert.deepEqual(c.errors,[]);
    console.log('Mandatory 3D buildings, remembered 2D preference, theme restoration, cache action and single Map Tools control passed.');
}finally{c.close();}
