(function () {
  var FLAG = 'data-rigmatch-ready';

  function embedScript(node) {
    if (!node || node.tagName !== 'SCRIPT' || !node.src) return false;
    try {
      return new URL(node.src, document.baseURI).pathname.endsWith('/embed.js');
    } catch (error) {
      return false;
    }
  }

  function pageOrigin(script) {
    return new URL(script.src, document.baseURI).origin;
  }

  function frameUrl(script) {
    var base = new URL('.', script.src);
    var params = new URLSearchParams();
    var ids = (script.getAttribute('data-ids') || '').trim().slice(0, 400);
    var id = (script.getAttribute('data-id') || '').trim().slice(0, 40);
    if (ids) params.set('ids', ids);
    else if (id) params.set('id', id);
    try {
      var parent = new URL(window.location.href);
      if (parent.protocol === 'https:' || parent.protocol === 'http:') params.set('parent', parent.origin);
    } catch (error) {
      // A page without a usable origin still gets the card at the default height.
    }
    return new URL('embed.html' + (params.toString() ? '?' + params.toString() : ''), base).href;
  }

  function mount(script) {
    if (!embedScript(script) || script.getAttribute(FLAG) === '1') return;
    script.setAttribute(FLAG, '1');
    var origin = pageOrigin(script);
    var iframe = document.createElement('iframe');
    iframe.src = frameUrl(script);
    iframe.title = 'RigMatch compatibility';
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms');
    iframe.referrerPolicy = 'no-referrer';
    iframe.style.cssText = 'width:100%;max-width:100%;height:420px;border:0;display:block;color-scheme:dark;background:#12140f;';
    window.addEventListener('message', function (event) {
      if (event.origin !== origin) return;
      if (event.source !== iframe.contentWindow) return;
      var data = event.data;
      if (!data || data.type !== 'rigmatch-embed-height') return;
      var height = Number(data.height);
      if (!Number.isFinite(height) || height < 120 || height > 4000) return;
      iframe.style.height = Math.ceil(height) + 'px';
    });
    script.insertAdjacentElement('afterend', iframe);
  }

  function scan() {
    var nodes = document.getElementsByTagName('script');
    for (var i = 0; i < nodes.length; i += 1) mount(nodes[i]);
  }

  scan();
  if (typeof MutationObserver === 'function' && document.documentElement) {
    new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  }
}());
