import {createHash} from 'node:crypto';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {dirname, join, posix, resolve, relative, isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const encoded = path => path.split('/').map(encodeURIComponent).join('/');
const relativeAsset = (from, to) => posix.relative(posix.dirname(from), to);
const read = path => readFile(join(root, path));

async function filesIn(directory) {
    const entries = await readdir(join(root, directory), {withFileTypes: true});
    const files = await Promise.all(entries.map(entry => {
        const path = posix.join(directory, entry.name);
        return entry.isDirectory() ? filesIn(path) : entry.isFile() ? [path] : [];
    }));
    return files.flat().sort();
}

export async function buildPages(output, buildId, {deployedAt = new Date().toISOString(), release, includeOriginals = true} = {}) {
    if (!/^[a-f0-9]{40}$/.test(buildId)) throw Error('Expected the full Git commit SHA');
    release ??= JSON.parse(await read('app-release.json'));
    const {version, updatePolicy} = release;
    if (!/^\d+\.\d+\.\d+$/.test(version) || !['silent', 'optional', 'mandatory'].includes(updatePolicy)) {
        throw Error('Set a three-part version and valid update policy in app-release.json');
    }
    const metadata = {version, buildId, deployedAt, updatePolicy};
    // Require a fresh output directory so a deployment cannot include stale files.
    await mkdir(output);
    const write = async (path, data) => {
        const destination = join(output, path);
        await mkdir(dirname(destination), {recursive: true});
        await writeFile(destination, data);
    };
    const urls = new Map(), assets = [];
    async function publish(path, bytes, offline = true, group) {
        const hash = digest(bytes);
        const destination = `_assets/${group || hash}/${path}`;
        const url = encoded(destination);
        await write(destination, bytes);
        urls.set(path, url);
        if (offline) assets.push([url, hash]);
    }

    const source = await filesIn('src');
    const glyphs = source.filter(path => path.endsWith('.pbf'));
    const glyphFiles = await Promise.all(glyphs.map(async path => [path, await read(path)]));
    const glyphGroup = digest(JSON.stringify(glyphFiles.map(([path, bytes]) => [path, digest(bytes)])));
    for (const [path, bytes] of glyphFiles) await publish(path, bytes, true, glyphGroup);
    urls.set('src/fonts/', `_assets/${glyphGroup}/src/fonts/`);

    const deferred = new Set(['src/campus-scene-worker.js', 'manifest.webmanifest']);
    const dataFiles = ['about.md', 'campus_paths.geojson', 'UOW_boundary.geojson', 'manifest.webmanifest'];
    const photoPaths = await filesIn('photos');
    const staticFiles = [...source, ...dataFiles, ...photoPaths].filter(path =>
        !deferred.has(path) && !/\.(css|pbf)$/i.test(path) && path !== 'photos/optimized/manifest.json' &&
        (includeOriginals || !path.startsWith('photos/') || path.endsWith('.webp')));
    for (let i = 0; i < staticFiles.length; i += 8) {
        await Promise.all(staticFiles.slice(i, i + 8).map(async path => {
            await publish(path, await read(path), !path.startsWith('photos/'));
        }));
    }
    function resolveDependency(from, path) {
        const target = posix.join(posix.dirname(from), decodeURIComponent(path));
        if (!urls.has(target)) throw Error(`Missing local asset ${target} referenced by ${from}`);
        // The digest directory has a fixed depth, so a file can be hashed after rewriting its dependencies.
        return relativeAsset(`_assets/hash/${from}`, urls.get(target));
    }
    for (const path of source.filter(path => path.endsWith('.css'))) {
        const css = (await read(path)).toString().replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g, (match, quote, url) => {
            const target = url.trim();
            if (/^(?:[a-z]+:|[\/#])/i.test(target)) return match;
            const resource = target.split(/[?#]/)[0];
            return `url("${resolveDependency(path, resource)}${target.slice(resource.length)}")`;
        });
        await publish(path, css);
    }
    const workerPath = 'src/campus-scene-worker.js';
    const worker = (await read(workerPath)).toString().replace(/importScripts\(([^)]+)\)/g, (_, imports) =>
        `importScripts(${imports.replace(/(['"])([^'"]+)\1/g, (match, quote, path) => JSON.stringify(resolveDependency(workerPath, path)))})`);
    await publish(workerPath, worker);

    const webManifest = JSON.parse(await read('manifest.webmanifest'));
    // The manifest lives under _assets but the installed app launches at the Pages project root.
    webManifest.scope = webManifest.start_url = '../../';
    for (const icon of webManifest.icons) icon.src = resolveDependency('manifest.webmanifest', icon.src);
    await publish('manifest.webmanifest', JSON.stringify(webManifest));

    const mediaPath = 'photos/optimized/manifest.json';
    const media = JSON.parse(await read(mediaPath));
    const previews = new Set();
    for (const [original, variants] of Object.entries(media)) {
        for (const [size, path] of Object.entries(variants)) {
            if (!urls.has(path)) throw Error(`Missing photo variant ${path}`);
            variants[size] = urls.get(path);
        }
        if (includeOriginals) {
            if (!urls.has(original)) throw Error(`Missing original photo ${original}`);
            variants.original = urls.get(original);
        }
        for (const size of ['photo160', 'photo320', '320']) if (variants[size]) previews.add(variants[size]);
    }
    await publish(mediaPath, JSON.stringify(media));

    const sourceHTML = (await read('index.html')).toString();
    const runtimePaths = new Set();
    for (const code of [sourceHTML, ...await Promise.all(source.filter(path => /^src\/[^/]+\.js$/.test(path))
        .map(async path => (await read(path)).toString()))]) {
        for (const [, path] of code.matchAll(/\bappAsset\('([^']+)'\)/g)) {
            if (!urls.has(path)) throw Error(`Unknown runtime asset ${path}`);
            runtimePaths.add(path);
        }
    }
    const html = sourceHTML
        .replace(/\b(src|href)="((?:\.\/)?(?:src\/[^"]+|manifest\.webmanifest))"/g, (_, attr, path) => {
            const url = urls.get(path.replace(/^\.\//, ''));
            if (!url) throw Error(`Missing HTML asset ${path}`);
            return `${attr}="${url}"`;
        })
        .replace('/* release metadata */ null', JSON.stringify(metadata))
        .replace('/* local asset paths */ {}', JSON.stringify(Object.fromEntries([...runtimePaths].map(path => [path, urls.get(path)]))));
    const entryHash = digest(html);
    const entry = {url: `_releases/${buildId}/${entryHash}.html`, hash: entryHash};
    assets.sort(([first], [second]) => first.localeCompare(second));
    const inventory = {buildId, entry, assets};
    const serviceWorker = (await read('service-worker.js')).toString()
        .replace('/* release inventory */ null', JSON.stringify({...inventory, previews: [...previews]}));
    await Promise.all([
        write(entry.url, html), write('index.html', html),
        write(`_releases/${buildId}/assets.json`, JSON.stringify(inventory)),
        write('service-worker.js', serviceWorker), write('version.json', JSON.stringify(metadata)),
        write('.nojekyll', '')
    ]);
    return {metadata, inventory, urls};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [, , path, buildId] = process.argv;
    if (!path) throw Error('Usage: node tools/build-pages.mjs <new output directory> <commit SHA>');
    const output = resolve(path);
    const fromOutput = relative(output, root);
    if (!fromOutput || (!fromOutput.startsWith('..') && !isAbsolute(fromOutput))) {
        throw Error('Output cannot contain the source tree');
    }
    await buildPages(output, buildId);
}
