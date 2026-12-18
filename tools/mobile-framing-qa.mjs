import assert from 'node:assert/strict';
import {connectBrowser} from './cdp-client.mjs';

const {call,evaluate,waitFor,errors,close}=await connectBrowser();
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const size=(width,height)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
const camera=()=>evaluate('[...map.getCenter().toArray(),map.getZoom(),map.getBearing(),...Object.values(map.getPadding()),map.getCanvas().height].map(v=>+v.toFixed(6))');
async function drag(state,fraction){
    const [x,y,end]=await evaluate('[innerWidth/2,uiPanel.getBoundingClientRect().top+12,innerHeight*(1-'+fraction+')+12]');
    const touch=(type,top)=>call('Input.dispatchTouchEvent',{type,touchPoints:top?[{x,y:top}]:[]});
    const before=await camera();
    await touch('touchStart',y);
    await touch('touchMove',(y+end)/2);
    await touch('touchMove',end);
    await wait(120);
    assert.deepEqual(await camera(),before,'camera moved during drag');
    await touch('touchEnd');
    await wait(900);
    assert.equal(await evaluate('sheetState'),state);
    const expected=state==='half'?await evaluate('sheetHeights().half'):await evaluate('innerHeight')*fraction;
    assert.ok(Math.abs(await evaluate('uiPanel.offsetHeight')-expected)<2);
    if(state==='expanded')assert.deepEqual(await camera(),before);
}
try{
    await size(320,568);
    await call('Browser.setPermission',{permission:{name:'geolocation'},setting:'denied'});
    const init=await call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.clear()'});
    await call('Page.navigate',{url:'http://127.0.0.1:8765/?mobile-framing'});
    await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:init.identifier});
    await waitFor('walkingReady&&mapView.ready&&!map.isMoving()&&!locationTracker.isTracking()');
    assert.ok(await evaluate('mapView.settings.basemap==="aerial"&&!mapView.settings.threeD'));
    for(const [w,h] of [[320,568],[360,740],[390,844],[430,932],[640,360],[375,812]]){
        await size(w,h);
        await wait(750);
        const result=await evaluate(`(()=>{
            const rect=uiPanel.getBoundingClientRect();
            const buttons=[...document.querySelectorAll('.map-controls button')].filter(b=>b.offsetWidth);
            return {
                overflow:uiPanel.scrollWidth-uiPanel.clientWidth,
                start:$('start-walk').getBoundingClientRect().bottom,
                controls:buttons.filter(b=>b.offsetHeight>=44&&b.offsetWidth>=44).map(b=>b.id),
                hidden:treeData.filter(t=>{
                    const p=map.project([t.lng,t.lat]);
                    return p.x<8||p.x>innerWidth-8||p.y<8||p.y>rect.top-8;
                }).length
            };
        })()`);
        console.log(w,h,result);
        assert.deepEqual(result.controls,['map-north','map-tools-toggle','gps-toggle']);
        assert.equal(result.hidden,0);
        assert.ok(result.overflow<=1);
        if(w<h)assert.ok(result.start<=h+1);
    }
    await drag('peek',.18);
    const collapsed=await camera();
    await drag('half',.45);
    const half=await camera();
    assert.notDeepEqual(half,collapsed);
    await drag('expanded',.85);
    await drag('peek',.18);
    assert.deepEqual(await camera(),collapsed);
    await evaluate('$("map-tools-toggle").click()');
    for(const tab of ['walk','map']){
        await evaluate('$("tools-'+tab+'-tab").click()');
        await wait(200);
        assert.ok(await evaluate('$("map-tools").scrollWidth<=$("map-tools").clientWidth+1'));
        assert.deepEqual(await camera(),collapsed);
    }
    await evaluate('$("tools-walk-tab").click();$("custom-welcome").click()');
    await waitFor('$("about-modal").classList.contains("show")');
    await evaluate('$("about-modal-close").click()');
    assert.ok(await evaluate('!$("map-tools").hidden&&!$("tools-walk-summary").hidden&&document.activeElement===$("custom-welcome")'));
    assert.deepEqual(await camera(),collapsed);
    await evaluate('closeUtility()');
    for(const [width,height,font] of [[375,812,100],[430,932,100],[390,844,100],[320,568,100],[320,568,200],[640,360,200]]){
        await size(width,height);
        await evaluate(`document.documentElement.style.fontSize='${font}%';scheduleLayout()`);
        await wait(450);
        await evaluate('$("map-tools-toggle").click()');
        const bounds=await evaluate(`(()=>{
            const panel=$('map-tools'),rect=el=>el.getBoundingClientRect();
            const fits=el=>el.scrollWidth<=el.clientWidth+1;
            const row=buttons=>buttons.every(button=>rect(button).width>=44&&rect(button).height>=44&&
                rect(button).top===rect(buttons[0]).top&&fits(button));
            const mapCredits=!!panel.querySelector('#tools-map .map-attribution summary');
            $('tools-walk-tab').click();
            const walk=rect(panel);
            const tabs=[...$('tools-tabs').children],actions=[...panel.querySelectorAll('.summary-actions button')];
            const count=panel.querySelector('.tools-progress-count'),estimate=panel.querySelector('.tools-ring-text');
            const ring=rect(panel.querySelector('.tools-ring')),text=rect(estimate);
            return {
                fits:fits(panel)&&fits($('tools-tabs'))&&fits(count)&&fits(estimate),
                staysOnscreen:Math.abs(walk.bottom-visualViewport.height-visualViewport.offsetTop)<1&&
                    walk.top>=rect(document.querySelector('.map-controls')).bottom,
                mapCredits,tabs:row(tabs),
                actions:actions.every((b,i)=>fits(b)&&rect(b).height>=44&&rect(b).left>ring.right&&
                    (!i||rect(b).top>=rect(actions[i-1]).bottom))&&actions.map(b=>b.textContent).join('/')==='Start walk/New walk',
                progress:Math.abs(ring.width*.92-ring.height)<1&&text.top>ring.top&&text.bottom<ring.bottom&&
                    text.left>ring.left&&text.right<ring.right&&ring.width>110,
                compact:innerWidth>innerHeight?walk.height<=innerHeight-44:walk.height<=innerHeight*.65+1
            };
        })()`);
        assert.ok(Object.values(bounds).every(Boolean),JSON.stringify({width,height,font,bounds}));
        await evaluate('closeUtility()');
    }
    await size(375,812);
    await evaluate('document.documentElement.style.fontSize="";scheduleLayout()');
    await wait(450);
    await evaluate('$("map-tools-toggle").click()');
    const beforeBasemap=await camera();
    await evaluate('mapView.setBasemap("light");true');
    await waitFor('mapView.ready&&mapView.settings.basemap==="light"');
    assert.deepEqual(await camera(),beforeBasemap);
    await evaluate('closeUtility();showBrowser();activateTree(treeData[2].id)');
    assert.ok(await evaluate('$("detail-walk").disabled'));
    await call('Browser.setPermission',{permission:{name:'geolocation'},setting:'granted'});
    const fix=await evaluate('({latitude:activeTree.lat,longitude:activeTree.lng,accuracy:4})');
    await call('Emulation.setGeolocationOverride',fix);
    await evaluate('locationTracker.start()');
    await waitFor('!$("detail-walk").disabled');
    await evaluate('$("detail-walk").click()');
    await wait(1200);
    assert.ok(await evaluate('isTreeNavigation()&&sheetState==="half"&&$("tree-gallery-image").offsetHeight>0'));
    await waitFor('navigation.follow&&navigation.lastFollow&&!map.isMoving()');
    const watch=await evaluate('locationTracker.watchId');
    const touch=(type,x)=>call('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:150}]:[]});
    await touch('touchStart',120);
    await touch('touchMove',145);
    await touch('touchMove',180);
    await touch('touchEnd');
    await waitFor('!navigation.follow&&!map.isMoving()');
    await evaluate('$("gps-toggle").click()');
    await waitFor('navigation.follow&&!map.isMoving()');
    assert.equal(await evaluate('locationTracker.watchId'),watch);
    const still=await camera();
    await evaluate('navigation.lastFollow={...userLoc,timestamp:Date.now()-8000};userLoc={...userLoc,lng:userLoc.lng+.00001,timestamp:Date.now()};followLocation()');
    await wait(850);
    assert.deepEqual(await camera(),still,'small GPS drift should leave the camera still');
    await evaluate('userLoc={...userLoc,lng:userLoc.lng+.0001,timestamp:Date.now(),speed:1};followLocation()');
    await wait(950);
    const moving=await camera();
    assert.equal(moving[2],still[2]);
    assert.ok(Math.abs(moving[3]-90)<2,'follow turns east with reliable movement');

    const openWalkTab='$("map-tools-toggle").click();$("tools-walk-tab").click()';
    await evaluate(openWalkTab);
    await evaluate('document.querySelector("[data-tools-finish]").click()');
    assert.ok(await evaluate('$("finish-walk-confirm").open'));
    await evaluate('$("finish-walk-confirm").close("finish")');
    await waitFor('walk.status==="complete"&&$("map-tools").hidden');
    await evaluate(openWalkTab);
    assert.ok(await evaluate(`document.querySelector('.tools-progress-heading h2').textContent==='Walk finished'&&
        document.querySelector('.tools-estimates').title.includes('elapsed')&&!document.querySelector('[data-tools-finish]')`));
    await evaluate('document.querySelector("#tools-walk-summary .summary-actions button:nth-child(2)").click()');
    assert.ok(await evaluate('walkView==="home"&&walk.status==="preview"&&walk.mode==="quick"'));
    await evaluate(openWalkTab+';document.querySelector("#tools-walk-summary .summary-actions button").click()');
    assert.ok(await evaluate('walk.status==="active"&&$("map-tools").hidden'));
    await evaluate('pauseWalking();selectWalkMode("quick",false)');

    await size(1440,900);
    await waitFor('!isSheetLayout()&&!$("tools-tabs").hidden');
    await evaluate(openWalkTab);
    assert.ok(await evaluate(`$("map-tools").dataset.placement==="side"&&
        document.querySelector("#tools-walk-summary [data-summary-action]").textContent==="Start walk"&&
        !document.querySelector("[data-tools-finish]")`));
    assert.deepEqual(errors,[]);
    console.log('Mobile framing passed');
}finally{
    await call('Emulation.clearGeolocationOverride');
    await call('Browser.resetPermissions');
    close();
}
