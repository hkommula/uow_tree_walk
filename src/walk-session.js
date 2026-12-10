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
    function record(walk, action, id, {visited,discover,route,walkVisit=false}){
        if(action==='skip'&&visited.has(id))return false;
        walk.journal.push({action,id,known:discover.has(id),wasSkipped:walk.skipped.has(id),walkVisit,position:walk.positionId,
            estimate:walk.estimatedDistance,detour:walk.detour,returnTarget:walk.returnTarget,
            order:action==='skip'?route.map(tree=>tree.id):[]});
        if(walk.journal.length>30)walk.journal.shift();
        if(action==='skip')walk.skipped.add(id);
        else{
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
            if(!entry.known)discover.delete(entry.id);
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
    return {record,undo,unfinished,allStopsVisited,showsCompletionSummary};
});
