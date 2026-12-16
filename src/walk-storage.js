/* Additive V1 session storage and migration to permanent tree identifiers. */
(function(root,factory){
    const api=factory(typeof module==='object'&&module.exports?require('./walk-session.js'):root.WalkSession);
    if(typeof module==='object'&&module.exports)module.exports=api;
    else root.WalkStorage=api;
})(globalThis,function(Session){
    'use strict';
    const views=['home','walking','browse','detail','summary'];
    const sheetStates=['peek','half','expanded'];

    function restore(raw, trees, core){
        const saved=core.restore(raw,trees);
        if(!saved)return null;
        const keys=new Map(trees.flatMap(tree=>[[tree.key,tree.id],[tree.legacyKey,tree.id]]).filter(([key])=>typeof key==='string'));
        const id=key=>keys.get(key)||null;
        const ids=values=>[...new Set(Array.isArray(values)?values.map(id).filter(Boolean):[])];
        const visited=new Set(saved.visited);
        const discover=new Set([...(Array.isArray(raw.discoveries)?ids(raw.discoveries):saved.visited),...saved.visited]);
        const passport=Session.newPassport();
        const history=raw.passport;
        if(Number.isSafeInteger(history?.previousWalks)&&history.previousWalks>=0){
            passport.previousWalks=history.previousWalks;
        }
        passport.favourites=new Set(ids(history?.favourites));
        passport.revisits=new Set(ids(history?.revisits).filter(treeId=>visited.has(treeId)));
        for(const [key,date] of Object.entries(history?.dates||{})){
            const treeId=id(key);
            if(!discover.has(treeId)||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))continue;
            const day=new Date(date+'T00:00:00Z');
            if(Number.isFinite(day.getTime())&&day.toISOString().startsWith(date))passport.dates.set(treeId,date);
        }
        const skipped=new Set(saved.skipped.filter(treeId=>!visited.has(treeId)));
        const validTarget=treeId=>treeId&&!visited.has(treeId)&&!skipped.has(treeId);
        const detour=Session.unfinished(saved.status)&&validTarget(id(raw.detour))?id(raw.detour):null;
        const ui=raw.ui;
        const journal=(Array.isArray(raw.journal)?raw.journal:[]).slice(-30).flatMap(entry=>{
            const treeId=id(entry?.tree);
            if(!treeId||!['visit','skip'].includes(entry.action))return [];
            return [{action:entry.action,id:treeId,known:entry.known===true,wasSkipped:entry.wasSkipped===true,walkVisit:entry.walkVisit===true,
                position:id(entry.position),estimate:Math.max(0,Number(entry.estimate)||0),
                detour:id(entry.detour),returnTarget:id(entry.returnTarget),order:ids(entry.order)}];
        });
        return {...saved,passport,visited,discover,skipped,detour,journal,returnTarget:detour?id(raw.returnTarget):null,
            target:saved.status==='complete'?null:detour||(saved.route.includes(saved.target)&&validTarget(saved.target)?saved.target:null),
            resumeGPS:raw.resumeGPS===true,
            returnToStart:raw.returnToStart===true,returning:Session.unfinished(saved.status)&&raw.returning===true,
            returnOrigin:Number.isFinite(raw.returnOrigin?.lat)&&Math.abs(raw.returnOrigin.lat)<=90&&
                Number.isFinite(raw.returnOrigin?.lng)&&Math.abs(raw.returnOrigin.lng)<=180?raw.returnOrigin:null,
            gpsPlanPending:saved.status==='paused'&&raw.gpsPlanPending===true,
            finishReason:raw.finishReason==='finished'?'finished':'exhausted',
            ui:ui&&views.includes(ui.view)?{
                view:ui.view,sheet:sheetStates.includes(ui.sheet)?ui.sheet:'half',selection:id(ui.selection),
                detailReturn:views.includes(ui.detailReturn)?ui.detailReturn:'browse',reading:ui.reading===true,
                filter:['all','nearby','unvisited','visited'].includes(ui.filter)?ui.filter:'all',
                sort:['name','distance','route'].includes(ui.sort)?ui.sort:'name',
                search:typeof ui.search==='string'?ui.search.slice(0,200):'',radius:[100,250,500].includes(ui.radius)?ui.radius:250,
                tab:ui.tab==='resources'?'resources':'overview',
                scroll:Array.isArray(ui.scroll)&&ui.scroll.length===3&&ui.scroll.every(Number.isFinite)?ui.scroll.map(n=>Math.max(0,n)):null,
                camera:Array.isArray(ui.camera)&&ui.camera.length===3&&ui.camera.every(Number.isFinite)?ui.camera:null
            }:null};
    }

    function encode({walk,route,visited,discover,treeById,elapsed,ui}){
        const key=id=>treeById.get(id)?.key||null;
        const keys=ids=>[...ids].map(key).filter(Boolean);
        const passport=walk.passport||Session.newPassport();
        return {version:1,mode:walk.mode,status:walk.status,route:route.map(tree=>tree.key),
            passport:{
                favourites:keys(passport.favourites),previousWalks:passport.previousWalks,
                revisits:keys(passport.revisits),
                dates:Object.fromEntries([...passport.dates].filter(([id])=>discover.has(id)).map(([id,date])=>[key(id),date]))
            },
            visited:keys(visited),discoveries:keys(discover),skipped:keys(walk.skipped),target:key(walk.target),
            start:key(walk.startId),position:key(walk.positionId),elapsed,distance:walk.distance,
            estimatedDistance:walk.estimatedDistance,detour:key(walk.detour),returnTarget:key(walk.returnTarget),
            resumeGPS:walk.resumeGPS,returnToStart:walk.returnToStart,
            returning:walk.returning,returnOrigin:walk.returnOrigin,gpsPlanPending:walk.gpsPlanPending,finishReason:walk.finishReason,ui:{...ui,selection:key(ui.selection)},
            journal:walk.journal.slice(-30).map(entry=>({action:entry.action,tree:key(entry.id),known:entry.known,wasSkipped:entry.wasSkipped,
                walkVisit:entry.walkVisit,position:key(entry.position),estimate:entry.estimate,detour:key(entry.detour),
                returnTarget:key(entry.returnTarget),order:keys(entry.order)}))};
    }

    return {encode,restore};
});
