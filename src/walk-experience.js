/* Walking session UI; routing stays independent of native MapLibre rendering. */
'use strict';
const WALK_KEY='uowTreeWalkSessionV1', WALK_PREFS_KEY='uowTreeWalkWalkingPreferences';
const WALK_PREFS_VERSION=2;
const ARRIVAL_DISTANCE=WalkNavigation.visitRadius;
// Local QA is opt-in for this page load only. Never persist the exception.
const testingVisits=['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&
    new URLSearchParams(location.search).get('testVisits')==='1';
function visitPermission(id){
    if(testingVisits)return {allowed:true,reason:'Test mode'};
    const tree=treeById.get(id);
    const fix=locationTracker.isTracking()&&!document.hidden?userLoc:null;
    const metres=fix&&tree?getDistance(fix.lat,fix.lng,tree.lat,tree.lng):NaN;
    return WalkNavigation.visitStatus(fix,metres);
}
const walk={returning:false,returnOrigin:null,mode:'quick',status:'preview',skipped:new Set(),target:null,startId:null,positionId:null,resumeGPS:false,elapsed:0,distance:0,estimatedDistance:0,tick:null};
const navigation={directId:null,follow:false,course:null,lastZoomed:false,lastTrack:null,lastFollow:null,lastRender:0,lastReroute:0,offRouteSince:0,arrivalReadings:[],arrivalId:null};
Object.assign(walk,{journal:[],detour:null,returnTarget:null,finishReason:null,returnToStart:false,gpsPlanPending:false,passport:WalkSession.newPassport()});
let listFilter='all',listSort='name',searchText='',walkingReady=false,statusTimer=null,previewTimer=null,layoutTimer=null,walkSaveAvailable=true;
let nearbyRadius=250,suspendedAt=null,suspendedSensors=false;
let walkView='home',detailReturnView='home',walkingDetailsOpen=false,openUtility=null;
let browserReturn=null;
const walkingPreferences={version:WALK_PREFS_VERSION,outdoor:false,autoCentreSelection:true,speed:72,stopMinutes:1.5};
const $=id=>document.getElementById(id);
function actionHTML(icon,label=''){
    const classes=icon==='footprints'?'lucide-icon lucide-footprints':`bi bi-${icon}`;
    return `<i class="${classes}" aria-hidden="true"></i>${label?`<span>${escapeHTML(label)}</span>`:''}`;
}
function setAction(id,icon,label,description=label){
    const button=$(id),html=actionHTML(icon,label);
    if(button.innerHTML!==html)button.innerHTML=html;
    button.classList.add('symbol-action');button.setAttribute('aria-label',description);button.title=description;
}
function setContent(id,html){
    const element=$(id);
    if(element.innerHTML!==html)element.innerHTML=html;
}
function symbolMetric(icon,value,description){
    const label=description.includes(String(value))?description:`${value} · ${description}`;
    return `<span class="symbol-metric" role="img" aria-label="${escapeHTML(label)}" title="${escapeHTML(label)}">${actionHTML(icon)}<span aria-hidden="true">${escapeHTML(String(value))}</span></span>`;
}
// One inspector, with the original settings controls and event handlers intact.
$('tools-settings-slot').append($('custom-panel'));
$('tools-perspective-slot').append($('perspective-setting'));
const motionOK=()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches;


function showStatus(message,persistent=false,category='general',undoId=null){
    const status=$('app-status');
    status.textContent=message;status.dataset.category=category;clearTimeout(statusTimer);
    if(undoId!==null){
        const undo=document.createElement('button');undo.type='button';undo.className='walk-flow-button symbol-action';
        undo.innerHTML=actionHTML('arrow-counterclockwise','Undo visit');
        undo.onclick=()=>{$('browser-trees-tab').focus({preventScroll:true});undoWalkAction(undoId);};
        status.append(undo);
    }
    scheduleLayout();
    if(!persistent)statusTimer=setTimeout(()=>{$('app-status').textContent='';scheduleLayout();},9000);
}
let resettingTreeWalk=false;
async function clearCachedTreeWalkData(){
    const worker=navigator.serviceWorker?.controller||(await navigator.serviceWorker?.getRegistration())?.active;
    if(!worker){
        if(!window.caches)return;
        const prefix='uow-tree-walk-'+new URL('./',location.href).pathname+':';
        const keys=(await caches.keys()).filter(key=>key.startsWith(prefix));
        await Promise.all(keys.map(key=>caches.delete(key)));
        return;
    }
    const channel=new MessageChannel();
    let timeout;
    try{
        const result=await new Promise((resolve,reject)=>{
            timeout=setTimeout(reject,5000);
            channel.port1.onmessage=event=>resolve(event.data);
            worker.postMessage({type:'clear-cache'},[channel.port2]);
        });
        if(!result.ok)throw Error('Tree Walk cache could not be cleared.');
    }finally{clearTimeout(timeout);channel.port1.close();}
}
async function clearTreeWalkCache(){
    if(resettingTreeWalk||!window.confirm('Clear Tree Walk cache? This resets walk progress, visited trees, passport stamps, favourites, settings and cached photos on this device.'))return;
    const button=$('clear-photo-cache');
    mapView.resetting=resettingTreeWalk=button.disabled=true;
    try{
        const settings=Object.keys(localStorage).filter(key=>key.startsWith('uowTreeWalk')&&key!==WALK_KEY);
        await clearCachedTreeWalkData();
        settings.forEach(key=>localStorage.removeItem(key));
        // Clear the session last so other open tabs reload after the reset.
        localStorage.removeItem(WALK_KEY);
        location.replace(new URL('./',location.href));
    }catch{
        mapView.resetting=resettingTreeWalk=button.disabled=false;
        showStatus('Tree Walk could not reset its cache and saved data.');
    }
}
window.addEventListener('storage',event=>{
    if(event.storageArea!==localStorage||event.key!==WALK_KEY||event.newValue!==null)return;
    mapView.resetting=resettingTreeWalk=true;
    location.replace(new URL('./',location.href));
});
function showDataError(){
    stopsList.innerHTML='<p class="empty-state">Tree data could not load. Check your connection and reload this page.</p><button class="walk-btn" onclick="location.reload()">Retry</button>';
    $('route-estimate').textContent='Tree data unavailable.';$('start-walk').disabled=true;
    showStatus(location.protocol==='file:'?'Open this app through a local web server or GitHub Pages so campus data can load.':'Tree data unavailable. Your saved walk is retained.',true);
    setWalkView('browse');
}
function applyWalkView(){
    if(walkView!=='detail')TreePassport.leaveReader();
    document.body.dataset.walkView=walkView;
    document.body.dataset.walkStatus=walk.status;
    const header=$('walk-trees-header'),navigation=header.querySelector('.browser-navigation'),headerSlot=walkView==='browse'?$('browser-header-slot'):$('home-header-slot');
    const navigationFocus=navigation.contains(document.activeElement)?document.activeElement:null;
    if(header.parentElement!==headerSlot)headerSlot.append(header);
    for(const [id,selected]of [['close-browser',walkView!=='browse'],['browser-trees-tab',walkView==='browse']]){
        if(selected)$(id).setAttribute('aria-current','page');else $(id).removeAttribute('aria-current');
    }
    mapView.setAllTreesVisible(walk.status==='exploring'||mobileHomeOverview());
    mapView.setBrowsing(walkView==='browse');
    $('walk-home').hidden=walkView!=='home';
    $('browse-controls').hidden=walkView!=='browse';
    $('browser-list-meta').hidden=walkView!=='browse';
    stopsList.hidden=walkView!=='browse';stopsList.style.display=walkView==='browse'?'block':'none';
    detailViewArea.style.display=['walking','detail'].includes(walkView)?'flex':'none';
    $('walk-summary').hidden=walkView!=='summary';
    syncCardHeader();
    if(navigationFocus&&['home','browse'].includes(walkView))navigationFocus.focus({preventScroll:true});
    scheduleLayout();
}
function isTreeNavigation(){
    return walkView==='walking'&&walk.status==='active'&&!walk.returning&&walk.target!=null&&
        (walk.mode==='single'||walk.detour===walk.target||navigation.directId===walk.target);
}
// Keep one set of live guidance nodes. Moving them preserves the same path,
// ETA, compass and weak-GPS behaviour as the multi-stop walk.
function syncTreeNavigation(direct){
    const row=$('tree-navigation');
    if(direct===!row.hidden)return;
    row.hidden=!direct;
    document.body.classList.toggle('tree-navigating',direct);
    const arrow=$('nav-arrow').parentElement,distance=$('nav-distance'),status=$('nav-guidance');
    if(direct){
        row.append($('nav-stop'),$('nav-name'),arrow,distance,status);
        status.setAttribute('role','status');
    }else{
        $('walk-strip').prepend(arrow);
        $('nav-tree').append($('nav-stop'),$('nav-name'),distance);
        $('arrival').before(status);
        status.removeAttribute('role');
        row.removeAttribute('data-arrived');
    }
    uiPanel.classList.toggle('sheet-hidden',!direct&&walkView==='walking'&&isSheetLayout()&&sheetState==='peek');
}
function syncCardHeader(){
    const direct=isTreeNavigation();
    const guided=isSheetLayout()&&walkView==='walking'&&walkingDetailsOpen&&!walk.returning&&!!targetTree();
    document.body.classList.toggle('guided-reader',guided&&!direct);
    syncTreeNavigation(direct||guided);
    if(direct)walkingDetailsOpen=true;
    const open=walkView==='detail'||(walkView==='walking'&&walkingDetailsOpen);
    document.body.classList.toggle('tree-card-open',open);
    document.body.classList.toggle('walking-overview',walkView==='walking'&&!open);
    detailViewArea.style.display=open?'flex':'none';
    if(walkView==='walking')$('walk-strip').hidden=open;
    const destination=walkView==='walking'?'walking':detailReturnView;
    const backLabel=destination==='browse'?'Trees':destination==='summary'?'Summary':'Back to walk';
    if(direct)setAction('detail-back','x-lg','Exit',walk.detour?'Exit detour and return to walk':'Exit navigation');
    else if(TreePassport.reading)setAction('detail-back','arrow-left','Passport','Back to Tree Passport');
    else setAction('detail-back','arrow-left',backLabel,destination==='browse'?'Back to trees':backLabel);
    const menu=$('walk-menu-toggle'),readingHeader=document.querySelector('.detail-nav');
    if(open){if(menu.parentElement!==readingHeader)readingHeader.append(menu);}
    else if(menu.parentElement!==$('walk-overflow-actions'))$('walk-overflow-actions').append(menu);
    menu.hidden=direct||walk.status!=='active';
    syncFinishWalkButton();
}
function syncFinishWalkButton(){
    const finish=$('finish-walk');finish.hidden=isTreeNavigation()||!WalkSession.unfinished(walk.status);
    if(finish.hidden)return;
    const header=$('walk-header-actions'),mapTools=$('map-tools-toggle');
    const destination=!$('walk-strip').hidden&&walkView==='walking'&&openUtility?.panel.id!=='map-tools'?header:mapTools.parentElement;
    if(finish.parentElement!==destination)destination.insertBefore(finish,destination===header?null:mapTools);
}
function setWalkView(view,expand=false){
    walkView=view;applyWalkView();updateNavigation();
    document.querySelector('.panel-body').scrollTop=0;
    if(expand&&isSheetLayout())setSheetState('expanded');
    saveWalk();
}
function showHome(){
    const previous=activeTreeId;activeTreeId=null;activeTree=null;
    if(previous)updateMarkerStyle(previous);
    closeUtility();setWalkView('home');
    if(isSheetLayout()){
        setSheetState('half');
        if(!navigation.follow)fitHomeView({maxZoom:18});
    }
    if($('route-options').open)updateWalkChoices();
}
function showBrowser(){
    browserReturn=null;
    closeUtility();renderSidebar();setWalkView('browse');
    if(isSheetLayout())setSheetState('half');
    $('close-browser').focus({preventScroll:true});
}
function selectBrowserTree(id,{fromMap=false,restore=false}={}){
    const tree=treeById.get(id);if(!tree)return;
    navigation.follow=false;
    const previous=activeTreeId;activeTreeId=id;activeTree=tree;
    if(previous!==id)treeDetailTab='overview';
    if(previous&&previous!==id)updateMarkerStyle(previous);
    updateMarkerStyle(id);syncBrowserSelection();updateNavigation();
    if(!restore&&walkingPreferences.autoCentreSelection)flyToVisible([tree.lat,tree.lng],19,{animate:motionOK(),duration:.45});
    saveWalk();
    if(fromMap){
        const card=$(`card-${id}`),scroller=isSheetLayout()||document.body.classList.contains('browser-scroll-all')?document.querySelector('.panel-body'):stopsList;
        if(card){const r=card.getBoundingClientRect(),s=scroller.getBoundingClientRect();if(r.top<s.top||r.bottom>s.bottom)scroller.scrollBy({top:r.top<s.top?r.top-s.top:r.bottom-s.bottom,behavior:motionOK()?'smooth':'auto'});}
    }
}
function syncBrowserSelection(){
    for(const card of stopsList.querySelectorAll('.tree-card')){
        const selected=Number(card.dataset.treeId)===activeTreeId;
        card.setAttribute('aria-pressed',String(selected));card.closest('.tree-row')?.setAttribute('data-selected',String(selected));
    }
}
function renderWalkingDetails(){
    const target=targetTree();
    if(!target||walk.returning)return;
    if(activeTreeId!==target.id||!$('bv-'+target.id)||$('detail-walk')?.dataset.detour==='true')activateTree(target.id,{walking:true,passive:true});
    else updateDetailVisitButton(target.id);
}
function openWalkingDetails(){
    if(!targetTree()||walk.returning)return;
    walkingDetailsOpen=true;walkView='walking';renderWalkingDetails();applyWalkView();
    if(isSheetLayout())setSheetState('half');
    updateNavigation();saveWalk();
    $('detail-back').focus({preventScroll:true});
}
function returnFromTreeDetails(){
    if(isTreeNavigation()){
        if(walk.mode==='single'&&!walk.detour){confirmFinishWalk();return;}
        navigation.directId=null;
        if(walk.detour){endDetour();clearArrival();}
        walkingDetailsOpen=false;
        refreshWalk();
        if(isSheetLayout())setSheetState('peek');
        $('nav-tree').focus({preventScroll:true});
        return;
    }
    if(TreePassport.reading){TreePassport.back();return;}
    if(walkView==='walking'||(detailReturnView==='walking'&&WalkSession.unfinished(walk.status))){
        walkingDetailsOpen=false;walkView='walking';renderWalkingDetails();setWalkView('walking');
        if(isSheetLayout())setSheetState(isTreeNavigation()?'half':'peek');
        $(isTreeNavigation()?'detail-back':'nav-tree').focus({preventScroll:true});
    }else if(detailReturnView==='summary'){
        showWalkSummary();
    }else if(detailReturnView==='home'||detailReturnView==='walking'){
        const preview=$('home-stop-list').querySelector(`[data-tree-id="${activeTreeId}"]`);
        showHome();
        (preview?.getClientRects().length?preview:$('close-browser')).focus({preventScroll:true});
    }else{
        const previous=browserReturn;
        showBrowser();
        if(previous&&isSheetLayout()&&previous.sheet==='expanded')setSheetState('expanded');
        const card=$('card-'+(previous?.id??activeTreeId));
        document.querySelector('.panel-body').scrollTop=previous?.panel??0;
        stopsList.scrollTop=previous?.list??0;
        (card||$('tree-search')).focus({preventScroll:true});
        if(card)card.scrollIntoView({block:'nearest',inline:'nearest'});
        saveWalk();
    }
}
function closeUtility(returnFocus=false){
    if(!openUtility)return;
    const {panel,toggle,previousControls}=openUtility;panel.hidden=true;toggle.setAttribute('aria-expanded','false');if(previousControls)toggle.setAttribute('aria-controls',previousControls);openUtility=null;
    document.body.classList.remove('map-inspector-open');uiPanel.inert=false;syncFinishWalkButton();
    syncCustomSettingsUI();
    scheduleLayout();
    if(returnFocus||panel.contains(document.activeElement))toggle.focus({preventScroll:true});
}
function positionPopover(panel,anchor){
    if(!anchor?.getClientRects().length)return;
    const viewport=window.visualViewport,style=getComputedStyle(panel);
    const space=parseFloat(getComputedStyle(document.querySelector('.panel-body')).paddingInlineStart)||parseFloat(getComputedStyle(document.documentElement).fontSize);
    const safe=side=>parseFloat(style.getPropertyValue(`--safe-${side}`))||0;
    const left=(viewport?.offsetLeft||0)+Math.max(space,safe('left'));
    const top=(viewport?.offsetTop||0)+Math.max(space,safe('top'));
    const right=(viewport?.offsetLeft||0)+(viewport?.width||innerWidth)-Math.max(space,safe('right'));
    const bottom=(viewport?.offsetTop||0)+(viewport?.height||innerHeight)-Math.max(space,safe('bottom'));
    const set=(name,value)=>{if(panel.style[name]!==value)panel.style[name]=value;};
    const inspector=panel.id==='map-tools';
    const rem=parseFloat(getComputedStyle(document.documentElement).fontSize);
    set('right','auto');
    set('bottom','auto');
    if(inspector&&isSheetLayout()){
        panel.dataset.placement='bottom';
        const viewportBottom=(viewport?.offsetTop||0)+(viewport?.height||innerHeight);
        const controls=document.querySelector('.map-controls').getBoundingClientRect();
        const available=Math.max(0,viewportBottom-controls.bottom-Math.min(space,8));
        set('left',`${viewport?.offsetLeft||0}px`);
        set('inlineSize',`${viewport?.width||innerWidth}px`);
        set('blockSize','');
        set('maxBlockSize',`${available}px`);
        set('top',`${viewportBottom-panel.getBoundingClientRect().height}px`);
        return;
    }
    set('blockSize','');
    // A landscape menu can sit beside the focus point without panning the map.
    const menuWidth=isSheetLayout()&&right-left>bottom-top?Math.max(14*rem,(right-left)*.44):21*rem;
    set('inlineSize',`${Math.max(0,Math.min(inspector?30*rem:menuWidth,right-left))}px`);
    set('maxBlockSize',`${Math.max(0,bottom-top)}px`);
    if(inspector){
        panel.dataset.placement='side';
        const controls=document.querySelector('.map-controls').getBoundingClientRect();
        const belowToolbar=controls.width>(right-left)*.25;
        const panelRight=belowToolbar?right:Math.min(right,controls.left-space);
        const panelTop=belowToolbar?Math.max(top,controls.bottom+space):top;
        set('inlineSize',`${Math.max(0,Math.min(parseFloat(panel.style.inlineSize),panelRight-left))}px`);
        set('maxBlockSize',`${bottom-panelTop}px`);
        const rect=anchor.getBoundingClientRect(),box=panel.getBoundingClientRect();
        set('left',`${panelRight-box.width}px`);
        set('top',`${Math.max(panelTop,Math.min(rect.top,bottom-box.height))}px`);
        return;
    }
    const rect=anchor.getBoundingClientRect(),box=panel.getBoundingClientRect();
    const above=Math.max(0,rect.top-space-top),below=Math.max(0,bottom-rect.bottom-space);
    // In portrait reading, keep the menu over the sheet when there is room for
    // scrolling actions below its trigger, preserving the map above it.
    const readingBelow=panel.id==='walk-menu'&&isSheetLayout()&&document.body.classList.contains('tree-card-open')&&(bottom-top)>(right-left)*.9&&below>=88;
    const useAbove=!readingBelow&&(box.height<=above||(box.height>below&&above>below));
    const available=useAbove?above:below;
    set('maxBlockSize',`${Math.max(0,available)}px`);
    const height=Math.min(box.height,available);
    set('left',`${Math.max(left,Math.min(rect.right-box.width,right-box.width))}px`);
    set('top',`${Math.max(top,Math.min(useAbove?rect.top-space-height:rect.bottom+space,bottom-height))}px`);
}
const toolTabs=[...$('tools-tabs').children];
const layerContent=document.querySelector('.tools-advanced-content');
let pendingToolsVisit=null;
function selectToolTab(selected){
    for(const tab of toolTabs){
        const active=tab===selected;
        tab.tabIndex=active?0:-1;
        tab.setAttribute('aria-selected',String(active));
        $(tab.getAttribute('aria-controls')).hidden=!active;
    }
    $('location-layer').checked=locationTracker.isTracking();
    $('map-tools').scrollTop=0;
    positionOpenPopovers();
    celebrateToolsVisit();
}
function syncToolLayout(mobile){
    if($('tools-tabs').hidden===!mobile)return;
    $('tools-tabs').hidden=!mobile;
    $('tools-advanced').hidden=mobile;
    for(const tab of toolTabs){
        const panel=$(tab.getAttribute('aria-controls'));
        panel.hidden=panel.id==='tools-layers';
        if(mobile)panel.setAttribute('role','tabpanel');
        else panel.removeAttribute('role');
    }
    const preferences=document.querySelector('.more-preferences');
    const field=$('walk-mode').closest('label');
    if(mobile){
        document.querySelector('.walk-overview').prepend(field);
        $('layer-more').append($('auto-centre-selection').closest('label'),...preferences.querySelectorAll('.custom-row:not(.campus-path-setting)'));
        $('tools-layers').prepend(layerContent);
        selectToolTab(toolTabs[0]);
    }else{
        $('route-options').querySelector('.planner-row').prepend(field);
        $('custom-panel').prepend($('auto-centre-selection').closest('label'));
        preferences.append(...$('layer-more').querySelectorAll('.custom-row'));
        $('tools-advanced').append(layerContent);
    }
    renderWalkSummaries();
}
toolTabs.forEach((tab,index)=>{
    tab.onclick=()=>selectToolTab(tab);
    tab.onkeydown=event=>{
        const next={ArrowLeft:(index+2)%3,ArrowRight:(index+1)%3,Home:0,End:2}[event.key];
        if(next===undefined)return;
        event.preventDefault();
        selectToolTab(toolTabs[next]);
        toolTabs[next].focus();
    };
});
$('location-layer').onchange=event=>{
    const enabled=event.target.checked;
    saveLocationPreference(enabled);
    if(enabled)locationTracker.start();else locationTracker.stop();
};
function positionOpenPopovers(){
    if(openUtility)positionPopover(openUtility.panel,openUtility.toggle);
}
function toggleUtility(panelId,toggleId){
    const panel=$(panelId),toggle=$(toggleId),wasOpen=!panel.hidden;
    closeUtility();
    if(wasOpen)return;
    if(panelId==='map-tools'){
        renderWalkSummaries();
        if(isSheetLayout())selectToolTab(toolTabs[0]);
    }
    if(panelId==='walk-menu'){
        // At large text sizes the guidance card can scroll under its sticky row.
        // Keep keyboard activation anchored to the same visible trigger as taps.
        const rect=toggle.getBoundingClientRect(),view=window.visualViewport;
        if(rect.bottom>(view?.height??innerHeight)+(view?.offsetTop??0)||rect.top<(view?.offsetTop??0))
            toggle.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    }
    panel.hidden=false;panel.dataset.opener=toggleId;const previousControls=toggle.getAttribute('aria-controls');toggle.setAttribute('aria-controls',panelId);toggle.setAttribute('aria-expanded','true');openUtility={panel,toggle,previousControls};
    const inspector=panelId==='map-tools';document.body.classList.toggle('map-inspector-open',inspector);uiPanel.inert=inspector;syncFinishWalkButton();
    syncCustomSettingsUI();panel.scrollTop=0;
    positionPopover(panel,toggle);
    if(inspector)celebrateToolsVisit();
    scheduleLayout();
    panel.querySelector('button,input')?.focus({preventScroll:true});
}
function formatDistance(m){return m>=1000?`${(m/1000).toFixed(1)} km`:`${Math.max(0,Math.round(m/5)*5)} m`;}
function originUsesGPS(){return WalkNavigation.reliable(userLoc);}
function waitingForTreeGPS(){
    return walk.status==='active'&&(walk.mode==='single'||walk.detour!==null)&&locationTracker.isTracking()&&
        document.body.dataset.gpsQuality!=='outside'&&!originUsesGPS();
}
function originDescription(){return originUsesGPS()?'you':visitedStops.has(walk.positionId)&&!['preview','exploring'].includes(walk.status)?'last confirmed stop':'starting tree';}
function walkOrigin(){return originUsesGPS()?userLoc:treeById.get(['preview','exploring'].includes(walk.status)?walk.startId:walk.positionId)||treeById.get(walk.startId)||treeData[0]||{lat:UOW_CENTER[0],lng:UOW_CENTER[1]};}
function pendingTrees(){
    if(walk.status==='complete'||walk.returning)return [];
    const pending=currentRoute.filter(t=>t.id!==walk.detour&&!visitedStops.has(t.id)&&!walk.skipped.has(t.id));
    if(walk.detour)pending.unshift(treeById.get(walk.detour));
    return pending;
}
function returnPoint(){
    if(walk.status==='preview'&&originUsesGPS())return userLoc;
    return walk.returnOrigin||treeById.get(walk.startId);
}
function rememberReturnOrigin(location){
    if(!walk.returnToStart||currentRoute.length<2)return;
    const approach=campusNetwork.snapOrigin(location,campusNetwork.snap(targetTree()));
    if(approach)walk.returnOrigin={lat:approach.point[0],lng:approach.point[1]};
}
function targetTree(){return walk.returning?returnPoint():treeById.get(walk.target)||pendingTrees()[0]||null;}
function chooseTarget(){
    const pending=pendingTrees();
    if(walk.detour)walk.target=walk.detour;
    else if(!pending.some(t=>t.id===walk.target))walk.target=pending[0]?.id||null;
    if(navigation.directId!==walk.target||walk.status!=='active')navigation.directId=null;
    if(navigation.arrivalId!==walk.target){navigation.arrivalId=null;navigation.arrivalReadings=[];$('arrival').hidden=true;}
}
function walkingLeg(from,to){
    if(!from||!to)return {distance:0,network:false,points:[],path:null,walkDistance:Infinity};
    return campusNetwork.leg(from,to);
}
let treeMarkerStatsCache=null;
function treeMarkerStats(tree,stop){
    if(!walkingReady)return [];
    const origin=walkOrigin(),visited=treeWasVisited(tree.id),skipped=walk.skipped.has(tree.id),from=originDescription();
    const gps=!userLoc?'off':userLoc.accuracy>50?'weak':'good';
    const key=[tree.id,stop,currentRoute.length,origin.lat,origin.lng,from,gps,visited,skipped,networkSegments.length].join('|');
    if(treeMarkerStatsCache?.key===key)return treeMarkerStatsCache.value;
    const leg=walkingLeg(origin,tree),distance=formatDistance(leg.distance),state=visited?'Visited':skipped?'Skipped':'Not visited';
    const value=[
        {icon:'tree-pine',full:stop?`Tree ${stop}`:'Explore',compact:stop?`#${stop}`:'Explore',description:stop?`Tour stop ${stop} of ${currentRoute.length}`:'Tree outside the selected walk'},
        {icon:'footprints',full:`${distance} ${leg.network?(leg.approximate?'path*':'path'):'direct'}`,compact:distance,description:`${distance}, approximate ${leg.network?'walking path':'direct'} distance from ${from}${gps==='off'?'; GPS is off':gps==='weak'?'; weak GPS':''}`},
        {icon:visited?'circle-check':skipped?'circle-minus':'circle',full:state,compact:visited?'Visited':skipped?'Skipped':'Unvisited',description:state}
    ];
    treeMarkerStatsCache={key,value};return value;
}
let metricsCache;
function planOptions(){return {speed:walkingPreferences.speed,stopMinutes:walkingPreferences.stopMinutes,returnToStart:walk.returnToStart};}
function remainingMetrics(){
    const origin=walkOrigin(),stops=pendingTrees();
    const signature=[origin.lat,origin.lng,...stops.map(tree=>tree.id),walk.returning,walk.returnToStart,walkingPreferences.speed,walkingPreferences.stopMinutes].join('|');
    if(metricsCache?.signature===signature)return metricsCache.value;
    let from=origin,distance=0,network=true,approximate=false;
    const destinations=stops.filter(tree=>!walk.returning);
    const returnStart=returnPoint();
    if(returnStart&&(walk.returning||(walk.returnToStart&&currentRoute.length>1&&destinations.length)))destinations.push(returnStart);
    for(const tree of destinations){
        const leg=walkingLeg(from,tree);
        if(leg.network)distance+=leg.walkDistance;
        else network=false;
        approximate ||= leg.approximate;from=tree;
    }
    const value={distance,minutes:Math.ceil(distance/walkingPreferences.speed+(walk.returning?0:stops.length)*walkingPreferences.stopMinutes),network,approximate};
    metricsCache={signature,value};return value;
}
function renderTreeCards(){
    if(!walkingReady)return;
    lastBrowserFix=originUsesGPS()?userLoc:null;
    const onRoute=new Set(currentRoute.map(t=>t.id));
    let trees=[...currentRoute,...treeData.filter(t=>!onRoute.has(t.id))];
    if(listFilter==='visited')trees=trees.filter(t=>discoveries.has(t.id));
    if(listFilter==='unvisited'||listFilter==='nearby')trees=trees.filter(t=>!discoveries.has(t.id));
    const query=searchText.trim().toLocaleLowerCase();
    if(query)trees=trees.filter(t=>`${t.name} ${t.scientific} ${t.family}`.toLocaleLowerCase().includes(query));
    const distances=new Map(trees.map(tree=>[tree.id,walkingLeg(walkOrigin(),tree)])),sort=listFilter==='nearby'?'distance':listSort;
    if(listFilter==='nearby')trees=trees.filter(tree=>distances.get(tree.id).distance<=nearbyRadius);
    const originLabel='from '+originDescription();
    $('nearby-origin').textContent=originLabel;
    $('nearby-origin').title=originLabel;
    if(sort==='distance')trees.sort((a,b)=>distances.get(a.id).distance-distances.get(b.id).distance||a.name.localeCompare(b.name));
    else if(sort==='name')trees.sort((a,b)=>a.name.localeCompare(b.name));
    $('tree-count').textContent=`${trees.length} ${trees.length===1?'tree':'trees'}`;
    $('tree-count').title=listFilter==='nearby'?`Unvisited trees within ${nearbyRadius} metres of ${originDescription()}; direct estimates are labelled`:'Trees matching your search and filter';
    $('tree-sort').value=sort;$('tree-sort').disabled=listFilter==='nearby';
    const focused=stopsList.contains(document.activeElement)?document.activeElement:null;
    const focusRow=focused?.closest('.tree-row')?.dataset.treeId;
    const focusLocate=focused?.hasAttribute('data-tree-locate');
    const scroll=stopsList.scrollTop,fragment=document.createDocumentFragment();
    for(const tree of trees){
        const visited=discoveries.has(tree.id)&&!walk.skipped.has(tree.id),leg=distances.get(tree.id),row=document.createElement('div');row.className='tree-row ui-list-row';row.dataset.treeId=tree.id;
        const card=document.createElement('button');card.type='button';card.className=`tree-card${visited?' visited':''}`;card.id=`card-${tree.id}`;card.dataset.treeId=tree.id;
        const stop=currentRoute.findIndex(t=>t.id===tree.id)+1;
        card.dataset.state=visited?'visited':walk.skipped.has(tree.id)?'skipped':tree.id===walk.target?'current':'default';
        const state=visitedStops.has(tree.id)?'Visited on this walk':walk.skipped.has(tree.id)?'Skipped on this walk':visited?'Discovered':'Unvisited';
        card.innerHTML=`${treeThumbnailHTML(tree)}<span class="card-content"><span class="card-name">${escapeHTML(tree.name)}</span><span class="card-sci">${escapeHTML(tree.scientific)}</span><span class="card-meta">${stop?symbolMetric('geo-alt',stop,`Stop ${stop}`):''}${symbolMetric('footprints',formatDistance(leg.distance),`${formatDistance(leg.distance)} ${leg.network?'via paths':'direct estimate'}`)}<span class="symbol-metric" role="img" aria-label="${state}" title="${state}">${actionHTML(visited?'check2-circle':walk.skipped.has(tree.id)?'skip-forward':'circle')}</span></span></span>`;
        const details=document.createElement('button');details.type='button';details.className='card-details';details.dataset.treeLocate=tree.id;
        details.setAttribute('aria-label',`Locate ${tree.name} on map`);details.title='Locate on map';details.innerHTML=actionHTML('geo-alt');
        row.append(card,details);fragment.append(row);
    }
    if(!trees.length){
        const empty=document.createElement('p');
        empty.className='empty-state';
        empty.textContent=query?'No matches for this search and filter.':listFilter==='nearby'?'No unvisited trees within this radius.':'No trees in this view.';
        const reset=document.createElement('button');
        reset.type='button';reset.className='walk-btn';
        reset.textContent='Show all trees';
        reset.onclick=()=>{
            searchText=$('tree-search').value='';
            listFilter='all';syncFilterButtons();refreshResults();
            $('browser-trees-tab').focus();
        };
        fragment.append(empty,reset);
    }
    stopsList.replaceChildren(fragment);
    stopsList.scrollTop=scroll;
    if(focusRow){
        const replacement=focusLocate?stopsList.querySelector('[data-tree-locate="'+focusRow+'"]'):$('card-'+focusRow);
        (replacement||stopsList).focus({preventScroll:true});
    }
    syncBrowserSelection();
}
let restoringWalkUI=false,lastSavedWalk='';
function saveWalk(){
    if(!walkingReady||restoringWalkUI||resettingTreeWalk)return;
    const centre=map?.getCenter();
    const data=WalkStorage.encode({walk,route:currentRoute,visited:visitedStops,discover:discoveries,treeById,elapsed:elapsedTime(),ui:{
        view:walkView,selection:activeTreeId,sheet:sheetState,detailReturn:detailReturnView,reading:walkingDetailsOpen,
        filter:listFilter,sort:listSort,search:searchText,radius:nearbyRadius,tab:treeDetailTab,
        scroll:[document.querySelector('.panel-body').scrollTop,stopsList.scrollTop,
            document.querySelector('.detail-scroll')?.scrollTop||0],
        camera:centre?[centre.lng,centre.lat,map.getZoom()]:null
    }});
    try{
        const encoded=JSON.stringify(data);
        if(encoded!==lastSavedWalk){localStorage.setItem(WALK_KEY,encoded);lastSavedWalk=encoded;}
        if(!walkSaveAvailable&&$('app-status').dataset.category==='storage'){$('app-status').textContent='';clearTimeout(statusTimer);}
        walkSaveAvailable=true;
    }catch{
        if(walkSaveAvailable)showStatus('This browser cannot save your walk. Keep this page open to retain progress.',false,'storage');
        walkSaveAvailable=false;
    }
    syncSavedStatus();
}
function syncSavedStatus(){
    const note=$('saved-walk-note');
    if(!note.hidden){
        const message=walkSaveAvailable?(['paused','saved'].includes(walk.status)?'Paused · saved':'Saved on this device'):'Storage unavailable';
        const html=actionHTML(walkSaveAvailable?'check2':'exclamation-triangle',message);
        if(note.innerHTML!==html)note.innerHTML=html;
    }
    for(const icon of document.querySelectorAll('.summary-save')){
        const label=walkSaveAvailable?'Saved on this device':'Unable to save on this device';
        icon.setAttribute('aria-label',label);icon.title=label;
        icon.dataset.saved=String(walkSaveAvailable);
        icon.querySelector('.save-indicator').className=`save-indicator bi bi-${walkSaveAvailable?'check-circle-fill':'dash-circle-fill'}`;
    }
}
function elapsedTime(){return walk.elapsed+(walk.tick?Math.max(0,Date.now()-walk.tick):0);}
function settleTimer(){walk.elapsed=elapsedTime();walk.tick=null;}
function restoreWalk(){
    let restored=null;
    try{restored=WalkStorage.restore(JSON.parse(localStorage.getItem(WALK_KEY)||'null'),treeData,TreeWalkCore);}catch{}
    if(!restored)return false;
    restored.visited.forEach(id=>visitedStops.add(id));
    restored.discover.forEach(id=>discoveries.add(id));
    const {visited,discover,route,ui,...session}=restored;
    Object.assign(walk,session);
    currentRoute=restored.route.map(id=>treeById.get(id));
    if(!currentRoute.length&&!walk.returning&&!['exploring','preview','complete'].includes(walk.status)){
        walk.status='preview';return false;
    }
    $('walk-mode').value=walk.status==='exploring'?'':walk.mode;
    return restored;
}
async function initializeWalkExperience(){
    await mediaReady;
    if(!treeData.length){showDataError();return;}
    walk.startId=treeData[0].id;
    walkingReady=true;
    restoringWalkUI=true;
    const restored=restoreWalk();
    if(!restored)selectWalkMode('quick',false);
    for(const id of visitedStops)updateMarkerStyle(id);
    chooseTarget();refreshWalk();
    const entryURL=new URL(location.href),sharedKey=entryURL.searchParams.get('tree');
    const sharedTree=sharedKey&&treeData.find(tree=>tree.key===sharedKey);
    const ui=restored?.ui;
    if(walk.status==='complete'&&!WalkSession.showsCompletionSummary(currentRoute,visitedStops,walk.finishReason)&&(!ui||ui.view==='summary')){
        continueExploring();
    }else if(ui){
        listFilter=ui.filter;listSort=ui.sort;searchText=ui.search;nearbyRadius=ui.radius;
        $('tree-search').value=searchText;syncFilterButtons();
        detailReturnView=ui.detailReturn;
        if(ui.selection&&ui.view==='detail'){
            walkView='detail';activeTreeId=ui.selection;
            treeDetailTab=ui.tab;
            activateTree(ui.selection,{passive:true});
        }else if(ui.view==='walking'&&walk.status==='paused'&&(walk.mode==='single'||walk.detour)){
            // Reloads pause the timer. Resume from the planner without briefly
            // showing multi-stop controls for a single destination.
            setWalkView('home');
            ui.sheet='half';
        }else if(ui.view==='walking'&&targetTree()){
            walkView='walking';walkingDetailsOpen=ui.reading;renderWalkingDetails();applyWalkView();updateNavigation();
        }else if(ui.view==='browse'){
            showBrowser();
            if(ui.selection)selectBrowserTree(ui.selection,{restore:true});
        }else setWalkView(ui.view==='summary'?'summary':'home');
        setSheetState(ui.sheet);
        if(ui.scroll&&!sharedTree)requestAnimationFrame(()=>{
            document.querySelector('.panel-body').scrollTop=ui.scroll[0];
            stopsList.scrollTop=ui.scroll[1];
            const reader=document.querySelector('.detail-scroll');
            if(reader)reader.scrollTop=ui.scroll[2];
        });
    }else if(walk.status==='complete')showWalkSummary();
    else if(walk.status==='exploring')showBrowser();
    else setWalkView('home');
    if(sharedTree){
        setSheetState('half');
        treeDetailTab='overview';
        activateTree(sharedTree.id,{passive:true,locate:true});
        // Apply the external selection once so later reloads resume the user's view.
        entryURL.searchParams.delete('tree');
        history.replaceState(history.state,'',entryURL);
    }else if(ui?.camera&&!mobileHomeOverview())map?.jumpTo({center:ui.camera.slice(0,2),zoom:Math.min(19,Math.max(15,ui.camera[2]))});
    else fitHomeView({animate:false,maxZoom:18});
    restoringWalkUI=false;saveWalk();
    $('open-passport').disabled=false;
    startDefaultLocation();
}
let plannerChoiceSignature='';
function updateWalkChoices(){
    if(!walkingReady||(!$('route-options').open&&document.activeElement!==$('walk-mode')))return;
    const origin=originUsesGPS()?userLoc:treeById.get(walk.startId)||treeData[0];
    const signature=[origin.lat,origin.lng,treeData.length,networkSegments.length,walk.returnToStart,walkingPreferences.speed,walkingPreferences.stopMinutes].join('|');
    if(signature===plannerChoiceSignature)return;
    plannerChoiceSignature=signature;
    // Reuse each network leg across choices; calculate only when this planner
    // opens or its starting point changes, never on camera moves.
    const distance=(a,b)=>campusNetwork.distance(a,b);
    for(const [mode,settings]of Object.entries(TreeWalkCore.MODES)){
        const option=$('walk-mode').querySelector(`[value="${mode}"]`);
        const name=settings.label.split('·')[0].trim();
        const plan=mode==='nearby'?null:TreeWalkCore.plan(treeData,origin,mode,distance,planOptions());
        const caption=plan?`${name} · ${plan.route.length} stops, ${formatDistance(plan.metres)}, ~${Math.ceil(plan.minutes)} min`:`${name} · no set route`;
        if(option.textContent!==caption)option.textContent=caption;
    }
}
function exitSelectedWalk({nearby=false}={}){
    pendingToolsVisit=null;
    resetTravel();
    WalkSession.archiveWalk(walk,currentRoute,visitedStops);
    settleTimer();
    Object.assign(walk,{status:'exploring',target:null,positionId:null,elapsed:0,distance:0,estimatedDistance:0,tick:null,resumeGPS:false});
    Object.assign(navigation,{follow:false,lastTrack:null,lastFollow:null,offRouteSince:0,arrivalId:null,arrivalReadings:[]});
    walk.skipped.clear();currentRoute=[];activeTreeId=null;activeTree=null;walkingDetailsOpen=false;
    visitedStops.clear();Object.assign(walk,{detour:null,returnTarget:null,journal:[],gpsPlanPending:false,returning:false,returnOrigin:null});
    $('arrival').hidden=true;$('route-options').open=false;
    if(!nearby)locationTracker?.stop();
    listFilter=nearby?'nearby':'all';listSort='name';searchText='';$('tree-search').value='';syncFilterButtons();
    refreshWalk();showBrowser();
    requestAnimationFrame(()=>{
        if(walk.status==='exploring'&&walkView==='browse'&&!activeTreeId)fitHomeView({animate:motionOK(),maxZoom:18});
    });
}
function selectWalkMode(mode,notify=true,selection=null){
    if(!walkingReady)return;
    pendingToolsVisit=null;
    if(mode==='nearby'){exitSelectedWalk({nearby:true});return;}
    WalkSession.archiveWalk(walk,currentRoute,visitedStops);
    if(walk.status==='active'){settleTimer();resetTravel();}
    if(mode==='single'&&!selection){selection=currentRoute.slice(0,1);if(!selection.length)mode='quick';}
    visitedStops.clear();Object.assign(walk,{detour:null,returnTarget:null,journal:[],finishReason:null,gpsPlanPending:false,resumeGPS:false,returning:false,returnOrigin:null});
    walk.mode=Object.hasOwn(TreeWalkCore.MODES,mode)||mode==='single'?mode:'full';walk.status='preview';walk.skipped.clear();walk.target=null;walk.positionId=walk.startId;walk.elapsed=0;walk.distance=0;walk.estimatedDistance=0;navigation.lastTrack=null;navigation.follow=false;
    $('walk-mode').value=walk.mode;$('walk-summary').hidden=true;
    const candidates=treeData;
    const planned=selection?{route:selection}:TreeWalkCore.plan(candidates,walkOrigin(),walk.mode,(a,b)=>campusNetwork.distance(a,b),planOptions());
    currentRoute=planned.route;chooseTarget();refreshWalk();
    if(notify){
        fitHomeView({animate:motionOK(),maxZoom:18});
        if(locationEnabled&&!locationTracker.isTracking())locationTracker.start({requestOrientation:false});
    }
}
function refreshWalk(){
    chooseTarget();mapView.setAllTreesVisible(walk.status==='exploring'||mobileHomeOverview());mapView.setStopOrder(currentRoute);treeData.forEach(tree=>updateMarkerStyle(tree.id));renderSidebar();
    if(walkView==='walking')renderWalkingDetails();
    generateSmartRoutes({force:true});updateNavigation();updatePlanner();saveWalk();
}
let homePreviewSignature='';
function renderHomeStops(){
    const upcoming=pendingTrees().slice(0,3);
    const number=tree=>tree.id===walk.detour?'↪':String(currentRoute.indexOf(tree)+1).padStart(2,'0');
    const signature=upcoming.map(tree=>`${tree.id}:${number(tree)}`).join('|');
    document.querySelector('.home-stop-preview').hidden=!upcoming.length;
    if(signature===homePreviewSignature)return;
    homePreviewSignature=signature;
    $('home-stop-list').innerHTML=upcoming.map(tree=>`<li><button class="preview-stop ui-row" data-tree-id="${tree.id}"><span class="stop-index">${tree.id===walk.detour?'<span class="sr-only">Detour</span>':''}${number(tree)}</span><span><strong>${escapeHTML(tree.name)}</strong><small>${escapeHTML(tree.scientific)}</small></span><i class="bi bi-chevron-right" aria-hidden="true"></i></button></li>`).join('');
}
function updatePlanner(){
    const metrics=remainingMetrics();
    const waiting=waitingForTreeGPS();
    const continuing=['paused','saved','active'].includes(walk.status);
    const exploring=walk.status==='exploring',modeLabel=exploring?'Explore Trees':walk.mode==='single'?'Walk to a tree':TreeWalkCore.MODES[walk.mode].label.split('·')[0].trim();
    $('selected-walk-name').textContent=exploring||walk.mode==='single'?'Choose a walk':modeLabel;
    $('route-label').textContent=modeLabel;
    $('home-walk-type').dataset.mode=walk.mode;
    $('home-walk-type').innerHTML=actionHTML(exploring?'tree':{quick:'lightning-charge-fill',casual:'cup-hot-fill',full:'tree-fill',nearby:'compass-fill',single:'signpost-split'}[walk.mode],escapeHTML(modeLabel));
    $('current-walk-badge').textContent=modeLabel;
    $('current-walk-badge').setAttribute('aria-label',`Current walk: ${modeLabel}`);
    $('current-walk-badge').title=`Current walk: ${modeLabel}. Change walks from the planning screen.`;
    const count=pendingTrees().length,estimate=$('route-estimate');
    if(waiting)estimate.innerHTML=symbolMetric('geo-alt','Waiting for GPS','Waiting for a reliable location');
    else if(exploring)estimate.innerHTML=symbolMetric('tree',`${treeData.length} trees`,'All campus trees');
    else if(walk.status==='complete')estimate.textContent=walk.finishReason==='finished'?'Walk finished':'Walk complete';
    else if(!count&&!walk.returning)estimate.textContent=currentRoute.length?'Ready to finish':'No trees fit this walk.';
    else{
        const stops=walk.returning?'':symbolMetric('tree',count===1?'1 tree':`${count} trees`,count===1?'1 stop remaining':`${count} stops remaining`);
        estimate.innerHTML=stops+symbolMetric('footprints',formatDistance(metrics.distance),walk.returning?'Walking distance back to start':'Approximate remaining walking distance')+
            symbolMetric('clock',`~${metrics.minutes} min`,walk.returning?'Estimated time back to start':'Estimated time including stops');
    }
    $('walk-return').checked=walk.returnToStart;$('walk-return').disabled=walk.returning||(!exploring&&walk.mode==='single');
    const unavailable=walk.mode==='full'?Math.max(0,treeData.length-currentRoute.length):0;
    const estimateNote=unavailable&&!exploring?unavailable+' trees have no connected path from this start.':
        !metrics.network?'Some stops have no connected walking path. Estimates include mapped paths only.':
        metrics.approximate?'Estimates include time at trees. Dashed approaches are approximate.':'Estimates include time at trees.';
    const startNote=originUsesGPS()?'Starts from your location.':`Starts at ${treeById.get(walk.startId)?.name||'the campus starting tree'} without GPS.`;
    $('planner-note').textContent=waiting?'Waiting for a reliable GPS fix to calculate your route.':`${startNote} ${estimateNote}`;
    renderHomeStops();
    $('stat-dist').textContent=waiting?'-- m':formatDistance(metrics.distance);$('stat-time').textContent=waiting?'-- min':`${metrics.minutes} min`;
    setAction('start-walk',walk.status==='complete'?'tree':'play-fill',walk.status==='complete'?'Explore':continuing?'Resume walk':'Start walk',walk.status==='complete'?'Explore more trees':continuing?'Continue your walk':{quick:'Start a 15-minute walk',casual:'Start a 30-minute walk',full:'Start the full walk',nearby:'Explore nearby trees',single:'Walk to this tree'}[walk.mode]);
    $('start-walk').disabled=!count&&walk.status!=='complete'&&!walk.returning&&!(continuing&&currentRoute.length);
    $('start-walk').hidden=exploring;
    $('walk-exit').hidden=exploring;
    $('planner-action').textContent=exploring?'Choose a walk':'Change walk';
    $('saved-walk-note').hidden=!continuing;
    syncSavedStatus();
    $('route-options').hidden=false;
    if(exploring)$('walk-mode').value='';
    $('walk-review').hidden=!continuing&&!(walk.status==='complete'&&WalkSession.showsCompletionSummary(currentRoute,visitedStops,walk.finishReason));
    renderWalkSummaries();
}
function startWalking({focusOrigin=false}={}){
    if(walk.status==='complete'){continueExploring();return;}
    if(!pendingTrees().length&&!walk.returning&&!(WalkSession.unfinished(walk.status)&&currentRoute.length))return;
    closeUtility();
    const starting=walk.status!=='active';
    if(starting){
        if(walk.status==='preview'&&locationTracker.isTracking()){
            walk.resumeGPS=true;
            if(originUsesGPS())rememberReturnOrigin(userLoc);
            else walk.gpsPlanPending=true;
        }
        walk.status='active';walk.tick=Date.now();navigation.lastTrack=null;
        navigation.follow=originUsesGPS()||walk.resumeGPS;
        navigation.lastZoomed=false;
        if(mapView.settings.threeD)mapView.set3D(false);
        for(const tree of treeData)updateMarkerStyle(tree.id);
    }
    if(walk.resumeGPS&&locationEnabled&&!locationTracker.isTracking()){locationTracker.start();}
    walkingDetailsOpen=false;
    chooseTarget();walkView='walking';renderWalkingDetails();applyWalkView();
    const direct=isTreeNavigation();
    if(isSheetLayout())setSheetState(direct?'half':'peek');
    if(direct){
        document.querySelector('.detail-scroll').scrollTop=0;
        $('detail-back').focus({preventScroll:true});
    }
    if(starting||focusOrigin)generateSmartRoutes({force:true});
    if(focusOrigin||(starting&&(navigation.follow||walk.mode==='single')))focusTreeWalkOrigin(focusOrigin);
    updatePlanner();updateNavigation();saveWalk();
}
let pendingSingleTree=null;
function requestWalkStart(singleTree=null){
    closeUtility();
    if(locationTracker.isTracking())locationTracker.start();
    // Guided walks already show their GPS or campus origin in the planner.
    if(singleTree&&!locationTracker.isTracking()&&!userLoc){
        pendingSingleTree=singleTree;
        $('walk-location').showModal();
        return;
    }
    if(singleTree)selectWalkMode('single',false,[singleTree]);
    startWalking();
}
function startWithLocation(enabled){
    $('walk-location').close();
    if(pendingSingleTree)selectWalkMode('single',false,[pendingSingleTree]);
    pendingSingleTree=null;
    if(enabled){
        saveLocationPreference(true);
        walk.gpsPlanPending=true;walk.resumeGPS=true;
        locationTracker.start();
    }
    startWalking();
}
function pauseWalking(){
    if(walk.status==='exploring'){saveWalk();showBrowser();return;}
    settleTimer();walk.status='paused';navigation.directId=null;resetTravel();navigation.follow=false;navigation.lastTrack=null;
    walk.resumeGPS=locationTracker?.isTracking()||walk.resumeGPS;
    locationTracker?.suspend();resetGPSContext('off',true);closeUtility();setWalkView('home');updatePlanner();saveWalk();
    if(isSheetLayout())setSheetState('half');
}
function completeWalking(reason='exhausted'){
    if(!WalkSession.unfinished(walk.status))return;
    settleTimer();
    Object.assign(walk,{status:'complete',finishReason:reason,target:null,resumeGPS:false,gpsPlanPending:false});
    navigation.follow=false;resetTravel();clearArrival();
    walk.returning=false;walk.detour=null;walk.returnTarget=null;
    locationTracker?.stop();
    if($('app-status').dataset.category==='general')showStatus('');
    refreshWalk();
    if(WalkSession.showsCompletionSummary(currentRoute,visitedStops,reason)){showWalkSummary();return;}
    continueExploring();
    if(currentRoute.length===1&&visitedStops.has(currentRoute[0].id)){
        showStatus(walkSaveAvailable?'Tree visited. Progress saved.':'Tree visited. Progress kept for this page.',false,'success',currentRoute[0].id);
    }else showStatus('Walk finished.');
}
function finishStops(){
    if(!WalkSession.allStopsVisited(currentRoute,visitedStops)){
        if(walk.status==='active'){
            walkingDetailsOpen=false;setWalkView('walking');
            if(isSheetLayout())setSheetState('peek');
        }else showHome();
        refreshWalk();
        showStatus('Some trees were skipped. Finish when you’re ready.');
        return;
    }
    if(currentRoute.length>1&&walk.returnToStart&&!walk.returning){
        const back=walkingLeg(walkOrigin(),returnPoint());
        if(back.network&&back.walkDistance>5){
            walk.returning=true;walk.target=null;walkingDetailsOpen=false;clearArrival();
            if(walk.status==='active')setWalkView('walking');
            if(isSheetLayout())setSheetState('peek');
            refreshWalk();showStatus('Stops finished. Follow the path back to the start.');
            return;
        }
    }
    completeWalking();
}
function endDetour(){
    walk.target=walk.returnTarget;walk.detour=null;walk.returnTarget=null;
}
function treeWasVisited(id){
    return walk.skipped.has(id)?false:
        (walk.target===id||currentRoute.some(tree=>tree.id===id))&&WalkSession.unfinished(walk.status)?visitedStops.has(id):discoveries.has(id);
}
function toggleVisited(id){
    if(!treeById.has(id))return;
    if(treeWasVisited(id)||visitedStops.has(id)){undoWalkAction(id);return;}
    // Recheck at the write boundary, including the compact guidance shortcut.
    const permission=visitPermission(id);
    if(!permission.allowed){
        updateDetailVisitButton(id);
        updateNavigationAction();
        showStatus(permission.reason+'. Move within 30 m with accurate GPS to mark this tree visited.');
        return;
    }
    const reachedTarget=WalkSession.unfinished(walk.status)&&id===walk.target;
    const firstVisit=!discoveries.has(id);
    const onWalk=WalkSession.unfinished(walk.status)&&(currentRoute.some(tree=>tree.id===id)||reachedTarget);
    pendingToolsVisit=id;
    WalkSession.record(walk,'visit',id,{visited:visitedStops,discover:discoveries,route:currentRoute,walkVisit:onWalk});
    if(reachedTarget){
        const from=treeById.get(walk.positionId)||treeById.get(walk.startId);
        const leg=walkingLeg(from,treeById.get(id));
        if(leg.network)walk.estimatedDistance+=leg.distance;
        walk.positionId=id;
        if(id===walk.detour)endDetour();
    }
    navigation.arrivalReadings=[];navigation.arrivalId=null;$('arrival').hidden=true;
    chooseTarget();
    if(onWalk&&!pendingTrees().length){finishStops();return;}
    if(reachedTarget){
        walkingDetailsOpen=false;setWalkView(walk.status==='active'?'walking':'home');
        if(isSheetLayout())setSheetState(walk.status==='active'?'peek':'half');
        const message=firstVisit?'Passport stamp collected.':'Visit saved.';
        showStatus(walkSaveAvailable?message+' The next tree is ready.':'Visit recorded for this page. The next tree is ready.');
    }
    refreshWalk();
}
function skipStop(){
    const target=targetTree();if(!target||walk.status!=='active'||walk.returning)return;
    WalkSession.record(walk,'skip',target.id,{visited:visitedStops,discover:discoveries,route:currentRoute});
    walk.target=null;navigation.arrivalReadings=[];navigation.arrivalId=null;$('arrival').hidden=true;
    const wasDetour=walk.detour===target.id;
    if(wasDetour)endDetour();
    if(!pendingTrees().length){finishStops();return;}
    if(!wasDetour)reorderRemaining();
    refreshWalk();
    showStatus('Tree skipped. Undo is available in the walk menu.');
}
function walkToTree(id){
    const tree=treeById.get(id);
    if(!tree)return;
    const leg=walkingLeg(walkOrigin(),tree);
    if(!leg.network){showStatus('No connected pedestrian path to this tree. You can still locate it on the map.');return;}
    if(WalkSession.unfinished(walk.status)){
        if(walk.returning){showStatus('Finish the return journey before starting a detour.');return;}
        if(id===walk.target){navigation.directId=id;startWalking({focusOrigin:true});return;}
        if(visitedStops.has(id)){showStatus('This tree is already visited on this walk.');return;}
        if(!walk.detour)walk.returnTarget=walk.target;
        walk.skipped.delete(id);walk.detour=id;clearArrival();refreshWalk();startWalking({focusOrigin:true});
    }else{
        requestWalkStart(tree);
    }
}
function undoWalkAction(id=null){
    pendingToolsVisit=null;
    const undone=WalkSession.undo(walk,{visited:visitedStops,discover:discoveries},id);
    const legacySkip=id!==null&&!undone&&walk.skipped.delete(id);
    if(!undone){
        if(id===null)return;
        const restoredStop=legacySkip||visitedStops.delete(id);
        // Full Walk can outgrow the undo journal. Preserve stamps from previous walks.
        if(!legacySkip&&!walk.passport.revisits.delete(id)){
            discoveries.delete(id);
            walk.passport.dates.delete(id);
        }
        if(restoredStop&&walk.status==='complete'&&walk.finishReason==='exhausted'){
            walk.status='paused';walk.target=id;
        }
    }else if(undone.action==='skip'&&undone.order.length){
        currentRoute=undone.order.map(treeId=>treeById.get(treeId));
        if(!walk.detour&&currentRoute.some(tree=>tree.id===undone.id))walk.target=undone.id;
    }
    if(undone&&(undone.walkVisit||undone.action==='skip'))walk.returning=false;
    if(walkView==='summary'&&walk.status==='paused')showHome();
    refreshWalk();
    if(id!==null)updateDetailVisitButton(id);
    showStatus(legacySkip||undone?.action==='skip'?'Skip undone.':'Visit undone.');
}
function undoLastVisit(){
    const visit=walk.journal.findLast(entry=>entry.action==='visit');
    if(visit)undoWalkAction(visit.id);
}
function reorderRemaining(){
    const pending=pendingTrees();
    const reordered=TreeWalkCore.plan(pending,walkOrigin(),'full',(a,b)=>campusNetwork.distance(a,b)).route;
    const completed=currentRoute.filter(t=>visitedStops.has(t.id)||walk.skipped.has(t.id));
    currentRoute=[...completed,...reordered,...pending.filter(tree=>!reordered.includes(tree))];walk.target=reordered[0]?.id||pending[0]?.id||null;navigation.lastReroute=Date.now();navigation.offRouteSince=0;
}
function walkProgressTrack(progress, variant=''){
    return `<div class="ui-progress ${variant}" role="progressbar" aria-label="Trees visited" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.percent}" aria-valuetext="${progress.done} of ${progress.total} trees visited"><span aria-hidden="true" style="width:${progress.percent}%"></span></div>`;
}
function walkSummaryHTML(compact=false){
    const progress=TreeWalkCore.progress(walk.status==='exploring'?treeData:currentRoute,walk.status==='exploring'?discoveries:visitedStops,walk.skipped),minutes=Math.round(elapsedTime()/60000);
    const active=walk.status==='active',preview=walk.status==='preview';
    const hasLeg=pendingTrees().length||walk.returning;
    const pending=hasLeg||(WalkSession.unfinished(walk.status)&&currentRoute.length);
    const undo=walk.journal.at(-1)?.action;
    const primary=active?'Pause':pending?(preview?'Start walk':'Resume'):'Explore',saved=walkSaveAvailable?'Saved on this device':'Unable to save on this device';
    if(compact){
        // Reuse estimates already rendered by the existing walking/planning UI;
        // opening or refreshing tools never calculates a different route.
        const complete=walk.status==='complete',mobile=isSheetLayout();
        const distance=complete?formatDistance(walk.distance||walk.estimatedDistance):$('stat-dist').textContent.replace('--','0');
        const time=complete?(elapsedTime()<60000&&elapsedTime()>0?'<1':minutes)+' min':$('stat-time').textContent.replace('--','0');
        const estimateTitle=complete?'Walk distance and elapsed duration':'Approximate remaining walking distance and duration, including stops';
        const heading=complete?(walk.finishReason==='finished'?'Walk finished':'Walk complete'):active?'Walk in progress':walk.status==='paused'?'Walk paused':'Walk progress';
        const label=primary==='Resume'?'Resume walk':primary;
        const mobileActions=mobile?`<button class="text-btn symbol-action" onclick="showBrowser()">${actionHTML('tree','Explore')}</button>
            <button class="text-btn symbol-action" onclick="newWalk()">${actionHTML('arrow-repeat','New walk')}</button>
            <button class="text-btn symbol-action" data-tools-finish onclick="confirmFinishWalk()" ${WalkSession.unfinished(walk.status)?'':'disabled'}>${actionHTML('flag','Finish')}</button>`:'';
        const actionClass=!active&&pending?'walk-btn primary':'text-btn';
        return `<div class="tools-progress"><div class="tools-progress-heading"><h2 class="tools-section-label${mobile&&!complete&&walk.status!=='paused'?' sr-only':''}">${heading}</h2><span class="summary-save" data-saved="${walkSaveAvailable}" role="img" aria-label="${saved}" title="${saved}">${actionHTML('phone')}<i class="save-indicator bi bi-${walkSaveAvailable?'check-circle-fill':'dash-circle-fill'}" aria-hidden="true"></i></span></div>
            <div class="tools-progress-stats"><p class="tools-progress-count"><strong>${progress.done} / ${progress.total}</strong><span>trees visited</span></p><span class="tools-progress-percent" aria-hidden="true">${progress.percent}%</span></div>
            ${walkProgressTrack(progress,'tools-progress-bar')}
            ${!hasLeg&&!complete?'':!complete&&waitingForTreeGPS()?'<p class="tools-progress-estimate">Waiting for GPS</p>':`<p class="tools-progress-estimate" title="${estimateTitle}"><span>${actionHTML('footprints')}${escapeHTML(distance)}</span><span aria-hidden="true">·</span><span>${actionHTML('clock')}${mobile&&!complete?'~':''}${escapeHTML(time)}${mobile||complete?'':' estimated'}</span><span class="sr-only">${complete?' elapsed':(mobile?' estimated':'')+' remaining, including stops'}</span></p>`}
        </div><div class="summary-actions">${mobileActions||`<button class="${actionClass} symbol-action" data-summary-action="primary" aria-label="${label}" title="${label}" onclick="${active?'pauseWalking()':pending?'requestWalkStart()':'continueExploring()'}">${actionHTML(active?'pause-fill':pending?'play-fill':'tree',label)}</button><button class="text-btn symbol-action new-walk-action" aria-label="Start a new walk" title="New walk" onclick="newWalk()">${actionHTML('arrow-repeat','New walk')}</button><button class="text-btn symbol-action" aria-label="Done with map tools" title="Done" onclick="closeUtility(true)">${actionHTML('check2','Done')}</button>`}</div>`;
    }
    if(walk.status==='complete'){
        const distance=formatDistance(walk.distance||walk.estimatedDistance);
        const elapsed=elapsedTime();
        const stats=[];
        if(progress.done)stats.push(`<div><strong>${progress.done} / ${progress.total}</strong><span>Trees visited</span></div>`);
        if(distance!=='0 m')stats.push(`<div title="${walk.distance?'GPS estimate':'Path estimate'}"><strong>${distance}</strong><span>Distance</span></div>`);
        if(elapsed>0)stats.push(`<div><strong>${elapsed<60000?'&lt;1':minutes} min</strong><span>Duration</span></div>`);
        return `<h2>${walk.finishReason==='finished'?'Walk finished':'Walk complete'}</h2>
            ${stats.length?`<div class="summary-grid completion-stats" style="--summary-columns:${stats.length}">${stats.join('')}</div>`:''}
            <button id="summary-passport" class="passport-entry" type="button" aria-haspopup="dialog" aria-controls="tree-passport" onclick="TreePassport.open()">${actionHTML('passport','Tree Passport')}<span>${discoveries.size} / ${treeData.length}</span>${actionHTML('chevron-right')}</button>
            <div class="summary-actions completion-actions"><button class="walk-btn walk-flow-button primary symbol-action" data-summary-action="primary" type="button" onclick="continueExploring()">${actionHTML('tree','Continue exploring')}</button>
            <button class="walk-flow-button symbol-action new-walk-action" type="button" onclick="newWalk()">${actionHTML('arrow-repeat','New walk')}</button>
            ${walk.journal.some(entry=>entry.action==='visit')?`<button class="walk-flow-button symbol-action" data-summary-undo type="button" onclick="undoLastVisit()">${actionHTML('arrow-counterclockwise','Undo last visit')}</button>`:''}</div>`;
    }
    return `<div class="summary-heading"><h2>Your walk</h2><span class="summary-save" data-saved="${walkSaveAvailable}" role="img" aria-label="${saved}" title="${saved}">${actionHTML('phone')}<i class="save-indicator bi bi-${walkSaveAvailable?'check-circle-fill':'dash-circle-fill'}" aria-hidden="true"></i></span></div><div class="summary-grid"><div><strong>${progress.done} / ${progress.total}</strong><span>${actionHTML('check2-circle','Visited')}</span></div><div><strong>${formatDistance(walk.distance||walk.estimatedDistance)}</strong><span>${actionHTML('footprints',walk.distance?'GPS estimate':'Path estimate')}</span></div><div title="Elapsed time including stops"><strong>${minutes} min</strong><span>${actionHTML('clock','With stops')}</span></div></div>${walkProgressTrack(progress,'summary-progress-bar')}<div class="summary-actions"><button class="walk-btn primary symbol-action" data-summary-action="primary" aria-label="${primary}" title="${primary}" onclick="${active?'pauseWalking()':pending?'requestWalkStart()':'continueExploring()'}">${actionHTML(active?'pause-fill':pending?'play-fill':'tree',primary)}</button><button class="text-btn symbol-action new-walk-action" aria-label="Start a new walk" title="New walk" onclick="newWalk()">${actionHTML('arrow-repeat','New walk')}</button><button class="text-btn symbol-action" aria-label="Done: return to walk planning" title="Done" onclick="closeUtility();showHome()">${actionHTML('check2','Done')}</button>${undo?`<button type="button" class="text-btn symbol-action" data-summary-undo onclick="undoWalkAction()">${actionHTML('arrow-counterclockwise',undo==='skip'?'Undo skip':'Undo visit')}</button>`:''}</div>`;
}
function celebrateToolsVisit(){
    const panel=$('tools-walk-summary');
    if(pendingToolsVisit===null||panel.hidden||$('map-tools').hidden||document.hidden)return;
    const visitedId=pendingToolsVisit;
    pendingToolsVisit=null;
    if(!motionOK())return;
    const count=panel.querySelector('.tools-progress-count strong');
    count?.animate([{transform:'scale(1.065)',color:'var(--walk-progress-saved)'},{transform:'scale(1)'}],
        {duration:480,easing:'ease-out'});
    const bar=panel.querySelector('.tools-progress-bar');
    const percent=Number(bar?.getAttribute('aria-valuenow'));
    if(percent>0&&(walk.status==='exploring'||visitedStops.has(visitedId))){
        const total=walk.status==='exploring'?treeData.length:currentRoute.length;
        const start=Math.max(0,1-100/(total*percent));
        bar.firstElementChild.animate([{transform:`scaleX(${start})`},{transform:'scaleX(1)'}],
            {duration:480,easing:'ease-out'});
    }
}
function renderWalkSummaries(){
    for(const id of ['walk-summary','tools-walk-summary']){
        const panel=$(id),compact=id==='tools-walk-summary',html=walkSummaryHTML(compact);
        // Keep focus stable while the ten-second statistics refresh runs.
        if(panel.innerHTML===html)continue;
        const layoutChanged=compact&&(Boolean(panel.querySelector('[data-tools-finish]'))!==isSheetLayout());
        if(!layoutChanged&&(panel.contains(document.activeElement)||compact&&panel.querySelector('.tools-progress'))){
            const doc=document.createElement('div');doc.innerHTML=html;
            const selectors=compact?['.tools-progress-heading','.tools-progress-stats','.tools-progress-bar','.tools-progress-estimate']:['h2','.summary-grid','.summary-save','.summary-progress-bar'];
            for(const selector of selectors){
                const current=panel.querySelector(selector),next=doc.querySelector(selector);
                if(current&&next&&selector==='.tools-progress-bar'){
                    for(const attr of ['aria-valuenow','aria-valuetext'])current.setAttribute(attr,next.getAttribute(attr));
                    current.firstElementChild.style.width=next.firstElementChild.style.width;
                }else if(current&&next&&current.outerHTML!==next.outerHTML)current.replaceWith(next);
                else if(current&&!next)current.remove();
                else if(next&&!current&&compact)panel.querySelector('.tools-progress').append(next);
                else if(next&&!current)panel.querySelector('.summary-actions').before(next);
            }
            for(const selector of ['[data-summary-action]','[data-summary-undo]']){
                const current=panel.querySelector(selector),next=doc.querySelector(selector);
                if(next&&current&&current.outerHTML!==next.outerHTML){
                    current.innerHTML=next.innerHTML;
                    for(const name of ['class','onclick','aria-label','title']){
                        if(next.hasAttribute(name))current.setAttribute(name,next.getAttribute(name));
                    }
                }else if(next&&!current)panel.querySelector('.summary-actions').append(next);
                else if(current&&!next){
                    if(document.activeElement===current)panel.querySelector('[data-summary-action]').focus({preventScroll:true});
                    current.remove();
                }
            }
            const finish=panel.querySelector('[data-tools-finish]');
            if(finish)finish.disabled=doc.querySelector('[data-tools-finish]').disabled;
        }else panel.innerHTML=html;
    }
    celebrateToolsVisit();
}
function showWalkSummary(){
    if(walk.status==='complete'&&!WalkSession.showsCompletionSummary(currentRoute,visitedStops,walk.finishReason)){continueExploring();return;}
    renderWalkSummaries();
    closeUtility();setWalkView('summary',true);$('walk-summary').focus();
    updateNavigation();saveWalk();
}
function continueExploring(){
    searchText=$('tree-search').value='';
    listFilter=discoveries.size===treeData.length?'all':'nearby';
    syncFilterButtons();showBrowser();saveWalk();
}
function newWalk(){
    if(!confirmWalkReplacement())return;
    selectWalkMode('quick',!isSheetLayout());showHome();
    $('route-options').open=!isSheetLayout();
    updateWalkChoices();
    requestAnimationFrame(()=>{if(walkView==='home'&&walk.status==='preview')$('start-walk').focus();});
}
function confirmWalkReplacement(){
    return !WalkSession.unfinished(walk.status)||window.confirm('Replace this unfinished walk? Your tree discoveries will be kept.');
}
function readerTreeList(){return currentRoute.some(tree=>tree.id===activeTreeId)?currentRoute:treeData;}
function updateTreeStepper(){
    const list=readerTreeList(),index=list.findIndex(tree=>tree.id===activeTreeId);
    $('detail-previous').disabled=index<=0;
    $('detail-next').disabled=index<0||index>=list.length-1;
}
function adjacentTree(delta){
    const list=readerTreeList();
    const index=list.findIndex(t=>t.id===activeTreeId),tree=list[index+delta];
    if(index<0||!tree)return;
    const focus=document.activeElement;
    activateTree(tree.id,{keepSheet:true});
    if(focus.closest('.tree-stepper')&&!focus.disabled)focus.focus({preventScroll:true});
    document.querySelector('.panel-body').scrollTop=0;
    if(walkingPreferences.autoCentreSelection)findTreeOnMap(tree.id,false);
}
function findTreeOnMap(id,collapse=true){
    const tree=treeById.get(id);if(!tree)return;
    if(!map||mapView.contextLost){showStatus('The map is unavailable. You can still read this tree and record a visit.');return;}
    navigation.follow=false;
    if(collapse&&isSheetLayout())setSheetState('peek');
    if(activeTreeId===id)flyToVisible([tree.lat,tree.lng],19,{animate:motionOK(),duration:.4});
    updateNavigation();
}
function updateNavigation(){
    if(activeTree)updateDetailVisitButton(activeTree.id);
    const tree=targetTree();
    const walking=walkView==='walking'&&(!!tree||walk.status==='active');
    syncCardHeader();
    const visible=walking&&!document.body.classList.contains('tree-card-open');
    $('walk-strip').hidden=!visible;
    document.body.classList.toggle('walking-card',walking);
    const hasLocation=WalkNavigation.reliable(userLoc);
    $('recenter-location').hidden=!hasLocation||!map||walk.status==='active';
    $('resume-follow').hidden=!hasLocation||walk.status!=='active'||!map;
    $('resume-follow').setAttribute('aria-pressed',String(navigation.follow));
    $('resume-follow').title=navigation.follow?'Pause automatic following':'Follow my location';
    $('resume-follow').setAttribute('aria-label',$('resume-follow').title);
    $('undo-walk').hidden=!walk.journal.length;
    if(walk.journal.length)setAction('undo-walk','arrow-counterclockwise',walk.journal.at(-1).action==='skip'?'Undo skip':'Undo visit');
    if(!walking){scheduleLayout();return;}
    setAction('pause-walk',walk.status==='active'?'pause-fill':'play-fill',walk.status==='active'?'Pause':'Resume',walk.status==='active'?'Pause walk':'Resume walk');
    const p=TreeWalkCore.progress(currentRoute,visitedStops,walk.skipped),metrics=remainingMetrics();
    $('walk-menu-progress').innerHTML=`${symbolMetric('check2-circle',`${p.done} / ${p.total}`,'Trees visited on this walk')}${symbolMetric('clock',`~${metrics.minutes} min`,'Estimated time remaining')}`;
    $('nav-primary').hidden=!tree||(walk.returning&&walk.status!=='active');
    $('skip-stop').hidden=!tree||walk.returning;
    if(!tree){
        $('nav-arrow').textContent='';$('nav-stop').textContent='';$('nav-distance').textContent='';
        $('nav-tree').disabled=true;$('nav-name').textContent='Ready to finish';
        $('nav-guidance').textContent='Some trees were skipped.';$('nav-guidance').removeAttribute('aria-label');$('nav-guidance').removeAttribute('title');
        scheduleLayout();return;
    }
    const stop=currentRoute.findIndex(t=>t.id===tree.id)+1;
    const stopLabel=walk.returning?'Return leg':walk.detour?'Detour':`${stop} / ${currentRoute.length}`;
    const stopDescription=walk.returning||walk.detour?stopLabel:`Stop ${stop} of ${currentRoute.length}`;
    $('nav-stop').innerHTML=symbolMetric(walk.status==='active'?'geo-alt':'pause-fill',stopLabel,`${walk.status==='active'?'Next':'Paused'} · ${stopDescription}`);
    $('nav-name').textContent=walk.returning?'Return to start':tree.name;
    $('nav-tree').disabled=walk.returning;
    if(waitingForTreeGPS())setContent('nav-distance','');
    else{
        const leg=walkingLeg(walkOrigin(),tree);
        const minutes=leg.distance<walkingPreferences.speed?'<1':Math.ceil(leg.distance/walkingPreferences.speed);
        setContent('nav-distance',leg.network?`${symbolMetric('footprints',formatDistance(leg.distance),`${formatDistance(leg.distance)} via mapped paths${leg.approximate?', with approximate approaches':''}`)}${symbolMetric('clock',`${minutes} min`,'Estimated walk to next point')}`:
            `${symbolMetric('exclamation-triangle','No path','No connected walking path')}${symbolMetric('geo-alt',formatDistance(leg.distance)+' direct','Straight-line distance only')}`);
    }
    updateNavigationAction();
    $('skip-stop').disabled=walk.status!=='active'||walk.returning;
    updateDirection();scheduleLayout();
}
function updateNavigationAction(){
    const primary=$('nav-primary');
    primary.disabled=false;
    if(walk.returning){setAction('nav-primary','check2','Back at start');return;}
    const visit=walk.status==='active'&&(walkingDetailsOpen||navigation.arrivalId===walk.target);
    const permission=visit?visitPermission(walk.target):null;
    if(visit&&!permission.allowed){
        setAction('nav-primary','check2-circle',permission.reason,'Mark visited unavailable. '+permission.reason);
        primary.disabled=true;
    }else setAction('nav-primary',visit?'check2-circle':'eye',visit?'Mark visited':'View tree',visit?'Mark this tree visited':'View tree details');
}
function updateDirection(){
    const tree=targetTree();if(!tree||walkView!=='walking')return;
    const arrow=$('nav-arrow'),guidance=$('nav-guidance');
    let message,description,icon='geo-alt',bearing=null;
    if(!userLoc){
        const quality=document.body.dataset.gpsQuality;
        const waiting=waitingForTreeGPS();
        message=quality==='stale'?'Waiting for fresh GPS':quality==='outside'?'Outside campus':waiting?'Waiting for GPS':`GPS off · ${originDescription()}`;
        description=waiting?'Walking guidance will use your location when a reliable fix is available.':'Distances use the starting tree or last confirmed stop until a reliable location is available.';
    }else if(!WalkNavigation.reliable(userLoc)){
        message=`Weak GPS · ±${Math.round(userLoc.accuracy)} m`;
        description='Waiting for a clearer fix before arrival detection or route guidance.';
        icon='exclamation-triangle';
    }else{
        const leg=walkingLeg(userLoc,tree),look=WalkNavigation.lookAhead(leg.path,userLoc);
        const heading=locationTracker.getHeading();
        if(look){
            bearing=getBearingDegrees(userLoc,look)-(Number.isFinite(heading)?heading:(map?.getBearing()||0));
            message=Number.isFinite(heading)?'Along the path':'Along the map path · no compass';
            description=Number.isFinite(heading)?'The arrow points ahead along the mapped walking path.':'Compass unavailable. Match the arrow to the map orientation.';
            icon='compass';
        }else{
            message=leg.network?'Near the path approach':'No connected path here';
            description=leg.network?'Look for the tree near the mapped path.':'Use the map to check the location. Walking guidance is unavailable here.';
        }
    }
    if(!$('tree-navigation').hidden){
        const arrived=navigation.arrivalId===walk.target&&visitPermission(walk.target).allowed;
        $('tree-navigation').toggleAttribute('data-arrived',arrived);
        $('tree-navigation').toggleAttribute('data-bearing',!arrived&&bearing!==null);
        if(arrived){
            message='Arrived';
            description='You are near '+tree.name+'. Mark visited when ready.';
            icon='check2-circle';
            bearing=null;
        }else if(!userLoc&&!waitingForTreeGPS()&&!['stale','outside'].includes(document.body.dataset.gpsQuality)){
            message='GPS off';
            description='Estimates from '+originDescription()+'. Enable location for live guidance.';
        }else if(bearing!==null){
            message=walk.detour?'Walking via detour':'Walking';
        }
    }
    $('walk-strip').toggleAttribute('data-bearing',bearing!==null);
    arrow.textContent=bearing===null?'◎':'↑';
    arrow.style.transform=bearing===null?'':`rotate(${bearing}deg)`;
    setContent('nav-guidance',actionHTML(icon,message));
    guidance.title=description;guidance.setAttribute('aria-label',message+'. '+description);
}
function resetTravel(){
    navigation.lastFollow=null;
    navigation.course=null;
    if(!mapView.settings.threeD&&map?.getBearing())mapView.resetNorth();
}
function followLocation(first=false,force=false,{flight=first}={}){
    if(!WalkNavigation.reliable(userLoc)||(!navigation.follow&&!force))return;
    if(isSheetLayout()&&(isDragging||sheetState==='expanded'||openUtility||framing.settling))return;
    if(!first&&map?.isMoving())return;
    const previous=navigation.lastFollow;
    if(!first&&previous){
        const distance=getDistance(previous.lat,previous.lng,userLoc.lat,userLoc.lng);
        const course=WalkNavigation.travelBearing(previous,userLoc,navigation.course);
        if(course!==null)navigation.course=course;
        else if(distance<Math.max(6,previous.accuracy,userLoc.accuracy)||userLoc.speed===0){
            if(userLoc.timestamp-previous.timestamp>25000)navigation.lastFollow=userLoc;
            return;
        }
    }
    navigation.lastFollow=userLoc;
    flyToVisible([userLoc.lat,userLoc.lng],first&&!navigation.lastZoomed?19:mapView.getZoom(),{
        animate:motionOK(),duration:.7,flight,follow:true,bearing:walk.status==='active'&&navigation.follow?navigation.course:null
    });
    navigation.lastZoomed=true;
}
function focusTreeWalkOrigin(force=false){
    if(walk.status==='active'&&walkView==='walking'){
        if(!WalkNavigation.reliable(userLoc)&&isSheetLayout()&&targetTree()&&!framing.settling&&sheetState==='half'){
            const tree=targetTree();
            flyToVisible([tree.lat,tree.lng],mapView.getZoom(),{flight:false,keepFollow:true});
        }else followLocation(true,force,{flight:false});
    }
}
function handleWalkingLocation(location,first){
    if(!Number.isFinite(location.timestamp)||Date.now()-location.timestamp>15000){showStatus('Waiting for a fresh GPS reading.',false,'gps');return;}
    if($('app-status').dataset.category==='gps')showStatus('');
    document.body.dataset.gpsQuality=location.accuracy>50?'weak':'good';
    if(first){
        if(walk.status==='preview'&&walk.mode!=='single'){
            const follow=navigation.follow;
            selectWalkMode(walk.mode,false);
            navigation.follow=follow;
        }
        if(walk.gpsPlanPending){
            rememberReturnOrigin(location);
            walk.gpsPlanPending=false;
        }
        navigation.offRouteSince=0;generateSmartRoutes({force:true});updateWalkChoices();
    }
    if(walk.status==='active'){
        if(location.accuracy<=35){
            const previous=navigation.lastTrack;
            if(previous){
                const delta=getDistance(previous.lat,previous.lng,location.lat,location.lng),seconds=(location.timestamp-previous.timestamp)/1000;
                if(seconds>0&&seconds<30&&delta>Math.max(6,(previous.accuracy+location.accuracy)*.35)&&delta/seconds<3)walk.distance+=delta;
                // Retain an anchor until displacement exceeds the noise floor.
                if(delta>Math.max(6,location.accuracy*.5)||seconds>30)navigation.lastTrack=location;
            }else navigation.lastTrack=location;
        }else navigation.lastTrack=null;
        checkArrival(location);checkReroute(location);
    }
    refreshBrowserOrigin();
    if(first&&walk.status==='active'&&(walk.mode==='single'||walk.detour!==null))focusTreeWalkOrigin();
    else followLocation(first);
    updateNavigation();
    if(activeTree)updateDetailMiniCoords(activeTree);
    mapView.scheduleFocusLabel();
}
let lastBrowserFix=null;
function refreshBrowserOrigin(){
    if(walkView!=='browse')return;
    const fix=originUsesGPS()?userLoc:null;
    if(Boolean(fix)!==Boolean(lastBrowserFix)||(fix&&getDistance(lastBrowserFix.lat,lastBrowserFix.lng,fix.lat,fix.lng)>25))renderTreeCards();
}
function clearArrival(){
    navigation.arrivalId=null;navigation.arrivalReadings=[];$('arrival').hidden=true;
}
function checkArrival(location){
    const target=targetTree();if(!target||walk.returning)return;
    const distance=getDistance(location.lat,location.lng,target.lat,target.lng);
    if(navigation.arrivalId===target.id){
        $('arrival').hidden=isTreeNavigation()||!visitPermission(target.id).allowed;
        if(location.accuracy>50||distance-location.accuracy*.5>ARRIVAL_DISTANCE*1.35){navigation.arrivalId=null;navigation.arrivalReadings=[];$('arrival').hidden=true;scheduleLayout();}
        return;
    }
    navigation.arrivalReadings=TreeWalkCore.nearArrival(navigation.arrivalReadings,{...location,distance},target,ARRIVAL_DISTANCE);
    if(navigation.arrivalReadings.length>=3&&navigation.arrivalReadings[2].timestamp-navigation.arrivalReadings[0].timestamp>=4000){
        navigation.arrivalId=target.id;$('arrival-text').textContent=`You're near ${target.name}`;$('arrival').hidden=isTreeNavigation();
        if(isTreeNavigation()&&isSheetLayout()&&sheetState==='peek')setSheetState('half');
        scheduleLayout();
    }
}
function checkReroute(location){
    const {since,shouldReroute}=WalkNavigation.rerouteState({since:navigation.offRouteSince,last:navigation.lastReroute,location,path:currentPath});
    navigation.offRouteSince=since;
    if(!shouldReroute)return;
    navigation.lastReroute=Date.now();navigation.offRouteSince=0;
    generateSmartRoutes({force:true});showStatus('Path updated. Your next stop is unchanged.');
}
function maybeRefreshWalkingRoute(force=false){
    if(document.hidden)return;
    const now=Date.now();
    if(force||(originUsesGPS()&&walk.status==='active'&&!navigation.offRouteSince&&now-navigation.lastRender>6000&&
        (!lastUserRouteRenderLoc||getDistance(userLoc.lat,userLoc.lng,lastUserRouteRenderLoc.lat,lastUserRouteRenderLoc.lng)>Math.max(15,userLoc.accuracy))))generateSmartRoutes({force:true});
}
let currentPath=null;
function drawWalkingRoute(options={}){
    if(!walkingReady)return;
    const fc=features=>({type:'FeatureCollection',features});
    const makeLine=(coords,phase)=>({type:'Feature',geometry:{type:'LineString',coordinates:coords.map(p=>[p[1],p[0]])},properties:{phase}});
    const network=[],direct=[];let from=walkOrigin();
    const repeats={counts:new Map(),coordsByKey:new Map()};
    const pending=waitingForTreeGPS()?[]:pendingTrees(),ordered=walk.returning?[returnPoint()]:[...pending];
    if(!walk.returning&&walk.returnToStart&&currentRoute.length>1&&pending.length)ordered.push(returnPoint());
    if(walk.status==='active'&&walk.positionId!==walk.startId){
        let previous=treeById.get(walk.startId);
        for(const tree of currentRoute.filter(tree=>visitedStops.has(tree.id))){
            const leg=walkingLeg(previous,tree);
            if(leg.path?.length>=2)network.push(makeLine(leg.path,'completed'));
            previous=tree;
        }
    }
    currentPath=null;
    ordered.forEach((tree,i)=>{
        const leg=walkingLeg(from,tree),phase=i===0?'current':'future';
        if(i===0)currentPath=leg.path;
        if(leg.path?.length>=2)network.push(makeLine(leg.path,phase));
        if(leg.approaches){
            const [origin,a,b,destination]=leg.approaches;
            if(leg.offsets[0]>2)direct.push(makeLine([origin,a],phase));
            if(leg.offsets[1]>2)direct.push(makeLine([b,destination],phase));
            addPathToRepeatCounts(leg.path,repeats.counts,repeats.coordsByKey);
        }
        from=tree;
    });
    const highlight=buildRepeatHighlights(repeats);
    mapView.setRoute({'route-network':fc(network),'route-direct':fc(direct),repeats:fc(highlight.features),'repeat-labels':fc(highlight.labels),endpoints:fc(routeEndpoints())});
    updateProgress();navigation.lastRender=Date.now();lastUserRouteRenderLoc=userLoc?{...userLoc}:null;
    updatePlanner();
}
function applyWalkingPreferences(){
    walkingPreferences.outdoor=mapView.basemap==='light';
    document.body.classList.toggle('outdoor',walkingPreferences.outdoor);
    document.body.dataset.mapTheme=mapView.basemap;
    $('auto-centre-selection').checked=walkingPreferences.autoCentreSelection;
    const selected={basemap:mapView.basemap,'layer-buildings':mapView.settings.buildings?'on':'off','layer-route':mapView.settings.route?'on':'off'};
    for(const [id,value]of Object.entries(selected))for(const input of $(id).querySelectorAll('input')){
        input.checked=input.value===value&&(id!=='basemap'||!mapView.localStyle);input.disabled=!map||mapView.contextLost||(id==='layer-buildings'&&mapView.settings.threeD);
    }
    $('buildings-setting').hidden=mapView.settings.threeD;
    $('mode-3d').textContent='3D';
    $('mode-2d').setAttribute('aria-pressed',String(!mapView.settings.threeD));
    $('mode-3d').setAttribute('aria-pressed',String(mapView.settings.threeD));
    const label='3D campus view';
    $('mode-3d').setAttribute('aria-label',label);$('mode-3d').title=label;
    $('mode-3d').disabled=!map||mapView.contextLost;
    $('mode-2d').disabled=!map||mapView.contextLost;
    $('map-north').disabled=!map||mapView.contextLost;
}
function saveWalkingPreferences(){try{localStorage.setItem(WALK_PREFS_KEY,JSON.stringify(walkingPreferences));}catch{}applyWalkingPreferences();}
function syncCameraLayout(sheet,resized){
    if(!walkingReady||!map)return;
    const home=mobileHomeOverview();
    mapView.setAllTreesVisible(walk.status==='exploring'||home);
    if(!sheet){
        framing.previous=null;
        framing.pending=null;
        framing.resized=false;
        mapView.setViewportPadding(getMapPadding(),resized);
        return;
    }
    if(resized||!map.getPadding().bottom){
        framing.previous=null;
        framing.resized=true;
    }
    if(isDragging||framing.settling||sheetState==='expanded'||openUtility||!framing.resized)return;
    framing.resized=false;
    if(home&&framing.mode==='overview')fitHomeView({animate:false,maxZoom:18});
    else mapView.setViewportPadding(getMapPadding(),true);
}
function scheduleLayout(){if(layoutTimer)return;layoutTimer=requestAnimationFrame(()=>{layoutTimer=null;updateAdaptiveLayout();});}
let lastLayoutKey='';
function updateAdaptiveLayout(){
    const viewport=window.visualViewport;
    document.documentElement.style.setProperty('--viewport-height',`${viewport?.height||innerHeight}px`);
    document.documentElement.style.setProperty('--viewport-top',`${viewport?.offsetTop||0}px`);
    const sheet=isSheetLayout(),wasSheet=document.body.classList.contains('sheet-layout');
    document.body.classList.toggle('sheet-layout',sheet);
    syncToolLayout(sheet);
    const browserBodyStyle=getComputedStyle(document.querySelector('.panel-body'));
    document.body.classList.toggle('short-reading',sheet&&document.body.classList.contains('tree-card-open')&&(viewport?.width||innerWidth)>(viewport?.height||innerHeight)&&(viewport?.height||innerHeight)<parseFloat(getComputedStyle(document.documentElement).fontSize)*26);
    if(document.body.classList.contains('tree-card-open'))syncPlantReaderLayout();
    if(sheet&&!wasSheet&&walkView==='walking')sheetState=isTreeNavigation()?'half':walkingDetailsOpen?'expanded':'peek';
    if(sheet&&isDragging)setSheetHeight(draggedSheetHeight);
    else if(sheet!==wasSheet||uiPanel.dataset.sheetState!==sheetState||
        uiPanel.hasAttribute('data-compact-home')!==(sheet&&walkView==='home'))setSheetState(sheetState,false);
    else setSheetHeight(sheet?sheetHeights()[sheetState]:null);
    const tools=document.querySelector('.map-controls');
    const rem=parseFloat(getComputedStyle(document.documentElement).fontSize),h=viewport?.height||innerHeight;
    const visibleTools=[...tools.children].filter(child=>child.getClientRects().length);
    const locationLabel=sheet?'Locate me and follow my location':locationTracker.isTracking()?'Stop location tracking':'Track my location';
    gpsButton.setAttribute('aria-label',locationLabel);
    gpsButton.title=locationLabel;
    $('location-layer').checked=locationTracker.isTracking();
    // Measure the vertical layout independently of the current compact layout;
    // otherwise the horizontal zoom pair makes this threshold oscillate.
    const verticalTools=visibleTools.reduce((height,child)=>height+(child.classList.contains('map-zoom-group')?rem*6:Math.max(rem*2.75,child.offsetHeight)),0)+Math.max(0,visibleTools.length-1)*rem*.5;
    const compact=sheet&&(sheetState==='expanded'||h-sheetHeights().half<verticalTools+rem*2);
    document.body.classList.toggle('compact-map',compact);
    let browserScrollAll=false;
    if(walkView==='browse'){
        const body=document.querySelector('.panel-body'),firstRow=stopsList.querySelector('.tree-row');
        const chrome=stopsList.getBoundingClientRect().top-body.getBoundingClientRect().top+body.scrollTop+parseFloat(browserBodyStyle.paddingBottom);
        browserScrollAll=sheet||chrome+(firstRow?.offsetHeight||rem*5)>body.clientHeight;
    }
    document.body.classList.toggle('browser-scroll-all',browserScrollAll);
    const toolbar=tools.getBoundingClientRect();
    const beside=compact&&toolbar.left>=12*rem;
    const statusTop=compact&&!beside?toolbar.bottom+8:toolbar.top;
    const status=$('app-status'),update=$('app-update');
    status.style.setProperty('--status-right',beside?`${innerWidth-toolbar.left+8}px`:'');
    status.style.setProperty('--status-top',`${statusTop}px`);
    if(update&&!update.hidden){
        const updateTop=Math.max(statusTop,status.getBoundingClientRect().bottom+8);
        update.style.setProperty('--update-top',`${updateTop}px`);
    }
    const mapRect=$('map').getBoundingClientRect();
    const navHeight=`${document.querySelector('.detail-nav').offsetHeight}px`;
    if(uiPanel.style.getPropertyValue('--reading-nav-height')!==navHeight)uiPanel.style.setProperty('--reading-nav-height',navHeight);
    const key=`${mapRect.width}|${mapRect.height}|${window.devicePixelRatio||1}`;
    const resized=key!==lastLayoutKey;
    if(resized){lastLayoutKey=key;mapView.resize();}
    positionOpenPopovers();
    syncCameraLayout(sheet,resized);
}
function resumeMobileLocation(){
    if(sheetState==='expanded')setSheetState('half');
    navigation.follow=true;
    navigation.lastFollow=null;
    navigation.course=null;
    navigation.lastZoomed=framing.mode==='free';
    framing.pending=null;
    followLocation(true);
    updateNavigation();
    return locationTracker.tracking;
}
function pauseFollow(){
    framing.mode='free';
    framing.previous=null;
    framing.pending=null;
    if(!navigation.follow)return;
    navigation.follow=false;
    map?.stop();
    updateNavigation();
}
map?.on('dragstart',pauseFollow);
map?.on('moveend',event=>{if(!event.layoutResize&&!document.hidden)saveWalk();});
map?.on('rotatestart',event=>{if(event.originalEvent)pauseFollow();});
map?.on('zoomstart',event=>{if(event.originalEvent)pauseFollow();});
map?.on('rotate',()=>{$('map-north').style.setProperty('--map-bearing',`${-map.getBearing()}deg`);if(walkingReady)updateDirection();});
document.getElementById('map').addEventListener('wheel',pauseFollow,{passive:true});
document.getElementById('map').addEventListener('touchstart',e=>{if(e.touches.length>1)pauseFollow();},{passive:true});
document.getElementById('map').addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','+','-','='].includes(e.key))pauseFollow();});
$('map-zoom-in').onclick=()=>{pauseFollow();mapView.zoomBy(1);};$('map-zoom-out').onclick=()=>{pauseFollow();mapView.zoomBy(-1);};
$('map-north').onclick=()=>{pauseFollow();mapView.resetNorth();};
$('start-walk').onclick=()=>requestWalkStart();
$('walk-location').oncancel=()=>{pendingSingleTree=null;};
$('cancel-walk-start').onclick=()=>{
    pendingSingleTree=null;
    $('walk-location').close();
};
$('enable-walk-location').onclick=()=>startWithLocation(true);
$('start-without-location').onclick=()=>startWithLocation(false);
$('undo-walk').onclick=()=>{closeUtility();undoWalkAction();};
$('walk-review').onclick=showWalkSummary;
$('home-stop-list').onclick=event=>{const button=event.target.closest('[data-tree-id]');if(button)activateTree(Number(button.dataset.treeId),{locate:true});};
$('close-browser').onclick=()=>{
    if(walk.status!=='active'){showHome();return;}
    walkingDetailsOpen=false;walkView='walking';renderWalkingDetails();setWalkView('walking');
    if(isSheetLayout())setSheetState(isTreeNavigation()?'half':'peek');
    $(isTreeNavigation()?'detail-back':'walk-trees').focus({preventScroll:true});
};
$('browser-trees-tab').onclick=()=>{if(walkView==='browse')$('tree-search').focus({preventScroll:true});else {showBrowser();$('browser-trees-tab').focus({preventScroll:true});}};
function refreshResults(){
    clearTimeout(previewTimer);
    renderSidebar();
    stopsList.scrollTop=0;
    saveWalk();
}
$('tree-sort').onchange=e=>{listSort=e.target.value;refreshResults();};
$('walk-mode').onchange=e=>{
    if(!confirmWalkReplacement()){e.target.value=walk.mode;return;}
    selectWalkMode(e.target.value);if(walk.status!=='exploring'&&walkView!=='home')showHome();updateWalkChoices();
};
$('walk-exit').onclick=()=>{if(confirmWalkReplacement())exitSelectedWalk();};
$('clear-photo-cache').onclick=clearTreeWalkCache;
$('walk-mode').addEventListener('focus',updateWalkChoices);
$('tree-search').addEventListener('input',e=>{
    searchText=e.target.value;
    clearTimeout(previewTimer);
    previewTimer=setTimeout(refreshResults,120);
});
function syncFilterButtons(){
    $('nearby-radius-row').hidden=listFilter!=='nearby';$('nearby-radius').value=nearbyRadius;
    $('nearby-origin').textContent='from '+originDescription();
    for(const button of document.querySelectorAll('[data-filter]'))button.setAttribute('aria-pressed',String(button.dataset.filter===listFilter));}
for(const button of document.querySelectorAll('[data-filter]'))button.onclick=()=>{listFilter=button.dataset.filter;syncFilterButtons();refreshResults();};
$('nearby-radius').onchange=event=>{nearbyRadius=Number(event.target.value);refreshResults();};
$('pause-walk').onclick=()=>{
    if(walk.status!=='active'){startWalking();return;}
    pauseWalking();$('start-walk').focus();
};
$('skip-stop').onclick=skipStop;
$('show-route').onclick=()=>{closeUtility();pauseFollow();if(isSheetLayout())setSheetState('peek');fitHomeView({animate:motionOK()});};
$('resume-follow').onclick=()=>{
    if(navigation.follow){pauseFollow();return;}
    navigation.follow=true;navigation.lastFollow=null;navigation.course=null;followLocation(true);updateNavigation();
};
$('recenter-location').onclick=()=>{navigation.lastFollow=null;followLocation(true,true);};
$('nav-tree').onclick=openWalkingDetails;
$('nav-primary').onclick=()=>{
    if(walk.status!=='active'){openWalkingDetails();return;}
    if(walk.returning){completeWalking();return;}
    if(!walkingDetailsOpen&&navigation.arrivalId!==walk.target){openWalkingDetails();return;}
    const id=walk.target;if(id&&!visitedStops.has(id))toggleVisited(id);
};
$('walk-menu-toggle').onclick=()=>toggleUtility('walk-menu','walk-menu-toggle');
$('map-tools-toggle').onclick=()=>{
    const opening=$('map-tools').hidden;
    toggleUtility('map-tools','map-tools-toggle');
    if(opening&&locationEnabled)locationTracker?.start();
};
$('walk-trees').onclick=showBrowser;
function confirmFinishWalk(){
    const dialog=$('finish-walk-confirm');
    $('finish-walk-title').textContent=isTreeNavigation()?'Exit navigation?':'Finish this walk?';
    dialog.returnValue='';
    dialog.showModal();
}
$('finish-walk').onclick=confirmFinishWalk;
$('finish-walk-confirm').onclose=event=>{
    if(event.currentTarget.returnValue==='finish')completeWalking('finished');
};
for(const button of document.querySelectorAll('[data-close-popover]'))button.onclick=()=>closeUtility(true);
document.addEventListener('pointerdown',event=>{
    if(openUtility&&!openUtility.panel.contains(event.target)&&!openUtility.toggle.contains(event.target)&&!$('finish-walk').contains(event.target))closeUtility();
});
$('basemap').onchange=event=>{if(event.target.checked)mapView.setBasemap(event.target.value);};
$('layer-buildings').onchange=event=>{if(event.target.checked)mapView.setBuildingsVisible(event.target.value==='on');};
$('layer-route').onchange=event=>{if(event.target.checked)mapView.setRouteVisible(event.target.value==='on');};
$('auto-centre-selection').onchange=event=>{walkingPreferences.autoCentreSelection=event.target.checked;saveWalkingPreferences();};
$('mode-3d').onclick=()=>{if(!mapView.settings.threeD){pauseFollow();mapView.set3D(true);}};
$('mode-2d').onclick=()=>{if(mapView.settings.threeD){pauseFollow();mapView.set3D(false);}};
window.addEventListener('treewalk:mapsettings',()=>applyWalkingPreferences());
window.addEventListener('treewalk:mapavailability',()=>applyWalkingPreferences());
$('walk-return').onchange=event=>{
    walk.returnToStart=event.target.checked;
    if(walk.status==='preview'&&walk.mode!=='single')selectWalkMode(walk.mode,false);else refreshWalk();
    updateWalkChoices();
};
let enableLegacyAutoCentre=false;
try{
    const saved=JSON.parse(localStorage.getItem(WALK_PREFS_KEY)||'{}');
    walkingPreferences.outdoor=saved.outdoor===true;
    if([55,72,90].includes(saved.speed))walkingPreferences.speed=saved.speed;
    if([1,1.5,3].includes(saved.stopMinutes))walkingPreferences.stopMinutes=saved.stopMinutes;
    // Enable auto-centre once for existing installs, then respect subsequent choices.
    enableLegacyAutoCentre=!(saved.version>=WALK_PREFS_VERSION)&&saved.autoCentreSelection===false;
    walkingPreferences.autoCentreSelection=enableLegacyAutoCentre||saved.autoCentreSelection!==false;
}catch{}
if(enableLegacyAutoCentre)saveWalkingPreferences();
else applyWalkingPreferences();
const adaptiveObserver=new ResizeObserver(scheduleLayout);adaptiveObserver.observe(uiPanel);adaptiveObserver.observe($('walk-strip'));adaptiveObserver.observe(document.querySelector('.header-top'));
adaptiveObserver.observe($('map'));
adaptiveObserver.observe($('tree-navigation'));
for(const id of ['map-tools','walk-menu','custom-panel'])adaptiveObserver.observe($(id));
adaptiveObserver.observe(document.querySelector('.detail-nav'));
adaptiveObserver.observe($('walk-home'));
adaptiveObserver.observe($('walk-trees-header'));
adaptiveObserver.observe($('browse-controls'));adaptiveObserver.observe($('browser-list-meta'));
adaptiveObserver.observe($('app-status'));
adaptiveObserver.observe(document.querySelector('.map-controls'));
map?.on('style.load',()=>requestAnimationFrame(scheduleLayout));
$('route-options').addEventListener('toggle',scheduleLayout);
$('route-options').addEventListener('toggle',()=>{
    if(!$('route-options').open)return;
    updateWalkChoices();
    requestAnimationFrame(()=>{
        const body=document.querySelector('.panel-body'),panel=$('route-options').getBoundingClientRect(),viewport=body.getBoundingClientRect();
        const end=$('start-walk').hidden?panel.bottom:$('start-walk').getBoundingClientRect().bottom;
        if(end>viewport.bottom)body.scrollBy({top:Math.max(0,Math.min(panel.top-viewport.top,end-viewport.bottom+parseFloat(getComputedStyle(body).paddingBottom))),behavior:motionOK()?'smooth':'auto'});
    });
});
window.addEventListener('resize',scheduleLayout,{passive:true});window.visualViewport?.addEventListener('resize',scheduleLayout,{passive:true});window.visualViewport?.addEventListener('scroll',scheduleLayout,{passive:true});
let locationStartupHandled=false;
function startDefaultLocation(){
    if(locationStartupHandled||!walkingReady||document.hidden)return;
    locationStartupHandled=true;
    if(locationEnabled)locationTracker.start({requestOrientation:false});
}
function suspendWalk(){
    if(walk.status==='active'&&suspendedAt===null){
        settleTimer();suspendedAt=Date.now();
    }
    suspendedSensors=locationTracker.isTracking()||suspendedSensors;
    if(locationTracker.isTracking())locationTracker.suspend();
    userLoc=null;navigation.lastTrack=null;navigation.offRouteSince=0;clearArrival();
    if(activeTree)updateDetailVisitButton(activeTree.id);
    saveWalk();
}
function recoverWalk(){
    if(document.hidden)return;
    if(suspendedAt!==null&&walk.status==='active'){
        walk.tick=Date.now();
        walk.elapsed+=Math.max(0,walk.tick-suspendedAt);
    }
    if(suspendedSensors&&locationEnabled)locationTracker.resume();
    startDefaultLocation();
    suspendedAt=null;suspendedSensors=false;
    refreshBrowserOrigin();
    updateNavigation();scheduleLayout();
}
window.addEventListener('pagehide',suspendWalk);
window.addEventListener('pageshow',recoverWalk);
document.addEventListener('visibilitychange',()=>document.hidden?suspendWalk():recoverWalk());
setInterval(()=>{if(!document.hidden&&walk.status==='active'){saveWalk();updateDirection();if(walkView==='summary'||openUtility?.panel.id==='map-tools')renderWalkSummaries();}},10000);
let lastHeadingUpdate=0;
locationTracker.options.onHeadingChanged=()=>{if(Date.now()-lastHeadingUpdate>200){lastHeadingUpdate=Date.now();updateDirection();}};
for(const button of document.querySelectorAll('.map-controls button')){
    if(!button.getAttribute('aria-label')&&button.title)button.setAttribute('aria-label',button.title);
    button.removeAttribute('title');
}
document.addEventListener('keydown',event=>{
    if(document.querySelector('dialog[open]'))return;
    const dialog=$('lightbox').style.display==='flex'?$('lightbox'):$('about-modal').classList.contains('show')?$('about-modal'):null;
    if(event.key==='Escape'){
        if(dialog===$('lightbox'))closeLightbox();
        else if(dialog)closeAboutModal();
        else closeUtility(true);
        return;
    }
    if(!dialog)return;
    if(event.key==='Tab'){
        const items=[...dialog.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),summary,[tabindex="0"]')].filter(el=>el.getClientRects().length);
        const first=items[0],last=items.at(-1);
        if(first&&(!dialog.contains(document.activeElement)||(event.shiftKey&&document.activeElement===first))){event.preventDefault();last.focus();}
        else if(last&&!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
});
window.addEventListener('offline',()=>{mapView.useCampusStyle();showStatus('Offline campus map. Trees, walking paths and saved progress are available.',true,'network');});
window.addEventListener('online',()=>{if(mapView.localStyle)mapView.setBasemap(mapView.basemap);if($('app-status').dataset.category==='network')showStatus('Connection restored.');});
if(!navigator.onLine)showStatus('Offline campus map. Larger photos require a connection.',true,'network');
scheduleLayout();
resolveWalkingExperience();
