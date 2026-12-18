/* Tree Walk release checks and safe, per-tab restarts. */
(() => {
    const scope = new URL('./', location.href);
    const serviceWorkers = navigator.serviceWorker;
    const buildId = appRelease?.buildId ?? 'local-preview';
    const checkButton = $('app-update-check');
    const message = $('app-update-result');
    const banner = $('app-update');
    const applyButton = $('app-update-apply');
    const aboutApply = $('app-update-about-apply');
    const laterButton = $('app-update-later');
    const about = $('about-modal');
    const interval = 5 * 60 * 1000;
    const restartKey = 'tree-walk-update:' + scope.pathname;
    const workerIdentities = new WeakMap();
    const pressedPointers = new Set();
    let lastCheck = -Infinity, lastInput = performance.now(), checkTimer, restartTimer;
    let checking, applying, candidate, failedBuild, wantUpdate, dismissed, warmedBuild;
    let attempted;
    const timeoutSignal = milliseconds => {
        if (AbortSignal.timeout) return AbortSignal.timeout(milliseconds);
        const controller = new AbortController();
        setTimeout(() => controller.abort(), milliseconds);
        return controller.signal;
    };
    try { attempted = sessionStorage.getItem(restartKey); } catch {}
    const pageURL = new URL(location.href);
    if (pageURL.searchParams.has('__uow_build')) {
        pageURL.searchParams.delete('__uow_build');
        history.replaceState(history.state, '', pageURL);
    }
    function showVersion(version) {
        if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) return;
        const label = $('app-version');
        label.textContent = 'v' + version;
        label.title = 'Current version ' + version;
    }
    if (appRelease) showVersion(appRelease.version);
    else if (scope.protocol.startsWith('http')) {
        // The source release file is only served by local previews.
        fetch(new URL('app-release.json', scope)).then(response => response.ok ? response.json() : null)
            .then(release => showVersion(release?.version)).catch(() => {});
    }

    function reportBuild() {
        const worker = serviceWorkers?.controller;
        if (!worker) return;
        worker.postMessage({type: 'client-build', buildId});
        if (document.hidden || !navigator.onLine || warmedBuild === worker.scriptURL) return;
        warmedBuild = worker.scriptURL;
        worker.postMessage({type: 'warm-previews'});
    }

    if (serviceWorkers) {
        serviceWorkers.addEventListener('controllerchange', reportBuild);
        serviceWorkers.addEventListener('message', event => {
            if (event.data?.type === 'report-build') reportBuild();
        });
        serviceWorkers.getRegistration(scope).then(registration => {
            if (registration) return;
            const workerURL = new URL('service-worker.js', scope);
            if (appRelease) workerURL.searchParams.set('build', buildId);
            return serviceWorkers.register(workerURL, {updateViaCache: 'none'});
        }).catch(() => {});
        reportBuild();
    }

    function validRelease(remote) {
        return /^[a-f0-9]{40}$/.test(remote?.buildId) && /^\d+\.\d+\.\d+$/.test(remote.version) &&
            Number.isFinite(Date.parse(remote.deployedAt)) && ['silent', 'optional', 'mandatory'].includes(remote.updatePolicy);
    }

    function policyFor(remote) {
        const [major, minor] = remote.version.split('.').map(Number);
        const [currentMajor, currentMinor] = appRelease.version.split('.').map(Number);
        if (remote.updatePolicy === 'mandatory' || major > currentMajor) return 'mandatory';
        if (remote.updatePolicy === 'optional' || (major === currentMajor && minor > currentMinor)) return 'optional';
        return 'silent';
    }

    function restartIsSafe() {
        if (document.hidden || !navigator.onLine || !walkingReady || restoringWalkUI || resettingTreeWalk) return false;
        if (walk.status === 'active' || pressedPointers.size || document.querySelector('dialog[open], .sheet-dragging') ||
            $('lightbox').style.display === 'flex') return false;
        if (!wantUpdate && (about.classList.contains('show') || openUtility || $('route-options').open || walkView === 'detail' ||
            document.activeElement?.matches('input,select,textarea,[contenteditable]'))) return false;
        return true;
    }

    function render() {
        const visible = candidate && candidate.policy !== 'silent' && dismissed !== candidate.buildId;
        const blocked = walk.status === 'active';
        const stalled = candidate && (attempted === candidate.buildId || failedBuild === candidate.buildId);
        const label = blocked ? 'Update when paused' : stalled ? 'Retry update' : 'Update';
        banner.hidden = !visible;
        aboutApply.hidden = !candidate;
        applyButton.textContent = label;
        aboutApply.title = label;
        aboutApply.setAttribute('aria-label', label);
        applyButton.disabled = aboutApply.disabled = !!applying || wantUpdate;
        laterButton.hidden = candidate?.policy !== 'optional';
        if (visible) {
            const notice = candidate.policy === 'mandatory' ? 'Tree Walk update required.' : 'Tree Walk update available.';
            $('app-update-message').textContent = stalled ? 'Update could not finish. Try again.' :
                blocked ? notice + ' Ready after you pause or finish.' : notice;
        }
        scheduleLayout();
    }

    function scheduleRestart() {
        clearTimeout(restartTimer);
        if (!candidate || applying || candidate.buildId === attempted || candidate.buildId === failedBuild ||
            (candidate.policy === 'optional' && !wantUpdate) || !restartIsSafe()) return;
        const delay = wantUpdate ? 0 : Math.max(250, 2500 - (performance.now() - lastInput));
        restartTimer = setTimeout(restart, delay);
    }

    function armCheck() {
        clearTimeout(checkTimer);
        if (appRelease && navigator.onLine && !document.hidden) {
            checkTimer = setTimeout(() => {
                reportBuild();
                check(false);
            }, Math.max(1, interval - (performance.now() - lastCheck)));
        }
    }

    function check(manual) {
        if (!appRelease) {
            if (manual) message.textContent = 'Local preview';
            return;
        }
        if (!navigator.onLine) {
            if (manual) message.textContent = 'Offline';
            return;
        }
        if (checking) {
            if (manual) checking.then(status => { message.textContent = status; });
            return checking;
        }
        if (!manual && (document.hidden || performance.now() - lastCheck < 30000)) return;
        lastCheck = performance.now();
        checkButton.disabled = true;
        if (manual) message.textContent = 'Checking…';
        checking = (async () => {
            try {
                const url = new URL('version.json', scope);
                // no-store bypasses the HTTP cache. The unique query also bypasses Pages edge caches.
                url.searchParams.set('_', Date.now() + '-' + Math.random().toString(36).slice(2));
                const response = await fetch(url, {cache: 'no-store', signal: timeoutSignal(10000)});
                if (!response.ok) throw Error('Release metadata is unavailable');
                const remote = await response.json();
                if (!validRelease(remote)) throw Error('Invalid release metadata');
                if (remote.buildId === buildId || Date.parse(remote.deployedAt) < Date.parse(appRelease.deployedAt)) {
                    candidate = null;
                    wantUpdate = false;
                    return 'Up to date';
                }
                if (remote.buildId !== candidate?.buildId) wantUpdate = false;
                candidate = {...remote, policy: policyFor(remote)};
                failedBuild = null;
                return 'Update ' + remote.version;
            } catch {
                return 'Check failed';
            }
        })().then(status => {
            if (manual) message.textContent = status;
            return status;
        }).finally(() => {
            checking = null;
            checkButton.disabled = false;
            render();
            scheduleRestart();
            armCheck();
        });
        return checking;
    }

    function identify(worker) {
        if (!worker || !['installed', 'activating', 'activated'].includes(worker.state)) return null;
        if (!workerIdentities.has(worker)) {
            workerIdentities.set(worker, new Promise(resolve => {
                const channel = new MessageChannel();
                const finish = value => { clearTimeout(timeout); channel.port1.close(); resolve(value); };
                const timeout = setTimeout(() => finish(null), 800);
                channel.port1.onmessage = event => finish(event.data?.buildId);
                try { worker.postMessage({type: 'identify-build'}, [channel.port2]); }
                catch { finish(null); }
            }));
        }
        return workerIdentities.get(worker);
    }

    async function matchingWorker(registration, target) {
        const workers = [registration?.waiting, registration?.active];
        const identities = await Promise.all(workers.map(identify));
        return workers[identities.indexOf(target)] || null;
    }

    async function waitForWorker(find) {
        const deadline = performance.now() + 25000;
        do {
            const worker = await find();
            if (worker) return worker;
            await new Promise(resolve => setTimeout(resolve, 200));
        } while (performance.now() < deadline);
        throw Error('The new service worker is unavailable');
    }

    async function stageWorker(target) {
        let registration = await serviceWorkers.getRegistration(scope);
        let worker = await matchingWorker(registration, target);
        if (worker) return worker;
        const workerURL = new URL('service-worker.js', scope);
        workerURL.searchParams.set('build', target);
        registration = await serviceWorkers.register(workerURL, {updateViaCache: 'none'});
        const installing = registration.installing;
        return waitForWorker(() => {
            if (installing?.state === 'redundant') throw Error('The release did not install');
            return matchingWorker(registration, target);
        });
    }

    async function verifyResponse(response, expected) {
        if (!response.ok) throw Error('Release file unavailable');
        const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
        const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
        if (actual !== expected) throw Error('Release is incomplete');
    }

    async function stageWithoutWorker(target) {
        const signal = timeoutSignal(20000);
        const inventory = await fetch(new URL('_releases/' + target + '/assets.json', scope), {cache: 'no-store', signal});
        if (!inventory.ok) throw Error('Release inventory unavailable');
        const {buildId: id, entry, assets} = await inventory.json();
        if (id !== target) throw Error('Incorrect release inventory');
        const destination = new URL(location.href);
        destination.searchParams.set('__uow_build', target);
        await verifyResponse(await fetch(destination, {cache: 'reload', signal}), entry.hash);
        for (let i = 0; i < assets.length; i += 8) {
            await Promise.all(assets.slice(i, i + 8).map(async ([path, hash]) => {
                await verifyResponse(await fetch(new URL(path, scope), {cache: 'force-cache', signal}), hash);
            }));
        }
        return destination;
    }

    async function restart() {
        if (!candidate || applying || !restartIsSafe()) return;
        const target = candidate.buildId;
        applying = true;
        render();
        try {
            let destination, worker;
            if (serviceWorkers) {
                try { worker = await stageWorker(target); }
                catch (error) {
                    if (serviceWorkers.controller || !['SecurityError', 'NotSupportedError'].includes(error.name)) throw error;
                }
            }
            if (!worker) destination = await stageWithoutWorker(target);
            if (candidate?.buildId !== target || !restartIsSafe()) return;
            saveWalk();
            if (!walkSaveAvailable) throw Error('Walk could not be saved');
            if (worker) {
                worker.postMessage({type: 'activate-build', buildId: target});
                await waitForWorker(async () => {
                    const controller = serviceWorkers.controller;
                    return await identify(controller) === target && controller.state === 'activated' ? controller : null;
                });
            }
            if (candidate?.buildId !== target || !restartIsSafe()) return;
            saveWalk();
            if (!walkSaveAvailable) throw Error('Walk could not be saved');
            // One automatic navigation per build, even when a stale edge serves the previous shell.
            sessionStorage.setItem(restartKey, target);
            attempted = target;
            if (destination) location.replace(destination);
            else location.reload();
        } catch {
            wantUpdate = false;
            failedBuild = target;
            message.textContent = walkSaveAvailable ? 'Update failed' :
                'Save failed';
        } finally {
            applying = false;
            render();
            scheduleRestart();
        }
    }

    function requestUpdate() {
        if (!candidate) return;
        dismissed = attempted = failedBuild = null;
        wantUpdate = true;
        message.textContent = walk.status === 'active' ? 'Pause to update' : 'Preparing…';
        render();
        scheduleRestart();
    }

    checkButton.onclick = () => check(true);
    applyButton.onclick = aboutApply.onclick = requestUpdate;
    laterButton.onclick = () => { dismissed = candidate?.buildId; wantUpdate = false; render(); scheduleRestart(); };
    const resume = () => {
        if (document.hidden) pressedPointers.clear();
        reportBuild();
        check(false);
        armCheck();
        scheduleRestart();
    };
    window.addEventListener('pageshow', resume);
    window.addEventListener('online', resume);
    window.addEventListener('focus', resume);
    document.addEventListener('resume', resume);
    document.addEventListener('visibilitychange', resume);
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'keydown', 'wheel', 'focusout', 'close', 'toggle']) {
        document.addEventListener(type, event => {
            if (type === 'pointerdown') pressedPointers.add(event.pointerId);
            if (type === 'pointerup' || type === 'pointercancel') pressedPointers.delete(event.pointerId);
            lastInput = performance.now();
            if (candidate) scheduleRestart();
        }, {capture: true, passive: true});
    }
    const observer = new MutationObserver(() => {
        if (candidate) { render(); scheduleRestart(); }
    });
    observer.observe(document.body, {attributes: true, attributeFilter: ['data-walk-view', 'data-walk-status', 'class']});
    for (const element of [about, $('map-tools'), $('walk-menu'), $('lightbox')]) {
        observer.observe(element, {attributes: true, attributeFilter: ['class', 'hidden', 'style']});
    }
    resume();
})();
