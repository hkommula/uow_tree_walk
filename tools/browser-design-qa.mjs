/* Collection browser, synchronized selection and the existing walking session. */
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connectBrowser} from './cdp-client.mjs';
const c=await connectBrowser(),settle=()=>c.evaluate('new Promise(r=>setTimeout(r,750))');
const capture=async name=>writeFile(`.qa/browser-${name}.png`,Buffer.from((await c.call('Page.captureScreenshot',{format:'png'})).data,'base64'));
try{
    await c.call('Network.enable');
    await c.call('Network.setCacheDisabled',{cacheDisabled:true});
    const init=await c.call('Page.addScriptToEvaluateOnNewDocument',{source:`
        localStorage.clear();
        localStorage.setItem('uowTreeWalkWalkingPreferences',JSON.stringify({autoCentreSelection:false,arrivalThreshold:45,speed:55}));
    `});
    await c.call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});
    await c.call('Page.navigate',{url:'http://127.0.0.1:8765/?testVisits=1&browser-design-qa'});
    await c.waitFor('typeof walkingReady!=="undefined"&&walkingReady&&mapView.ready&&!!map.getSource("uow-trees")',30000);
    await c.call('Page.removeScriptToEvaluateOnNewDocument',{identifier:init.identifier});
    await c.call('Network.setCacheDisabled',{cacheDisabled:false});
    assert.deepEqual(await c.evaluate(`(()=>{
        const saved=JSON.parse(localStorage.getItem(WALK_PREFS_KEY));
        return [walkingPreferences.autoCentreSelection,document.getElementById('auto-centre-selection').checked,saved.autoCentreSelection,saved.speed,ARRIVAL_DISTANCE];
    })()`),[true,true,true,55,30],'existing installs enable auto-centre, keep their pace, and use the fixed arrival distance');
    assert.ok(await c.evaluate('document.getElementById("home-header-slot").contains(document.getElementById("walk-trees-header"))&&document.getElementById("close-browser").getAttribute("aria-current")==="page"'));
    await c.waitFor('[...document.querySelectorAll(".campus-sprig,.welcome-logo")].every(img=>img.naturalWidth>0)');
    assert.ok(await c.evaluate(`(()=>{
        const title=document.querySelector('.walk-trees-brand h1'),sprig=document.querySelector('.campus-sprig');
        const a=sprig.getBoundingClientRect(),b=title.getBoundingClientRect();
        return sprig.currentSrc.endsWith('/icons/herbarium.svg')&&a.right<=b.left&&
            document.querySelector('.welcome-logo').currentSrc===sprig.currentSrc&&
            getComputedStyle(title,'::after').backgroundColor===getComputedStyle($('start-walk')).backgroundColor&&getComputedStyle(document.querySelector('.walk-trees-brand .eyebrow')).textTransform==='uppercase';
    })()`),'the herbarium mark appears in the shared header and Welcome');
    await c.evaluate('window.sharedHeader=document.getElementById("walk-trees-header");window.sharedNavigation=sharedHeader.querySelector(".browser-navigation")');
    const headerLayout=()=>c.evaluate(`(()=>{
        const tabs=[...sharedNavigation.querySelectorAll('button')];
        const curve=getComputedStyle(sharedNavigation,'::before');
        const compact=isSheetLayout()&&walkView==='home';
        return {
            compact,
            contour:curve.content!=='none'&&curve.maskImage.includes('tab-curve.svg'),
            selected:Number(curve.getPropertyValue('--tab-index')),
            tabs:tabs.filter(tab=>tab.offsetWidth).map(tab=>{
                const label=tab.querySelector('span'), icon=tab.querySelector('i');
                const bounds=tab.getBoundingClientRect();
                return {text:label.innerText.trim(),icon:icon.offsetWidth>0,
                    fit:tab.scrollWidth<=tab.clientWidth+1&&label.getBoundingClientRect().right<=bounds.right+1,
                    touch:bounds.height>=44&&bounds.width>=44};
            })
        };
    })()`);
    for(const [width,height,font]of [[320,640,100],[375,812,100],[430,932,100],[640,360,100],[768,1024,100],[1440,960,100],[320,640,200],[1440,960,200]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<1024});
        await c.evaluate(`document.documentElement.style.fontSize='${font}%';showHome()`);await settle();
        const state=await c.evaluate('JSON.stringify({route:currentRoute.map(t=>t.key),target:walk.target,elapsed:walk.elapsed,skipped:[...walk.skipped],visited:[...visitedStops]})');
        const header=await headerLayout();
        assert.equal(header.contour,!header.compact);
        assert.deepEqual(header.tabs.map(tab=>tab.text),header.compact?['Explore']:['Guided Walk','Explore Trees']);
        assert.ok(header.tabs.every(tab=>tab.icon&&tab.fit&&tab.touch),JSON.stringify(header));
        const home=await c.evaluate(`(()=>{const h=sharedHeader,r=h.getBoundingClientRect(),s=getComputedStyle(h.querySelector('h1'));return {font:s.fontSize,weight:s.fontWeight,colour:s.color,text:h.querySelector('h1').textContent,bounds:r.left>=0&&r.right<=visualViewport.width+1,overflow:h.scrollWidth>h.clientWidth}})()`);
        await c.evaluate('document.getElementById("browser-trees-tab").focus();document.getElementById("browser-trees-tab").click()');await settle();
        const browser=await c.evaluate(`(()=>{const h=document.getElementById('walk-trees-header'),r=h.getBoundingClientRect(),s=getComputedStyle(h.querySelector('h1'));return {font:s.fontSize,weight:s.fontWeight,colour:s.color,text:h.querySelector('h1').textContent,bounds:r.left>=0&&r.right<=visualViewport.width+1,overflow:h.scrollWidth>h.clientWidth,same:h===sharedHeader&&h.querySelector('.browser-navigation')===sharedNavigation,slot:h.parentElement.id,focus:document.activeElement.id,headings:document.querySelectorAll('#ui-panel h1').length,selected:document.querySelector('.browser-navigation [aria-current=page]').id}})()`);
        const explore=await headerLayout();
        assert.ok(explore.contour&&explore.selected===1&&explore.tabs.every(tab=>tab.icon&&tab.fit&&tab.touch),JSON.stringify(explore));
        assert.deepEqual(explore.tabs.map(tab=>tab.text),['Guided Walk','Explore Trees']);
        assert.equal(home.text,'Tree Walk');
        for(const key of ['font','weight','colour','text'])assert.equal(browser[key],home[key],key+' is shared');
        assert.ok(home.bounds&&browser.bounds&&!home.overflow&&!browser.overflow,`${width}@${font}: shared header fits`);
        assert.ok(browser.same);assert.equal(browser.slot,'browser-header-slot');assert.equal(browser.headings,1);assert.equal(browser.focus,'browser-trees-tab');assert.equal(browser.selected,'browser-trees-tab');
        await c.evaluate('document.getElementById("close-browser").focus();document.getElementById("close-browser").click()');await settle();
        assert.ok(await c.evaluate('sharedHeader.parentElement.id==="home-header-slot"&&document.querySelector(".browser-navigation [aria-current=page]").id==="close-browser"'));
        if(!header.compact)assert.equal(await c.evaluate('document.activeElement.id'),'close-browser');
        assert.equal(await c.evaluate('JSON.stringify({route:currentRoute.map(t=>t.key),target:walk.target,elapsed:walk.elapsed,skipped:[...walk.skipped],visited:[...visitedStops]})'),state,'shared header navigation preserves the walk');
        console.log(`${width}x${height}@${font}%: one shared header, matching typography, focus and unchanged walk passed.`);
    }
    await c.evaluate('document.documentElement.style.fontSize=""');await c.call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});await settle();
    await c.evaluate('document.getElementById("browser-trees-tab").click()');assert.equal(await c.evaluate('walkView'),'browse');
    await c.evaluate('selectWalkMode("full",false);showBrowser()');
    const session=await c.evaluate('JSON.stringify({route:currentRoute.map(t=>t.key),target:walk.target,elapsed:walk.elapsed,skipped:[...walk.skipped],visited:[...visitedStops]})');
    assert.equal(await c.evaluate('document.getElementById("drag-handle-container").textContent.trim()'),'');
    const blue=await c.evaluate('treeData.find(t=>t.name==="Blue Box").id');
    assert.equal(await c.evaluate('document.querySelectorAll(".tree-card").length'),49);
    const names=await c.evaluate('[...document.querySelectorAll(".card-name")].map(e=>e.textContent)');assert.deepEqual(names,[...names].sort((a,b)=>a.localeCompare(b)));
    const centreOnRow=async()=>{
        await c.evaluate(`walkingPreferences.autoCentreSelection=false;fitHomeView({animate:false});document.getElementById('card-${blue}').click()`);
        await settle();
        assert.equal(await c.evaluate('walkView'),'detail','the full row opens the reader');
        assert.ok(await c.evaluate(`(()=>{
            const tree=treeById.get(${blue}),centre=map.getCenter();
            const r=document.getElementById('map').getBoundingClientRect(), p=map.project([tree.lng,tree.lat]), padding=map.getPadding();
            return Math.abs(map.getZoom()-19)<.01&&Math.abs(centre.lng-tree.lng)<1e-7&&Math.abs(centre.lat-tree.lat)<1e-7&&
                Math.abs(p.x-(padding.left+r.width-padding.right)/2)<2&&Math.abs(p.y-(padding.top+r.height-padding.bottom)/2)<2;
        })()`),'an explicit tree-row click centres and zooms in the unobstructed map');
        await c.evaluate('walkingPreferences.autoCentreSelection=true');
    };
    await centreOnRow();
    await c.evaluate('document.getElementById("detail-back").click()');
    await c.evaluate(`document.querySelector('[data-tree-locate="${blue}"]').click()`);await settle();
    assert.equal(await c.evaluate('walkView'),'browse');assert.equal(await c.evaluate('activeTreeId'),blue);
    assert.equal(await c.evaluate('document.querySelectorAll(".tree-row[data-selected=true]").length'),1);
    assert.ok(await c.evaluate(`document.getElementById('card-${blue}').getAttribute('aria-pressed')==='true'`));
    await c.waitFor('mapView.selectedId===activeTreeId&&!mapView.focusLabel.hidden');
    assert.ok(await c.evaluate('mapView.focusLabel.textContent===activeTree.name&&!mapView.focusLabel.querySelector("img, i")'));
    assert.ok(await c.evaluate(`document.getElementById('card-${blue}').querySelector('img.card-thumb')?.src.endsWith('.webp')`),'tree row keeps its photo');
    await c.evaluate('stopsList.scrollTop=stopsList.scrollHeight');await settle();
    const fixed=await c.evaluate('document.getElementById("browse-controls").getBoundingClientRect().top');
    await c.evaluate('stopsList.scrollTop=0');await settle();
    assert.equal(await c.evaluate('document.getElementById("browse-controls").getBoundingClientRect().top'),fixed,'desktop list scrolls independently');
    await c.evaluate('mapView.focusLabel.click()');assert.equal(await c.evaluate('walkView'),'detail');
    assert.equal(await c.evaluate('activeTreeId'),blue);await c.evaluate('document.getElementById("detail-back").click()');assert.equal(await c.evaluate('walkView'),'browse');
    await c.evaluate(`document.getElementById('card-${blue}').click()`);assert.equal(await c.evaluate('walkView'),'detail','list details works without relying on map preview');
    await c.evaluate('document.getElementById("detail-back").click();document.getElementById("tree-search").value="baueriana";document.getElementById("tree-search").dispatchEvent(new Event("input"))');await settle();
    assert.equal(await c.evaluate('document.querySelectorAll(".tree-card").length'),1);assert.equal(await c.evaluate('document.getElementById("tree-count").textContent'),'1 tree');
    await c.evaluate('document.getElementById("tree-search").value="";document.getElementById("tree-search").dispatchEvent(new Event("input"))');await settle();
    await c.evaluate(`toggleVisited(${blue});document.querySelector('[data-filter=visited]').click()`);
    assert.equal(await c.evaluate('document.querySelectorAll(".tree-card").length'),1);assert.equal(await c.evaluate('Number(document.querySelector(".tree-card").dataset.treeId)'),blue);
    await c.evaluate(`document.querySelector('[data-filter=unvisited]').click()`);assert.equal(await c.evaluate('document.querySelectorAll(".tree-card").length'),48);
    await c.evaluate(`toggleVisited(${blue});document.querySelector('[data-filter=nearby]').click()`);
    assert.ok(await c.evaluate(`(()=>{
        const row=document.getElementById('nearby-radius-row'), select=row.querySelector('select');
        const origin=document.getElementById('nearby-origin');
        return !row.hidden&&select.value==='250'&&select.offsetHeight>=44&&
            origin.textContent==='from starting tree'&&origin.scrollWidth<=origin.clientWidth&&
            select.getBoundingClientRect().right<=origin.getBoundingClientRect().left;
    })()`),'nearby radius and its origin sit inline');
    assert.equal(await c.evaluate('document.getElementById("tree-sort").value'),'distance');assert.equal(await c.evaluate('document.getElementById("tree-sort").disabled'),true);
    const distances=await c.evaluate('[...document.querySelectorAll(".tree-card")].map(e=>walkingLeg(walkOrigin(),treeById.get(Number(e.dataset.treeId))).distance)');assert.ok(distances.every((d,i)=>d<=250&&(!i||d>=distances[i-1])));
    await c.evaluate('document.querySelector("[data-filter=all]").click();document.getElementById("tree-sort").value="route";document.getElementById("tree-sort").dispatchEvent(new Event("change"))');
    assert.deepEqual(await c.evaluate('[...document.querySelectorAll(".tree-card")].map(e=>Number(e.dataset.treeId))'),await c.evaluate('currentRoute.map(t=>t.id)'));
    assert.equal(await c.evaluate('JSON.stringify({route:currentRoute.map(t=>t.key),target:walk.target,elapsed:walk.elapsed,skipped:[...walk.skipped],visited:[...visitedStops]})'),session);
    await c.evaluate('document.getElementById("tree-sort").value="name";document.getElementById("tree-sort").dispatchEvent(new Event("change"))');
    for(const [width,height,font]of [[320,640,100],[375,812,100],[390,844,100],[430,932,100],[600,960,100],[640,360,100],[844,390,100],[768,1024,100],[1024,768,100],[1440,960,100],[320,640,200],[390,844,200],[640,360,200],[1440,960,200]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<1024});
        await c.evaluate(`document.documentElement.style.fontSize='${font}%';showBrowser();selectBrowserTree(${blue});document.querySelector('.panel-body').scrollTop=0`);await settle();
        const ui=await c.evaluate(`(()=>{const body=document.querySelector('.panel-body'),controls=[...document.querySelectorAll('#browse-controls button,#tree-search,#tree-sort,.card-details,.tree-card')].filter(e=>e.getClientRects().length);return {overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth||body.scrollWidth>body.clientWidth,targets:controls.every(e=>{const r=e.getBoundingClientRect();return r.height>=44&&r.width>=44}),selected:document.querySelectorAll('.tree-row[data-selected=true]').length,sorts:document.querySelectorAll('#tree-sort').length,half:!isSheetLayout()||sheetState==="half"&&Math.abs(uiPanel.offsetHeight-sheetHeights().half)<1}})()`);
        assert.ok(await c.evaluate(`(()=>{
            const count=document.getElementById('tree-count'), sort=document.getElementById('tree-sort');
            const a=count.getBoundingClientRect(), b=sort.getBoundingClientRect(), row=count.parentElement;
            return a.height>0&&row.contains(sort)&&a.right<=b.left&&a.top>=b.top-.5&&a.bottom<=b.bottom+.5;
        })()`),`${width}@${font}: count and sort stay on one row`);
        assert.ok(await c.evaluate(`(()=>{
            const sections=['.browser-navigation','.browse-search','#browse-controls .filters','#browser-list-meta','#stops-list'];
            const bounds=sections.map(selector=>document.querySelector(selector).getBoundingClientRect());
            return bounds.slice(1).every((next,index)=>next.top-bounds[index].bottom>=4);
        })()`),`${width}@${font}: whitespace separates browse sections`);
        assert.ok(!ui.overflow&&ui.targets&&ui.half&&ui.selected===1&&ui.sorts===1,`${width}@${font}: ${JSON.stringify(ui)}`);
        if(font===100&&[320,390,1440].includes(width))await capture(`${width}`);
        {
            await c.evaluate(`document.querySelector('[data-filter=nearby]').click()`);
            const nearby=await c.evaluate(`(()=>{
                const [count,sort,row,radius,origin]=['tree-count','tree-sort','nearby-radius-row','nearby-radius','nearby-origin'].map(id=>document.getElementById(id));
                const [a,b,d]=[count,sort,radius].map(element=>element.getBoundingClientRect());
                const line=count.parentElement.getBoundingClientRect(), handle=document.getElementById('drag-handle-container');
                const grip=handle.getBoundingClientRect(), bounds=row.getBoundingClientRect();
                const cameraSafe=!isSheetLayout() || (grip.height===24&&
                    handle.contains(document.elementFromPoint(grip.left+grip.width/2,grip.top+40)));
                const card=getComputedStyle(document.querySelector('.tree-row .card-meta'));
                const scientific=getComputedStyle(document.querySelector('.tree-row .card-sci'));
                const measure=document.createElement('canvas').getContext('2d');
                const fits=(select,options)=>{
                    const style=getComputedStyle(select);
                    measure.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
                    const available=select.clientWidth-parseFloat(style.paddingInlineStart)-parseFloat(style.paddingInlineEnd);
                    return options.every(option=>measure.measureText(option.text).width<=available+1);
                };
                return {
                    row:!row.hidden&&sort.disabled&&sort.value==='distance'&&a.right<=b.left+.5&&b.right<=bounds.left+.5&&bounds.right<=line.right+.5&&
                        Math.abs(a.top+a.height/2-d.top-d.height/2)<1&&Math.abs(b.top-d.top)<1,
                    radius:d.width>=44&&d.height>=44&&radius.getAttribute('aria-describedby')==='nearby-origin',
                    labels:fits(sort,[sort.selectedOptions[0]])&&fits(radius,[...radius.options]),
                    origin:origin.textContent==='from starting tree'&&Math.abs(bounds.right-line.right)<1&&
                        (${font}===200 || origin.scrollWidth<=origin.clientWidth+1 && origin.getBoundingClientRect().left>=d.right),
                    meta:${width}>=1024||parseFloat(card.fontSize)<parseFloat(scientific.fontSize)&&card.color!==scientific.color,
                    handle:cameraSafe,gripHeight:grip.height
                };
            })()`);
            assert.ok(nearby.row&&nearby.radius&&nearby.labels&&nearby.origin&&nearby.meta&&nearby.handle,`${width}@${font}: compact nearby row, metadata and sheet handle ${JSON.stringify(nearby)}`);
            if(font===100&&[320,390,768].includes(width))await capture(`nearby-${width}`);
            await c.evaluate(`document.querySelector('[data-filter=all]').click()`);
        }
        console.log(`${width}x${height}@${font}%: fluid browser, single sort control, selection and accessible targets passed.`);
    }
    await c.evaluate('document.documentElement.style.fontSize=""');await c.call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});await settle();
    await c.evaluate('document.getElementById("tree-sort").focus()');
    for(const width of [390,1440]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height:960,deviceScaleFactor:1,mobile:width<1024});await settle();
        assert.ok(await c.evaluate('document.activeElement===document.getElementById("tree-sort")'),'sort focus survives responsive resizing');
    }
    await c.call('Emulation.setDeviceMetricsOverride',{width:320,height:640,deviceScaleFactor:1,mobile:true});
    await c.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});await settle();
    await centreOnRow();
    await c.evaluate('document.getElementById("detail-back").click()');await settle();
    await c.evaluate('setSheetState("peek")');await settle();
    const grip=await c.evaluate(`(()=>{
        const r=dragHandleContainer.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+40;
        return {x,y,hit:dragHandleContainer.contains(document.elementFromPoint(x,y))};
    })()`);
    assert.ok(grip.hit,'the 44px grab area remains available from Peek');
    await c.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:grip.x,y:grip.y}]});
    for(const offset of [70,160,400])await c.call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:grip.x,y:grip.y-offset}]});
    await c.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await settle();
    assert.equal(await c.evaluate('uiPanel.dataset.sheetState'),'expanded','dragging from the grab area expands the sheet');
    assert.equal(await c.evaluate('getComputedStyle(document.getElementById("tree-search")).fontSize'),'14px','browse search text stays compact');
    assert.ok(await c.evaluate(`(()=>{
        const input=document.getElementById('tree-search'),style=getComputedStyle(input,'::placeholder');
        return Number(style.opacity)===.5&&Math.abs(parseFloat(style.fontSize)/parseFloat(getComputedStyle(input).fontSize)-.82)<.01;
    })()`),'placeholder is smaller and muted while typed text stays legible');
    await c.call('Emulation.setFocusEmulationEnabled',{enabled:true});
    await c.evaluate('document.getElementById("tree-search").focus({preventScroll:true})');
    assert.equal(await c.evaluate('getComputedStyle(document.getElementById("tree-search")).fontSize'),'16px','touch input uses a larger size during editing');
    await c.evaluate('document.getElementById("tree-search").blur()');
    await c.call('Emulation.setFocusEmulationEnabled',{enabled:false});
    assert.ok(await c.evaluate('document.querySelector(".panel-body").scrollWidth<=document.querySelector(".panel-body").clientWidth'));
    await c.call('Emulation.setTouchEmulationEnabled',{enabled:false});await c.call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});await settle();
    for(const [width,height,insets]of [[390,844,{top:44,bottom:34,left:0,right:0}],[844,390,{top:0,bottom:21,left:44,right:44}]]){
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await c.call('Emulation.setSafeAreaInsetsOverride',{insets});await settle();
        assert.ok(await c.evaluate(`(()=>{const body=document.querySelector('.panel-body'),p=getComputedStyle(body);return parseFloat(p.paddingLeft)>=${insets.left}&&parseFloat(p.paddingRight)>=${insets.right}&&body.scrollWidth<=body.clientWidth&&(document.body.classList.contains('browser-scroll-all')||stopsList.clientHeight>=stopsList.querySelector('.tree-row').offsetHeight)})()`),'safe-area spacing and a reachable tree list');
        await c.evaluate('document.querySelector(".panel-body").scrollTop=document.querySelector(".panel-body").scrollHeight');await settle();
        assert.ok(await c.evaluate('(()=>{const b=document.querySelector(".panel-body").getBoundingClientRect(),r=stopsList.querySelector(".tree-row:last-child").getBoundingClientRect();return r.top<b.bottom&&r.bottom>b.top})()'),'last tree stays reachable on short/notched screens');
    }
    await c.call('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,bottom:0,left:0,right:0}});await c.call('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});await settle();
    for(const theme of ['light','aerial','dark']){
        await c.evaluate(`mapView.setBasemap('${theme}')`);await c.waitFor(`mapView.ready&&mapView.basemap==='${theme}'&&map.loaded()`,30000);await settle();
        assert.ok(await c.evaluate(`activeTreeId===${blue}&&mapView.selectedId===${blue}&&walkView==='browse'&&document.querySelector('.tree-row[data-selected=true]')!==null`));
        assert.deepEqual(await c.evaluate('map.getPaintProperty("uow-route-network-line","line-dasharray")'),[2.5,2.5]);
    }
    await c.evaluate('mapView.set3D(true,false);map.easeTo({bearing:40,duration:0});void 0');await settle();
    const centre=await c.evaluate('map.getCenter().toArray()');await c.evaluate('document.getElementById("map-north").click()');await settle();
    assert.ok(Math.abs(await c.evaluate('map.getBearing()'))<.01);assert.ok((await c.evaluate('map.getCenter().toArray()')).every((v,i)=>Math.abs(v-centre[i])<1e-8),'north reset preserves geographic centre');
    await c.evaluate('mapView.set3D(false,false);findTreeOnMap(activeTree.id,false)');await settle();
    // Move the intended marker into the clear map area before native selection.
    await c.evaluate('flyToVisible([currentRoute[0].lat,currentRoute[0].lng],19,{animate:false})');await settle();
    await c.waitFor(`(()=>{
        const tree=currentRoute[0],point=map.project([tree.lng,tree.lat]),bounds=map.getContainer().getBoundingClientRect();
        return map.loaded()&&document.elementFromPoint(point.x+bounds.left,point.y+bounds.top)===map.getCanvas()&&
            map.queryRenderedFeatures(point,{layers:['uow-tree-points']}).some(feature=>Number(feature.id)===tree.id);
    })()`,10000);
    const native=await c.evaluate('(()=>{const t=currentRoute[0],p=map.project([t.lng,t.lat]),r=map.getContainer().getBoundingClientRect();return {x:p.x+r.left,y:p.y+r.top}})()');
    await c.call('Input.dispatchMouseEvent',{type:'mousePressed',...native,button:'left',clickCount:1});await c.call('Input.dispatchMouseEvent',{type:'mouseReleased',...native,button:'left',clickCount:1});await settle();
    assert.equal(await c.evaluate('walkView'),'browse');assert.ok(await c.evaluate('activeTreeId===currentRoute[0].id&&document.getElementById(`card-${activeTreeId}`).getAttribute("aria-pressed")==="true"'));
    assert.equal(await c.evaluate('locationTracker.isTracking()'),false);assert.deepEqual(c.errors,[]);
    console.log('Search, A–Z/nearest/tour order, visited filters, preview/details, native selection, compass, themes and preserved session passed.');
}finally{c.close();}
