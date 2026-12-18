/* The passport reads lifetime discoveries. Only Mark visited can earn a stamp. */
const TreePassport = (() => {
    'use strict';
    const dialog = document.getElementById('tree-passport');
    const body = document.getElementById('passport-body');
    const filters = document.getElementById('passport-filters');
    const grid = document.getElementById('passport-stamps');
    const dateFormat = new Intl.DateTimeFormat('en-AU', {
        day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
    });
    let collection = 'stamps';
    let readerReturn = null;

    function stampDate(id) {
        const day = walk.passport.dates.get(id);
        return day ? dateFormat.format(new Date(day + 'T00:00:00Z')) : '';
    }

    function syncReader(id) {
        const favourite = walk.passport.favourites.has(id);
        const button = $('tree-favourite');
        button.setAttribute('aria-pressed', String(favourite));
        button.title = favourite ? 'Remove from favourites' : 'Add to favourites';
        setContent('tree-favourite', actionHTML(favourite ? 'heart-fill' : 'heart'));
        const stamp = $('reader-stamp');
        stamp.hidden = !discoveries.has(id);
        if (!stamp.hidden) {
            const date = stampDate(id);
            stamp.title = date ? 'First discovered on ' + date : 'Collected in Tree Passport';
            setContent('reader-stamp', actionHTML('passport', date || 'Collected'));
        }
    }

    function toggleFavourite(id) {
        if (!treeById.has(id)) return;
        const favourites = walk.passport.favourites;
        if (!favourites.delete(id)) favourites.add(id);
        syncReader(id);
        saveWalk();
    }

    function completion(count, total) {
        return total ? Math.round(100 * count / total) : 0;
    }

    function renderProgress() {
        const total = treeData.length;
        const count = discoveries.size;
        const percent = completion(count, total);
        const families = new Set();
        for (const id of discoveries) {
            const family = treeById.get(id)?.family.trim();
            if (family && family !== 'Unknown Family') families.add(family.toLowerCase());
        }
        $('passport-count').textContent = count + ' / ' + total;
        const progress = $('passport-progress');
        progress.style.setProperty('--passport-percent', total ? 100 * count / total : 0);
        progress.setAttribute('aria-valuenow', percent);
        progress.setAttribute('aria-valuetext', percent + ' percent, ' + count + ' of ' + total + ' trees visited');
        progress.querySelector('span').textContent = percent + '%';
        $('passport-families').textContent = families.size;
        $('passport-walks').textContent = WalkSession.completedWalks(walk, currentRoute, visitedStops);
        $('passport-hearts').textContent = walk.passport.favourites.size;
        $('passport-storage').hidden = walkSaveAvailable;
        $('passport-storage').textContent = 'Storage unavailable. Changes are only kept on this page.';
    }

    async function loadArtwork(...urls) {
        for (const url of urls) {
            if (!url) continue;
            const image = new Image();
            image.src = url;
            try {
                await image.decode();
                return image;
            } catch {
                // An uncached photo can be unavailable offline. Try its smaller variant.
            }
        }
        return null;
    }

    function drawStamp(ctx, stamp, image, x, y, width, palette) {
        const height = 304;
        const paper = new Path2D();
        paper.rect(x, y, width, height);
        for (let inset = 10; inset < width; inset += 16) {
            for (const edge of [y, y + height]) {
                paper.moveTo(x + inset + 3, edge);
                paper.arc(x + inset, edge, 3, 0, Math.PI * 2);
            }
        }
        for (let inset = 10; inset < height; inset += 16) {
            for (const edge of [x, x + width]) {
                paper.moveTo(edge + 3, y + inset);
                paper.arc(edge, y + inset, 3, 0, Math.PI * 2);
            }
        }
        ctx.fillStyle = palette.paper;
        ctx.fill(paper, 'evenodd');

        const photoWidth = width - 28;
        const photoHeight = 204;
        ctx.fillStyle = palette.ink;
        ctx.fillRect(x + 14, y + 14, photoWidth, photoHeight);
        if (image) {
            const scale = Math.max(photoWidth / image.width, photoHeight / image.height);
            const sw = photoWidth / scale, sh = photoHeight / scale;
            ctx.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh,
                x + 14, y + 14, photoWidth, photoHeight);
        } else {
            ctx.fillStyle = palette.sage;
            ctx.font = '500 21px sans-serif';
            ctx.fillText('Photo unavailable', x + width / 2, y + 125, photoWidth - 20);
        }
        ctx.fillStyle = palette.ink;
        ctx.font = '700 24px sans-serif';
        ctx.fillText(stamp.name, x + width / 2, y + 253, photoWidth);
        ctx.font = '500 19px sans-serif';
        ctx.fillText(stamp.date || 'Collected', x + width / 2, y + 280, photoWidth);
    }

    async function loadPostmark(colour) {
        const logo = dialog.querySelector('.passport-imprint svg').cloneNode(true);
        logo.setAttribute('width', '144');
        logo.setAttribute('height', '144');
        logo.setAttribute('color', colour);
        logo.querySelector('text').setAttribute('style', 'font:600 10px sans-serif;letter-spacing:2.2px');
        const source = new XMLSerializer().serializeToString(logo);
        const [postmark, herbarium] = await Promise.all([
            loadArtwork('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source)),
            loadArtwork(appAsset('src/icons/herbarium.svg'))
        ]);
        if (!postmark || !herbarium) return postmark;

        const artwork = document.createElement('canvas');
        artwork.width = artwork.height = 144;
        const ctx = artwork.getContext('2d');
        ctx.drawImage(herbarium, 52, 34, 40, 76);
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, 144, 144);
        ctx.globalCompositeOperation = 'destination-over';
        ctx.drawImage(postmark, 0, 0);
        return artwork;
    }

    // Draw only tree-to-tree legs. The user's GPS origin never enters a shared image.
    function drawCampus(ctx, artwork) {
        ctx.save();
        ctx.translate(28, 20);
        if (artwork) ctx.drawImage(artwork, 0, 0, 660, 440);
        if (mapView.boundary) {
            const [west,south,east,north] = CampusScene.bounds(mapView.boundary.geometry.coordinates);
            const point = (lat,lng) => [660*(lng-west)/(east-west),440*(north-lat)/(north-south)];
            const tour = currentRoute.length > 1 ? currentRoute : treeData;
            ctx.lineCap = ctx.lineJoin = 'round';
            for (let index=1; index<tour.length; index++) {
                const from=tour[index-1], to=tour[index];
                const path=walkingLeg(from,to).path;
                if (!path?.length) continue;
                const complete=tour===currentRoute && visitedStops.has(from.id) && visitedStops.has(to.id);
                ctx.beginPath();
                for (const [lat,lng] of path) ctx.lineTo(...point(lat,lng));
                ctx.strokeStyle='#173341';
                ctx.lineWidth=6;
                ctx.stroke();
                ctx.strokeStyle=complete?'#ffce60':'#ff8072';
                ctx.lineWidth=3;
                ctx.stroke();
            }
            for (const tree of [...treeData].sort((a,b)=>Number(discoveries.has(a.id))-Number(discoveries.has(b.id)))) {
                const visited=discoveries.has(tree.id);
                const [x,y]=point(tree.lat,tree.lng);
                ctx.beginPath();
                ctx.arc(x,y,visited?9:5,0,Math.PI*2);
                ctx.fillStyle=visited?'#ffce60':'#9ad18d';
                ctx.fill();
                ctx.strokeStyle=visited?'#fff9dc':'#143f38';
                ctx.lineWidth=2;
                ctx.stroke();
                ctx.fillStyle=visited?'#9c422d':'#347651';
                ctx.beginPath();
                ctx.arc(x,y,visited?4:2,0,Math.PI*2);
                ctx.fill();
            }
        }
        ctx.restore();
    }

    async function createPassportImage(stamps, total) {
        const canvas = document.createElement('canvas');
        const columns = Math.min(4, stamps.length || 1);
        const rows = Math.ceil(stamps.length / columns);
        const margin = 48, gap = 24, start = 540;
        canvas.width = 1600;
        canvas.height = start + (rows ? rows * 304 + (rows - 1) * gap : 0) + margin;
        const ctx = canvas.getContext('2d');
        const style = getComputedStyle(dialog);
        const palette = {
            paper: style.getPropertyValue('--paper').trim(), ink: style.getPropertyValue('--ink').trim(),
            sage: style.getPropertyValue('--sage').trim()
        };
        const [campus, postmark, ...images] = await Promise.all([
            loadArtwork(appAsset('src/icons/passport-campus.svg')),
            loadPostmark(palette.sage),
            ...stamps.map(stamp => loadArtwork(stamp.art?.photo320, stamp.art?.photo160, stamp.art?.['320'], stamp.art?.['160']))
        ]);
        ctx.fillStyle = '#101f34';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        drawCampus(ctx, campus);
        ctx.fillStyle = '#c4cfdd';
        ctx.font = '500 19px sans-serif';
        ctx.fillText('Map data \u00a9 OpenStreetMap contributors   openstreetmap.org/copyright', margin, 506);
        if (postmark) ctx.drawImage(postmark, 1380, 50, 158, 158);
        const titleX = 742;
        ctx.fillStyle = palette.sage;
        ctx.font = '600 29px sans-serif';
        ctx.fillText('UOW TREE WALK', titleX, 108);
        ctx.fillStyle = '#f4f7fc';
        ctx.font = '700 75px sans-serif';
        ctx.fillText('Tree Passport', titleX, 190);
        ctx.font = '500 38px sans-serif';
        ctx.fillText(stamps.length + ' of ' + total + ' trees visited', titleX, 273);
        ctx.font = '500 31px sans-serif';
        ctx.fillStyle = palette.sage;
        ctx.fillText('Families discovered   ' + $('passport-families').textContent, titleX, 349);
        ctx.fillText('Walks completed      ' + $('passport-walks').textContent, titleX, 404);
        ctx.fillText('Favourites                  ' + $('passport-hearts').textContent, titleX, 459);

        const percent = completion(stamps.length, total);
        const cx = canvas.width - 145, cy = 361, radius = 88, top = -Math.PI / 2;
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#486460';
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.stroke();
        if (percent) {
            ctx.strokeStyle = palette.sage;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, top, top + Math.PI * 2 * percent / 100);
            ctx.stroke();
        }
        ctx.textAlign = 'center';
        ctx.fillStyle = palette.sage;
        ctx.font = '700 37px sans-serif';
        ctx.fillText(percent + '%', cx, cy + 13);

        const width = (canvas.width - 2 * margin - 3 * gap) / 4;
        stamps.forEach((stamp, index) => {
            const column = index % columns;
            const row = Math.floor(index / columns);
            const columnsInRow = Math.min(columns, stamps.length - row * columns);
            const rowWidth = columnsInRow * width + (columnsInRow - 1) * gap;
            const x = (canvas.width - rowWidth) / 2 + column * (width + gap);
            drawStamp(ctx, stamp, images[index], x, start + row * (304 + gap), width, palette);
        });
        return new Promise((resolve, reject) => {
            canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png');
        });
    }

    const exportPanel = document.getElementById('passport-export');
    const exportStatus = document.getElementById('passport-export-status');
    const shareToggle = document.getElementById('share-passport');
    const shareImage = document.getElementById('passport-native-share');
    const downloadImage = document.getElementById('passport-download');
    let exportRequest = 0;
    let exportFile = null;

    function closeExport() {
        exportRequest++;
        exportPanel.hidden = true;
        shareToggle.setAttribute('aria-expanded', 'false');
        if (downloadImage.hasAttribute('href')) URL.revokeObjectURL(downloadImage.href);
        downloadImage.removeAttribute('href');
        downloadImage.hidden = shareImage.hidden = true;
        exportFile = null;
    }

    shareToggle.onclick = async () => {
        if (!exportPanel.hidden) {
            closeExport();
            return;
        }
        const request = ++exportRequest;
        exportPanel.hidden = false;
        shareToggle.setAttribute('aria-expanded', 'true');
        exportStatus.textContent = 'Preparing image?';
        const stamps = [...discoveries].reverse().map(id => {
            const tree = treeById.get(id);
            return {name: tree.name, date: stampDate(id), art: mediaManifest[tree.img]};
        });
        try {
            const blob = await createPassportImage(stamps, treeData.length);
            if (request !== exportRequest || !dialog.open) return;
            exportFile = new File([blob], downloadImage.download, {type: 'image/png'});
            downloadImage.href = URL.createObjectURL(blob);
            downloadImage.hidden = false;
            const shareData = {files: [exportFile]};
            shareImage.hidden = !(navigator.share && navigator.canShare?.(shareData));
            exportStatus.textContent = '';
        } catch {
            if (request === exportRequest) exportStatus.textContent = 'Could not prepare the image. Close sharing and try again.';
        }
    };

    // Sharing a prepared file from this tap preserves the mobile browser's user activation.
    shareImage.onclick = async () => {
        if (!exportFile) return;
        const request = exportRequest;
        try {
            await navigator.share({files: [exportFile], title: 'UOW Tree Walk Passport'});
        } catch (error) {
            if (request !== exportRequest || error.name === 'AbortError') return;
            exportStatus.textContent = 'Sharing unavailable. Download the image instead.';
            downloadImage.focus();
        }
    };
    dialog.addEventListener('close', closeExport);

    function stampHTML(tree) {
        const collected = discoveries.has(tree.id);
        const favourite = walk.passport.favourites.has(tree.id);
        const date = stampDate(tree.id);
        const caption = collected ? date || 'Collected' : 'To find';
        const name = escapeHTML(tree.name);
        const accessible = collected && date ? 'First discovered ' + date : caption;
        return `<li>
            <button type="button" class="passport-tree" data-id="${tree.id}" data-collected="${collected}"
                aria-label="${name}, ${accessible}${favourite ? ', favourite' : ''}">
                <span class="passport-paper">
                    <span class="passport-photo">${treeThumbnailHTML(tree)}
                        ${favourite ? actionHTML('heart-fill') : ''}
                    </span>
                    <span class="passport-date">${caption}</span>
                </span>
                <span class="passport-name">${name}</span>
            </button>
        </li>`;
    }

    function renderCollection() {
        let trees;
        let hint = '';
        if (collection === 'favourites') {
            trees = [...walk.passport.favourites].reverse().map(id => treeById.get(id));
            if (!trees.length) hint = 'Tap the heart on a tree’s photo to save it here.';
        } else if (collection === 'missing') {
            trees = treeData.filter(tree => !discoveries.has(tree.id));
            if (!trees.length) hint = 'You’ve collected every stamp on the Tree Walk.';
        } else {
            trees = [...discoveries].reverse().map(id => treeById.get(id));
            if (!trees.length) {
                hint = 'Choose a tree below. When you reach it, tap Mark visited to collect its stamp.';
                const suggestions = [...new Set([...pendingTrees(), ...treeData])];
                trees = suggestions.slice(0, 3);
            }
        }
        for (const button of filters.querySelectorAll('button')) {
            button.setAttribute('aria-pressed', String(button.dataset.collection === collection));
        }
        $('passport-hint').textContent = hint;
        grid.innerHTML = trees.map(stampHTML).join('');
    }

    function open(previous = null) {
        if (!walkingReady || dialog.open) return;
        collection = previous?.collection || 'stamps';
        renderProgress();
        renderCollection();
        dialog.showModal();
        body.scrollTop = previous?.scroll || 0;
        if (previous) {
            const stamp = grid.querySelector(`[data-id="${previous.id}"]`);
            const focus = stamp || filters.querySelector('[aria-pressed=true]');
            focus.focus({preventScroll: true});
            focus.scrollIntoView({block: 'nearest'});
        }
    }

    function back() {
        const previous = readerReturn;
        const selected = activeTreeId;
        activeTreeId = previous.selection;
        activeTree = treeById.get(activeTreeId) || null;
        if (selected) updateMarkerStyle(selected);
        if (activeTree) updateMarkerStyle(activeTreeId);
        syncBrowserSelection();
        setWalkView(previous.view);
        if (isSheetLayout()) setSheetState(previous.sheet);
        document.querySelector('.panel-body').scrollTop = previous.panel;
        stopsList.scrollTop = previous.list;
        const opener = previous.view === 'summary' ? $('summary-passport') : $('open-passport');
        opener?.focus({preventScroll: true});
        saveWalk();
        open(previous);
    }

    document.getElementById('open-passport').onclick = () => open();
    document.getElementById('close-passport').onclick = () => dialog.close();
    dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right ||
            event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
    filters.addEventListener('click', event => {
        const button = event.target.closest('[data-collection]');
        if (!button || collection === button.dataset.collection) return;
        collection = button.dataset.collection;
        renderCollection();
        body.scrollTop = 0;
    });
    grid.addEventListener('click', event => {
        const button = event.target.closest('.passport-tree');
        if (!button) return;
        const id = Number(button.dataset.id);
        readerReturn = {
            id, collection, scroll: body.scrollTop, selection: activeTreeId,
            view: walkView, sheet: sheetState, list: stopsList.scrollTop,
            panel: document.querySelector('.panel-body').scrollTop
        };
        dialog.close();
        activateTree(id, {locate: walkingPreferences.autoCentreSelection && walk.status !== 'active'});
    });

    return {
        open, syncReader, toggleFavourite, back,
        get reading() { return readerReturn !== null; },
        leaveReader() { readerReturn = null; }
    };
})();
