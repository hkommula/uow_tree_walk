/* Browser permissions, persisted opt-out and the single startup watch. */
import assert from 'node:assert/strict';
import {connectBrowser} from './cdp-client.mjs';

const {call,evaluate,waitFor,close,errors}=await connectBrowser();
const origin='http://127.0.0.1:8765';
const permission=setting=>call('Browser.setPermission',{permission:{name:'geolocation'},setting,origin});
const ready=()=>waitFor('typeof walkingReady!=="undefined"&&walkingReady');
const toggle=()=>evaluate('document.getElementById("gps-toggle").click()');
let init;
try{
    await call('Network.enable');
    await call('Network.setCacheDisabled',{cacheDisabled:true});
    await call('Storage.clearDataForOrigin',{origin,storageTypes:'local_storage'});
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    init=await call('Page.addScriptToEvaluateOnNewDocument',{source:`
        window.gpsStarts=0;
        const watch=navigator.geolocation.watchPosition.bind(navigator.geolocation);
        navigator.geolocation.watchPosition=(...args)=>{window.gpsStarts++;return watch(...args);};
    `});
    await permission('denied');
    await call('Page.navigate',{url:origin+'/?startup-location-qa'});
    await ready();
    await waitFor('gpsStarts===1&&!locationTracker.isTracking()&&document.getElementById("app-status").textContent.includes("permission denied")');

    await permission('granted');
    await call('Emulation.setGeolocationOverride',{latitude:-34.406,longitude:150.879,accuracy:8});
    await call('Page.reload');await ready();
    await waitFor('gpsStarts===1&&locationTracker.getLocation()&&locationTracker.isTracking()');
    assert.equal(await evaluate('walk.status'),'preview');
    await toggle();
    assert.equal(await evaluate('localStorage.getItem("uowTreeWalkLocationEnabledV1")'),'false');
    await call('Page.reload');await ready();
    assert.equal(await evaluate('gpsStarts'),0,'the GPS switch stays off on reload');
    await evaluate('document.getElementById("map-tools-toggle").click()');
    assert.equal(await evaluate('gpsStarts'),0,'opening tools respects the opt-out');
    await evaluate('closeUtility()');
    await toggle();
    await waitFor('gpsStarts===1&&locationTracker.getLocation()&&locationTracker.isTracking()');
    assert.equal(await evaluate('localStorage.getItem("uowTreeWalkLocationEnabledV1")'),'true');
    await evaluate('document.getElementById("map-tools-toggle").click()');
    assert.equal(await evaluate('gpsStarts'),1,'tools reuse the GPS watch');
    assert.deepEqual(errors,[]);
    console.log('Location starts by default; permission denial, persisted opt-out and one-watch reuse passed.');
}finally{
    if(init)await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:init.identifier});
    await call('Browser.resetPermissions');
    close();
}
