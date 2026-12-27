// Fills the guide from the shared tool list. The pictures are real drawings, made by the drawing engine.
(() => {
  const D = globalThis.DTT_FEATURES, E = globalThis.DTT_ENGINE, root = document.documentElement, $ = id => document.getElementById(id);
  const app = root.dataset.app, isPro = !!D.testPro || root.dataset.pro === 'yes';
  const list = D.features.filter(f => f.kind !== 'hidden' && (!f.only || f.only === app));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

  function icon(parts) {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    for (const part of parts) {
      const [, kind, colour, thick, data] = /^([sfaoc])(#[0-9a-f]+)?(?:@([\d.]+))?:(.*)$/i.exec(part), col = colour || 'currentColor', round = kind === 'o' || kind === 'c', n = document.createElementNS(NS, round ? 'circle' : 'path');
      if (round) data.split(' ').forEach((v, i) => n.setAttribute(['cx', 'cy', 'r'][i], v)); else n.setAttribute('d', data);
      const line = kind === 's' || kind === 'o'; n.setAttribute('fill', line ? 'none' : col); if (kind === 'a') n.setAttribute('fill-opacity', '.35');
      if (line) for (const [k, v] of [['stroke', col], ['stroke-width', thick || '1.8'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']]) n.setAttribute(k, v);
      svg.append(n);
    }
    return svg;
  }

  // ---------- the example drawings, on a small chart of 280 x 118 ----------
  const P = (...a) => a.reduce((o, v, i) => i % 2 ? (o[o.length - 1].y = v, o) : (o.push({ x: v }), o), []);
  const draw = (type, size, color, pts, more) => ({ type, size, color, pts, erasures: [], ...more });
  const wave = (x0, x1, y, h) => Array.from({ length: 40 }, (_, i) => ({ x: x0 + (x1 - x0) * i / 39, y: y - i * 0.7 + Math.sin(i / 4.2) * h }));
  const bars = [[70, 88, 60, 95], [58, 74, 50, 80], [62, 78, 55, 86], [44, 66, 36, 72], [50, 60, 42, 70], [30, 54, 22, 60], [36, 48, 28, 56], [40, 58, 34, 66], [46, 62, 40, 70], [34, 50, 26, 58], [24, 40, 16, 46], [28, 38, 20, 44]];
  const chart = () => bars.map(([a, b, t, l], i) => draw([1, 2, 6, 7, 8].includes(i) ? 'bear' : 'bull', 2, [1, 2, 6, 7, 8].includes(i) ? '#7f3b45' : '#22685f', P(17 + i * 22, t, 27 + i * 22, l, 22 + i * 22, a, 22 + i * 22, b), { fill: true, line: 1.5 }));
  const candle = (type, x, t, a, b, l, w = 26) => draw(type, 2, type === 'bull' ? '#22c55e' : '#ef4444', P(x, t, x + w, l, x + w / 2, a, x + w / 2, b), { fill: true, line: 2.5 });
  const EXAMPLES = {
    pencil: [draw('pencil', 4, '#facc15', wave(30, 250, 72, 16))],
    highlighter: [draw('highlighter', 24, '#facc15', P(26, 78, 120, 60, 256, 34))],
    line: [draw('line', 3, '#38bdf8', P(18, 98, 262, 26))],
    arrow: [draw('arrow', 4, '#ef4444', P(60, 22, 140, 26)), draw('arrow', 4, '#22c55e', P(160, 104, 236, 52))],
    rect: [draw('rect', 2, '#60a5fa', P(120, 14, 216, 74), { fill: true, fillColor: '#3b82f6', fillAlpha: 0.35 })],
    circle: [draw('circle', 3, '#f97316', P(100, 8, 186, 82), { fill: false })],
    text: [draw('text', 24, '#ffffff', P(66, 62), { text: 'Breakout here' }), draw('arrow', 3, '#ffffff', P(204, 64, 232, 42))],
    bull: [candle('bull', 90, 20, 38, 84, 100), candle('bull', 142, 12, 24, 62, 78)],
    bear: [candle('bear', 90, 14, 28, 70, 86), candle('bear', 142, 30, 52, 92, 106)],
    eraser: [draw('pencil', 7, '#facc15', wave(30, 250, 74, 14), { erasures: [{ size: 30, pts: P(140, 20, 146, 110) }] })],
    auto: 'auto', whiteboard: 'white', blackboard: 'black'
  };
  function picture(id) {
    const what = EXAMPLES[id]; if (!what) return null;
    const c = el('canvas'), k = 2; c.width = 280 * k; c.height = 118 * k; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Example'); const x = c.getContext('2d'); x.scale(k, k);
    if (what === 'white' || what === 'black') {
      x.fillStyle = what === 'white' ? '#f6f7f9' : '#101113'; x.fillRect(0, 0, 280, 118); const ink = what === 'white' ? '#111827' : '#ffffff';
      for (const o of [draw('text', 20, ink, P(20, 12), { text: 'Plan for today' }), draw('line', 3, ink, P(22, 46, 156, 46)), draw('pencil', 3, ink, wave(150, 262, 96, 9)), draw('arrow', 3, ink, P(30, 92, 110, 66))]) E.paint(x, o, k);
      return c;
    }
    x.fillStyle = '#131722'; x.fillRect(0, 0, 280, 118); for (const o of chart()) E.paint(x, o, k);
    if (what === 'auto') E.paintAuto(x, [{ kind: 'zone', color: '#22c55e', size: 1.2, x: 14, y: 76, w: 252, h: 14 }, { kind: 'tag', color: '#15803d', size: 9, x: 208, y: 94, w: 58, h: 15, text: 'Support' }, { kind: 'line', color: '#3b82f6', size: 2, x1: 20, y1: 98, x2: 262, y2: 40 }, { kind: 'tag', color: '#2563eb', size: 9, x: 20, y: 6, w: 66, h: 15, text: 'Uptrend line' }], 1);
    else for (const o of what) E.paint(x, o, k);
    if (id === 'bull') E.paintHandles(x, what[1]); if (id === 'bear') E.paintHandles(x, what[1]);
    return c;
  }

  // ---------- filling the page ----------
  $('logo').append(icon(isPro ? D.logoPro : D.logo)); $('edition').textContent = isPro ? 'PRO' : 'Basics'; $('edition').classList.toggle('gold', isPro); document.title = (isPro ? 'TradeSketch Pro' : 'TradeSketch Basics') + ' guide';
  for (const f of list) {
    const card = el('div', 'card'), t = el('div', 't'), h = el('h3'), pic = picture(f.id); card.id = f.id === 'toolbar' ? '' : f.id;
    if (pic) card.append(pic); else { const p = el('div', 'pic'); p.append(icon(f.icon)); card.append(p); }
    h.append(icon(f.icon), el('span', '', f.short || f.name)); if (f.plan === 'pro') h.append(el('span', 'pro', 'PRO')); if (f.key) h.append(el('kbd', '', f.key));
    t.append(h, el('p', '', f.help)); card.append(t); $('cards').append(card);
    if (f.key) { const row = el('div'); row.append(el('span', '', f.name), el('kbd', '', f.key)); $('keyList').append(row); }
  }
  const more = app === 'windows' ? ['Switch between drawing and mouse, from any program', 'Ctrl+Alt+D'] : ['Open the tools, or switch between drawing and mouse', 'Alt+Shift+D'], row = el('div'); row.append(el('span', '', more[0]), el('kbd', '', more[1])); $('keyList').prepend(row);
  for (const t of ['Pencil, highlighter, lines, arrows, shapes and text', 'Eraser, undo and redo', 'Whiteboard', 'Screenshots', 'Video in 480p and 720p, with your voice and the PC sound', 'Help, and your own shortcut keys']) $('free').append(el('li', '', t));

  const rupees = n => '\u20b9' + n.toLocaleString('en-IN'), table = $('prices'), head = el('tr'), pc = n => n + (n > 1 ? ' PCs' : ' PC');
  for (const [a, b, best] of [['Licences', ''], ['Monthly', 'every month'], ['Quarterly', 'every 3 months'], ['Yearly', 'best value', 1], ['One-time', 'pay once']]) { const th = el('th', best ? 'best' : '', a); if (b) th.append(el('small', '', b)); head.append(th); }
  table.append(head); for (const r of D.pro.inr) { const tr = el('tr'); r.forEach((v, i) => tr.append(el('td', i === 3 ? 'best' : '', i ? rupees(v) : pc(v)))); table.append(tr); }
  const u = D.pro.usd; $('usd').textContent = `Other countries, 1 PC: $${u[0]} a month, $${u[1]} every 3 months, $${u[2]} a year, or $${u[3]} once. The same discounts apply for more PCs.`;
  if (isPro) { $('have').hidden = false; $('buy').hidden = true; }
  else if (D.pro.buyUrl) { const a = el('a', 'buy', 'Buy TradeSketch Pro'); a.href = D.pro.buyUrl; $('buy').append(a); } else $('buy').append(el('b', '', 'Sales open soon.'), ' Until then, please enjoy TradeSketch Basics.');
  document.querySelectorAll('.mail').forEach(a => { a.textContent = D.pro.email; a.href = 'mailto:' + D.pro.email + '?subject=' + encodeURIComponent(a.classList.contains('team') ? 'TradeSketch Pro licences for my team' : 'Question about TradeSketch') + (a.classList.contains('team') ? '&body=' + encodeURIComponent('Hello,\n\nTotal number of licences we need: \nMonthly, quarterly, yearly or one-time: \nCompany or team name: \nCountry: \n') : ''); });
  $('autoPic').src = globalThis.GUIDE_PICTURE || 'guide-auto.png';

  // The Windows program cannot open a page at a certain place, so it writes the place into the page.
  const go = () => { const id = location.hash.slice(1) || root.dataset.start, n = id && $(id); document.querySelectorAll('.here').forEach(q => q.classList.remove('here')); if (n) { n.scrollIntoView(); if (n.classList.contains('card')) n.classList.add('here'); } };
  addEventListener('hashchange', go); go(); $('autoPic').addEventListener('load', go, { once: true });
})();
