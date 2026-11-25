/* Lite3D: globo 3D e barras 3D desenhados em canvas 2D, sem WebGL nem bibliotecas externas. */
(function () {
  const D = Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  /* decodifica o mapa-múndi no formato compactado do ECharts (ou aceita GeoJSON comum) */
  function decodeWorld(g) {
    if (!g || !g.features) return [];
    const sc = g.UTF8Scale || 1024;
    const dec = (s, off) => { const r = []; let px = off[0], py = off[1];
      for (let i = 0; i < s.length; i += 2) { let x = s.charCodeAt(i) - 64, y = s.charCodeAt(i + 1) - 64;
        x = (x >> 1) ^ (-(x & 1)); y = (y >> 1) ^ (-(y & 1)); x += px; y += py; px = x; py = y; r.push([x / sc, y / sc]); } return r; };
    const out = [];
    g.features.forEach(f => { const gm = f.geometry; if (!gm) return; const name = (f.properties && f.properties.name) || '';
      const polys = gm.type === 'Polygon' ? [gm.coordinates] : gm.type === 'MultiPolygon' ? gm.coordinates : [];
      polys.forEach((poly, pi) => { const rings = poly.map((ring, ri) => {
        if (typeof ring === 'string') { const off = gm.type === 'Polygon' ? gm.encodeOffsets[ri] : gm.encodeOffsets[pi][ri]; return dec(ring, off); }
        return ring; }); out.push({name, rings}); }); });
    return out;
  }

  function makeCanvas(host) {
    const cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;display:block';
    host.appendChild(cv);
    const tip = document.createElement('div');
    tip.style.cssText = 'position:absolute;pointer-events:none;background:rgba(11,13,42,.94);border:1px solid #8B5CF6;border-radius:10px;padding:7px 10px;font:13px/1.4 Inter,system-ui,sans-serif;color:#F5F7FB;opacity:0;transition:opacity .12s;z-index:3;white-space:nowrap';
    host.appendChild(tip);
    return {cv, ctx: cv.getContext('2d'), tip};
  }
  function showTip(tip, host, x, y, html) {
    if (!html) { tip.style.opacity = 0; return; }
    tip.innerHTML = html; tip.style.opacity = 1;
    const w = tip.offsetWidth, h = tip.offsetHeight, W = host.clientWidth;
    tip.style.left = (x + 14 + w > W ? x - w - 14 : x + 14) + 'px'; tip.style.top = Math.max(4, y - h - 8) + 'px';
  }
  function loop(host, frame) {
    let vis = true, raf = 0;
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(e => { vis = e[0].isIntersecting; if (vis) go(); }) : null;
    if (io) io.observe(host);
    const tick = t => { raf = 0; if (!vis || document.hidden) return; if (frame(t)) go(); };
    const go = () => { if (!raf) raf = requestAnimationFrame(tick); };
    document.addEventListener('visibilitychange', go);
    return go;
  }

  /* ================= GLOBO ================= */
  window.Globe3D = function (host, opt) {
    opt = opt || {};
    const {cv, ctx, tip} = makeCanvas(host);
    const st = {lon: opt.center ? opt.center[0] : 0, lat: opt.center ? opt.center[1] : 10, zoom: 1, spin: !reduce(), still: 0, routes: [], bars: [], origin: null};
    const home = opt.center ? opt.center.slice() : [0, 10];
    let W = 0, H = 0, R = 0, cx = 0, cy = 0, dpr = 1, last = 0, anim = null, drag = null, hover = null, dirty = true;

    /* textura equiretangular */
    const TW = 1024, TH = 512, tex = document.createElement('canvas'); tex.width = TW; tex.height = TH;
    const tc = tex.getContext('2d');
    const paint = world => {
      const og = tc.createLinearGradient(0, 0, 0, TH); og.addColorStop(0, '#0B1650'); og.addColorStop(0.5, '#0A1240'); og.addColorStop(1, '#0B1650');
      tc.fillStyle = og; tc.fillRect(0, 0, TW, TH);
      tc.strokeStyle = 'rgba(120,140,255,0.16)'; tc.lineWidth = 1;
      for (let l = -180; l <= 180; l += 30) { const x = (l + 180) / 360 * TW; tc.beginPath(); tc.moveTo(x, 0); tc.lineTo(x, TH); tc.stroke(); }
      for (let p = -60; p <= 60; p += 30) { const y = (90 - p) / 180 * TH; tc.beginPath(); tc.moveTo(0, y); tc.lineTo(TW, y); tc.stroke(); }
      const hl = opt.highlight || '';
      world.forEach(f => {
        tc.beginPath();
        f.rings.forEach(r => { let prev = null; r.forEach((p, i) => { const x = (p[0] + 180) / 360 * TW, y = (90 - p[1]) / 180 * TH;
          if (i === 0 || (prev && Math.abs(x - prev) > TW / 2)) tc.moveTo(x, y); else tc.lineTo(x, y); prev = x; }); tc.closePath(); });
        const me = f.name === hl;
        tc.fillStyle = me ? '#1E5F86' : '#1C2468'; tc.fill('evenodd');
        tc.strokeStyle = me ? '#22D3EE' : 'rgba(96,130,255,0.75)'; tc.lineWidth = me ? 2 : 0.8; tc.stroke();
      });
      texData = tc.getImageData(0, 0, TW, TH).data; dirty = true;
    };
    let texData = null;
    const safeWorld = w => { try { return decodeWorld(w); } catch (e) { return []; } };
    paint(safeWorld(opt.world));

    /* raster do globo em resolução interna fixa */
    const G = 400, buf = document.createElement('canvas'); buf.width = buf.height = G;
    const bc = buf.getContext('2d'), img = bc.createImageData(G, G), px = img.data;
    const L = [-0.45, 0.55, 0.7], ln = Math.hypot(...L); L[0] /= ln; L[1] /= ln; L[2] /= ln;
    const pix = [];
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const x = (i + 0.5 - G / 2) / (G / 2), y = -(j + 0.5 - G / 2) / (G / 2), r2 = x * x + y * y;
      if (r2 > 1) continue;
      const z = Math.sqrt(1 - r2), dif = Math.max(0, x * L[0] + y * L[1] + z * L[2]);
      const spec = Math.pow(Math.max(0, z * 0.2 + dif * 0.8), 24) * 0.35;
      pix.push((j * G + i) * 4, x, y, z, 0.32 + 0.9 * dif, spec, Math.pow(1 - z, 2.2));
    }
    const raster = () => {
      const c = Math.cos(st.lat * D), s = Math.sin(st.lat * D), l0 = st.lon * D;
      for (let k = 0; k < pix.length; k += 7) {
        const o = pix[k], x = pix[k + 1], y = pix[k + 2], z = pix[k + 3], sh = pix[k + 4], sp = pix[k + 5], rim = pix[k + 6];
        const y1 = y * c + z * s, z1 = -y * s + z * c;
        const lat = Math.asin(y1), lon = l0 + Math.atan2(x, z1);
        let tx = ((lon / (2 * Math.PI) + 0.5) % 1 + 1) % 1 * TW | 0, ty = (0.5 - lat / Math.PI) * TH | 0;
        if (ty >= TH) ty = TH - 1;
        const t = (ty * TW + tx) * 4;
        px[o] = Math.min(255, texData[t] * sh + 255 * sp + 60 * rim);
        px[o + 1] = Math.min(255, texData[t + 1] * sh + 255 * sp + 110 * rim);
        px[o + 2] = Math.min(255, texData[t + 2] * sh + 255 * sp + 255 * rim);
        px[o + 3] = 255;
      }
      bc.putImageData(img, 0, 0);
    };

    const proj = (lon, lat, h) => {
      const l = (lon - st.lon) * D, p = lat * D, cp = Math.cos(p);
      const x1 = cp * Math.sin(l), y1 = Math.sin(p), z1 = cp * Math.cos(l);
      const c = Math.cos(st.lat * D), s = Math.sin(st.lat * D);
      const y = y1 * c - z1 * s, z = y1 * s + z1 * c, k = 1 + (h || 0);
      return {x: cx + R * k * x1, y: cy - R * k * y, z, vis: z > 0 || (x1 * x1 + y * y) * k * k > 1.0005};
    };
    /* interpola pelo grande círculo entre pontos de passagem */
    const densify = path => {
      const v = ([lo, la]) => [Math.cos(la * D) * Math.sin(lo * D), Math.sin(la * D), Math.cos(la * D) * Math.cos(lo * D)];
      const out = [];
      for (let i = 0; i < path.length - 1; i++) {
        const a = v(path[i]), b = v(path[i + 1]), ang = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1));
        const n = Math.max(2, Math.ceil(ang / D / 1.5));
        for (let k = 0; k < n; k++) { const t = k / n;
          const sa = ang < 1e-6 ? 1 - t : Math.sin((1 - t) * ang) / Math.sin(ang), sb = ang < 1e-6 ? t : Math.sin(t * ang) / Math.sin(ang);
          const p = [a[0] * sa + b[0] * sb, a[1] * sa + b[1] * sb, a[2] * sa + b[2] * sb];
          out.push([Math.atan2(p[0], p[2]) / D, Math.asin(clamp(p[1], -1, 1)) / D]); }
      }
      out.push(path[path.length - 1]);
      return out;
    };

    const size = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1); W = host.clientWidth; H = host.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      R = Math.min(W * 0.46, H * 0.44) * (opt.scale || 1) * st.zoom; cx = W / 2; cy = H / 2; dirty = true; go();
    };

    const draw = t => {
      ctx.clearRect(0, 0, W, H);
      /* atmosfera */
      const ag = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.22);
      ag.addColorStop(0, 'rgba(91,140,255,0.55)'); ag.addColorStop(0.35, 'rgba(91,140,255,0.18)'); ag.addColorStop(1, 'rgba(91,140,255,0)');
      ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(cx, cy, R * 1.22, 0, 7); ctx.fill();
      if (dirty) { raster(); dirty = false; }
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip(); ctx.drawImage(buf, cx - R, cy - R, 2 * R, 2 * R); ctx.restore();
      ctx.strokeStyle = 'rgba(140,190,255,0.55)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();

      /* rotas */
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      st.routes.forEach(r => {
        const P = r.pts.map((p, i) => proj(p[0], p[1], r.h * Math.sin(Math.PI * i / (r.pts.length - 1))));
        const col = hexRgb(r.color);
        ctx.strokeStyle = rgba(col, 0.32); ctx.lineWidth = r.width;
        ctx.beginPath(); let on = false;
        P.forEach(p => { if (p.vis) { on ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); on = true; } else on = false; });
        ctx.stroke();
        if (!st.spin && reduce()) return;
        const n = P.length, trail = Math.max(6, n * 0.14 | 0);
        for (let q = 0; q < 2; q++) {
          const head = ((t / 1000 / r.period + q / 2 + r.phase) % 1) * (n + trail) | 0;
          for (let k = Math.max(1, head - trail); k < Math.min(n, head); k++) {
            const a = P[k - 1], b = P[k]; if (!a.vis || !b.vis) continue;
            const f = 1 - (head - k) / trail;
            ctx.strokeStyle = rgba(col, 0.15 + 0.85 * f); ctx.lineWidth = r.width + 2.5 * f;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
      });
      ctx.restore();

      /* colunas 3D */
      const tops = [], placed = [];
      const free = (x, y, w, h) => { if (placed.some(q => x < q.x + q.w && x + w > q.x && y < q.y + q.h && y + h > q.y)) return false; placed.push({x, y, w, h}); return true; };
      st.bars.map(b => ({b, base: proj(b.c[0], b.c[1], 0), top: proj(b.c[0], b.c[1], b.h)})).sort((a, b) => a.base.z - b.base.z).forEach(({b, base, top}) => {
        if (base.z < 0.02) return;
        const col = hexRgb(b.color), w = 7 + 4 * base.z;
        const g = ctx.createLinearGradient(base.x, base.y, top.x, top.y); g.addColorStop(0, rgba(col, 0.35)); g.addColorStop(1, rgba(col, 1));
        ctx.save(); ctx.lineCap = 'butt'; ctx.strokeStyle = g; ctx.lineWidth = w; ctx.shadowColor = rgba(col, 0.8); ctx.shadowBlur = 14;
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke(); ctx.restore();
        ctx.fillStyle = rgba(mix(col, [255, 255, 255], 0.45), 1);
        ctx.beginPath(); ctx.ellipse(top.x, top.y, w / 2, w / 4 + 0.5, Math.atan2(top.y - base.y, top.x - base.x) + Math.PI / 2, 0, 7); ctx.fill();
        ctx.font = '600 12px Inter, system-ui, sans-serif'; const tw = b.label ? ctx.measureText(b.label).width : 0;
        const lx = clamp(top.x, tw / 2 + 9, W - tw / 2 - 9), ly = Math.max(28, top.y);
        if (b.label && base.z > 0.25 && free(lx - tw / 2 - 7, ly - 26, tw + 14, 19)) {
          ctx.fillStyle = 'rgba(4,5,26,0.78)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(lx - tw / 2 - 7, ly - 26, tw + 14, 19, 6) : ctx.rect(lx - tw / 2 - 7, ly - 26, tw + 14, 19); ctx.fill();
          ctx.fillStyle = '#F5F7FB'; ctx.textAlign = 'center'; ctx.fillText(b.label, lx, ly - 12.5);
        }
        tops.push({x: top.x, y: top.y, tip: b.tip});
      });

      /* origem */
      if (st.origin) {
        const o = proj(st.origin.c[0], st.origin.c[1], 0);
        if (o.z > 0) {
          const ph = reduce() ? 0.5 : (t / 1400) % 1;
          ctx.strokeStyle = `rgba(34,211,238,${0.9 * (1 - ph)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(o.x, o.y, 6 + 18 * ph, 0, 7); ctx.stroke();
          ctx.fillStyle = '#22D3EE'; ctx.shadowColor = '#22D3EE'; ctx.shadowBlur = 16; ctx.beginPath(); ctx.arc(o.x, o.y, 6, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
          ctx.font = '800 14px Inter, system-ui, sans-serif'; ctx.textAlign = 'left'; const tw = ctx.measureText(st.origin.label).width;
          ctx.fillStyle = 'rgba(34,211,238,0.28)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(o.x + 10, o.y - 11, tw + 14, 22, 6) : ctx.rect(o.x + 10, o.y - 11, tw + 14, 22); ctx.fill();
          ctx.fillStyle = '#F5F7FB'; ctx.fillText(st.origin.label, o.x + 17, o.y + 5);
          tops.push({x: o.x, y: o.y, tip: st.origin.tip});
        }
      }
      st.tops = tops;
    };

    const frame = t => {
      const dt = last ? Math.min(64, t - last) : 16; last = t;
      if (anim) { const k = Math.min(1, (t - anim.t0) / 900), e = 1 - Math.pow(1 - k, 3);
        st.lon = anim.a[0] + (anim.b[0] - anim.a[0]) * e; st.lat = anim.a[1] + (anim.b[1] - anim.a[1]) * e; dirty = true; if (k >= 1) anim = null; }
      else if (st.spin && !drag && t - st.still > 4000) { st.lon -= dt * 0.006; dirty = true; }
      draw(t);
      return true;
    };
    const go = loop(host, frame);

    cv.addEventListener('pointerdown', e => { drag = {x: e.clientX, y: e.clientY, lon: st.lon, lat: st.lat}; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; anim = null; });
    cv.addEventListener('pointermove', e => {
      const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      if (drag) { st.lon = drag.lon - (e.clientX - drag.x) * 0.35 / st.zoom; st.lat = clamp(drag.lat + (e.clientY - drag.y) * 0.35 / st.zoom, -75, 75); st.still = performance.now(); dirty = true; showTip(tip, host, 0, 0, ''); return; }
      const hit = (st.tops || []).filter(p => Math.hypot(p.x - mx, p.y - my) < 16).sort((a, b) => Math.hypot(a.x - mx, a.y - my) - Math.hypot(b.x - mx, b.y - my))[0];
      showTip(tip, host, mx, my, hit && hit.tip);
    });
    const end = () => { if (drag) { drag = null; cv.style.cursor = 'grab'; st.still = performance.now(); } };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', () => showTip(tip, host, 0, 0, ''));
    new ResizeObserver(size).observe(host); size();

    return {
      setData(d) {
        st.routes = (d.routes || []).map((r, i) => ({pts: densify(r.path), color: r.color, width: r.width || 1.5, h: r.h == null ? 0.05 : r.h, period: r.period || 4, phase: (i * 0.37) % 1}));
        st.bars = d.bars || []; st.origin = d.origin || null; go();
      },
      setSpin(v) { st.spin = v; st.still = 0; go(); },
      zoom(f) { st.zoom = clamp(st.zoom * f, 0.7, 2); size(); },
      home() { anim = {t0: performance.now(), a: [st.lon, st.lat], b: [st.lon - ((((st.lon - home[0]) % 360) + 540) % 360 - 180), home[1]]}; st.zoom = 1; size(); },
      setWorld(w) { paint(safeWorld(w)); go(); }
    };
  };

  /* ================= BARRAS 3D ================= */
  window.Bars3D = function (host, opt) {
    const {cv, ctx, tip} = makeCanvas(host);
    const st = {yaw: -0.65, pitch: 0.5, spin: !reduce(), still: 0, data: [], max: 1};
    const stops = (opt.colors || ['#22D3EE', '#8B5CF6', '#EC4899']).map(hexRgb);
    const colAt = t => { t = clamp(t, 0, 1) * (stops.length - 1); const i = Math.min(stops.length - 2, t | 0); return mix(stops[i], stops[i + 1], t - i); };
    let W = 0, H = 0, dpr = 1, S = 1, CY = 0, last = 0, drag = null, polys = [];
    const nx = opt.x.length, ny = opt.y.length, HMAX = 3.4, DIST = 14;
    const P = (X, Y, Z) => {
      const c = Math.cos(st.yaw), s = Math.sin(st.yaw), x1 = X * c - Z * s, z1 = X * s + Z * c;
      const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch), y2 = Y * cp + z1 * sp, z2 = -Y * sp + z1 * cp;
      const k = S * DIST / (DIST + z2);
      return {x: W / 2 + x1 * k, y: CY - y2 * k, z: z2};
    };
    const N = (X, Y, Z) => { const c = Math.cos(st.yaw), s = Math.sin(st.yaw), x1 = X * c - Z * s, z1 = X * s + Z * c;
      const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch); return [x1, Y * cp + z1 * sp, -Y * sp + z1 * cp]; };
    const size = () => { dpr = Math.min(2, window.devicePixelRatio || 1); W = host.clientWidth; H = host.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fit(); go(); };
    const fit = () => { const r = Math.hypot(nx / 2 + 0.9, ny / 2 + 0.9), cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
      S = Math.min((W - 16) / (2 * r * 1.04), (H - 20) / ((HMAX * cp + 2 * r * sp) * 1.06));
      CY = H / 2 + (HMAX * cp / 2) * S; };
    const LIGHT = [-0.4, 0.8, -0.45];
    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      const hx = nx / 2, hz = ny / 2;
      /* piso */
      ctx.strokeStyle = 'rgba(140,150,255,0.22)'; ctx.lineWidth = 1;
      for (let i = 0; i <= nx; i++) { const a = P(i - hx, 0, -hz), b = P(i - hx, 0, hz); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      for (let j = 0; j <= ny; j++) { const a = P(-hx, 0, j - hz), b = P(hx, 0, j - hz); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      const fl = [P(-hx, 0, -hz), P(hx, 0, -hz), P(hx, 0, hz), P(-hx, 0, hz)];
      ctx.fillStyle = 'rgba(34,40,110,0.25)'; ctx.beginPath(); fl.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.fill();
      /* barras */
      const eye = [0, 0, -DIST];
      const items = st.data.map(([i, j, v]) => { const X = i - hx + 0.5, Z = j - hz + 0.5; return {i, j, v, X, Z, d: P(X, 0, Z).z}; }).sort((a, b) => b.d - a.d);
      polys = [];
      items.forEach(b => {
        const h = Math.max(0.02, b.v / st.max * HMAX), w = 0.3, col = colAt(b.v / st.max);
        const faces = [
          {n: [0, 1, 0], p: [[-w, h, -w], [w, h, -w], [w, h, w], [-w, h, w]]},
          {n: [0, 0, -1], p: [[-w, 0, -w], [w, 0, -w], [w, h, -w], [-w, h, -w]]},
          {n: [0, 0, 1], p: [[-w, 0, w], [w, 0, w], [w, h, w], [-w, h, w]]},
          {n: [-1, 0, 0], p: [[-w, 0, -w], [-w, 0, w], [-w, h, w], [-w, h, -w]]},
          {n: [1, 0, 0], p: [[w, 0, -w], [w, 0, w], [w, h, w], [w, h, -w]]}
        ];
        faces.forEach(f => {
          const nc = N(...f.n);
          const cm = N(b.X + f.n[0] * w, f.n[1] ? h : h / 2, b.Z + f.n[2] * w);
          const vis = nc[0] * (cm[0] - eye[0]) + nc[1] * (cm[1] - eye[1]) + nc[2] * (cm[2] - eye[2]) < 0;
          if (!vis) return;
          const lum = 0.45 + 0.55 * Math.max(0, f.n[0] * LIGHT[0] + f.n[1] * LIGHT[1] + f.n[2] * LIGHT[2]);
          const pts = f.p.map(q => P(b.X + q[0], q[1], b.Z + q[2]));
          ctx.fillStyle = rgba(mix([4, 5, 26], col, lum), 0.96);
          ctx.beginPath(); pts.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = rgba(mix(col, [255, 255, 255], 0.3), f.n[1] ? 0.9 : 0.35); ctx.lineWidth = 0.8; ctx.stroke();
          polys.push({pts, tip: opt.tip ? opt.tip(b) : ''});
        });
      });
      /* rótulos dos eixos */
      ctx.font = '500 11px Inter, system-ui, sans-serif'; ctx.fillStyle = '#B4BCD6'; ctx.textAlign = 'center';
      const zSide = P(0, 0, hz).z < P(0, 0, -hz).z ? hz : -hz, xSide = P(hx, 0, 0).z < P(-hx, 0, 0).z ? hx : -hx;
      opt.x.forEach((l, i) => { const p = P(i - hx + 0.5, 0, zSide + Math.sign(zSide) * 0.6); { const w = ctx.measureText(l).width; ctx.fillStyle = 'rgba(4,5,26,0.7)'; ctx.fillRect(p.x - w / 2 - 4, p.y - 8, w + 8, 16); ctx.fillStyle = '#B4BCD6'; ctx.fillText(l, p.x, p.y + 4); } });
      opt.y.forEach((l, j) => { const p = P(xSide + Math.sign(xSide) * 0.6, 0, j - hz + 0.5); { const w = ctx.measureText(l).width; ctx.fillStyle = 'rgba(4,5,26,0.7)'; ctx.fillRect(p.x - w / 2 - 4, p.y - 8, w + 8, 16); ctx.fillStyle = '#B4BCD6'; ctx.fillText(l, p.x, p.y + 4); } });
    };
    const frame = t => { const dt = last ? Math.min(64, t - last) : 16; last = t;
      if (st.spin && !drag && t - st.still > 4000) st.yaw += dt * 0.00025;
      draw(); return st.spin || !!drag; };
    const go = loop(host, frame);
    const inPoly = (pts, x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j];
      if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
    cv.addEventListener('pointerdown', e => { drag = {x: e.clientX, y: e.clientY, yaw: st.yaw, pitch: st.pitch}; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; go(); });
    cv.addEventListener('pointermove', e => {
      const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      if (drag) { st.yaw = drag.yaw - (e.clientX - drag.x) * 0.008; st.pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.006, 0.12, 1.2); fit(); st.still = performance.now(); go(); showTip(tip, host, 0, 0, ''); return; }
      let hit = null; for (let k = polys.length - 1; k >= 0; k--) if (inPoly(polys[k].pts, mx, my)) { hit = polys[k]; break; }
      showTip(tip, host, mx, my, hit && hit.tip);
    });
    const end = () => { if (drag) { drag = null; cv.style.cursor = 'grab'; st.still = performance.now(); go(); } };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', () => showTip(tip, host, 0, 0, ''));
    new ResizeObserver(size).observe(host); size();
    return {
      setData(d, max) { st.data = d; st.max = max || 1; go(); },
      setSpin(v) { st.spin = v; st.still = 0; go(); }
    };
  };
})();
