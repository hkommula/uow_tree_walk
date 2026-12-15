/* Tree photographs, resources, keyboard tabs and image enlargement. */
let mediaManifest={};
let treeDetailTab='overview';
const mediaReady=fetch(appAsset('photos/optimized/manifest.json')).then(r=>{if(!r.ok)throw Error('manifest');return r.json();}).then(data=>{mediaManifest=data;}).catch(()=>{});

function imageVariant(tree,size){return mediaManifest[tree.img]?.[size]||null;}
function plantResourceMeta(label){
    if(/PlantNET/i.test(label))return {icon:'flower1',description:'Plant profiles and identification'};
    if(/SE NSW/i.test(label))return {icon:'tree',description:'Regional plant information'};
    if(/Illawarra Natives/i.test(label))return {icon:'tree-fill',description:'Local native plants'};
    if(/IUCN/i.test(label))return {icon:'shield-check',description:'Conservation assessments'};
    if(/PDF/i.test(label))return {icon:'file-earmark-pdf',description:'Aboriginal plant knowledge and uses'};
    if(/ALA/i.test(label))return {icon:'search',description:'Species data and occurrence records'};
    return {icon:'link-45deg',description:''};
}
function treeGalleryHTML(tree){
    if(!tree.img)return '';
    const variants=mediaManifest[tree.img]||{};
    const cropped=variants.photo640||variants.photo320;
    const src=cropped||variants['640']||variants['320'];
    const small=cropped?variants.photo320:variants['320'];
    const srcset=small&&small!==src?` srcset="${escapeHTML(small)} 320w, ${escapeHTML(src)} 640w" sizes="(width < 54rem) 94vw, 23rem"`:'';
    const image=src?`<img class="popup-img-hi loaded" src="${escapeHTML(src)}"${srcset} loading="lazy" decoding="async" width="640" height="640" alt="${escapeHTML(tree.name)}" onerror="handleTreeImageError(this,${tree.id},'detail')">`:
        '<span class="image-fallback">Preview unavailable</span>';
    return `<button id="tree-gallery-image" class="popup-img-wrap" type="button" onclick="openLightbox()" aria-label="Open full image of ${escapeHTML(tree.name)}">${image}</button>`;
}
async function shareTree(id){
    const tree=treeById.get(id);
    if(!tree)return;
    const url=new URL(location.href);
    url.search='';url.hash='';
    url.searchParams.set('tree',tree.key);
    if(navigator.share){
        try{await navigator.share({title:`${tree.name} · Tree Walk`,url:url.href});return;}
        catch(error){if(error.name==='AbortError')return;}
    }
    try{
        await navigator.clipboard.writeText(url.href);
        showStatus('Tree link copied.');
    }catch{
        const dialog=$('tree-share-dialog'),link=$('tree-share-link');
        link.value=url.href;
        if(!dialog.open)dialog.showModal();
        link.select();
    }
}
function updatePlantDisclosure(card){
    const mobile=card.dataset.readerLayout!=='sidebar';
    const disclosure=card.querySelector('.plant-learn-more');
    disclosure.open=treeDetailTab==='resources';
    for(const name of ['overview','resources']){
        const selected=name===treeDetailTab, button=$(`plant-tab-${name}`), panel=$(`plant-${name}`);
        button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
        panel.hidden=!mobile&&!selected;
        if(mobile){panel.removeAttribute('role');panel.removeAttribute('aria-labelledby');panel.removeAttribute('tabindex');}
        else{panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);panel.tabIndex=0;}
    }
}
function syncPlantReaderLayout(){
    const card=document.querySelector('#detail-content-area .detail-card');
    if(!card)return;
    const height=window.visualViewport?.height||innerHeight;
    const layout=!isSheetLayout()?'sidebar':height<340?'inline':'sheet';
    const desktopActions=layout==='sidebar'&&matchMedia('(min-width:64rem)').matches;
    if(card.dataset.readerLayout===layout&&card.hasAttribute('data-desktop-actions')===desktopActions)return;
    const focus=document.activeElement;
    const actions=card.querySelector('.detail-primary-actions'),footer=card.querySelector('.detail-footer');
    const walkButton=$('detail-walk'),share=$('detail-share'),visit=card.querySelector('.popup-btns');
    card.dataset.readerLayout=layout;
    card.toggleAttribute('data-desktop-actions',desktopActions);
    share.hidden=layout==='sidebar'&&!desktopActions;
    footer.hidden=layout==='inline';
    walkButton.classList.toggle('ui-row',layout==='sidebar'&&!desktopActions);
    const walkLabel=walkButton.querySelector(layout==='sidebar'?'.detail-sidebar-label':'.detail-sheet-label');
    walkButton.setAttribute('aria-label',walkLabel.textContent);
    if(layout==='sidebar'&&!desktopActions){
        card.querySelector('.detail-walk-slot').append(walkButton);
        footer.append(visit);
        actions.hidden=true;
    }else{
        actions.prepend(walkButton,visit);
        (layout==='inline'?card.querySelector('.detail-inline-actions'):footer).prepend(actions);
        actions.hidden=false;
    }
    updatePlantDisclosure(card);
    if(!card.contains(focus))return;
    if(focus.getClientRects().length)focus.focus({preventScroll:true});
    else if(focus===share)visit.querySelector('button').focus({preventScroll:true});
    else if(focus.closest('.plant-tabs,.plant-learn-more')){
        const destination=layout==='sidebar'?$(`plant-tab-${treeDetailTab}`):card.querySelector('.plant-learn-more summary');
        destination.focus({preventScroll:true});
    }
}
function plantDisclosureToggled(disclosure){
    if(!disclosure.isConnected||disclosure.closest('.detail-card').dataset.readerLayout==='sidebar')return;
    treeDetailTab=disclosure.open?'resources':'overview';
    saveWalk();
}
function selectPlantTab(tab,focus=false){
    if(!['overview','resources'].includes(tab))return;
    treeDetailTab=tab;
    const card=document.querySelector('#detail-content-area .detail-card');
    if(!card)return;
    updatePlantDisclosure(card);
    // Keep the selected tab in view without scrolling the surrounding map/page.
    const body=card.querySelector('.detail-scroll'),desktop=card.dataset.readerLayout==='sidebar';
    const controls=card.querySelector(desktop?'.plant-tabs':'.plant-learn-more summary');
    if(desktop||tab==='resources')body.scrollTop+=controls.getBoundingClientRect().top-body.getBoundingClientRect().top;
    saveWalk();
    if(focus)(desktop?$(`plant-tab-${tab}`):controls).focus({preventScroll:true});
    scheduleLayout();
}
function plantTabKeydown(event){
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();selectPlantTab(event.key==='Home'?'overview':event.key==='End'?'resources':treeDetailTab==='overview'?'resources':'overview',true);
}
function treeThumbnailHTML(tree){
    const variants=mediaManifest[tree.img];
    const src=variants?.photo160||variants?.['160'];
    if(!src)return '<span class="image-fallback">No photo available</span>';
    const srcset=variants.photo160&&variants.photo320?` srcset="${escapeHTML(variants.photo160)} 160w, ${escapeHTML(variants.photo320)} 320w" sizes="5rem"`:'';
    return `<img class="card-thumb" src="${escapeHTML(src)}"${srcset} loading="lazy" decoding="async" width="160" height="160" alt="${escapeHTML(tree.name)}" onerror="handleTreeImageError(this,${tree.id},'thumb')">`;
}
function handleTreeImageError(img,id,kind){
    img.removeAttribute('srcset');
    const tree=treeById.get(id),variants=mediaManifest[tree?.img];
    const fallback=kind==='thumb'?variants?.['160']:variants?.['320'];
    if(!img.dataset.fallback&&fallback&&new URL(fallback,document.baseURI).href!==img.currentSrc){
        img.dataset.fallback='true';img.src=fallback;return;
    }
    img.onerror=null;const label=document.createElement('span');label.className='image-fallback';label.textContent=kind==='thumb'?'No photo':'Photo unavailable';img.replaceWith(label);
}

