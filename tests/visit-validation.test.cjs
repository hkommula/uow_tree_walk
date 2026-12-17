const test=require('node:test');
const assert=require('node:assert/strict');
const {visitStatus}=require('../src/walk-navigation.js');
const now=50000;
const fix={lat:-34.4,lng:150.8,accuracy:5,timestamp:now};

test('visit eligibility uses unrounded metres and reports distance to the radius',()=>{
    for(const metres of [0,29.999,30])assert.equal(visitStatus(fix,metres,now).allowed,true);
    assert.equal(visitStatus(fix,30.001,now).reason,'1 m to go');
    assert.equal(visitStatus(fix,85,now).reason,'55 m to go');
    for(const metres of [NaN,Infinity,-1,30.001,85])assert.equal(visitStatus(fix,metres,now).allowed,false);
});
test('visit requires a fresh valid fix accurate to 30 m or better',()=>{
    assert.equal(visitStatus({...fix,accuracy:30},30,now).allowed,true);
    for(const location of [null,...[0,-1,30.1,50,NaN].map(accuracy=>({...fix,accuracy})),
        {...fix,timestamp:now-15001},{...fix,timestamp:now+2001},{...fix,lng:181}]){
        assert.equal(visitStatus(location,0,now).allowed,false);
    }
});
