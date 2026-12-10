/* Pedestrian routing over shared vertices in the supplied paths.
 * Coordinates at this boundary are [latitude, longitude].
 */
(function(root,factory){
    const api=factory();
    if(typeof module==='object'&&module.exports)module.exports=api;
    else root.CampusRouting=api;
})(globalThis,function(){
    'use strict';
    const metresPerDegree=111195, longitudeScale=metresPerDegree*Math.cos(-34.405*Math.PI/180);
    const cellSize=40, maxApproach=60;
    const xy=([lat,lng])=>[lng*longitudeScale,lat*metresPerDegree];
    const point=([x,y])=>[y/metresPerDegree,x/longitudeScale];
    const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    function coordinate(value){
        if(!Array.isArray(value))return null;
        const [lng,lat]=value;
        return Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lng)&&Math.abs(lng)<=180?[lat,lng]:null;
    }
    const grade=p=>p.level??p.layer??0;
    const signed=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    const nodeKey=(p,level)=>`${p[0].toFixed(7)},${p[1].toFixed(7)},${level}`;
    const allowedAccess=new Set(['yes','official','designated','permissive']);
    function pedestrian(p){
        return ['footway','pedestrian','path','steps','living_street'].includes(p.highway)&&
            (p.foot ? allowedAccess.has(p.foot) : !p.access||allowedAccess.has(p.access));
    }
    function project(p,a,b){
        const dx=b[0]-a[0],dy=b[1]-a[1];
        const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));
        const q=[a[0]+t*dx,a[1]+t*dy];
        return {t,q,distance:length(p,q)};
    }
    function cells(west,south,east,north,visit){
        for(let x=Math.floor(west/cellSize);x<=Math.floor(east/cellSize);x++){
            for(let y=Math.floor(south/cellSize);y<=Math.floor(north/cellSize);y++)visit(`${x},${y}`);
        }
    }
    class MinHeap{
        constructor(){this.items=[];}
        push(item){
            const items=this.items;
            let i=items.length;
            items.push(item);
            while(i>0){
                const parent=(i-1)>>1;
                if(items[parent][0]<=item[0])break;
                items[i]=items[parent];i=parent;
            }
            items[i]=item;
        }
        pop(){
            const items=this.items,first=items[0],last=items.pop();
            if(!items.length)return first;
            let i=0;
            while(i*2+1<items.length){
                let child=i*2+1;
                if(child+1<items.length&&items[child+1][0]<items[child][0])child++;
                if(items[child][0]>=last[0])break;
                items[i]=items[child];i=child;
            }
            items[i]=last;
            return first;
        }
    }
    class CampusNetwork{
        constructor(data){
            this.nodes=new Map();this.segments=[];this.grid=new Map();this.snaps=new Map();this.trees=new Map();
            this.audit={inputSegments:0,restrictedSegments:0,invalidSegments:0,unjoinedCrossings:0,components:[]};
            for(const feature of data?.features||[]){
                if(feature?.geometry?.type!=='LineString'||!Array.isArray(feature.geometry.coordinates))continue;
                const coords=feature.geometry.coordinates,p=feature.properties||{},allowed=pedestrian(p);
                for(let i=1;i<coords.length;i++){
                    this.audit.inputSegments++;
                    if(!allowed){this.audit.restrictedSegments++;continue;}
                    const a=coordinate(coords[i-1]),b=coordinate(coords[i]);
                    if(!a||!b||nodeKey(a,grade(p))===nodeKey(b,grade(p))){this.audit.invalidSegments++;continue;}
                    this.addSegment(a,b,grade(p),p);
                }
            }
            this.auditTopology();
        }
        addSegment(a,b,level,properties){
            // Shared mapped vertices join bridge approaches across layer changes.
            // Explicit floor levels keep vertically separated paths apart.
            const keys=[nodeKey(a,properties.level??0),nodeKey(b,properties.level??0)];
            keys.forEach((key,i)=>{
                if(!this.nodes.has(key))this.nodes.set(key,{point:i===0?a:b,edges:[],component:null});
            });
            const ends=keys.map(key=>this.nodes.get(key));
            const u=xy(a),v=xy(b);
            const edge={ends,u,v,length:length(u,v),level,properties,id:this.segments.length};
            ends.forEach((node,i)=>node.edges.push({to:ends[1-i],length:edge.length}));
            this.segments.push(edge);
            cells(Math.min(u[0],v[0]),Math.min(u[1],v[1]),Math.max(u[0],v[0]),Math.max(u[1],v[1]),key=>{
                if(!this.grid.has(key))this.grid.set(key,[]);
                this.grid.get(key).push(edge);
            });
        }
        auditTopology(){
            for(const start of this.nodes.values()){
                if(start.component!==null)continue;
                const index=this.audit.components.length,queue=[start];
                start.component=index;
                for(const node of queue)for(const edge of node.edges){
                    if(edge.to.component!==null)continue;
                    edge.to.component=index;queue.push(edge.to);
                }
                this.audit.components.push(queue.length);
            }
            const crossings=new Set();
            for(const edges of this.grid.values())edges.forEach((a,i)=>{
                for(let j=i+1;j<edges.length;j++){
                    const b=edges[j];
                    if(a.level!==b.level||a.ends.some(node=>b.ends.includes(node)))continue;
                    const interior=(s,t)=>signed(s.u,s.v,t.u)*signed(s.u,s.v,t.v)<0;
                    const junction=(s,t)=>[s.u,s.v].some(p=>{
                        const projection=project(p,t.u,t.v);
                        return projection.distance<.05&&projection.t>0&&projection.t<1;
                    });
                    if((interior(a,b)&&interior(b,a))||junction(a,b)||junction(b,a))crossings.add(`${a.id}/${b.id}`);
                }
            });
            this.audit.unjoinedCrossings=crossings.size;
        }
        snap(location,component=null,reach=maxApproach){
            if(!location||!Number.isFinite(location.lat)||!Number.isFinite(location.lng))return null;
            const key=`${location.key||`${location.lat},${location.lng}`}|${component}|${reach}`;
            if(this.snaps.has(key))return this.snaps.get(key);
            const p=xy([location.lat,location.lng]),candidates=new Set();
            cells(p[0]-reach,p[1]-reach,p[0]+reach,p[1]+reach,key=>{
                for(const edge of this.grid.get(key)||[])candidates.add(edge);
            });
            let best=null;
            for(const edge of candidates){
                if(component!==null&&edge.ends[0].component!==component)continue;
                const projection=project(p,edge.u,edge.v);
                if(projection.distance>reach||projection.distance>=(best?.offset??Infinity))continue;
                best={edge,t:projection.t,point:point(projection.q),offset:projection.distance};
            }
            if(this.snaps.size>=200)this.snaps.delete(this.snaps.keys().next().value);
            this.snaps.set(key,best);
            return best;
        }
        snapOrigin(origin,destination){
            const nearest=this.snap(origin);
            if(!nearest||!destination||nearest.edge.ends[0].component===destination.edge.ends[0].component)return nearest;
            // A GPS fix can match a connected path within its uncertainty radius.
            const accuracy=origin.accuracy;
            return Number.isFinite(accuracy)&&accuracy>0&&accuracy<=50?
                this.snap(origin,destination.edge.ends[0].component,accuracy)||nearest:nearest;
        }
        shortestFrom(from){
            // Seed both real endpoints with the cost from the virtual snap.
            if(this.trees.has(from))return this.trees.get(from);
            const costs=new Map(),previous=new Map(),heap=new MinHeap();
            from.edge.ends.forEach((node,i)=>{
                const cost=(i===0?from.t:1-from.t)*from.edge.length;
                costs.set(node,cost);heap.push([cost,node]);
            });
            while(heap.items.length){
                const [cost,node]=heap.pop();
                if(cost>costs.get(node))continue;
                for(const edge of node.edges){
                    const next=cost+edge.length;
                    if(next>=(costs.get(edge.to)??Infinity))continue;
                    costs.set(edge.to,next);previous.set(edge.to,node);heap.push([next,edge.to]);
                }
            }
            const search={costs,previous};
            if(this.trees.size>=64)this.trees.delete(this.trees.keys().next().value);
            this.trees.set(from,search);
            return search;
        }
        findRoute(from,to){
            if(!from||!to||from.edge.ends[0].component!==to.edge.ends[0].component)return null;
            const {costs,previous}=this.shortestFrom(from);
            let walkDistance=from.edge===to.edge?Math.abs(from.t-to.t)*from.edge.length:Infinity,final=null;
            to.edge.ends.forEach((node,i)=>{
                const cost=(costs.get(node)??Infinity)+(i===0?to.t:1-to.t)*to.edge.length;
                if(cost<walkDistance){walkDistance=cost;final=node;}
            });
            return {walkDistance,final,previous};
        }
        distance(origin,destination){
            const to=this.snap(destination);
            return this.findRoute(this.snapOrigin(origin,to),to)?.walkDistance??Infinity;
        }
        leg(origin,destination){
            const to=this.snap(destination),from=this.snapOrigin(origin,to),route=this.findRoute(from,to);
            if(!route){
                const direct=length(xy([origin.lat,origin.lng]),xy([destination.lat,destination.lng]));
                return {distance:direct,network:false,points:[],path:null,walkDistance:Infinity,approximate:false};
            }
            const {walkDistance,final,previous}=route;
            const path=[to.point];
            for(let node=final;node;node=previous.get(node))path.push(node.point);
            path.push(from.point);path.reverse();
            const points=path.filter((p,i)=>i===0||length(xy(p),xy(path[i-1]))>.02);
            return {distance:walkDistance,walkDistance,network:true,points,path:points,approximate:from.offset>2||to.offset>2,
                approaches:[[origin.lat,origin.lng],from.point,to.point,[destination.lat,destination.lng]],offsets:[from.offset,to.offset]};
        }
    }
    return {CampusNetwork,project,xy,point,length};
});