/* The enlarged image camera is independent of the tree reader and walk. */
const lightbox=document.getElementById('lightbox');
const lightboxStage=document.getElementById('lightbox-stage');
const lightboxImage=document.getElementById('lightbox-img');
const lightboxStatus=document.getElementById('lightbox-status');
let imageView=null,imageRequest=0,imageLoadingTimer=null,lightboxGesture=null,ignoreStageClick=false;
const imagePointers=new Map();
const imageTransform={scale:1,x:0,y:0};

function updateImageTransform(){
    const {scale}=imageTransform;
    const limit=(size,available)=>Math.max(0,(size*scale-available)/2);
    const x=limit(lightboxImage.clientWidth,lightboxStage.clientWidth);
    const y=limit(lightboxImage.clientHeight,lightboxStage.clientHeight);
    imageTransform.x=Math.max(-x,Math.min(x,imageTransform.x));
    imageTransform.y=Math.max(-y,Math.min(y,imageTransform.y));
    lightboxImage.style.transform=`translate(${imageTransform.x}px, ${imageTransform.y}px) scale(${scale})`;
    lightboxStage.dataset.zoomed=String(scale>1);
}
function resetImageTransform(){
    Object.assign(imageTransform,{scale:1,x:0,y:0});updateImageTransform();
}
function changeImageZoom(scale,from,to=from){
    const rect=lightboxStage.getBoundingClientRect();
    const origin={x:rect.left+rect.width/2,y:rect.top+rect.height/2};
    const next=Math.max(1,Math.min(5,scale)),ratio=next/imageTransform.scale;
    imageTransform.x=to.x-origin.x-(from.x-origin.x-imageTransform.x)*ratio;
    imageTransform.y=to.y-origin.y-(from.y-origin.y-imageTransform.y)*ratio;
    imageTransform.scale=next;updateImageTransform();
}
function zoomFromCentre(factor){
    if(lightboxImage.hidden)return;
    const rect=lightboxStage.getBoundingClientRect();
    changeImageZoom(imageTransform.scale*factor,{x:rect.left+rect.width/2,y:rect.top+rect.height/2});
}
function displayLightboxImage(){
    const request=++imageRequest,{tree}=imageView;
    const original=new URL(mediaManifest[tree.img]?.original||tree.img,document.baseURI).href;
    const preview=imageVariant(tree,'320');
    const fallback=preview?new URL(preview,document.baseURI).href:null;
    clearTimeout(imageLoadingTimer);
    lightboxImage.hidden=true;
    lightboxStatus.hidden=true;
    resetImageTransform();
    document.getElementById('lightbox-caption').textContent=tree.name;
    lightboxImage.alt=tree.name;
    let source=original;
    imageLoadingTimer=setTimeout(()=>{
        if(imageRequest===request&&lightboxImage.hidden){
            lightboxStatus.textContent='Loading original image…';
            lightboxStatus.hidden=false;
        }
    },300);
    lightboxImage.onload=()=>{
        if(imageRequest!==request||lightboxImage.currentSrc!==source)return;
        clearTimeout(imageLoadingTimer);
        lightboxImage.hidden=false;
        if(source===original)lightboxStatus.hidden=true;
        else{
            lightboxStatus.textContent='Original unavailable. Showing the full-frame preview.';
            lightboxStatus.hidden=false;
        }
        updateImageTransform();
    };
    lightboxImage.onerror=()=>{
        if(imageRequest!==request)return;
        if(fallback&&source===original&&fallback!==original){
            source=fallback;lightboxImage.src=source;return;
        }
        clearTimeout(imageLoadingTimer);
        lightboxStatus.textContent='This image is unavailable.';
        lightboxStatus.hidden=false;
    };
    lightboxImage.src=source;
}
window.openLightbox=()=>{
    if(imageView||!activeTree?.img)return;
    const scroll=document.querySelector('.detail-scroll');
    const focus=document.activeElement===document.body?document.getElementById('tree-gallery-image'):document.activeElement;
    imageView={tree:activeTree,focus,scroll,scrollTop:scroll?.scrollTop||0};
    ignoreStageClick=false;
    lightbox.style.display='flex';
    lightbox.querySelector('.close-lb').focus({preventScroll:true});
    displayLightboxImage();
};
window.closeLightbox=()=>{
    if(!imageView)return;
    const {focus,scroll,scrollTop}=imageView;
    imageView=null;imageRequest++;clearTimeout(imageLoadingTimer);
    imagePointers.clear();lightboxGesture=null;
    lightbox.style.display='none';
    lightboxImage.hidden=true;
    lightboxImage.onload=lightboxImage.onerror=null;
    lightboxImage.removeAttribute('src');
    if(scroll?.isConnected)scroll.scrollTop=scrollTop;
    focus?.focus({preventScroll:true});
};
lightbox.querySelector('.close-lb').onclick=closeLightbox;
lightbox.addEventListener('click',event=>{
    if(event.target===lightboxStage&&ignoreStageClick&&event.detail>0)return;
    if(!event.target.closest('button,#lightbox-img'))closeLightbox();
});
const pointerPoint=event=>({x:event.clientX,y:event.clientY});
const pinchGeometry=()=>{
    const [a,b]=imagePointers.values();
    return {centre:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.hypot(a.x-b.x,a.y-b.y)};
};
lightboxStage.addEventListener('pointerdown',event=>{
    if(!imageView||lightboxImage.hidden||event.button!==0||imagePointers.size===2)return;
    event.target.setPointerCapture(event.pointerId);
    imagePointers.set(event.pointerId,pointerPoint(event));
    if(imagePointers.size===1){
        ignoreStageClick=false;
        lightboxGesture=pointerPoint(event);
    }else{
        ignoreStageClick=true;
    }
});
lightboxStage.addEventListener('pointermove',event=>{
    if(!imagePointers.has(event.pointerId))return;
    const previous=imagePointers.get(event.pointerId),next=pointerPoint(event);
    const start=lightboxGesture;
    if(Math.hypot(next.x-start.x,next.y-start.y)>8)ignoreStageClick=true;
    const before=imagePointers.size===2?pinchGeometry():null;
    imagePointers.set(event.pointerId,next);
    if(before){
        const after=pinchGeometry();
        if(before.distance>0)changeImageZoom(imageTransform.scale*after.distance/before.distance,before.centre,after.centre);
    }else if(imageTransform.scale>1){
        imageTransform.x+=next.x-previous.x;imageTransform.y+=next.y-previous.y;updateImageTransform();
    }
});
function finishImageGesture(event){
    if(!imagePointers.delete(event.pointerId)||imagePointers.size)return;
    lightboxGesture=null;
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])lightboxStage.addEventListener(type,finishImageGesture);
lightboxImage.addEventListener('dblclick',event=>{
    if(imageTransform.scale>1)resetImageTransform();
    else changeImageZoom(2,pointerPoint(event));
});
lightboxImage.addEventListener('wheel',event=>{
    if(!imageView)return;
    event.preventDefault();
    changeImageZoom(imageTransform.scale*Math.exp(-event.deltaY*.003),pointerPoint(event));
},{passive:false});
lightbox.addEventListener('keydown',event=>{
    const direction={ArrowLeft:-1,ArrowRight:1}[event.key];
    if(direction&&imageTransform.scale>1){
        event.preventDefault();imageTransform.x-=32*direction;updateImageTransform();
    }else if(event.key==='+'||event.key==='='||event.key==='-'){
        event.preventDefault();zoomFromCentre(event.key==='-'?.8:1.25);
    }else if(event.key==='0'){
        event.preventDefault();resetImageTransform();
    }else if(imageTransform.scale>1&&['ArrowUp','ArrowDown'].includes(event.key)){
        event.preventDefault();imageTransform.y+=event.key==='ArrowUp'?32:-32;updateImageTransform();
    }
});
new ResizeObserver(()=>{if(imageView)updateImageTransform();}).observe(lightboxStage);
