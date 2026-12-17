/* Focused tree names: typography, placement, state and cached access. */
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connectBrowser} from './cdp-client.mjs';
const c=await connectBrowser(),settle=()=>c.evaluate('new Promise(r=>setTimeout(r,750))');
const capture=async name=>writeFile(`.qa/marker-stats-${name}.png`,Buffer.from((await c.call('Page.captureScreenshot',{format:'png'})).data,'base64'));
const lockedStyle=()=>c.evaluate(`(()=>{
    const style=getComputedStyle(mapView.focusLabel.firstElementChild);
    return [style.backgroundColor,style.borderTop,style.borderRadius,style.fontSize,style.fontWeight,style.color,style.padding,style.boxShadow];
})()`);
const expectedStyle=['rgba(20, 38, 56, 0.85)','1px solid rgb(160, 78, 80)','8px','11px','500','rgb(248, 251, 255)','3px 6px','none'];
try{
    const init=await c.call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.clear()'});
    await c.call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});
    await c.call('Page.navigate',{url:'http://127.0.0.1:8765/?testVisits=1&marker-stats-qa'});await c.waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready&&map.loaded()',30000);
    await c.call('Page.removeScriptToEvaluateOnNewDocument',{identifier:init.identifier});
    await c.evaluate('selectWalkMode("full",false);showBrowser();activateTree(currentRoute[2].id)');
    const snapshot=await c.evaluate('JSON.stringify({route:currentRoute.map(t=>t.key),target:walk.target,visited:[...visitedStops]})');
    for(const [width,height]of [[320,640],[375,812],[390,844],[430,932],[640,360],[768,1024],[1024,768],[1440,960]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<1024});await settle();
        await c.evaluate('findTreeOnMap(activeTree.id,false)');await settle();
        await c.waitFor('map.loaded()&&!map.isMoving()&&!mapView.annotationsPending&&!mapView.annotationFrame&&!mapView.annotationTimer&&!mapView.labelFrame',30000);
        const ui=await c.evaluate(`(()=>{
            const label=mapView.focusLabel,r=label.getBoundingClientRect(),name=label.firstElementChild,n=name.getBoundingClientRect(),style=getComputedStyle(name),
                canvas=map.getContainer().getBoundingClientRect(),point=map.project([activeTree.lng,activeTree.lat]),
                markerRadius=MapLabelLayout.markerRadius(map.getZoom(),mapView.markerScaleWidth??720)+(activeTree.id===mapView.currentId?2.4:1.5),
                gap=label.dataset.side==='left'?canvas.left+point.x-n.right-markerRadius:n.left-canvas.left-point.x-markerRadius;
            return {hidden:label.hidden,bounds:r.left>=0&&r.top>=0&&r.right<=visualViewport.width+1&&r.bottom<=visualViewport.height+1,
                overflow:label.scrollWidth>label.clientWidth,text:label.textContent,name:activeTree.name,nameOnly:label.children.length===1&&name.className==='focus-label-name',
                centred:Math.abs(canvas.top+point.y-n.top-n.height/2)<1,gap,touch:r.height>=44&&r.width>=44,height:n.height,
                blur:style.backdropFilter,complete:name.scrollWidth<=name.clientWidth&&name.scrollHeight<=name.clientHeight&&style.textOverflow!=="ellipsis"};
        })()`);
        if(ui.hidden){assert.ok(height<400&&width>height,`${width}x${height}: only hide when the short landscape map has no clear placement: ${JSON.stringify(ui)}`);console.log(`${width}x${height}: no clear placement remains.`);continue;}
        assert.ok(ui.bounds&&!ui.overflow&&ui.centred&&ui.nameOnly&&ui.touch,`${width}: ${JSON.stringify(ui)}`);
        assert.equal(ui.text,ui.name);assert.ok(ui.height<=44,'the name fits on one or two compact lines');
        assert.ok(Math.abs(ui.gap-5)<.25,'gap is measured from the outside of the outline');
        assert.deepEqual(await lockedStyle(),expectedStyle);
        assert.equal(ui.blur,'none');assert.ok(ui.complete,'the whole tree name fits inside its pill');
        assert.equal(await c.evaluate('JSON.stringify({route:currentRoute.map(t=>t.key),target:walk.target,visited:[...visitedStops]})'),snapshot);
        if([390,1440].includes(width))await capture(width===390?'mobile':'desktop');
        console.log(`${width}x${height}: name-only label, compact touch target and responsive bounds passed.`);
    }
    const cached=await c.evaluate(`(()=>{mapView.updateFocusLabel();const original=walkingLeg;let count=0;walkingLeg=(...args)=>{count++;return original(...args)};for(let i=0;i<20;i++)mapView.updateFocusLabel();const idle=count;userLoc={lat:treeData[0].lat+.0001,lng:treeData[0].lng,accuracy:5,timestamp:Date.now()};for(let i=0;i<20;i++)mapView.updateFocusLabel();const gps=count;walkingLeg=original;userLoc=null;mapView.updateFocusLabel();return {idle,gps}})()`);
    assert.deepEqual(cached,{idle:0,gps:1},'camera updates reuse the leg; a new location computes it once');
    await c.evaluate('toggleVisited(activeTree.id)');await settle();
    assert.equal(await c.evaluate('map.getFeatureState({source:"uow-trees",id:activeTree.id}).visited'),true);
    assert.equal(await c.evaluate('mapView.focusLabel.textContent'),await c.evaluate('activeTree.name'));
    assert.match(await c.evaluate('mapView.focusLabel.getAttribute("aria-label")'),/Visited/);
    await c.evaluate('toggleVisited(activeTree.id);walk.skipped.add(activeTree.id);refreshWalk()');await settle();
    assert.equal(await c.evaluate('map.getFeatureState({source:"uow-trees",id:activeTree.id}).skipped'),true);
    assert.equal(await c.evaluate('mapView.focusLabel.textContent'),await c.evaluate('activeTree.name'));
    assert.match(await c.evaluate('mapView.focusLabel.getAttribute("aria-label")'),/Skipped/);
    await c.evaluate('walk.skipped.clear();refreshWalk()');
    for(const mode of ['light','aerial','dark']){
        await c.evaluate(`mapView.setBasemap('${mode}')`);await c.waitFor(`mapView.ready&&mapView.basemap==='${mode}'`);await settle();
        assert.equal(await c.evaluate('document.querySelectorAll(".tree-focus-label .marker-stats").length'),0);
        assert.equal(await c.evaluate('mapView.focusLabel.children.length'),1);
        assert.deepEqual(await lockedStyle(),expectedStyle);
        assert.equal(await c.evaluate('map.getPaintProperty("uow-tree-points","circle-color")[2]'),'#ED0A00');
        assert.equal(await c.evaluate('map.getPaintProperty("uow-tree-points","circle-stroke-color")[2]'),'#fff');
        assert.equal(await c.evaluate('map.getLayoutProperty("uow-tree-names","text-size")'),9);
        assert.equal(await c.evaluate('map.getLayoutProperty("uow-nearby-labels","text-size")'),9);
        assert.match(await c.evaluate('mapView.focusLabel.getAttribute("aria-label")'),/Tour stop 3 of 49.*distance.*GPS is off/);
    }
    const before=await c.evaluate('JSON.stringify({route:currentRoute.map(t=>t.key),visited:[...visitedStops],target:walk.target})');
    await c.evaluate('mapView.focusLabel.click()');assert.equal(await c.evaluate('JSON.stringify({route:currentRoute.map(t=>t.key),visited:[...visitedStops],target:walk.target})'),before);
    for(const width of [390,1440]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<1024});
        await c.evaluate('document.documentElement.style.fontSize="200%";scheduleLayout()');await settle();
        assert.equal(await c.evaluate('document.documentElement.scrollWidth>document.documentElement.clientWidth'),false);
        assert.equal(await c.evaluate('mapView.focusLabel.querySelector(".focus-label-name").textContent'),await c.evaluate('activeTree.name'));
        assert.equal((await lockedStyle())[3],'22px');
        const longName=await c.evaluate(`(()=>{
            const label=mapView.focusLabel,name=label.firstElementChild,original=name.textContent;
            const hidden=label.hidden,maxWidth=label.style.maxWidth;
            name.textContent=treeData.reduce((a,b)=>a.name.length>b.name.length?a:b).name;
            label.hidden=false;label.style.maxWidth="160px";
            const r=name.getBoundingClientRect(),card=label.getBoundingClientRect();
            const result={complete:name.scrollWidth<=name.clientWidth&&name.scrollHeight<=name.clientHeight,
                contained:r.left>=card.left&&r.right<=card.right&&r.top>=card.top&&r.bottom<=card.bottom,
                wrapped:r.height>parseFloat(getComputedStyle(name).lineHeight)*2};
            name.textContent=original;label.style.maxWidth=maxWidth;label.hidden=hidden;
            return result;
        })()`);
        assert.ok(longName.complete&&longName.contained&&longName.wrapped,'long names wrap in full within the pill');
        await c.evaluate('document.documentElement.style.fontSize=""');
    }
    await c.call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});
    for(const action of ['showHome()','startWalking()','openWalkingDetails()','showWalkSummary()','showBrowser()']){
        await c.evaluate(action);await settle();
        assert.ok(await c.evaluate(`(()=>{const label=mapView.focusLabel;return !!mapView.labelTree&&label.children.length===1&&label.textContent===mapView.labelTree.name&&!label.querySelector('img, i, .marker-stats')})()`),action+' uses the same text-only label');
    }
    assert.equal(await c.evaluate('locationTracker.isTracking()'),false);assert.deepEqual(c.errors,[]);
    console.log('Unchanged visit/skip markers, cached accessible GPS context, all themes, native click, enlarged text and session preservation passed.');
}finally{c.close();}
