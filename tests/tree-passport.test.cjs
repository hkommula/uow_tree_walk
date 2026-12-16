const test = require('node:test');
const assert = require('node:assert/strict');
const Session = require('../src/walk-session.js');
const Storage = require('../src/walk-storage.js');
const Core = require('../src/walk-core.js');

const trees = Array.from({length: 40}, (_, index) => ({
    id: index + 1, key: 'tree-' + index, legacyKey: 'old-' + index
}));
const original = {
    version: 1, status: 'paused', mode: 'full', route: trees.map(tree => tree.key),
    visited: [], discoveries: ['old-0', 'tree-1']
};
function encode(walk) {
    return Storage.encode({
        walk, route: trees, visited: walk.visited, discover: walk.discover,
        treeById: new Map(trees.map(tree => [tree.id, tree])), elapsed: 0, ui: {view: 'home'}
    });
}

test('old discoveries get undated stamps, favourite and visit dates survive renumbering', () => {
    const walk = Storage.restore(original, trees, Core);
    assert.deepEqual([...walk.discover], [1, 2]);
    assert.equal(walk.passport.dates.size, 0);
    walk.passport.favourites.add(4);
    Session.record(walk, 'visit', 3, {...walk, route: trees, walkVisit: true});
    const date = walk.passport.dates.get(3);
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
    const reordered = trees.map(tree => ({...tree, id: tree.id + 50})).reverse();
    const restored = Storage.restore(encode(walk), reordered, Core);
    assert.deepEqual([...restored.discover], [51, 52, 53]);
    assert.deepEqual([...restored.passport.dates], [[53, date]]);
    assert.deepEqual([...restored.passport.favourites], [54]);
});

test('repeat visits preserve the first day, undo only removes stamps earned by that visit', () => {
    const walk = Storage.restore({...original, passport: {dates: {'tree-0': '2023-08-15'}}}, trees, Core);
    const state = {...walk, route: trees, walkVisit: true};
    Session.record(walk, 'visit', 1, state);
    assert.equal(walk.passport.dates.get(1), '2023-08-15');
    Session.undo(walk, state);
    assert.equal(walk.passport.dates.get(1), '2023-08-15');
    assert.ok(walk.discover.has(1));
    Session.record(walk, 'visit', 3, state);
    Session.undo(walk, state);
    assert.ok(!walk.passport.dates.has(3) && !walk.discover.has(3));
    Session.record(walk, 'skip', 4, state);
    assert.ok(!walk.passport.dates.has(4) && !walk.discover.has(4));
});

test('walk totals survive a long walk, restore, undo, re-completion and replacement', () => {
    const walk = Storage.restore(original, trees, Core);
    for (const {id} of trees) Session.record(walk, 'visit', id, {...walk, route: trees, walkVisit: true});
    assert.equal(Session.completedWalks(walk, trees, walk.visited), 0);
    walk.status = 'complete';
    const restored = Storage.restore(encode(walk), trees, Core);
    assert.equal(Session.completedWalks(restored, trees, restored.visited), 1);
    assert.equal(restored.journal.length, 30);
    assert.deepEqual([...restored.passport.revisits], [1, 2]);
    Session.undo(restored, restored);
    assert.equal(Session.completedWalks(restored, trees, restored.visited), 0);
    Session.record(restored, 'visit', trees.length, {...restored, route: trees, walkVisit: true});
    restored.status = 'complete';
    Session.archiveWalk(restored, trees, restored.visited);
    restored.visited.clear();
    restored.status = 'preview';
    assert.equal(Session.completedWalks(restored, trees, restored.visited), 1);
    assert.equal(restored.passport.revisits.size, 0);
});

test('unrecognised or malformed passport fields cannot corrupt a walk', () => {
    const passport = {
        favourites: ['missing', 'old-2', 'tree-2'], previousWalks: -4, revisits: ['tree-1'],
        dates: {'tree-0': '2025-02-29', 'tree-1': '2024-02-29', 'tree-3': '2024-01-01'}
    };
    const restored = Storage.restore({...original, passport}, trees, Core);
    assert.deepEqual([...restored.passport.favourites], [3]);
    assert.deepEqual([...restored.passport.dates], [[2, '2024-02-29']]);
    assert.equal(restored.passport.previousWalks, 0);
    assert.equal(restored.passport.revisits.size, 0);
    assert.equal(restored.status, 'paused');
});
