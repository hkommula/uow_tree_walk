/* Convert Markdown to a sanitised fragment before attaching it to the app. */
function renderMarkdown(source) {
    if (!globalThis.marked?.parse || !globalThis.DOMPurify?.isSupported) {
        throw new Error('Markdown rendering is unavailable');
    }
    const html = globalThis.marked.parse(source, {gfm: true});
    const content = globalThis.DOMPurify.sanitize(html, {
        ALLOWED_TAGS: [
            'a', 'b', 'blockquote', 'br', 'code', 'del', 'details', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
            'hr', 'i', 'img', 'input', 'kbd', 'li', 'ol', 'p', 'pre', 's', 'strong', 'sub', 'summary', 'sup',
            'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul',
        ],
        ALLOWED_ATTR: ['align', 'alt', 'checked', 'disabled', 'height', 'href', 'open', 'src', 'start', 'title', 'type', 'width'],
        ALLOW_ARIA_ATTR: false,
        ALLOW_DATA_ATTR: false,
        RETURN_DOM_FRAGMENT: true,
    });

    for (const link of content.querySelectorAll('a[href]')) {
        if ((link.protocol === 'https:' || link.protocol === 'http:') && link.origin !== location.origin) {
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
        }
    }
    for (const item of content.querySelectorAll('input')) {
        if (item.type === 'checkbox') item.disabled = true;
        else item.remove();
    }
    for (const table of content.querySelectorAll('table')) {
        const region = document.createElement('div');
        region.className = 'markdown-table';
        region.tabIndex = 0;
        region.setAttribute('role', 'region');
        region.setAttribute('aria-label', 'Scrollable table');
        table.replaceWith(region);
        region.append(table);
    }
    return content;
}
