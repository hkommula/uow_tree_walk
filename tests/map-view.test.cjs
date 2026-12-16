const {test}=require('node:test');
const assert=require('node:assert/strict');
const {gpsFeatures,BASEMAPS,aerialStyle,unobstructedViewport,placeFocusLabel}=require('../src/map-view.js');
const Theme=require('../src/map-theme.js');
test('free viewport avoids multiple controls and finds the largest remaining rectangle',()=>{
    const viewport={left:0,top:0,right:100,bottom:100};
    const obstacles=[{left:40,top:0,right:100,bottom:50},{left:50,top:50,right:100,bottom:100}];
    const snapshot=structuredClone(obstacles);
    assert.deepEqual(unobstructedViewport(viewport,obstacles),{left:0,top:0,right:40,bottom:100});
    assert.deepEqual(unobstructedViewport(viewport,obstacles,5),{left:0,top:0,right:35,bottom:100});
    assert.deepEqual(obstacles,snapshot);
});
test('controls outside the free map area do not shift its centre; full obstruction is explicit',()=>{
    const viewport={left:10,top:10,right:90,bottom:90};
    assert.deepEqual(unobstructedViewport(viewport,[{left:100,top:0,right:140,bottom:60}],5),viewport);
    assert.equal(unobstructedViewport(viewport,[{left:0,top:0,right:100,bottom:100}]),null);
});
test('focused label flips at edges and stays inside the canvas without covering its marker',()=>{
    const viewport={left:8,top:8,right:312,bottom:392},size={width:105,height:44},radiusWithStroke=13,gap=5;
    for(const anchor of [{x:12,y:20},{x:308,y:20},{x:12,y:380},{x:308,y:380},{x:160,y:200}]){
        const box=placeFocusLabel(anchor,size,viewport,[],radiusWithStroke+gap,22);assert.ok(box);
        assert.ok(box.left>=8&&box.top>=8&&box.right<=312&&box.bottom<=392);
        assert.equal(box.side==='right'?box.left-anchor.x-radiusWithStroke:anchor.x-box.right-radiusWithStroke,gap);
        assert.equal(box.top+size.height/2+box.visualOffset,anchor.y);
    }
});
test('focused label avoids controls/panels and hides offscreen or obstructed anchors',()=>{
    const viewport={left:0,top:0,right:320,bottom:400},size={width:140,height:44},anchor={x:160,y:100};
    const obstacle={left:170,top:0,right:320,bottom:160},box=placeFocusLabel(anchor,size,viewport,[obstacle],18,22);
    assert.ok(box&&box.side==='left');
    assert.equal(placeFocusLabel({x:-1,y:20},size,viewport,[],18,22),null);
    assert.equal(placeFocusLabel({x:160,y:6},size,viewport,[],18,22),null);
    assert.equal(placeFocusLabel(anchor,size,viewport,[viewport],18,22),null);
    const narrow=placeFocusLabel(anchor,size,viewport,[{...obstacle,left:231},{...obstacle,left:0,right:82}],18,22,[],44);
    assert.equal(narrow.side,'left');
    assert.equal(narrow.width,60);
    assert.equal(narrow.right,anchor.x-18);
});

test('editorial themes remove duplicate buildings and noisy POIs without mutating the provider style',()=>{
    const original={version:8,sources:{openmaptiles:Theme.VECTOR_SOURCE},layers:[
        {id:'background',type:'background',paint:{'background-color':'black'}},
        {id:'building',type:'fill','source-layer':'building'},
        {id:'provider-3d',type:'fill-extrusion'},
        {id:'poi',type:'symbol','source-layer':'poi'},
        {id:'road-major-label',type:'symbol','source-layer':'transportation_name',layout:{'icon-image':'shield'}},
        {id:'park',type:'fill','source-layer':'park'}
    ]};
    const snapshot=structuredClone(original),dark=Theme.restyle(original),light=Theme.restyle(original,'light');
    assert.deepEqual(original,snapshot);
    assert.equal(dark.layers[0].paint['background-color'],'#001641');
    assert.notEqual(light.layers[0].paint['background-color'],dark.layers[0].paint['background-color']);
    assert.deepEqual(dark.layers.map(l=>l.id),['background','road-major-label','park']);
    assert.deepEqual(dark.layers[1].layout['text-font'],['Montserrat Medium']);
    assert.equal(dark.layers[1].layout['icon-image'],undefined);
    assert.match(dark.glyphs,/fonts\/\{fontstack\}\/\{range\}\.pbf$/);
});
test('one clipped building layer retains vector height fields and excludes duplicate outlines',()=>{
    const layers=Theme.buildingLayers('campus-clipped');
    assert.ok(layers.every(l=>l.source==='campus-clipped'&&l['source-layer']===undefined));
    const scene=layers.find(l=>l.type==='fill-extrusion');
    const expressions=JSON.stringify(scene);
    assert.match(expressions,/render_height/);assert.match(expressions,/render_min_height/);
    assert.match(expressions,/hide_3d/);assert.doesNotMatch(expressions,/buildings\.geojson|\bele\b/);
    assert.equal(layers.filter(l=>l.type==='fill-extrusion').length,1);
    assert.equal(scene.paint['fill-extrusion-opacity'],.95,'near-opaque scene retains correct route/building ordering');
});
test('GPS uses one screen-space point with optional compass bearing',()=>{
    const location={lat:-34.406105,lng:150.878998,accuracy:20};
    const data=gpsFeatures(location,null);
    assert.equal(data.features.length,1);
    assert.equal(data.features[0].properties.accuracy,20);
    assert.equal(gpsFeatures(location,0).features[1].properties.bearing,0);
    assert.equal(gpsFeatures(null,null).features.length,0);
});
test('basemaps use public OpenFreeMap and NSW sources without commercial credentials',()=>{
    assert.match(BASEMAPS.dark.url,/openfreemap.*dark$/);
    assert.match(BASEMAPS.light.url,/openfreemap.*positron$/);
    const source=aerialStyle().sources['nsw-imagery'];
    assert.equal(source.tileSize,256);assert.equal(source.maxzoom,19);
    assert.match(source.tiles[0],/NSW_Imagery\/MapServer\/tile\/\{z\}\/\{y\}\/\{x\}/);
    assert.match(source.attribution,/Spatial Services/);
});

test('travel bearing ignores stationary noise and stale or implausible movement, and smooths across north',()=>{
    const {travelBearing}=require('../src/walk-navigation.js');
    const a={lat:-34.405,lng:150.88,accuracy:4,timestamp:10000};
    const b={...a,lat:a.lat+.00009,timestamp:18000};
    const course=(changes,previous)=>travelBearing(a,{...b,...changes},previous,18000);
    assert.equal(course({}),0);
    assert.equal(course({},355),355);
    assert.ok(course({},340)>350);
    assert.equal(course({speed:0}),null);
    assert.equal(course({lat:a.lat+.00001}),null);
    assert.equal(course({accuracy:35}),null);
    assert.equal(course({lat:a.lat+.001}),null);
    assert.equal(course({timestamp:1000}),null);
    assert.ok(Math.abs(course({lat:a.lat,lng:a.lng+.0001})-90)<.01);
});
