const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Core=require('../src/walk-core.js');
const Session=require('../src/walk-session.js');
const Storage=require('../src/walk-storage.js');
const Navigation=require('../src/walk-navigation.js');
const {CampusNetwork}=require('../src/campus-routing.js');
const Papa=require('../src/vendor/papaparse.min.js');

const at=(lng,lat=0)=>({lat,lng});
const way=(coordinates,properties={})=>({properties:{highway:'footway',...properties},geometry:{type:'LineString',coordinates}});
const network=(...features)=>new CampusNetwork({features});

test('virtual snaps use the same segment directly and keep approach offsets separate',()=>{
    const map=network(way([[0,0],[.001,0]]));
    const leg=map.leg(at(.0002,.00002),at(.0007,.00003));
    assert.ok(leg.network&&leg.approximate);
    assert.ok(Math.abs(leg.distance-45.87)<.1);
    assert.equal(leg.path.length,2);
    assert.equal(leg.path[0][0],0);
    assert.ok(Math.abs(leg.path[0][1]-.0002)<1e-10);
    assert.ok(Math.abs(leg.path[1][1]-.0007)<1e-10);
    assert.equal(map.leg(at(.0007),at(.0002)).walkDistance,leg.walkDistance);
});

test('untagged intersections and inaccessible edges cannot bridge components',()=>{
    const map=network(way([[0,0],[.001,0]]),way([[.0005,-.0005],[.0005,.0005]]),
        way([[0,0],[.0005,-.0005]],{access:'private'}));
    assert.equal(map.audit.unjoinedCrossings,1);
    assert.equal(map.audit.restrictedSegments,1);
    const leg=map.leg(at(.0001),at(.0005,.0004));
    assert.equal(leg.walkDistance,Infinity);
    assert.deepEqual(leg.points,[]);
});

test('GPS can use a connected path within its accuracy when the nearest path is isolated',()=>{
    const map=network(way([[0,0],[.002,0]]),way([[.0001,.00008],[.0003,.00008]]));
    const start=at(.0002,.00008),tree=at(.0018);
    const gps={...start,accuracy:12};
    const leg=map.leg(gps,tree);
    assert.ok(leg.network&&leg.approximate);
    assert.ok(leg.path.every(([lat])=>lat===0));
    assert.deepEqual(leg.approaches[0],[start.lat,start.lng]);
    assert.ok(leg.offsets[0]>8&&leg.offsets[0]<10);
    assert.equal(map.distance(gps,tree),leg.walkDistance);
    assert.equal(map.leg(start,tree).network,false);
    assert.equal(map.leg({...start,accuracy:5},tree).network,false);
    assert.equal(map.leg({...start,accuracy:80},tree).network,false);
});

test('shared path vertices join tagged bridge approaches without collapsing explicit floors',()=>{
    const map=network(way([[0,0],[.001,0]]),way([[.001,0],[.002,0]],{layer:1,bridge:'yes'}),
        way([[.002,0],[.003,0]],{access:'no',foot:'yes'}),way([[.003,0],[.004,0]],{level:2}));
    assert.equal(map.leg(at(.0002),at(.0028)).network,true);
    assert.equal(map.leg(at(.0002),at(.0038)).network,false);
});

test('all canonical trees in the supplied data have stable IDs and connected pedestrian approaches',()=>{
    const parsed=Papa.parse(fs.readFileSync('src/trees.csv','utf8'),{header:true,skipEmptyLines:'greedy'});
    const trees=parsed.data.filter(row=>row.Latitude).map(row=>({
        ...at(Number(row.Longitude),Number(row.Latitude)),key:row['Tree ID']
    }));
    const map=new CampusNetwork(JSON.parse(fs.readFileSync('campus_paths.geojson','utf8')));
    assert.equal(trees.length,49);
    assert.equal(new Set(trees.map(tree=>tree.key)).size,49);
    assert.equal(map.audit.inputSegments,923);
    assert.equal(map.audit.components.length,9);
    assert.ok(trees.every(tree=>map.leg(trees[0],tree).network));
});

test('the time budget reserves a return leg and incorporates pace and visit time',()=>{
    const start={x:0},trees=[{x:200},{x:400},{x:600}],distance=(a,b)=>Math.abs(a.x-b.x);
    const plan=Core.plan(trees,start,'quick',distance,{returnToStart:true,speed:60,stopMinutes:2});
    assert.deepEqual(plan.route,[trees[0]]);
    assert.equal(plan.metres,400);
    assert.ok(plan.minutes<=15);
});

