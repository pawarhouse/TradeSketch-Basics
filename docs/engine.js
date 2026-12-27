// The drawing engine: what a drawing is, how it is painted, resized and erased.
// It knows nothing about the page or the toolbar.
globalThis.DTT_ENGINE = (() => {
  const FONT = '"Segoe UI", system-ui, "Nirmala UI", sans-serif';
  const LINE_HEIGHT = 1.25;

  // Smallest, largest and default size for each tool.
  const SIZES = {
    pencil: [1, 60, 4], highlighter: [6, 120, 22], line: [1, 60, 3], arrow: [1, 60, 4],
    rect: [1, 60, 2], circle: [1, 60, 3], text: [10, 200, 28],
    bull: [30, 600, 110], bear: [30, 600, 110], eraser: [6, 300, 40]
  };

  const measureCtx = new OffscreenCanvas(1, 1).getContext('2d');
  const font = size => `600 ${size}px ${FONT}`;

  function rgba(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
  }

  function box(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) {
      if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function textSize(o) {
    measureCtx.font = font(o.size);
    const lines = o.text.split('\n');
    return { w: Math.max(...lines.map(l => measureCtx.measureText(l).width), 1), h: lines.length * o.size * LINE_HEIGHT };
  }

  // The shape itself, without line thickness.
  function shapeBox(o) {
    if (o.type === 'text') { const s = textSize(o); return { x: o.pts[0].x, y: o.pts[0].y, w: s.w, h: s.h }; }
    return box(o.pts);
  }

  // Everything the drawing can touch on screen.
  function bounds(o) {
    const b = shapeBox(o);
    const pad = o.type === 'text' ? 4 : o.type === 'arrow' ? headLength(o) + o.size : o.size / 2 + 3;
    return { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
  }

  const headLength = o => Math.max(14, o.size * 4);

  function tracePath(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 1) { ctx.lineTo(pts[0].x + 0.01, pts[0].y); return; }
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  // A new candle has two points (its corners) and equal wicks. Once a wick is pulled, points 3 and 4 hold the body's top and bottom.
  function candleParts(o) {
    const b = box(o.pts), bodyTop = o.pts[2] ? o.pts[2].y : b.y + b.h * 0.2, bodyBottom = o.pts[3] ? o.pts[3].y : b.y + b.h * 0.8;
    return { cx: b.x + b.w / 2, top: b.y, bottom: b.y + b.h, x: b.x, w: b.w, bodyTop, bodyBottom, line: o.line || Math.max(1.5, (bodyBottom - bodyTop) * 0.03) };
  }
  // What makes candles look alike: the body's width and the thickness of its lines.
  function candleLook(o) { const c = candleParts(o); return { x: c.x, w: c.w, line: c.line }; }
  const isCandle = o => o.type === 'bull' || o.type === 'bear';
  // The candle with one end of a wick, or one edge of its body, moved to y. The body pushes a wick along when it reaches its end.
  function reshape(o, end, y) {
    const c = candleParts(o), least = 2;
    if (end === 'top') c.top = Math.min(y, c.bodyTop);
    if (end === 'bottom') c.bottom = Math.max(y, c.bodyBottom);
    if (end === 'bodyTop') { c.bodyTop = Math.min(y, c.bodyBottom - least); c.top = Math.min(c.top, c.bodyTop); }
    if (end === 'bodyBottom') { c.bodyBottom = Math.max(y, c.bodyTop + least); c.bottom = Math.max(c.bottom, c.bodyBottom); }
    return { ...o, line: c.line, pts: [{ x: c.x, y: c.top }, { x: c.x + c.w, y: c.bottom }, { x: c.cx, y: c.bodyTop }, { x: c.cx, y: c.bodyBottom }] };
  }
  // The round wick handles keep a little distance from the body, so that a candle without wicks can get one.
  const wickEnds = c => [Math.min(c.top, c.bodyTop - 16), Math.max(c.bottom, c.bodyBottom + 16)];
  // Which handle is under the pointer, if any: the end of a wick, or the top or bottom edge of a body.
  function gripAt(list, p) {
    let best = null;
    for (let i = list.length - 1; i >= 0; i--) if (isCandle(list[i])) {
      const c = candleParts(list[i]), [t, b] = wickEnds(c), inside = Math.min(6, (c.bodyBottom - c.bodyTop) / 4), wide = p.x >= c.x - 3 && p.x <= c.x + c.w + 3;
      const tryIt = (end, d, ok) => { if (ok && (!best || d < best.d)) best = { index: i, end, d }; };
      for (const [end, y] of [['top', t], ['bottom', b]]) { const d = Math.hypot(p.x - c.cx, p.y - y); tryIt(end, d, d <= 11); }
      const a = p.y - c.bodyTop, z = c.bodyBottom - p.y;
      tryIt('bodyTop', Math.abs(a), wide && a >= -6 && a <= inside); tryIt('bodyBottom', Math.abs(z), wide && z >= -6 && z <= inside);
    }
    return best;
  }
  function paintHandles(ctx, o) {
    const c = candleParts(o), w = Math.max(10, Math.min(c.w * 0.7, 26)), [t, b] = wickEnds(c);
    ctx.save(); ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#2f62e6'; ctx.lineWidth = 2; ctx.setLineDash([]);
    for (const [y, end] of [[t, c.top], [b, c.bottom]]) {
      if (y !== end) { ctx.beginPath(); ctx.moveTo(c.cx, y); ctx.lineTo(c.cx, end); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(c.cx, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    for (const y of [c.bodyTop, c.bodyBottom]) { ctx.beginPath(); ctx.roundRect(c.cx - w / 2, y - 3.5, w, 7, 3.5); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }
  // The same candle somewhere else, together with whatever was rubbed out of it.
  function moved(o, dx, dy) {
    const mv = p => ({ x: p.x + dx, y: p.y + dy });
    return { ...o, pts: o.pts.map(mv), erasures: (o.erasures || []).map(e => ({ size: e.size, pts: e.pts.map(mv) })) };
  }
  // Which part of a candle is here: a handle, a wick, or the body, which moves the whole candle.
  function partAt(o, p) { const c = candleParts(o), g = gripAt([o], p); return g ? g.end : p.y < c.bodyTop ? 'top' : p.y > c.bodyBottom ? 'bottom' : 'move'; }
  function paintSelected(ctx, o) {
    const c = candleParts(o);
    ctx.save(); ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = '#2f62e6'; ctx.strokeRect(c.x - 5, c.bodyTop - 5, c.w + 10, c.bodyBottom - c.bodyTop + 10); ctx.restore();
    paintHandles(ctx, o);
  }
  // The empty space between a candle and its nearest neighbour on each side.
  // "same" means it equals the space on the other side of that neighbour.
  function gaps(list, me, skip) {
    const all = list.filter(o => isCandle(o) && o !== skip).map(candleParts), m = candleParts(me), y = Math.round((m.bodyTop + m.bodyBottom) / 2), out = [];
    const near = (c, dir) => {
      let best = null;
      for (const q of all) { if (q === c) continue; const gap = dir < 0 ? c.x - q.x - q.w : q.x - c.x - c.w; if (gap >= 0 && (!best || gap < best.gap)) best = { q, gap }; }
      return best && best.gap <= Math.max(150, c.w * 4) ? best : null;
    };
    for (const dir of [-1, 1]) {
      const n = near(m, dir); if (!n) continue;
      const next = near(n.q, dir), edge = dir < 0 ? n.q.x + n.q.w : n.q.x;
      out.push({ edge, end: dir < 0 ? m.x : m.x + m.w, y, from: y < n.q.bodyTop ? n.q.bodyTop : y > n.q.bodyBottom ? n.q.bodyBottom : y, gap: Math.round(n.gap), same: !!next && Math.abs(next.gap - n.gap) < 0.75 });
    }
    return out;
  }
  function paintGaps(ctx, list) {
    ctx.save(); ctx.lineCap = 'butt'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = font(11);
    for (const g of list) {
      const colour = g.same ? '#16a34a' : '#f59e0b', text = (g.same ? '= ' : '') + g.gap, w = ctx.measureText(text).width + 10, x = (g.edge + g.end) / 2;
      ctx.strokeStyle = colour; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(g.edge, g.y); ctx.lineTo(g.end, g.y); ctx.moveTo(g.edge, g.y - 5); ctx.lineTo(g.edge, g.y + 5); ctx.moveTo(g.end, g.y - 5); ctx.lineTo(g.end, g.y + 5); ctx.stroke();
      if (g.from !== g.y) { ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(g.edge, g.from); ctx.lineTo(g.edge, g.y); ctx.stroke(); ctx.setLineDash([]); }
      ctx.fillStyle = g.same ? '#16a34a' : '#111a30'; ctx.beginPath(); ctx.roundRect(x - w / 2, g.y - 25, w, 16, 5); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillText(text, x, g.y - 16.5);
    }
    ctx.restore();
  }
  // A pale candle: where the next one will be.
  function paintGhost(ctx, o) { ctx.save(); ctx.globalAlpha = 0.4; paintShape(ctx, o); ctx.restore(); }

  // The automatic chart drawings: lines, boxes round patterns, and name tags. k = screen units per picture pixel.
  function paintAuto(ctx, items, k) {
    ctx.save(); ctx.scale(k, k); ctx.lineCap = 'round'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const i of items) {
      ctx.strokeStyle = ctx.fillStyle = i.color; ctx.lineWidth = i.size; ctx.beginPath();
      if (i.kind === 'line') { if (i.dash) ctx.setLineDash([i.dash, i.dash + i.size * 1.5]); ctx.moveTo(i.x1, i.y1); ctx.lineTo(i.x2, i.y2); ctx.stroke(); ctx.setLineDash([]); }
      else if (i.kind === 'zone') {
        ctx.globalAlpha = 0.18; ctx.fillRect(i.x, i.y, i.w, i.h); ctx.globalAlpha = 0.75;
        ctx.moveTo(i.x, i.y); ctx.lineTo(i.x + i.w, i.y); ctx.moveTo(i.x, i.y + i.h); ctx.lineTo(i.x + i.w, i.y + i.h); ctx.stroke(); ctx.globalAlpha = 1;
      }
      else if (i.kind === 'box') { ctx.roundRect(i.x, i.y, i.w, i.h, i.size * 2); ctx.stroke(); }
      else if (i.kind === 'mark') { ctx.fillStyle = '#111a30'; ctx.roundRect(i.x, i.y, i.w, i.h, i.h * 0.3); ctx.fill(); ctx.fillStyle = i.color; ctx.font = font(i.size); ctx.fillText(i.text, i.x + i.w / 2, i.y + i.h * 0.53); }
      else {
        ctx.roundRect(i.x, i.y, i.w, i.h, i.size * 0.375); ctx.fill(); ctx.fillStyle = '#ffffff'; ctx.font = font(i.size);
        ctx.fillText(i.text, i.x + i.w / 2, i.y + i.h * (i.sub ? 0.31 : 0.53), i.w - 4);
        if (i.sub) { ctx.font = font(i.size * 0.82); ctx.fillText(i.sub, i.x + i.w / 2, i.y + i.h * 0.74, i.w - 4); }
      }    }
    ctx.restore();
  }

  function paintShape(ctx, o) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = o.size; ctx.strokeStyle = o.color; ctx.fillStyle = o.color;
    const [a, z] = o.pts;
    switch (o.type) {
      case 'pencil': tracePath(ctx, o.pts); ctx.stroke(); break;
      case 'highlighter': ctx.strokeStyle = rgba(o.color, 0.4); tracePath(ctx, o.pts); ctx.stroke(); break;
      case 'line': ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(z.x, z.y); ctx.stroke(); break;
      case 'arrow': {
        const ang = Math.atan2(z.y - a.y, z.x - a.x), len = Math.hypot(z.x - a.x, z.y - a.y);
        const h = Math.min(headLength(o), Math.max(len, 4)), half = h * 0.5;
        const bx = z.x - Math.cos(ang) * h, by = z.y - Math.sin(ang) * h;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(bx + Math.cos(ang) * h * 0.3, by + Math.sin(ang) * h * 0.3); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(z.x, z.y);
        ctx.lineTo(bx - Math.sin(ang) * half, by + Math.cos(ang) * half);
        ctx.lineTo(bx + Math.sin(ang) * half, by - Math.cos(ang) * half);
        ctx.closePath(); ctx.fill(); break;
      }
      case 'rect': {
        const b = box(o.pts);
        if (o.fill) { ctx.fillStyle = rgba(o.fillColor, o.fillAlpha); ctx.fillRect(b.x, b.y, b.w, b.h); }
        ctx.lineJoin = 'miter'; ctx.strokeRect(b.x, b.y, b.w, b.h); break;
      }
      case 'circle': {
        const b = box(o.pts);
        ctx.beginPath(); ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
        if (o.fill) { ctx.fillStyle = rgba(o.fillColor, o.fillAlpha); ctx.fill(); }
        ctx.stroke(); break;
      }
      case 'text': {
        // Same baseline a text box uses, so the words do not jump when typing ends.
        ctx.font = font(o.size); ctx.textBaseline = 'alphabetic';
        const m = ctx.measureText('x'), lh = o.size * LINE_HEIGHT;
        const base = (lh - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
        o.text.split('\n').forEach((l, i) => ctx.fillText(l, a.x, a.y + i * lh + base));
        break;
      }
      case 'bull': case 'bear': {
        // Everything sits on whole pixels, with the wick exactly in the middle, so candles look sharp and alike.
        const c = candleParts(o), q = ctx.getTransform().a, on = v => Math.round(v * q) / q;
        const x = on(c.x), w = Math.max(3 / q, on(c.x + c.w) - x), y0 = on(c.bodyTop), h = Math.max(1 / q, on(c.bodyBottom) - y0);
        let t = Math.max(1, Math.round(c.line * q));
        if ((Math.round(w * q) - t) % 2) t += c.line * q >= t || t <= 2 ? 1 : -1;
        t /= q;
        const wx = x + (w - t) / 2, up = on(c.top), low = on(c.bottom);
        ctx.fillRect(wx, up, t, y0 - up); ctx.fillRect(wx, y0 + h, t, low - y0 - h);
        if (o.fill || h <= 2 * t) ctx.fillRect(x, y0, w, h);
        else { ctx.lineWidth = t; ctx.lineJoin = 'miter'; ctx.strokeRect(x + t / 2, y0 + t / 2, w - t, h - t); }
        break;
      }
    }
  }

  // Paint one drawing. If parts were rubbed out, paint it on a spare sheet first,
  // cut the erased parts out there, then copy the result over.
  function paint(ctx, o, dpr) {
    if (!o.erasures || !o.erasures.length) { paintShape(ctx, o); return; }
    const b = bounds(o), vw = ctx.canvas.width / dpr, vh = ctx.canvas.height / dpr;
    const x0 = Math.max(0, Math.floor(b.x)), y0 = Math.max(0, Math.floor(b.y));
    const x1 = Math.min(vw, Math.ceil(b.x + b.w)), y1 = Math.min(vh, Math.ceil(b.y + b.h));
    if (x1 <= x0 || y1 <= y0) return;
    const sheet = new OffscreenCanvas(Math.ceil((x1 - x0) * dpr), Math.ceil((y1 - y0) * dpr));
    const s = sheet.getContext('2d');
    s.scale(dpr, dpr); s.translate(-x0, -y0);
    paintShape(s, o);
    s.globalCompositeOperation = 'destination-out'; s.strokeStyle = '#000'; s.lineCap = 'round'; s.lineJoin = 'round';
    for (const e of o.erasures) { s.lineWidth = e.size; tracePath(s, e.pts); s.stroke(); }
    ctx.drawImage(sheet, x0, y0, sheet.width / dpr, sheet.height / dpr);
  }

  function segDist(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }
  function pathDist(p, pts) {
    if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y);
    let d = Infinity;
    for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(p, pts[i - 1], pts[i]));
    return d;
  }

  // Is the point on this drawing? Closed shapes count inside as well as on the edge.
  function hit(o, p) {
    if (o.erasures && o.erasures.some(e => pathDist(p, e.pts) < e.size / 2)) return false;
    const reach = Math.max(10, o.size / 2 + 6);
    if (o.type === 'pencil' || o.type === 'highlighter' || o.type === 'line' || o.type === 'arrow') return pathDist(p, o.pts) <= reach;
    const b = shapeBox(o), t = 8;
    if (o.type === 'circle') {
      const rx = b.w / 2 + t, ry = b.h / 2 + t;
      return ((p.x - b.x - b.w / 2) / rx) ** 2 + ((p.y - b.y - b.h / 2) / ry) ** 2 <= 1;
    }
    return p.x >= b.x - t && p.x <= b.x + b.w + t && p.y >= b.y - t && p.y <= b.y + b.h + t;
  }

  function topHit(list, p) {
    for (let i = list.length - 1; i >= 0; i--) if (hit(list[i], p)) return i;
    return -1;
  }

  // A resized copy, growing or shrinking around its own centre. A candle with a locked look only changes its height.
  function resized(o, f, keepLook) {
    const b = shapeBox(o), big = Math.max(b.w, b.h, o.size);
    if ((f < 1 && big * f < 8) || (f > 1 && big * f > 8000)) return o;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const same = keepLook && isCandle(o), mv = p => ({ x: same ? p.x : cx + (p.x - cx) * f, y: cy + (p.y - cy) * f });
    return {
      ...o, size: Math.max(o.type === 'text' ? 6 : 0.75, o.size * f), pts: o.pts.map(mv), ...(same ? { line: candleLook(o).line } : o.line ? { line: o.line * f } : {}),
      erasures: (o.erasures || []).map(e => ({ size: same ? e.size : e.size * f, pts: e.pts.map(mv) }))
    };
  }

  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  return { SIZES, LINE_HEIGHT, font, box, bounds, shapeBox, paint, hit, topHit, resized, overlaps, isCandle, candleLook, reshape, gripAt, partAt, moved, gaps, paintGaps, paintGhost, paintSelected, candleParts, paintHandles, paintAuto };
})();
