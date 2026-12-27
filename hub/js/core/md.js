/* Markdown for the Workbench chat replies: marked (MIT) renders, DOMPurify (Apache-2.0 OR MPL-2.0) sanitises, both vendored in hub/vendor, no network.
   The sanitised result is handed over as a DOM fragment (no HTML string is ever assigned to an element). Then: dir="auto" on every block (Arabic and English paragraphs each flow
   their own way), code blocks get a language label and a ⧉ Copy button, tables scroll inside their own box, links open in a new browser tab
   (only http, https and mailto keep their address); raw HTML inside the text is shown as text; images, forms and inline styles are dropped.
     N.md.render(text) -> DocumentFragment      N.md.into(el, text)  replaces the content of el */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var hooked = false, configured = false;
  var BLOCKS = 'p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th,dt,dd,summary';
  var FORBID = ['style', 'img', 'picture', 'source', 'form', 'input', 'button', 'textarea', 'select', 'option', 'iframe', 'frame', 'object', 'embed', 'svg', 'math', 'link', 'meta', 'base', 'script', 'audio', 'video'];

  /* raw HTML typed inside a reply is shown as text, never parsed: DOMPurify stays a second line of defence, and a hostile <img onerror> never even reaches its parser
     (Chromium fires the handler while DOMPurify parses it, and the hub's CSP then logs a violation). */
  function config() {
    if (configured) return; configured = true;
    window.marked.use({ renderer: { html: function (tok) { var s = typeof tok === 'string' ? tok : (tok && tok.text) || ''; return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); } } });
  }
  function hook() {
    if (hooked) return; hooked = true;
    window.DOMPurify.addHook('afterSanitizeAttributes', function (n) {
      if (n.tagName !== 'A') return;
      var href = n.getAttribute('href') || '';
      if (/^(https?:|mailto:)/i.test(href)) { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); } else n.removeAttribute('href');
    });
  }
  function copyText(text, btn) {
    function done(ok) { btn.textContent = t(ok ? 'wb.md.copied' : 'wb.md.fail'); btn.setAttribute('data-state', ok ? 'ok' : 'fail'); setTimeout(function () { btn.textContent = t('wb.md.copy'); btn.removeAttribute('data-state'); }, 1600); }
    N.dom.copyText(text).then(done);
  }
  function decorate(frag) {
    Array.prototype.forEach.call(frag.querySelectorAll(BLOCKS), function (e) { e.setAttribute('dir', 'auto'); });
    Array.prototype.forEach.call(frag.querySelectorAll('pre'), function (pre) {
      var code = pre.querySelector('code'), m = code && /language-([\w+#.-]+)/.exec(code.className || ''), text = (code || pre).textContent.replace(/\n$/, '');
      pre.setAttribute('dir', 'ltr');
      var copy = h('button', { type: 'button', class: 'md-copy', attrs: { 'aria-label': t('wb.md.copy') }, on: { click: function () { copyText(text, copy); } } }, t('wb.md.copy'));
      var box = h('div', { class: 'md-code' }, h('div', { class: 'md-code__bar', attrs: { dir: 'ltr' } }, h('span', { class: 'md-code__lang', text: m ? m[1] : '' }), copy));
      pre.parentNode.replaceChild(box, pre); box.appendChild(pre);
    });
    Array.prototype.forEach.call(frag.querySelectorAll('table'), function (tb) {
      var box = h('div', { class: 'md-table' }); tb.parentNode.replaceChild(box, tb); box.appendChild(tb);
    });
  }
  function plain(text) { var d = document.createDocumentFragment(); d.appendChild(h('p', { class: 'md-plain', dir: 'auto', text: String(text) })); return d; }

  function render(text) {
    text = String(text == null ? '' : text);
    if (!window.marked || !window.DOMPurify) return plain(text);
    try {
      config(); hook();
      var html = window.marked.parse(text, { gfm: true, breaks: true, async: false });
      var frag = window.DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true, FORBID_TAGS: FORBID, FORBID_ATTR: ['style', 'id', 'name', 'srcset', 'formaction'], ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i });
      decorate(frag);
      return frag;
    } catch (e) { console.error('[md]', e); return plain(text); }
  }
  function into(el, text) { N.dom.clear(el); el.appendChild(render(text)); }

  N.md = { render: render, into: into };
})(window.NJQA);
