import assert from 'node:assert/strict';
import {connectBrowser} from './cdp-client.mjs';

const {call,evaluate,waitFor,errors,close}=await connectBrowser();
const settle=()=>evaluate('new Promise(resolve=>setTimeout(resolve,1100))');
try{
    const init=await call('Page.addScriptToEvaluateOnNewDocument',{source:`
        localStorage.clear();
        localStorage.setItem('uowTreeWalkLocationEnabledV1','false');
        localStorage.setItem('uowTreeWalkCustomSettings','{"nearbyLabels":false,"repeatPaths":false}');
    `});
    await call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});
    await call('Page.navigate',{url:'http://127.0.0.1:8765/?travel'});
    await waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready');
    await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:init.identifier});
    assert.equal(await evaluate('mapView.basemap'),'aerial');
    await evaluate('mapView.useCampusStyle()');
    await waitFor('mapView.ready&&map.loaded()');
    for(const state of ['half','expanded','peek']){
        await evaluate(`setSheetState('${state}')`);
        await settle();
        const fit=await evaluate(`(()=>{
            const p=map.getPadding(),canvas=map.getContainer();
            const points=treeData.map(t=>map.project([t.lng,t.lat]));
            const x=points.map(q=>q.x),y=points.map(q=>q.y);
            return {left:Math.min(...x)-p.left,right:canvas.clientWidth-p.right-Math.max(...x),
                top:Math.min(...y)-p.top,bottom:canvas.clientHeight-p.bottom-Math.max(...y),
                rendered:[...new Set(map.queryRenderedFeatures({layers:['uow-tree-points']}).map(f=>f.id))].sort((a,b)=>a-b),
                expected:[...mapView.displayMarkerIds].sort((a,b)=>a-b),hasAnchors:!!map.getLayer('uow-stop-anchors')};
        })()`);
        console.log(state,fit);
        assert.deepEqual(fit.rendered,fit.expected);
        assert.equal(fit.hasAnchors,false);
        assert.ok(Math.min(fit.left,fit.right,fit.top,fit.bottom)>=0);
        assert.ok(Math.abs(fit.left-fit.right)<4&&Math.abs(fit.top-fit.bottom)<4);
    }
    await evaluate('document.getElementById("start-walk").click()');
    assert.ok(await evaluate('walk.status==="active"&&!$("walk-location").open&&!mapView.allTreesVisible'));
    await settle();
    assert.deepEqual(await evaluate(`['point','radar'].map(name=>['circle-radius','circle-stroke-width']
        .reduce((sum,key)=>sum+map.getPaintProperty('uow-gps-'+name,key),0))`),[10,14]);
    await evaluate(`
        navigation.follow=true;
        userLoc={lat:UOW_CENTER[0],lng:UOW_CENTER[1],accuracy:4,timestamp:Date.now()-8000};
        followLocation(true);
    `);
    await waitFor('navigation.lastFollow&&!map.isMoving()');
    await evaluate(`
        userLoc={...userLoc,lng:userLoc.lng+.0001,timestamp:Date.now()};
        followLocation();
    `);
    await settle();
    assert.ok(await evaluate('Math.abs(map.getBearing()-90)<1&&Math.abs(parseFloat($("map-north").style.getPropertyValue("--map-bearing"))+90)<1'));
    await evaluate('userLoc={...userLoc,lat:userLoc.lat+.00001,timestamp:Date.now()};followLocation()');
    assert.ok(await evaluate('!map.isMoving()&&Math.abs(map.getBearing()-90)<1'));
    await evaluate('$("map-north").click()');
    await settle();
    assert.ok(await evaluate('!navigation.follow&&map.getBearing()===0'));
    assert.deepEqual(errors,[]);
    console.log('Mobile fit, guided start, radar, travel bearing, jitter rejection and north reset passed.');
}finally{close();}
