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

  function pageText() {
    var heading = document.querySelector('h1');
    return ((document.title || '') + ' ' + (heading ? heading.textContent : '')).replace(/\s+/g, ' ').trim().slice(0, 180);
  }

  function frameUrl(script) {
    var base = new URL('.', script.src);
    var params = new URLSearchParams();
    var ids = (script.getAttribute('data-ids') || '').trim().slice(0, 400);
    var id = (script.getAttribute('data-id') || '').trim().slice(0, 40);
    var text = (script.getAttribute('data-text') || '').trim().slice(0, 180);
    var pick = script.getAttribute('data-pick') || 'title';
    var theme = script.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    var tone = script.getAttribute('data-tone') || 'lime';
    var detail = script.getAttribute('data-detail') === 'compact' ? 'compact' : 'full';
    if (['lime', 'blue', 'amber', 'rose'].indexOf(tone) < 0) tone = 'lime';
    if (ids) params.set('ids', ids);
    else if (id) params.set('id', id);
    else if (pick !== 'search') {
      if (!text && script.getAttribute('data-auto')) text = pageText();
      if (text) params.set('text', text);
    }
    params.set('theme', theme);
    params.set('tone', tone);
    params.set('detail', detail);
    try {
      var parent = new URL(window.location.href);
      if (parent.protocol === 'https:' || parent.protocol === 'http:') params.set('parent', parent.origin);
    } catch (error) {
      // A page without a usable origin still gets the card at the default height.
    }
    return new URL('embed.html' + (params.toString() ? '?' + params.toString() : ''), base).href;
  }

  function articleRoot() {
    return document.querySelector('article')
      || document.querySelector('.entry-content, .post-content, .gh-content, .post-body, .blog-post, [itemprop="articleBody"]')
      || document.querySelector('main');
  }

  function listen(iframe, origin) {
    window.addEventListener('message', function (event) {
      if (event.origin !== origin) return;
      if (event.source !== iframe.contentWindow) return;
      var data = event.data;
      if (!data || data.type !== 'rigmatch-embed-height') return;
      var height = Number(data.height);
      if (!Number.isFinite(height) || height < 120 || height > 4000) return;
      iframe.style.height = Math.ceil(height) + 'px';
    });
  }

  function makeFrame(script) {
    var iframe = document.createElement('iframe');
    iframe.src = frameUrl(script);
    iframe.title = 'RigMatch compatibility';
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms');
    iframe.referrerPolicy = 'no-referrer';
    var light = script.getAttribute('data-theme') === 'light';
    iframe.style.cssText = 'width:100%;max-width:100%;height:420px;border:0;display:block;color-scheme:' + (light ? 'light' : 'dark') + ';background:' + (light ? '#f6f3ea' : '#12140f') + ';';
    listen(iframe, new URL(script.src, document.baseURI).origin);
    return iframe;
  }

  function specificCardExists() {
    var nodes = document.getElementsByTagName('script');
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      if (!embedScript(node) || node.getAttribute('data-auto')) continue;
      if (node.getAttribute('data-id') || node.getAttribute('data-ids') || node.getAttribute('data-text')) return true;
    }
    return false;
  }

  function mount(script) {
    if (!embedScript(script) || script.getAttribute(FLAG) === '1') return;
    if (script.getAttribute('data-auto')) {
      if (specificCardExists() || document.querySelector('[data-rigmatch-auto-card]')) {
        script.setAttribute(FLAG, '1');
        return;
      }
      var root = articleRoot();
      if (!root) return;
      script.setAttribute(FLAG, '1');
      var iframe = makeFrame(script);
      iframe.setAttribute('data-rigmatch-auto-card', '1');
      if (script.getAttribute('data-place') === 'start' && root.firstChild) root.insertBefore(iframe, root.firstChild);
      else root.appendChild(iframe);
      return;
    }
    script.setAttribute(FLAG, '1');
    script.insertAdjacentElement('afterend', makeFrame(script));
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
