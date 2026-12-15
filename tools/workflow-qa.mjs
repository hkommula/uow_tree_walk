/* Cross-view regression checks against the local preview in an isolated browser. */
import assert from 'node:assert/strict';
import {connectBrowser} from './cdp-client.mjs';

const {call,evaluate,waitFor,errors,close}=await connectBrowser();
const origin='http://127.0.0.1:8765';
const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const size=(width,height)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});
const plan=()=>evaluate('({mode:walk.mode,status:walk.status,target:walk.target,route:currentRoute.map(t=>t.id),visits:[...discoveries]})');
const search=text=>evaluate(`$('tree-search').value=${JSON.stringify(text)};$('tree-search').dispatchEvent(new Event('input'))`);
try{
    // A previous walk saves on pagehide. Leave it before clearing this test's storage.
    await call('Page.navigate',{url:'about:blank'});
    await call('Storage.clearDataForOrigin',{origin,storageTypes:'local_storage'});
    await call('Browser.setPermission',{permission:{name:'geolocation'},setting:'denied',origin});
    await size(1440,900);
    await call('Page.navigate',{url:origin+'/?workflow-qa'});
    await waitFor('typeof walkingReady!=="undefined"&&walkingReady&&!locationTracker.isTracking()');
    await evaluate('closeAboutModal();showHome()');
    const original=await plan();
    assert.equal(original.status,'preview');
    await click('.preview-stop');
    await click('#detail-back');
    assert.ok(await evaluate('walkView==="home"&&document.activeElement.matches(".preview-stop")'));
    await size(390,844);
    await waitFor('isSheetLayout()&&!layoutTimer');
    await click('#browser-trees-tab');
    await search('NoSuchSpecies');
    await waitFor('!!document.querySelector(".empty-state+button")');
    await click('.empty-state+button');
    assert.ok(await evaluate('!searchText&&document.querySelectorAll(".tree-card").length===treeData.length'));
    await search('A');
    await evaluate('setSheetState("expanded")');
    await new Promise(resolve=>setTimeout(resolve,500));
    const row=await evaluate(`(()=>{
        const card=document.querySelectorAll('.tree-card')[18];
        card.scrollIntoView({block:'center',behavior:'instant'});
        const top=document.querySelector('.panel-body').scrollTop;
        card.click();
        return {id:card.id,top};
    })()`);
    assert.ok(row.top>0);
    await click('#detail-walk');
    assert.ok(await evaluate('$("walk-location").open'));
    await click('#cancel-walk-start');
    assert.deepEqual(await plan(),original);
    await click('#detail-walk');
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await waitFor('!$("walk-location").open');
    assert.ok(await evaluate('walkView==="detail"&&!pendingSingleTree'));
    assert.deepEqual(await plan(),original);
    await click('#detail-back');
    await waitFor('walkView==="browse"&&sheetState==="expanded"&&!layoutTimer');
    assert.equal(await evaluate('document.activeElement.id'),row.id);
    assert.equal(await evaluate('$("tree-search").value'),'A');
    const restored=await evaluate('document.querySelector(".panel-body").scrollTop');
    assert.ok(Math.abs(restored-row.top)<3,`scroll moved from ${row.top} to ${restored}`);
    await click('#map-tools-toggle');
    await click('#tools-walk-summary .summary-actions button:last-child');
    assert.ok(await evaluate('walkView==="browse"&&$("map-tools").hidden&&document.activeElement===$("map-tools-toggle")'));
    assert.deepEqual(await plan(),original);
    await call('Browser.setPermission',{permission:{name:'geolocation'},setting:'granted',origin});
    await call('Emulation.setGeolocationOverride',{latitude:-34.406,longitude:150.879,accuracy:8});
    await evaluate('locationTracker.start()');
    await waitFor('originUsesGPS()');
    await click('#close-browser');
    await evaluate('$("walk-mode").value="nearby";$("walk-mode").dispatchEvent(new Event("change"))');
    assert.ok(await evaluate('walkView==="browse"&&listFilter==="nearby"&&locationTracker.isTracking()&&$("nearby-origin").textContent==="from you"'));
    await click('#gps-toggle');
    await waitFor('!locationTracker.isTracking()&&$("nearby-origin").textContent==="from starting tree"');
    assert.deepEqual(errors,[]);
    console.log('Planner return, empty search, cancellation, reading position, Map Tools dismissal and Nearby GPS changes passed.');
}finally{
    await call('Emulation.clearGeolocationOverride');
    await call('Browser.resetPermissions');
    close();
}
