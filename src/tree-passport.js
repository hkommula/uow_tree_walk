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

    function milestone(count, total) {
        if (count === total) return actionHTML('trophy', 'Collection complete');
        if (!count) return 'Your first stamp is one visit away';
        const goals = [1, 5, 10, 25, 50, 100].filter(goal => goal < total);
        const earned = goals.filter(goal => goal <= count).at(-1);
        const next = goals.find(goal => goal > count) || total;
        const award = earned === 1 ? 'First discovery' : earned + '-tree milestone';
        return actionHTML('award', award) + '<span>Next at ' + next + '</span>';
    }

    function renderCover() {
        const total = treeData.length;
        const count = discoveries.size;
        const families = new Set();
        for (const id of discoveries) {
            const family = treeById.get(id)?.family.trim();
            if (family && family !== 'Unknown Family') families.add(family.toLowerCase());
        }
        $('passport-count').innerHTML = count + ' <small>/ ' + total + '</small>';
        $('passport-count-label').textContent = count === 1 ? 'tree discovered' : 'trees discovered';
        $('passport-progress').max = total;
        $('passport-progress').value = count;
        $('passport-milestone').innerHTML = milestone(count, total);
        $('passport-families').textContent = families.size;
        $('passport-walks').textContent = WalkSession.completedWalks(walk, currentRoute, visitedStops);
        $('passport-hearts').textContent = walk.passport.favourites.size;
        $('passport-storage').innerHTML = walkSaveAvailable
            ? actionHTML('phone', 'Saved on this device')
            : actionHTML('exclamation-triangle', 'Storage unavailable. Changes are only kept on this page.');
    }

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
        renderCover();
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
        body.scrollTop = Math.min(body.scrollTop, body.querySelector('.passport-cover').offsetHeight);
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
