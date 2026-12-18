import assert from 'node:assert/strict';
import {connectBrowser} from './cdp-client.mjs';

const {call,evaluate,waitFor,errors,close}=await connectBrowser();
const click=id=>evaluate(`document.getElementById("${id}").click()`);
const settle=()=>evaluate('new Promise(resolve=>setTimeout(resolve,850))');
try{
    const init=await call('Page.addScriptToEvaluateOnNewDocument',{source:`
        localStorage.clear();
        navigator.geolocation.watchPosition=()=>123;
        localStorage.setItem('uowTreeWalkLocationEnabledV1','false');
    `});
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await call('Page.navigate',{url:'http://127.0.0.1:8765/?tree-navigation'});
    await waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready');
    await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:init.identifier});
    await evaluate('mapView.useCampusStyle();showBrowser();activateTree(treeData.find(t=>t.name==="Blue Box").id)');
    assert.ok(await evaluate('$("detail-walk").disabled'));
    await evaluate('locationTracker.start();locationTracker.options.onLocationFound({...activeTree,accuracy:5,timestamp:Date.now()});true');
    await click('detail-walk');
    await evaluate('locationTracker.stop()');
    assert.ok(await evaluate('isTreeNavigation()&&walk.mode==="single"&&$("detail-back").title==="Exit navigation"'));
    for(const [width,height,font] of [[390,844,100],[320,568,100],[640,360,100],[320,640,200],[800,1024,100],[1440,900,100]]){
        await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});
        await evaluate(`document.documentElement.style.fontSize="${font}%";scheduleLayout()`);
        await settle();
        const result=await evaluate(`(()=>{
            const visible=id=>!!$(id).getClientRects().length;
            const exit=$('detail-back').getBoundingClientRect(),panel=uiPanel.getBoundingClientRect();
            const image=$('tree-gallery-image').getBoundingClientRect(),heart=$('tree-favourite').getBoundingClientRect();
            return {
                metrics:$('tree-navigation').contains($('nav-distance'))&&$('nav-distance').querySelectorAll('.symbol-metric').length===2,
                status:visible('nav-guidance')&&$('nav-guidance').textContent.includes('GPS off'),
                exit:exit.width>=44&&exit.height>=44&&$('detail-back').contains(document.elementFromPoint(exit.x+exit.width/2,exit.y+exit.height/2)),
                map:isSheetLayout()?panel.height<=innerHeight*.65+1:panel.width<innerWidth*.5,
                details:visible('bv-'+walk.target)&&!!document.querySelector('.detail-sci').textContent&&image.height>0&&heart.bottom<=image.top,
                compact:['walk-strip','finish-walk','walk-menu-toggle','detail-walk','detail-next','detail-previous','detail-mini-coords'].every(id=>!visible(id)),
                fits:document.documentElement.scrollWidth<=innerWidth&&$('tree-navigation').scrollWidth<=$('tree-navigation').clientWidth+1&&document.querySelector('.detail-scroll').clientHeight>0
            };
        })()`);
        assert.ok(Object.values(result).every(Boolean),`${width} at ${font}%: ${JSON.stringify(result)}`);
    }
    await click('tree-gallery-image');
    await waitFor('$("lightbox").style.display==="flex"');
    await evaluate('closeLightbox()');
    await click('detail-back');
    assert.ok(await evaluate('$("finish-walk-confirm").open'));
    await evaluate('$("finish-walk-confirm").close("cancel")');
    await settle();
    assert.ok(await evaluate('isTreeNavigation()'));
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await settle();
    await evaluate('setSheetState("peek")');
    await settle();
    assert.ok(await evaluate('!$("tree-favourite").offsetWidth&&$("expand-reader").offsetWidth>=44&&$("peek-name").offsetWidth>0&&$("peek-name").textContent===targetTree().name&&$("walk-strip").hidden'));
    await evaluate(`locationTracker.start();window.cardFix=(offset,accuracy,age)=>{
        const target=targetTree();
        userLoc={lat:target.lat+offset,lng:target.lng,accuracy,timestamp:Date.now()-age};
        handleWalkingLocation(userLoc,false);
    };
    cardFix(0,90,8000);cardFix(0,5,6000);cardFix(0,5,3500);`);
    assert.ok(await evaluate('!navigation.arrivalId&&!visitedStops.size'));
    await evaluate('cardFix(0,5,1000)');
    await settle();
    assert.ok(await evaluate(`sheetState==="half"&&$("nav-guidance").textContent==="Arrived"&&
        !$("nav-distance").offsetWidth&&!visitedStops.size&&$("arrival").hidden&&$("walk-strip").hidden`));
    await evaluate('cardFix(.0008,6,0)');
    assert.ok(await evaluate('!navigation.arrivalId&&$("nav-distance").offsetWidth>0&&!visitedStops.size'));
    await click('bv-'+await evaluate('walk.target'));
    assert.ok(await evaluate('!discoveries.size&&$("bv-"+walk.target).disabled'));
    await evaluate('cardFix(0,5,0)');
    await click('bv-'+await evaluate('walk.target'));
    assert.ok(await evaluate('walk.status==="complete"&&discoveries.size===1&&walkView==="browse"'));
    await evaluate('selectWalkMode("single",false,[treeData[1]]);startWalking()');
    await click('detail-back');
    await evaluate('$("finish-walk-confirm").close("finish")');
    await waitFor('walk.status==="complete"&&walkView==="browse"');
    assert.ok(await evaluate('discoveries.size===1&&$("nav-tree").contains($("nav-distance"))'));
    assert.deepEqual(errors,[]);
    console.log('Unified tree card, six layouts, gallery, exit, arrival, departure and manual visit passed.');
}finally{close();}
