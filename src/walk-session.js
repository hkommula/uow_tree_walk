/* In-memory session transitions and the progress undo journal. */
(function(root,factory){
    const api=factory();
    if(typeof module==='object'&&module.exports)module.exports=api;
    else root.WalkSession=api;
})(globalThis,function(){
    'use strict';
    const unfinished=status=>['active','paused','saved'].includes(status);
    const allStopsVisited=(route,visited)=>route.length>0&&route.every(tree=>visited.has(tree.id));
    const showsCompletionSummary=(route,visited,reason)=>route.length>1&&(reason==='finished'||allStopsVisited(route,visited));

    function newPassport(){
        return {favourites:new Set(),dates:new Map(),revisits:new Set(),previousWalks:0};
    }

    // Count the current walk separately so reopening it with Undo is reversible.
    function completedWalks(walk,route,visited){
        const complete=walk.status==='complete'&&allStopsVisited(route,visited);
        return walk.passport.previousWalks+Number(complete);
    }

    function archiveWalk(walk,route,visited){
        walk.passport.previousWalks=completedWalks(walk,route,visited);
        walk.passport.revisits.clear();
    }

    function localDay(now=new Date()){
        const month=String(now.getMonth()+1).padStart(2,'0');
        const day=String(now.getDate()).padStart(2,'0');
        return `${now.getFullYear()}-${month}-${day}`;
    }

    function record(walk, action, id, {visited,discover,route,walkVisit=false}){
        if(action==='skip'&&visited.has(id))return false;
        walk.journal.push({action,id,known:discover.has(id),wasSkipped:walk.skipped.has(id),walkVisit,position:walk.positionId,
            estimate:walk.estimatedDistance,detour:walk.detour,returnTarget:walk.returnTarget,
            order:action==='skip'?route.map(tree=>tree.id):[]});
        if(walk.journal.length>30)walk.journal.shift();
        if(action==='skip')walk.skipped.add(id);
        else{
            if(walk.passport){
                if(!discover.has(id))walk.passport.dates.set(id,localDay());
                else if(walkVisit)walk.passport.revisits.add(id);
            }
            discover.add(id);
            walk.skipped.delete(id);
            if(walkVisit)visited.add(id);
        }
        return true;
    }

    function undo(walk, {visited,discover}, id=null){
        const index=walk.journal.findLastIndex(entry=>id===null||entry.id===id);
        if(index<0)return null;
        const [entry]=walk.journal.splice(index,1);
        if(entry.action==='skip')walk.skipped.delete(entry.id);
        else{
            if(entry.walkVisit)visited.delete(entry.id);
            walk.passport?.revisits.delete(entry.id);
            if(!entry.known){
                discover.delete(entry.id);
                walk.passport?.dates.delete(entry.id);
            }
            if(entry.wasSkipped)walk.skipped.add(entry.id);
            if(walk.positionId===entry.id){
                walk.positionId=entry.position;
                walk.estimatedDistance=entry.estimate;
            }
        }
        if(walk.status==='complete'&&walk.finishReason==='exhausted'&&(entry.walkVisit||entry.action==='skip')){
            walk.status='paused';
            walk.target=entry.id;
            walk.detour=entry.detour;
            walk.returnTarget=entry.returnTarget;
        }
        return entry;
    }
    return {record,undo,unfinished,allStopsVisited,showsCompletionSummary,newPassport,completedWalks,archiveWalk};
});
