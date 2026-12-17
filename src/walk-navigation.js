/* Location validation and navigation geometry, independent of sensors and DOM. */
(function(root,factory){
    const api=factory(typeof module==='object'&&module.exports?require('./campus-routing.js'):root.CampusRouting);
    if(typeof module==='object'&&module.exports)module.exports=api;
    else root.WalkNavigation=api;
})(globalThis,function(Routing){
    'use strict';
    const {xy,point,project,length}=Routing;
    const maxFixAge=15000;
    function isFresh(timestamp,now=Date.now()){
        return Number.isFinite(timestamp)&&timestamp>=now-maxFixAge&&timestamp<=now+2000;
    }
    function validFix(location,previous=null,now=Date.now()){
        return Number.isFinite(location.lat)&&Math.abs(location.lat)<=90&&Number.isFinite(location.lng)&&Math.abs(location.lng)<=180&&
            Number.isFinite(location.accuracy)&&location.accuracy>0&&isFresh(location.timestamp,now)&&
            (!previous||location.timestamp>previous.timestamp);
    }
    const reliable=(location,now)=>(location?.accuracy<=50)&&validFix(location,null,now);
    const visitRadius=30;
    function visitStatus(location,distance,now=Date.now()){
        if(!location||!validFix(location,null,now))return {allowed:false,reason:'GPS required'};
        if(location.accuracy>visitRadius)return {allowed:false,reason:'Weak GPS'};
        if(!Number.isFinite(distance)||distance<0)return {allowed:false,reason:'GPS required'};
        const remaining=Math.ceil(distance-visitRadius);
        return {allowed:remaining<=0,reason:remaining>0?`${remaining} m to go`:'',distance};
    }
    // Use displacement, not phone orientation. Retain the anchor across short
    // steps, but never derive a bearing across a gap or a GPS jump.
    function travelBearing(anchor,fix,previous,now=Date.now()){
        if(!anchor||!reliable(fix,now)||Math.max(anchor.accuracy,fix.accuracy)>25)return null;
        const seconds=(fix.timestamp-anchor.timestamp)/1000;
        if(seconds<=0||seconds>25||Number.isFinite(fix.speed)&&fix.speed<.5)return null;
        const a=xy([anchor.lat,anchor.lng]),b=xy([fix.lat,fix.lng]),metres=length(a,b);
        if(metres<Math.max(6,anchor.accuracy,fix.accuracy)||metres/seconds>3.5||metres/seconds<.45)return null;
        const course=(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI+360)%360;
        if(!Number.isFinite(previous))return course;
        const delta=(course-previous+540)%360-180;
        return Math.abs(delta)<8?previous:(previous+delta*.65+360)%360;
    }
    function locate(path,location){
        if(!path||path.length<2)return null;
        const origin=xy([location.lat,location.lng]);
        let best=null;
        for(let i=1;i<path.length;i++){
            const a=xy(path[i-1]),b=xy(path[i]);
            if(length(a,b)<.01)continue;
            const nearest=project(origin,a,b);
            if(!best||nearest.distance<best.distance)best={...nearest,i};
        }
        return best;
    }
    function lookAhead(path,location,metres=20){
        const nearest=locate(path,location);
        if(!nearest)return null;
        let from=nearest.q;
        for(let i=nearest.i;i<path.length;i++){
            const to=xy(path[i]),span=length(from,to);
            if(span>=metres){
                const [lat,lng]=point(from.map((value,j)=>value+(to[j]-value)*metres/span));
                return {lat,lng};
            }
            from=to;metres-=span;
        }
        const [lat,lng]=path.at(-1);
        return length(nearest.q,from)>1?{lat,lng}:null;
    }
    function rerouteState({since,last,location,path,now=Date.now()}){
        const deviation=locate(path,location)?.distance;
        if(!reliable(location,now)||location.accuracy>35||deviation===undefined||deviation<Math.max(30,location.accuracy*1.75))return {since:0,shouldReroute:false};
        const observed=since||now;
        return {since:observed,shouldReroute:now-observed>=8000&&now-last>=20000};
    }
    function outsideCampus(location,bounds){
        if(!bounds)return false;
        const [west,south,east,north]=bounds;
        const origin=xy([location.lat,location.lng]);
        const nearest=xy([Math.max(south,Math.min(north,location.lat)),Math.max(west,Math.min(east,location.lng))]);
        return length(origin,nearest)>Math.max(35,location.accuracy);
    }
    return {visitStatus,visitRadius,travelBearing,maxFixAge,isFresh,validFix,reliable,locate,lookAhead,rerouteState,outsideCampus};
});
