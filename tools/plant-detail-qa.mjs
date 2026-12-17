/* Focus-label placement, single-photo reader, tabs and pinned reading controls. */
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connectBrowser} from './cdp-client.mjs';
const c=await connectBrowser(),settle=()=>c.evaluate('new Promise(r=>setTimeout(r,700))');
const capture=async name=>writeFile(`.qa/plant-${name}.png`,Buffer.from((await c.call('Page.captureScreenshot',{format:'png'})).data,'base64'));
const clearGallery=()=>c.evaluate(`(()=>{
    const elements=[...document.querySelectorAll('.tree-hero,.popup-img-wrap,.popup-img-hi,.image-fallback')];
    return elements.length>=3&&elements.every(element=>[null,'::before','::after'].every(pseudo=>{
        const style=getComputedStyle(element,pseudo);
        return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage==='none'&&style.boxShadow==='none';
    }));
})()`);
const controls=()=>c.evaluate(`(()=>{const body=document.querySelector('.panel-body'),nav=document.querySelector('.detail-nav').getBoundingClientRect(),actions=document.querySelector('.detail-footer'),footer=actions.getBoundingClientRect(),scroll=document.querySelector('.detail-scroll'),r=scroll.getBoundingClientRect(),b=body.getBoundingClientRect(),style=getComputedStyle(actions);return {nav:nav.top,footer:footer.bottom,gap:footer.top-nav.bottom,inside:nav.top>=b.top-1&&footer.bottom<=b.bottom+1,overflow:body.scrollWidth>body.clientWidth||scroll.scrollWidth>scroll.clientWidth,clear:r.top>=nav.bottom-1&&r.bottom<=footer.top+1,background:style.backgroundColor,shadow:style.boxShadow,buttons:[...document.querySelectorAll('.detail-footer button')].filter(e=>e.getClientRects().length).map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:r.width,h:r.height}})}})()`);
try{
    await c.call('Network.enable');
    await c.call('Network.setCacheDisabled',{cacheDisabled:true});
    const init=await c.call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.clear()'});
    await c.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await c.call('Page.navigate',{url:'http://127.0.0.1:8765/?plant-detail'});
    await c.waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready',30000);
    await c.call('Page.removeScriptToEvaluateOnNewDocument',{identifier:init.identifier});
    await c.call('Network.setCacheDisabled',{cacheDisabled:false});
    assert.equal(await c.evaluate('document.querySelector("link[rel=icon]").getAttribute("href")'),'data:,');
    for(const [width,height,font]of [[320,640,100],[375,812,100],[390,844,100],[430,932,100],[500,900,100],[600,960,100],[640,360,100],[844,390,100],[768,1024,100],[1440,960,100],[320,640,200],[390,844,200],[640,360,200],[1440,960,200]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<900});
        await c.evaluate(`document.documentElement.style.fontSize='${font}%';closeUtility();showBrowser();activateTree(treeData[0].id);if(isSheetLayout())setSheetState('expanded');selectPlantTab('overview');document.querySelector('.detail-scroll').scrollTop=0`);await settle();
        // Check pinned controls only after the viewport and sheet finish resizing.
        await c.waitFor('!layoutTimer&&!framing.settling&&(!isSheetLayout()||Math.abs(uiPanel.offsetHeight-sheetHeights()[sheetState])<1)');
        const before=await controls();assert.ok(before.inside&&!before.overflow&&before.gap>=40,`${width}@${font}: ${JSON.stringify(before)}`);
        assert.ok(before.clear,'reading content stays above the actions');assert.equal(before.background,'rgba(0, 0, 0, 0)');assert.equal(before.shadow,'none');
        for(const b of before.buttons)assert.ok(b.w>=44&&b.h>=44,'minimum touch size');
        for(let i=0;i<before.buttons.length;i++)for(let j=i+1;j<before.buttons.length;j++){
            const a=before.buttons[i],b=before.buttons[j];assert.ok(Math.min(a.right,b.right)-Math.max(a.x,b.x)<=1||Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)<=1,'footer buttons do not overlap');
        }
        assert.equal(await c.evaluate('document.querySelectorAll(".detail-title").length'),1);
        assert.ok(await c.evaluate(`(()=>{
            if(isSheetLayout()){
                const controls=['tree-favourite','detail-back','fold-reader','detail-previous','detail-next','detail-share'];
                return controls.every(id=>$(id).offsetWidth>=44&&$(id).offsetHeight>=44);
            }
            const nav=document.querySelector('.detail-nav'),gps=document.getElementById('detail-mini-coords').getBoundingClientRect();
            const arrows=[...nav.querySelectorAll('.tree-stepper button')].map(button=>button.getBoundingClientRect());
            return !document.querySelector('.detail-map')&&arrows.length===2&&arrows.every(box=>box.width>=44&&box.height>=44&&
                Math.abs(box.top+box.height/2-gps.top-gps.height/2)<1&&box.left>=gps.right-.5)&&arrows[1].right<=nav.getBoundingClientRect().right;
        })()`),'compact arrows share the GPS row and retain their touch targets');
        assert.ok(await c.evaluate('document.querySelector(".panel-header").getClientRects().length===0'), 'reading omits the repeated walk heading and statistics');
        assert.equal(await c.evaluate('getComputedStyle(uiPanel).backgroundColor'),await c.evaluate('isSheetLayout()')?'rgb(255, 255, 255)':'rgb(25, 39, 52)');
        assert.equal(await c.evaluate('getComputedStyle(uiPanel).backdropFilter'),'none');
        assert.ok(await c.evaluate('[...document.querySelectorAll(".tree-family,.feature-info")].every(e=>getComputedStyle(e).backdropFilter==="none")'),'the reading sections remain flat');
        const mobileReader=await c.evaluate('isSheetLayout()');
        assert.equal(await c.evaluate('!document.getElementById("detail-share").hidden'),mobileReader||width>=1024);
        assert.ok(await c.evaluate('document.querySelector("#detail-walk .lucide-footprints")?.getClientRects().length'));
        if(mobileReader){
            assert.ok(await c.evaluate(`(()=>{
                const family=document.querySelector('.detail-family-inline'),features=document.querySelector('.feature-info');
                const buttons=[document.getElementById('detail-walk'),document.querySelector('.popup-btns button'),document.getElementById('detail-share')];
                const [walk,visit,share]=buttons.map(button=>button.getBoundingClientRect());
                const oneLine=buttons.every(button=>{
                    const label=[...button.querySelectorAll('span')].find(span=>span.getClientRects().length);
                    if(!label)return !!button.getAttribute('aria-label')&&!!button.querySelector('i').getClientRects().length;
                    const range=document.createRange();range.selectNodeContents(label);
                    const text=range.getBoundingClientRect(),bounds=button.getBoundingClientRect();
                    return range.getClientRects().length===1&&text.left>=bounds.left-.5&&text.right<=bounds.right+.5;
                });
                return family.getClientRects().length>0&&family.textContent.includes('· '+activeTree.family)&&
                    getComputedStyle(document.querySelector('.detail-sci')).fontStyle==='italic'&&
                    !document.querySelector('.tree-family').getClientRects().length&&getComputedStyle(features).backgroundColor==='rgba(0, 0, 0, 0)'&&
                    [walk,visit].every(rect=>rect.width>=44&&rect.height>=44&&Math.abs(walk.top-rect.top)<1)&&
                    Math.abs(walk.width-visit.width)<1&&oneLine&&walk.right<visit.left&&share.width>=44&&share.height>=44&&buttons[2].closest('.reader-extras')&&
                    buttons[0].querySelector('.lucide-footprints').getBoundingClientRect().width>0&&
                    getComputedStyle(buttons[0]).backgroundColor!=='rgba(0, 0, 0, 0)'&&
                    getComputedStyle(buttons[1]).backgroundColor!==getComputedStyle(buttons[0]).backgroundColor;
            })()`),`${width}@${font}: compact action row, single-line labels and secondary toolbar`);
        }else{
            assert.equal(await c.evaluate('getComputedStyle(document.getElementById("plant-tab-overview"),"::after").backgroundColor'),'rgb(183, 209, 190)');
            assert.equal(await c.evaluate('document.getElementById("detail-walk").parentElement.className'),width>=1024?'detail-primary-actions':'detail-walk-slot');
        }
        assert.ok(await c.evaluate(`(()=>{
            const tile=document.querySelector('#tree-gallery-image');
            return tile.offsetHeight>=44&&tile.querySelectorAll('img').length===1&&
                getComputedStyle(tile.querySelector('img')).objectFit==='cover'&&
                getComputedStyle(document.querySelector('.detail-nav')).backgroundColor==='rgba(0, 0, 0, 0)';
        })()`),'one cropped image and a transparent reading header');
        assert.ok(await c.evaluate('document.querySelector(".tree-family").textContent.includes(activeTree.family)&&document.querySelector(".identifying-features").textContent===activeTree.features'));
        await c.evaluate('document.querySelector(".detail-scroll").scrollTop=document.querySelector(".detail-scroll").scrollHeight');await settle();
        const after=await controls();assert.ok(Math.abs(after.nav-before.nav)<1&&Math.abs(after.footer-before.footer)<1,`${width}@${font}: pinned controls moved ${JSON.stringify({before,after})}`);
        assert.ok(after.clear,'scrolling never runs underneath the action row');
        await c.evaluate('selectPlantTab("resources",true)');await settle();
        assert.ok(await c.evaluate('document.getElementById("plant-overview").hidden&&!document.getElementById("plant-resources").hidden'));
        assert.equal(await c.evaluate('document.querySelectorAll(".plant-resource").length'),await c.evaluate('activeTree.moreInfo.length+1'));
        assert.ok(await c.evaluate('[...document.querySelectorAll(".plant-resource")].every(a=>a.target==="_blank"&&a.rel.includes("noopener")&&a.querySelector("strong"))'));
        const tabs=await c.evaluate('[...document.querySelectorAll(".plant-tabs button")].map(b=>b.getBoundingClientRect().width)');
        assert.ok(tabs.every(width=>width>=44));
        if(!mobileReader)assert.ok(Math.abs(tabs[0]-tabs[1])<1);
        await c.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Home',code:'Home',windowsVirtualKeyCode:36});
        await c.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Home',code:'Home',windowsVirtualKeyCode:36});
        assert.equal(await c.evaluate('treeDetailTab'),'overview');
        if(width===390&&font===100){await c.evaluate('document.querySelector(".detail-scroll").scrollTop=0');await settle();await capture('overview');await c.evaluate('selectPlantTab("resources")');await settle();await capture('resources');}
        console.log(`${width}x${height}@${font}%: resource controls, action layout, touch targets and reading viewport passed.`);
    }
    await c.call('Emulation.setDeviceMetricsOverride',{width:700,height:320,deviceScaleFactor:1,mobile:true});
    await c.evaluate('document.documentElement.style.fontSize="";scheduleLayout()');
    await settle();
    assert.ok(await c.evaluate(`(()=>{
        const actions=document.querySelector('.detail-inline-actions .detail-primary-actions');
        const buttons=[...actions.querySelectorAll('button')].map(button=>button.getBoundingClientRect());
        return buttons.length===2&&buttons.every(button=>button.width>=44&&button.height>=44&&button.top===buttons[0].top);
    })()`),'short landscape keeps both primary controls in the inline row');
    for(const [width,height,font,overflow] of [[1280,800,100,false],[1440,960,100,false],[1024,500,100,true],[1700,900,200,true]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
        await c.evaluate(`document.documentElement.style.fontSize='${font}%';showBrowser();activateTree(treeData[0].id,{locate:true})`);
        await settle();
        const layout=await c.evaluate(`(()=>{
            const rect=selector=>document.querySelector(selector).getBoundingClientRect();
            const panel=rect('#ui-panel'),body=getComputedStyle(document.querySelector('.panel-body'));
            const before=rect('#detail-back'),gps=rect('#detail-mini-coords'),prev=rect('#detail-previous'),next=rect('#detail-next');
            const scroll=document.querySelector('.detail-scroll'),photo=rect('#tree-gallery-image'),tabs=rect('.plant-tabs');
            const overview=rect('#plant-tab-overview'),resources=rect('#plant-tab-resources');
            const family=rect('.tree-family'),features=rect('.feature-info'),footer=rect('.detail-footer');
            const actions=[...document.querySelectorAll('.detail-primary-actions button')],buttons=actions.map(button=>button.getBoundingClientRect());
            const centre=r=>r.top+r.height/2;
            const geometry={
                width:panel.width,padding:parseFloat(body.paddingTop),overflow:scroll.scrollHeight>scroll.clientHeight+1,
                backSize:parseFloat(getComputedStyle(document.getElementById('detail-back')).fontSize),
                backContrast:getComputedStyle(document.getElementById('detail-back')).backgroundColor,
                blankBelow:visualViewport.height-panel.bottom,navigation:[gps,prev,next].every(r=>Math.abs(centre(r)-centre(before))<1)&&
                    before.right<=gps.left&&gps.right<=prev.left&&prev.right<=next.left,
                photoAndTabsFill:Math.abs(photo.width-scroll.clientWidth)<1&&Math.abs(tabs.width-photo.width)<1&&
                    Math.abs(overview.width-resources.width)<1,
                informationGap:features.top-family.bottom,
                informationAligned:['.tree-family','.feature-info'].every(s=>Math.abs(rect(s+' h3>span').left-rect(s+' p').left)<1),
                actionRow:buttons.length===3&&buttons.every((r,i)=>r.height>=44&&r.width>=44&&Math.abs(centre(r)-centre(buttons[0]))<1&&
                    (i===0||buttons[i-1].right<r.left))&&actions.every(button=>button.scrollWidth<=button.clientWidth),
                visitAfterScroll:Math.abs(footer.top-scroll.getBoundingClientRect().bottom)<1,
                divider:getComputedStyle(document.querySelector('.detail-footer')).borderTopWidth,
                gloss:getComputedStyle(document.getElementById('ui-panel')).backgroundImage,
                mapClear:map.getContainer().getBoundingClientRect().left+map.getPadding().left>=panel.right
            };
            const start=before.top,finish=footer.top;
            scroll.scrollTop=scroll.scrollHeight;
            geometry.scrollsInPlace=scroll.scrollTop>0&&rect('#detail-back').top===start&&rect('.detail-footer').top===finish;
            scroll.scrollTop=0;
            return geometry;
        })()`);
        const previousWidth=Math.min(Math.max(560,Math.min(width*.42,620)),width*.54);
        assert.ok(Math.abs(layout.width-previousWidth*.85)<1&&layout.padding>=20&&layout.padding<=24,JSON.stringify(layout));
        assert.equal(layout.backSize,14*font/100);
        assert.notEqual(layout.backContrast,'rgba(0, 0, 0, 0)');
        assert.equal(layout.overflow,overflow,JSON.stringify(layout));
        assert.equal(layout.scrollsInPlace,overflow,JSON.stringify(layout));
        assert.ok(overflow||layout.blankBelow>60,'the desktop reader ends at its content');
        assert.ok(layout.navigation&&layout.photoAndTabsFill&&layout.informationAligned&&layout.actionRow&&layout.visitAfterScroll&&layout.mapClear,JSON.stringify(layout));
        assert.equal(layout.divider,'1px');
        assert.match(layout.gloss,/linear-gradient/);
        if(font===100)assert.ok(layout.informationGap>=12&&layout.informationGap<=16,JSON.stringify(layout));
        if(width===1440){
            await capture('desktop-overview');
            await c.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
            assert.equal(await c.evaluate('getComputedStyle(uiPanel).backgroundImage'),'none');
            await c.call('Emulation.setEmulatedMedia',{features:[]});
        }
        console.log(`${width}x${height}@${font}%: desktop card sizing, navigation, aligned content, map clearance and scroll passed.`);
    }
    await c.evaluate('document.documentElement.style.fontSize=""');
    const routeState=()=>c.evaluate('({order:currentRoute.map(tree=>tree.key),target:walk.target,visited:[...visitedStops]})');
    await c.evaluate('startWalking();activateTree(treeData[2].id);selectPlantTab("resources");');
    const routeBeforeShare=await routeState(),sharedKey=await c.evaluate('activeTree.key');
    await c.evaluate(`(()=>{
        Object.defineProperty(navigator,'share',{configurable:true,value:data=>{window.nativeShare=data;return Promise.resolve();}});
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:value=>{window.copiedTreeLink=value;return Promise.resolve();}}});
        document.getElementById('detail-share').click();
    })()`);
    const shared=await c.evaluate('window.nativeShare');
    assert.equal(new URL(shared.url).searchParams.get('tree'),sharedKey);
    assert.match(shared.title,/Tree Walk/);
    await c.evaluate(`Object.defineProperty(navigator,'share',{configurable:true,value:()=>Promise.reject(new DOMException('Cancelled','AbortError'))});
        document.getElementById('detail-share').click();`);
    assert.ok(await c.evaluate('!window.copiedTreeLink'));
    await c.evaluate(`Object.defineProperty(navigator,'share',{configurable:true,value:undefined});document.getElementById('detail-share').click();`);
    await c.waitFor('document.getElementById("app-status").textContent==="Tree link copied."');
    assert.equal(await c.evaluate('window.copiedTreeLink'),shared.url);
    await c.evaluate(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new DOMException('Denied','NotAllowedError'))}});
        const shareButton=document.getElementById('detail-share');shareButton.focus();shareButton.click();`);
    await c.waitFor('document.getElementById("tree-share-dialog").open');
    assert.equal(await c.evaluate('document.getElementById("tree-share-link").value'),shared.url);
    await c.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await c.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    assert.ok(await c.evaluate('!document.getElementById("tree-share-dialog").open&&document.activeElement.id==="detail-share"'));
    assert.deepEqual(await routeState(),routeBeforeShare);
    await c.evaluate('activateTree(treeData[0].id)');
    await c.call('Page.navigate',{url:shared.url});
    await c.waitFor(`typeof activeTree!=="undefined"&&activeTree?.key===${JSON.stringify(sharedKey)}&&walkView==="detail"`,30000);
    assert.deepEqual(await routeState(),routeBeforeShare);
    assert.ok(await c.evaluate('!new URLSearchParams(location.search).has("tree")'));
    console.log('Native Share, clipboard, selectable link, and shared tree restoration passed.');
    await c.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await c.evaluate('startWalking();activateTree(treeData[0].id)');
    await c.waitFor('document.querySelector(".popup-img-hi").naturalWidth>0');
    const mobileRoute=await routeState();
    await c.evaluate(`Object.defineProperty(navigator,'share',{configurable:true,value:undefined});
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:value=>{window.mobileTreeLink=value;return Promise.resolve();}}});
        document.getElementById('detail-share').click();`);
    await c.waitFor('!!window.mobileTreeLink');
    assert.equal(new URL(await c.evaluate('window.mobileTreeLink')).searchParams.get('tree'),await c.evaluate('activeTree.key'));
    assert.deepEqual(await routeState(),mobileRoute);
    await c.evaluate('showStatus("",true)');
    assert.ok(await clearGallery(),'cropped preview has clear edges');
    const readerState=()=>c.evaluate('(()=>{const scroller=document.querySelector(".detail-scroll");return {tree:activeTreeId,scroll:scroller.scrollTop,target:walk.target,status:walk.status}})()');
    await c.evaluate('document.querySelector(".detail-scroll").scrollTop=21;document.getElementById("tree-gallery-image").focus({preventScroll:true});');
    const readerBefore=await readerState();
    assert.equal(readerBefore.status,'active');
    await c.evaluate('document.getElementById("tree-gallery-image").click()');
    await c.waitFor('lightbox.style.display==="flex"&&!lightboxImage.hidden&&lightboxImage.complete');
    assert.equal(await c.evaluate('lightboxImage.currentSrc===new URL(activeTree.img,document.baseURI).href'),true,'lightbox opens the supplied original poster');
    const fits=()=>c.evaluate('(()=>{const i=lightboxImage,r=i.getBoundingClientRect(),s=lightboxStage.getBoundingClientRect();return getComputedStyle(i).objectFit==="contain"&&r.left>=s.left-1&&r.right<=s.right+1&&r.top>=s.top-1&&r.bottom<=s.bottom+1&&Math.abs(r.width/r.height-i.naturalWidth/i.naturalHeight)<.01})()');
    assert.ok(await fits());
    await c.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    const centre=await c.evaluate('(()=>{const r=lightboxImage.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()');
    const touches=(spread,offset=0)=>[{id:1,x:centre.x-spread+offset,y:centre.y},{id:2,x:centre.x+spread+offset,y:centre.y}];
    await c.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touches(25)});
    await c.call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touches(80)});
    await c.call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touches(80,30)});
    await c.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.ok(await c.evaluate('imageTransform.scale>2&&Math.abs(imageTransform.x)>10'),'pinch zooms and moving both fingers pans');
    await c.evaluate('resetImageTransform()');
    for(const [width,height] of [[640,360],[768,1024],[1440,960],[390,844]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});
        await settle();
        assert.ok(await fits(),`original fits ${width}×${height} without distortion`);
    }
    await c.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await c.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    assert.deepEqual(await readerState(),readerBefore);
    assert.ok(await c.evaluate('lightbox.style.display==="none"&&document.activeElement.id==="tree-gallery-image"'));
    await c.call('Emulation.setTouchEmulationEnabled',{enabled:false});
    await c.evaluate('openLightbox();lightboxStage.click();findTreeOnMap(activeTree.id,false)');await settle();
    assert.equal(await c.evaluate('lightbox.style.display'),'none','outside click dismisses the viewer');
    await c.waitFor('!framing.settling&&!map.isMoving()&&Math.abs(map.getZoom()-19)<.01');
    const state=await c.evaluate('({route:currentRoute.map(t=>t.key),visited:[...visitedStops],target:walk.target})');
    await c.evaluate('showStatus("",true)');
    const mapBottom=await c.evaluate('uiPanel.getBoundingClientRect().top');
    const panTree=async(x,y)=>{
        await c.evaluate(`(()=>{const p=map.project([activeTree.lng,activeTree.lat]);map.panBy([p.x-${x},p.y-${y}],{duration:0})})()`);
        await settle();
    };
    const locationY=await c.evaluate('$("gps-toggle").getBoundingClientRect().top+22');
    await panTree(374,locationY);
    await c.waitFor('!mapView.labelFrame&&!map.isMoving()');
    assert.ok(await c.evaluate('mapView.focusLabel.hidden'),'the pill hides when the location control covers its only available side');
    await c.evaluate('document.querySelector(".map-controls").style.visibility="hidden"');
    for(const [x,y]of [[16,16],[374,16],[16,mapBottom-32],[374,mapBottom-32],[195,210]]){
        await panTree(x,y);
        const pill=await c.evaluate(`(()=>{
            const button=mapView.focusLabel,r=button.firstElementChild.getBoundingClientRect(),
                anchor=map.project([activeTree.lng,activeTree.lat]),origin=map.getContainer().getBoundingClientRect();
            return {hidden:button.hidden,left:r.left,right:r.right,top:r.top,bottom:r.bottom,centred:Math.abs(r.top+r.height/2-origin.top-anchor.y)<1};
        })()`);
        assert.ok(!pill.hidden&&pill.left>=0&&pill.right<=390&&pill.top>=0&&pill.bottom<=mapBottom&&pill.centred,JSON.stringify({x,y,pill}));
    }
    await c.evaluate('document.querySelector(".map-controls").style.visibility=""');
    await c.evaluate('findTreeOnMap(activeTree.id,false)');await settle();
    await c.evaluate('mapView.focusLabel.click()');assert.deepEqual(await c.evaluate('({route:currentRoute.map(t=>t.key),visited:[...visitedStops],target:walk.target})'),state,'label click preserves walk');
    for(const mode of ['light','aerial','dark']){
        await c.evaluate(`mapView.setBasemap('${mode}')`);await c.waitFor(`mapView.ready&&mapView.basemap==='${mode}'`);await settle();
        await c.evaluate('activateTree(activeTreeId)');
        assert.ok(await clearGallery(),`${mode}: transparent gallery, image and pseudo-elements`);
        assert.ok(await c.evaluate(`(()=>{
            const tile=document.querySelector('.popup-img-wrap'),style=getComputedStyle(tile);
            return style.borderRadius==='5px'&&style.overflow==='hidden'&&getComputedStyle(tile.firstElementChild).objectFit==='cover';
        })()`),`${mode}: rounded photo crop is preserved`);
        await c.evaluate(`(()=>{
            const img=document.querySelector('.popup-img-hi');
            img.dataset.fallback='true';img.dispatchEvent(new Event('error'));
        })()`);
        assert.equal(await c.evaluate('document.querySelector(".popup-img-wrap .image-fallback").textContent'),'Photo unavailable');
        assert.ok(await clearGallery(),`${mode}: transparent unavailable-image placeholder`);
        await c.evaluate('activateTree(activeTreeId)');
        assert.equal(await c.evaluate('document.querySelectorAll(".tree-focus-label").length'),1);
        assert.equal(await c.evaluate('mapView.focusLabel.querySelector(".focus-label-name").textContent'),await c.evaluate('activeTree.name'));
    }
    await c.waitFor('map.loaded()&&!map.isMoving()&&!layoutTimer&&!mapView.paddingFrame&&!mapView.annotationsPending&&!mapView.annotationFrame&&!mapView.annotationTimer&&!mapView.labelFrame',30000);
    await settle();
    const idle=await c.evaluate(`new Promise(resolve=>{
        const calls=[],original=mapView.updateFocusLabel;
        mapView.updateFocusLabel=function(...args){calls.push(new Error().stack.split('\\n')[2]);return original.apply(this,args);};
        setTimeout(()=>{mapView.updateFocusLabel=original;resolve(calls)},1200);
    })`);
    assert.ok(idle.length<=1,`focused label keeps updating while idle: ${idle.join(', ')}`);
    await c.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
    assert.equal(await c.evaluate('getComputedStyle(uiPanel).backgroundColor'),'rgb(255, 255, 255)');
    assert.equal(await c.evaluate('getComputedStyle(uiPanel).backdropFilter'),'none');
    await c.call('Emulation.setEmulatedMedia',{features:[]});
    await c.evaluate('showHome()');assert.ok(await c.evaluate('!!document.querySelector("#route-estimate .lucide-footprints")'));
    assert.equal(await c.evaluate('getComputedStyle(uiPanel).backgroundColor'),'rgb(255, 255, 255)','mobile home uses the light reader surface');
    await c.evaluate('showBrowser()');assert.ok(await c.evaluate('[...document.querySelectorAll(".tree-card")].every(e=>e.querySelector(".card-meta .lucide-footprints"))'));
    await c.evaluate('startWalking()');assert.ok(await c.evaluate('!!document.querySelector("#nav-distance .lucide-footprints")'));
    await c.evaluate('openWalkingDetails();userLoc={lat:UOW_CENTER[0],lng:UOW_CENTER[1],accuracy:5,timestamp:Date.now()};updateDetailMiniCoords(activeTree)');
    assert.ok(await c.evaluate('!!document.querySelector("#detail-mini-coords .lucide-footprints")'));
    assert.ok(await c.evaluate('document.querySelector("#stat-dist").parentElement.querySelector(".lucide-footprints")!==null'));
    await c.evaluate('userLoc=null;showWalkSummary()');assert.ok(await c.evaluate('!!document.querySelector("#walk-summary .lucide-footprints")'));
    await c.evaluate('document.getElementById("map-tools-toggle").click();$("tools-walk-tab").click()');
    assert.ok(await c.evaluate('!!document.querySelector(".tools-progress-estimate .lucide-footprints")'));
    assert.ok(await c.evaluate('getComputedStyle(document.querySelector(".tools-progress-estimate .lucide-footprints")).maskImage.includes("icons/footprints.svg")'));
    assert.ok(await c.evaluate('fetch("src/icons/footprints.svg").then(r=>r.ok)'));
    assert.equal(await c.evaluate('locationTracker.isTracking()'),false);
    assert.deepEqual(c.errors,[]);console.log('Single cropped preview, full original, pinch and pan, fitted viewports, dismissal and active walk preservation passed.');
}finally{c.close();}
