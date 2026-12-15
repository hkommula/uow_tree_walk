const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {mkdtemp, readFile, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join, posix} = require('node:path');
const test = require('node:test');

test('Pages packaging hashes the complete offline shell and rewrites local dependencies at a project URL', async () => {
    const {buildPages} = await import('../tools/build-pages.mjs');
    const directory = await mkdtemp(join(tmpdir(), 'tree-walk-pages-'));
    try {
        const buildId = 'a'.repeat(40);
        const deployedAt = '2026-12-15T00:00:00.000Z';
        const release = {version: '1.2.3', updatePolicy: 'optional'};
        const output = join(directory, 'site');
        const {inventory, urls} = await buildPages(output, buildId, {release, deployedAt, includeOriginals: false});
        const read = path => readFile(join(output, decodeURIComponent(path)));
        const hash = bytes => createHash('sha256').update(bytes).digest('hex');
        const site = 'https://example.github.io/project/';
        assert.deepEqual(JSON.parse(await read('version.json')), {...release, buildId, deployedAt});
        assert.equal(hash(await read('index.html')), inventory.entry.hash);
        assert.deepEqual(await read(inventory.entry.url), await read('index.html'));
        for (const [asset, expected] of inventory.assets) assert.equal(hash(await read(asset)), expected, asset);
        const css = urls.get('src/midnight.css');
        const font = urls.get('src/fonts/Montserrat.woff');
        assert.ok((await read(css)).toString().includes(posix.relative(posix.dirname(css), font)));
        const worker = urls.get('src/campus-scene-worker.js');
        assert.ok((await read(worker)).toString().includes(posix.relative(posix.dirname(worker), urls.get('src/campus-scene.js'))));
        const manifestPath = urls.get('manifest.webmanifest');
        const manifestURL = new URL(manifestPath, site);
        const manifest = JSON.parse(await read(manifestPath));
        assert.equal(new URL(manifest.start_url, manifestURL).href, site);
        assert.equal(new URL(manifest.icons[0].src, manifestURL).href, new URL(urls.get('src/icons/app-192.png'), site).href);
        assert.match((await read(urls.get('src/map-view.js'))).toString(), /https:\/\/tiles\.openfreemap\.org\/styles\/dark/);
        assert.match((await read('index.html')).toString(), /_assets\/[a-f0-9]{64}\/src\/app-updates\.js/);
    } finally {
        await rm(directory, {recursive: true, force: true});
    }
});
