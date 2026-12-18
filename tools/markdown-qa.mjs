/* Welcome rendering through the app's actual loader and browser sanitizer. */
import assert from 'node:assert/strict';
import {connectBrowser} from './cdp-client.mjs';

const c = await connectBrowser();
const fixture = `# Markdown preview

One paragraph over
two lines with **bold**, *italic*, ~~strikethrough~~ and a [link][campus].

![Campus logo](src/logo.png)

3. Third stop
   - Nested tree
4. Fourth stop

- An unordered item
- [x] A completed item

> A campus quote

---

| Name | A | B | C | D | E | F |
| --- | --- | --- | --- | --- | --- | ---: |
| Gum | 1 | 2 | 3 | 4 | 5 | 6 |

<script type="application/json">{}</script>
<a href="javascript:void(0)" onclick="return false">Unsupported link</a>
<img src="src/logo.png" alt="Safe image" onload="return false">

[campus]: https://www.uow.edu.au/ "Campus website"
`;

async function serveWelcome(markdown, status = 200) {
    await c.evaluate(`(async()=>{
        const fetchApp=window.fetch;
        window.fetch=(url,...options)=>url==='about.md'
            ? Promise.resolve(new Response(${JSON.stringify(markdown)}, {status:${status}}))
            : fetchApp(url,...options);
        try { await loadWelcomeContent(); } finally { window.fetch=fetchApp; }
    })()`);
}