test('location validation rejects invalid, stale, future and nonmonotonic coordinates',()=>{
    const now=50000,fix={...at(150.87,-34.4),accuracy:6,timestamp:now};
    assert.ok(Navigation.validFix(fix,null,now));
    for(const change of [{accuracy:NaN},{accuracy:0},{lat:91},{lng:-181},{timestamp:30000},{timestamp:53000}]){
        assert.equal(Navigation.validFix({...fix,...change},null,now),false);
    }
    assert.equal(Navigation.validFix(fix,fix,now),false);
    assert.equal(Navigation.reliable({...fix,accuracy:80},now),false);
    assert.equal(Navigation.outsideCampus(fix,[150.92,-34.4,151,-34.38]),true);
});

test('look-ahead follows the current segment and reroutes only after sustained departure',()=>{
    const path=[[0,0],[0,.0004],[.0004,.0004]];
    const look=Navigation.lookAhead(path,at(.00005));
    assert.equal(look.lat,0);
    assert.ok(look.lng>.0001&&look.lng<.0004);
    const outside={...at(.00007,.00065),accuracy:5,timestamp:40000};
    assert.deepEqual(Navigation.rerouteState({since:0,last:0,location:outside,path,now:40000}),{since:40000,shouldReroute:false});
    assert.equal(Navigation.rerouteState({since:40000,last:0,location:{...outside,timestamp:49000},path,now:49000}).shouldReroute,true);
    assert.equal(Navigation.rerouteState({since:40000,last:47000,location:{...outside,timestamp:49000},path,now:49000}).shouldReroute,false);
});

test('V1 migration retains lifetime discoveries and resolves conflicting stop states',()=>{
    const trees=[{id:13,key:'uow-001',legacyKey:'old-1'},{id:21,key:'uow-002',legacyKey:'old-2'}];
    const restored=Storage.restore({version:1,mode:'full',status:'active',route:['old-1','old-2'],visited:['old-1'],
        skipped:['old-1'],target:'old-2'},trees,Core);
    assert.equal(restored.status,'paused');
    assert.deepEqual([...restored.visited],[13]);
    assert.deepEqual([...restored.discover],[13]);
    assert.equal(restored.skipped.size,0);
    assert.equal(restored.target,21);
});

test('undo of a final skip reopens an exhausted session and preserves discoveries',()=>{
    const walk={status:'active',skipped:new Set(),journal:[],positionId:1};
    const state={visited:new Set([1]),discover:new Set([1,2]),route:[{id:1},{id:2}]};
    assert.equal(Session.record(walk,'skip',1,state),false);
    assert.equal(Session.record(walk,'skip',2,state),true);
    Object.assign(walk,{status:'complete',finishReason:'exhausted'});
    Session.undo(walk,state);
    assert.equal(walk.status,'paused');
    assert.equal(walk.target,2);
    assert.equal(walk.skipped.size,0);
    assert.deepEqual([...state.discover],[1,2]);
});

test('undo of a completed visit restores the target and last confirmed position',()=>{
    const walk={status:'active',skipped:new Set(),journal:[],positionId:1,estimatedDistance:35};
    const state={visited:new Set([1]),discover:new Set([1]),route:[{id:1},{id:2}],walkVisit:true};
    Session.record(walk,'visit',2,state);
    Object.assign(walk,{status:'complete',finishReason:'exhausted',positionId:2,estimatedDistance:65});
    Session.undo(walk,state);
    assert.equal(walk.status,'paused');
    assert.equal(walk.positionId,1);
    assert.equal(walk.estimatedDistance,35);
    assert.equal(state.visited.has(2),false);
    assert.equal(state.discover.has(2),false);
});

test('completion summaries require a multi-tree walk and all visits or a manual finish',()=>{
    const route=[{id:1},{id:2}], visited=new Set([1]);
    assert.equal(Session.showsCompletionSummary(route.slice(0,1),visited,'exhausted'),false);
    assert.equal(Session.showsCompletionSummary(route.slice(0,1),visited,'finished'),false);
    assert.equal(Session.showsCompletionSummary(route,visited,'exhausted'),false);
    assert.equal(Session.showsCompletionSummary(route,visited,'finished'),true);
    visited.add(2);
    assert.equal(Session.showsCompletionSummary(route,visited,'exhausted'),true);
});
