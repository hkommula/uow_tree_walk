/* Planner controls and intentional route exit, retaining the campus collection. */
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connectBrowser} from './cdp-client.mjs';
const c=await connectBrowser(),settle=()=>c.evaluate('new Promise(r=>setTimeout(r,750))');
const capture=async name=>writeFile(`.qa/change-walk-${name}.png`,Buffer.from((await c.call('Page.captureScreenshot',{format:'png'})).data,'base64'));
const idle=async()=>{await c.waitFor('map.loaded()&&!map.isMoving()&&!mapView.annotationsPending&&!mapView.annotationFrame',30000);await settle();};
const checkAll=async()=>{
    await idle();
    const result=await c.evaluate(`(()=>{const features=mapView.data.get('uow-trees').data.features,ids=new Set(map.queryRenderedFeatures({layers:['uow-tree-points']}).map(f=>f.id)),p=map.getPadding(),canvas=map.getContainer();return {status:walk.status,route:currentRoute.length,target:walk.target,all:mapView.allTreesVisible,display:mapView.displayMarkerIds.size,native:ids.size,total:treeData.length,clusters:mapView.data.get('uow-explore').data.features.length,clean:['route-network','route-direct','repeats','repeat-labels','endpoints'].every(id=>mapView.data.get('uow-'+id).data.features.length===0),coordinates:features.every(f=>{const t=treeById.get(f.id);return f.geometry.coordinates[0]===t.lng&&f.geometry.coordinates[1]===t.lat&&f.properties.stopNumber===0}),fit:treeData.every(t=>{const q=map.project([t.lng,t.lat]);return q.x>=p.left-1&&q.x<=canvas.clientWidth-p.right+1&&q.y>=p.top-1&&q.y<=canvas.clientHeight-p.bottom+1})}})()`);
    assert.equal(result.status,'exploring');assert.equal(result.route,0);assert.equal(result.target,null);assert.ok(result.all&&result.clean&&result.coordinates&&result.fit,JSON.stringify(result));
    assert.equal(result.display,result.total);assert.equal(result.native,result.total);assert.equal(result.clusters,0);
};
try{
    await c.call('Browser.setPermission',{permission:{name:'geolocation'},setting:'denied',origin:'http://127.0.0.1:8765'});
    const init=await c.call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.clear()'});
    await c.call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});
    await c.call('Page.navigate',{url:'http://127.0.0.1:8765/?testVisits=1&change-walk-qa'});await c.waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready&&map.loaded()',30000);
    await c.call('Page.removeScriptToEvaluateOnNewDocument',{identifier:init.identifier});
    await c.evaluate('toggleVisited(treeData.at(-1).id);document.getElementById("route-options").open=true');await settle();
    const visits=await c.evaluate('JSON.stringify([...discoveries])'),route=await c.evaluate('JSON.stringify(currentRoute.map(t=>t.key))');
    assert.ok(await c.evaluate('[...document.getElementById("walk-mode").options].filter(o=>o.value&&o.value!=="nearby").every(o=>/[0-9]+ stops.+~[0-9]+ min/.test(o.textContent))'));
    assert.ok(await c.evaluate('document.getElementById("walk-exit").getClientRects().length>0&&document.getElementById("walk-exit").closest("summary")===null'));
    const cache=await c.evaluate('(()=>{const original=TreeWalkCore.plan;let calls=0;TreeWalkCore.plan=(...a)=>{calls++;return original(...a)};for(let i=0;i<10;i++)updateWalkChoices();TreeWalkCore.plan=original;return calls})()');assert.equal(cache,0);
    assert.equal(await c.evaluate('JSON.stringify(currentRoute.map(t=>t.key))'),route,'displaying estimates must not replace the route');
    await c.evaluate('document.getElementById("walk-mode").value="casual";document.getElementById("walk-mode").dispatchEvent(new Event("change"))');
    assert.equal(await c.evaluate('walk.mode'),'casual');assert.equal(await c.evaluate('document.getElementById("route-options").open'),true);
    assert.equal(await c.evaluate('document.getElementById("walk-start")'),null);
    assert.ok(await c.evaluate('!originUsesGPS()&&walkOrigin().id===walk.startId'));
    await c.call('Browser.grantPermissions',{origin:'http://127.0.0.1:8765',permissions:['geolocation']});
    const nearby=await c.evaluate('(()=>{const tree=treeData.find(t=>t.name==="Blue Box");return {latitude:tree.lat,longitude:tree.lng,accuracy:8};})()');
    await c.call('Emulation.setGeolocationOverride',nearby);
    await c.evaluate('locationTracker.start({requestOrientation:false})');await c.waitFor('originUsesGPS()');
    assert.ok(await c.evaluate(`(()=>{
        const expected=TreeWalkCore.plan(treeData,userLoc,'casual',(a,b)=>campusNetwork.distance(a,b),planOptions()).route;
        return currentRoute.every((tree,index)=>tree.id===expected[index]?.id)&&currentRoute.length===expected.length&&currentRoute[0].name==='Blue Box';
    })()`),'the first reliable GPS fix replaces a fallback preview');
    await c.evaluate('document.getElementById("walk-mode").value="full";document.getElementById("walk-mode").dispatchEvent(new Event("change"))');
    assert.ok(await c.evaluate('Number(document.getElementById("walk-mode").selectedOptions[0].textContent.match(/~([0-9]+) min/)[1])===Math.ceil(remainingMetrics().minutes)'),'full-walk estimate matches the selected return and pace settings');
    await c.evaluate('document.getElementById("walk-exit").click()');await checkAll();
    assert.equal(await c.evaluate('JSON.stringify([...discoveries])'),visits);assert.equal(await c.evaluate('walk.tick'),null);assert.equal(await c.evaluate('locationTracker.isTracking()'),false);
    assert.equal(await c.evaluate('document.getElementById("walk-mode").value'),'');
    assert.equal(await c.evaluate('JSON.parse(localStorage.getItem(WALK_KEY)).status'),'exploring');
    await c.call('Page.reload');await c.waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready&&map.loaded()',30000);await checkAll();
    assert.equal(await c.evaluate('walkView'),'browse');assert.equal(await c.evaluate('JSON.stringify([...discoveries])'),visits);
    for(const theme of ['light','aerial','dark']){await c.evaluate(`mapView.setBasemap('${theme}')`);await c.waitFor(`mapView.ready&&mapView.basemap==='${theme}'`);await checkAll();}
    await c.evaluate('window.plannerLoss=map.getCanvas().getContext("webgl2").getExtension("WEBGL_lose_context");plannerLoss.loseContext();void 0');await c.waitFor('mapView.contextLost');await settle();
    await c.evaluate('plannerLoss.restoreContext();void 0');await c.waitFor('mapView.ready&&!mapView.contextLost',30000);await checkAll();
    await c.evaluate('activateTree(treeData[1].id)');
    assert.equal(await c.evaluate('document.querySelectorAll(".tree-stepper button")[1].disabled'),false);
    await c.evaluate('document.querySelectorAll(".tree-stepper button")[1].click()');assert.ok(await c.evaluate('activeTreeId===treeData[2].id'));
    await c.evaluate('document.querySelectorAll(".tree-stepper button")[0].click()');assert.ok(await c.evaluate('activeTreeId===treeData[1].id'));
    await c.evaluate('returnFromTreeDetails()');await settle();await c.evaluate('fitHomeView({animate:false})');await checkAll();
    for(const [width,height,font]of [[320,640,100],[375,812,100],[390,844,100],[430,932,100],[600,960,100],[640,360,100],[844,390,100],[768,1024,100],[1440,960,100],[320,640,200],[390,844,200],[640,360,200],[1440,960,200]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<1024});
        await c.evaluate(`document.documentElement.style.fontSize='${font}%';showHome();document.getElementById('route-options').open=true`);await settle();
        assert.equal(await c.evaluate('document.querySelector(".home-stop-preview").hidden'),true,'no empty Along the walk section after restoring exploration');
        assert.ok(await c.evaluate('!$("walk-exit").getClientRects().length&&!$("start-walk").getClientRects().length'), 'no actions for a nonexistent walk');
        await c.evaluate('document.getElementById("walk-return").click()');
        assert.equal(await c.evaluate('currentRoute.length'),0,'toggling return does not recreate an exited walk');
        await c.evaluate('selectWalkMode("quick",false);showHome();$("route-options").open=true');
        const ui=await c.evaluate(`(()=>{const body=document.querySelector('.panel-body'),summary=document.querySelector('#route-options summary').getBoundingClientRect(),close=document.getElementById('walk-exit').getBoundingClientRect(),controls=[...document.querySelectorAll('#route-options select,.planner-return,#walk-exit')],rects=controls.map(e=>e.getBoundingClientRect());return {overflow:body.scrollWidth>body.clientWidth||document.documentElement.scrollWidth>document.documentElement.clientWidth,clear:summary.right<=close.left+1,targets:rects.every(r=>r.width>=44&&r.height>=44),oneRow:rects[0].right<=rects[1].left&&rects[0].top<rects[1].bottom&&rects[1].top<rects[0].bottom,icons:[...document.querySelectorAll('.walk-planner .lucide-icon')].filter(e=>e.getClientRects().length).every(e=>getComputedStyle(e).maskImage.includes('/icons/'))}})()`);
        assert.ok(!ui.overflow&&ui.clear&&ui.targets&&ui.oneRow&&ui.icons,`${width}@${font}: ${JSON.stringify(ui)}`);
        if(font===100&&[390,1440].includes(width))await capture(width===390?'mobile':'desktop');
        await c.evaluate('exitSelectedWalk()');
        console.log(`${width}x${height}@${font}%: compact controls, header separation, icons and no overflow passed.`);
    }
    await c.evaluate('document.documentElement.style.fontSize=""');await c.call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});await settle();
    await c.evaluate('document.getElementById("walk-mode").value="quick";document.getElementById("walk-mode").dispatchEvent(new Event("change"))');
    assert.equal(await c.evaluate('walk.status'),'preview');assert.ok(await c.evaluate('currentRoute.length>0&&!mapView.allTreesVisible&&mapView.data.get("uow-explore").data.features.length>0'));
    await c.call('Browser.grantPermissions',{origin:'http://127.0.0.1:8765',permissions:['geolocation']});
    const location=await c.evaluate('({latitude:UOW_CENTER[0],longitude:UOW_CENTER[1],accuracy:8})');await c.call('Emulation.setGeolocationOverride',location);
    await c.waitFor('locationTracker.isTracking()&&originUsesGPS()');
    const start=await c.evaluate('({lat:userLoc.lat,lng:userLoc.lng})');
    await c.evaluate('document.getElementById("walk-return").checked=true;document.getElementById("walk-return").dispatchEvent(new Event("change"));startWalking()');
    assert.deepEqual(await c.evaluate('walk.returnOrigin'),await c.evaluate(`(()=>{const {point}=campusNetwork.snap(${JSON.stringify(start)});return {lat:point[0],lng:point[1]};})()`),'return is anchored to the GPS starting point');
    await c.evaluate('showHome();document.getElementById("route-options").open=true');await settle();
    await c.evaluate('document.getElementById("walk-exit").focus()');
    c.on('Page.javascriptDialogOpening',event=>void c.call('Page.handleJavaScriptDialog',{accept:/Replace this unfinished walk/.test(event.message)}));
    await c.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});await c.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await checkAll();
    assert.equal(await c.evaluate('locationTracker.isTracking()'),false);assert.equal(await c.evaluate('walk.tick'),null);assert.equal(await c.evaluate('JSON.stringify([...discoveries])'),visits);
    await c.call('Browser.resetPermissions');assert.deepEqual(c.errors,[]);
    console.log('Network estimates/cache, fallback and GPS starts, return origin, exit/fit all native markers, visited persistence, refresh/themes and keyboard/GPS exit passed.');
}finally{try{await c.call('Browser.resetPermissions');}finally{c.close();}}