try {
    await c.call('Network.enable');
    await c.call('Network.setCacheDisabled', {cacheDisabled: true});
    await c.call('Emulation.setDeviceMetricsOverride', {width:320,height:640,deviceScaleFactor:1,mobile:true});
    await c.call('Page.navigate', {url:'http://127.0.0.1:8765/?markdown-qa'});
    await c.waitFor('document.querySelector("#welcome-content h1")');
    assert.ok(await c.evaluate(`(()=>{
        const welcome=document.getElementById('welcome-content');
        return welcome.querySelector('h1').textContent.includes('Welcome to UOW Tree Walk')&&
            !!welcome.querySelector('a[href^="https://www.uow.edu.au/"]');
    })()`), 'the shipped about.md renders its heading and link');
    await c.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await c.evaluate('openAboutModal()');
    assert.ok(await c.evaluate(`(()=>{
        const scene=document.querySelector('.welcome-landscape'),birds=[...scene.querySelectorAll('.welcome-bird')];
        const style=getComputedStyle(scene);
        return scene.getAttribute('aria-hidden')==='true'&&scene.getAttribute('focusable')==='false'&&
            style.position==='absolute'&&style.pointerEvents==='none'&&style.maskImage.startsWith('linear-gradient')&&
            birds.length===5&&new Set(birds.map(bird=>getComputedStyle(bird).animationDuration)).size===5&&
            new Set(birds.map(bird=>getComputedStyle(bird).getPropertyValue('--bird-height'))).size===5&&
            scene.getAnimations({subtree:true}).filter(animation=>animation.playState==='running').length===10;
    })()`), 'the decorative landscape includes five staggered flights and separate wing animations');
    assert.ok(await c.evaluate(`(()=>{
        const body=document.body,previous=body.dataset.mapTheme,scene=document.querySelector('.welcome-landscape');
        const ridge=scene.querySelector('.welcome-ridge-main'),forest=scene.querySelector('.welcome-forest');
        const palettes=['light','dark','aerial'].map(theme=>{
            body.dataset.mapTheme=theme;
            return [getComputedStyle(ridge).fill,getComputedStyle(forest).fill].join(' ');
        });
        if(previous)body.dataset.mapTheme=previous;else delete body.dataset.mapTheme;
        const selector='.about-modal-head,.welcome-logo,.about-modal-body';
        const layout=()=>JSON.stringify([...document.querySelectorAll(selector)].map(node=>node.getBoundingClientRect().toJSON()));
        const withScene=layout();
        scene.style.display='none';
        const sameLayout=layout()===withScene;
        scene.style.removeProperty('display');
        return sameLayout&&new Set(palettes).size===3;
    })()`), 'all basemaps have distinct scenery palettes and the overlay preserves Welcome layout');
    await c.evaluate('Object.defineProperty(document,"hidden",{configurable:true,value:true});document.dispatchEvent(new Event("visibilitychange"))');
    assert.ok(await c.evaluate('[...document.querySelectorAll(".welcome-bird,.welcome-wing")].every(node=>getComputedStyle(node).animationPlayState==="paused")'));
    await c.evaluate('delete document.hidden;document.dispatchEvent(new Event("visibilitychange"))');
    await c.waitFor('[...document.querySelectorAll(".welcome-bird,.welcome-wing")].every(node=>getComputedStyle(node).animationPlayState==="running")');
    await c.evaluate('closeAboutModal()');
    assert.equal(await c.evaluate('document.querySelector(".welcome-landscape").getAnimations({subtree:true}).length'),0);
    await c.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await c.evaluate('openAboutModal()');
    assert.ok(await c.evaluate('document.querySelector(".welcome-landscape").getBoundingClientRect().height>0&&document.querySelector(".welcome-landscape").getAnimations({subtree:true}).length===0'));
    await c.call('Emulation.setEmulatedMedia',{features:[]});
    console.log('Welcome scenery preserves layout in three themes, pauses in a hidden tab or closed modal, and stays still in reduced motion.');
    await serveWelcome(fixture);
    await c.evaluate('openAboutModal()');
    assert.ok(await c.evaluate(`(()=>{
        const card=document.querySelector('.about-modal-card'), logo=card.querySelector('.herbarium-mark');
        const body=document.getElementById('welcome-content');
        return getComputedStyle(card).backgroundColor==='rgb(238, 234, 224)'&&
            getComputedStyle(body).color==='rgb(20, 38, 56)'&&getComputedStyle(body.querySelector('a')).color==='rgb(19, 78, 118)'&&
            getComputedStyle(logo).boxShadow==='none'&&getComputedStyle(logo.querySelector('img')).filter==='none';
    })()`), 'Welcome uses the logo’s ivory surface with readable text and links');
    assert.ok(await c.evaluate(`(()=>{
        const body=document.getElementById('welcome-content'), paragraph=body.querySelector('p');
        const link=paragraph.querySelector('a');
        return !!paragraph.querySelector('strong')&&!!paragraph.querySelector('em')&&!!paragraph.querySelector('del')&&
            paragraph.textContent.includes('One paragraph over\\ntwo lines')&&link.title==='Campus website'&&
            link.target==='_blank'&&link.rel.includes('noopener')&&
            !!body.querySelector('ol[start="3"] > li > ul > li')&&!!body.querySelector(':scope > ul > li')&&
            !!body.querySelector('input[type=checkbox]:disabled:checked')&&
            !!body.querySelector('blockquote > p')&&!!body.querySelector('hr')&&
            body.querySelector('thead th[align=right]').textContent==='F'&&body.querySelector('tbody td').textContent==='Gum';
    })()`), 'standard GFM syntax and nested formatting render');
    await c.waitFor('document.querySelector(\'#welcome-content img[alt="Campus logo"]\').naturalWidth>0');
    assert.ok(await c.evaluate(`(()=>{
        const body=document.getElementById('welcome-content');
        const table=body.querySelector('.markdown-table'), viewport=document.querySelector('.about-modal-body');
        return table.tabIndex===0&&table.scrollWidth>table.clientWidth&&viewport.scrollWidth<=viewport.clientWidth&&
            !body.querySelector('script,[onclick],[onload],a[href^="javascript:"]');
    })()`), 'wide tables scroll independently and active HTML is removed');
    await c.evaluate('closeAboutModal();openAboutModal()');
    assert.equal(await c.evaluate('document.querySelector("#welcome-content h1").textContent'), 'Markdown preview');
    for (const [width,height,fontSize] of [[320,568,'100%'],[320,568,'200%'],[390,844,'200%'],[667,375,'100%'],[768,1024,'100%'],[1440,900,'100%']]) {
        await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
        await c.evaluate(`(()=>{
            document.documentElement.style.fontSize='${fontSize}';
            const welcomeBody=document.getElementById('about-modal-body');
            welcomeBody.scrollTop=welcomeBody.scrollHeight;
            closeAboutModal();openAboutModal();
            return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))));
        })()`);
        assert.ok(await c.evaluate(`(()=>{
            const close=document.getElementById('about-modal-close'), box=close.getBoundingClientRect();
            return box.width>=44 && box.height>=44 && box.left>=0 && box.right<=innerWidth &&
                close.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2));
        })()`), `Welcome can be closed at ${width}×${height} with ${fontSize} text`);
        assert.ok(await c.evaluate(`(()=>{
            const viewport=document.getElementById('about-modal-body');
            const button=document.getElementById('app-update-check');
            const area=button.closest('.about-release').getBoundingClientRect(), box=button.getBoundingClientRect();
            const text=document.createRange();
            text.selectNodeContents(button.querySelector('span'));
            const icon=button.querySelector('i').getBoundingClientRect(),label=text.getBoundingClientRect();
            const openedAtTop=viewport.scrollTop===0;
            viewport.scrollTop=viewport.scrollHeight;
            button.click();
            const result=document.getElementById('app-update-result').getBoundingClientRect();
            const version=document.getElementById('app-version');
            const versionBox=version.getBoundingClientRect();
            const textRange=document.createRange();
            textRange.selectNodeContents(document.getElementById('app-update-result'));
            return textRange.getClientRects().length===1 && result.left>=box.right && result.right<=versionBox.left &&
                /^v[0-9]+[.][0-9]+[.][0-9]+$/.test(version.textContent) && getComputedStyle(version).visibility==="visible" &&
                versionBox.right<=area.right &&
                Math.abs(button.closest('.about-release').getBoundingClientRect().top-area.top)<1 &&
                openedAtTop && Math.abs(button.getBoundingClientRect().top-box.top)<1 && box.height>=44 &&
                area.top>=viewport.getBoundingClientRect().bottom-1 && area.bottom<=innerHeight &&
                icon.width>0 && text.getClientRects().length===1 && label.left>=icon.right &&
                label.left-icon.right<=5 && icon.top<label.bottom && label.top<icon.bottom &&
                box.left>=area.left && box.right<=area.right && box.top>=area.top && box.bottom<=area.bottom &&
                button.scrollWidth<=button.clientWidth &&
                button.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2));
        })()`), `Check for updates is visible and tappable at ${width}×${height} with ${fontSize} text`);
    }
    await c.evaluate('document.documentElement.style.removeProperty("font-size");document.getElementById("app-update-check").click()');
    assert.match(await c.evaluate('document.getElementById("app-update-result").textContent'), /Local preview/);
    await serveWelcome('Not found', 404);
    assert.equal(await c.evaluate('document.getElementById("welcome-content").textContent'), 'Welcome is not available.');
    assert.deepEqual(c.errors, []);
    console.log('Welcome Markdown, mobile update access, link safety, sanitisation and fetch fallback passed.');
} finally {
    c.close();
}
