/* Emoji -> icon name, by code point (VS16 dropped). The hub shows no emoji: hub/dev/emoji-to-icons.mjs rewrites sources with this table, and
   js/core/dom.js uses it at render time for emoji that arrive as DATA (preset and role emoji from the MCP server, notes from Jira) so they too
   become the drawn icon. Keys are numbers on purpose: this file holds no emoji itself. Names are icons of brand/icons (brand/tools/build_icons.py). */
(function (N) {
  'use strict';
  N.glyphMap = {
  /* data arriving from the MCP server and the engine (preset, role and connection emoji) */
  0x23ef: 'play', 0x1f419: 'link', 0x1f4e7: 'mail', 0x1f4f7: 'evidence', 0x1f553: 'clock', 0x1f422: 'clock',
  0x2705: 'done', 0x274c: 'not-fixed', 0x26a0: 'warn', 0x23f3: 'waiting', 0x2795: 'plus', 0x1f7e1: 'dot', 0x1f916: 'agent', 0x26aa: 'ring', 0x26d4: 'blocked',
  0x25b6: 'play', 0x23f8: 'pause', 0x1f9ea: 'flask', 0x1f5d1: 'trash', 0x2699: 'settings', 0x1f4dd: 'note', 0x1f4c4: 'doc', 0x1f4c1: 'folder', 0x1f4da: 'book',
  0x1f511: 'key', 0x1f9e0: 'brain', 0x270f: 'edit', 0x1f5c4: 'archive', 0x1f9f1: 'wall', 0x1f50e: 'search', 0x1f41e: 'bug', 0x2753: 'question', 0x2754: 'question',
  0x1f449: 'next', 0x1f5bc: 'evidence', 0x23f9: 'stop', 0x1f5c2: 'archive', 0x1f310: 'language', 0x1f4be: 'save', 0x1f5f3: 'inbox', 0x1f50c: 'plug',
  0x1f4e4: 'export', 0x1f9e9: 'puzzle', 0x1f504: 'refresh', 0x1f5a5: 'desktop', 0x1f440: 'preview-check', 0x1f4a1: 'bulb', 0x2696: 'scale', 0x1f4ac: 'chat',
  0x23f0: 'clock', 0x1f465: 'people', 0x2716: 'close', 0x1f195: 'too-new', 0x26a1: 'bolt', 0x1f4e5: 'import', 0x1f5fa: 'route', 0x1f501: 'refresh', 0x2b50: 'star',
  0x1f500: 'route', 0x2796: 'minus', 0x1f3c1: 'flag', 0x1f9ed: 'compass', 0x1f4e6: 'package', 0x1f4cd: 'pin', 0x1f3af: 'target', 0x1f4cb: 'clipboard',
  0x1f514: 'notify-on', 0x1f6e1: 'shield', 0x1f9fe: 'doc', 0x1f4e3: 'director', 0x1f4ad: 'chat', 0x1f9d1: 'person', 0x1f4bb: 'desktop', 0x1f558: 'clock',
  0x1f9f9: 'trash', 0x1f6d1: 'stop', 0x1f4a4: 'theme-dark', 0x1fa99: 'tokens', 0x1fa9f: 'desktop', 0x1f645: 'reject', 0x264a: 'copy', 0x1f4cc: 'pin', 0x1f517: 'link',
  0x1f4ed: 'not-delivered', 0x1f4ce: 'clip', 0x1f4c2: 'folder', 0x1f3ac: 'film', 0x23f1: 'lease', 0x1f44b: 'sparkle', 0x1f4ca: 'chart', 0x1f4c8: 'chart',
  0x1f6e3: 'route', 0x266a: 'sound', 0x1f3db: 'desktop', 0x1f50d: 'search', 0x1f9f0: 'folder', 0x1f464: 'person', 0x1f441: 'preview-check', 0x1f64b: 'needs-you',
  0x2728: 'sparkle', 0x1fa9c: 'route', 0x1f7e2: 'dot', 0x1f3ab: 'ticket', 0x1f5c3: 'archive', 0x1f527: 'settings', 0x1f6e0: 'settings', 0x2601: 'language',
  0x1f4f1: 'mobile', 0x1f34e: 'desktop', 0x1f427: 'desktop', 0x1f4f2: 'mobile', 0x1f4b0: 'budget', 0x23ed: 'skip', 0x1f6ab: 'blocked', 0x1f6eb: 'preflight',
  0x1f313: 'half', 0x1f526: 'scavenger', 0x1f319: 'theme-dark', 0x1f552: 'clock', 0x1f39e: 'film', 0x1f512: 'lock', 0x1fae5: 'ring', 0x1fa7a: 'health',
  0x2328: 'terminal', 0x21a9: 'undo', 0x2714: 'check', 0x1f4f8: 'evidence', 0x1f9ee: 'tokens', 0x1f4b8: 'budget', 0x1f5d3: 'clock', 0x1f4dc: 'doc', 0x1f4cf: 'tokens',
  0x1f522: 'tokens', 0x1f4b3: 'budget', 0x1f4ee: 'inbox', 0x1f7e0: 'dot', 0x1f39f: 'ticket', 0x2b55: 'ring', 0x1f4bc: 'package', 0x1f58a: 'edit', 0x1f30a: 'live',
  0x1f91d: 'people', 0x1f3a5: 'film', 0x1f4d0: 'tokens', 0x270d: 'edit', 0x1f3a8: 'theme-light', 0x1f9f9: 'trash', 0x1f9d1: 'person', 0x270b: 'needs-you', 0x1f510: 'lock',
  0x2757: 'warn', 0x2b07: 'export', 0x2b06: 'import', 0x2139: 'info', 0x21aa: 'next', 0x2b1b: 'dot', 0x2b1c: 'ring', 0x1f6ab: 'blocked'
};
  /* the same emoji meaning something else in one file (the codemod only) */
  N.glyphByFile = { 'update-card.js': { 0x1f195: 'sparkle' }, 'notify-types.js': { 0x1f195: 'sparkle' } };
})(window.NJQA);
