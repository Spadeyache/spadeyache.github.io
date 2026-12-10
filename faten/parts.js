(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const set = (el, s) => { if (el && el.textContent !== s) el.textContent = s; };
const cls = (el, c) => { if (el && el.className !== c) el.className = c; };

/* ---------- theme colours for canvas drawing ---------- */
const demos = [];
const C = {};
const TOK = ['s1','s2','orange','blue','stage','stage-ink','floor','tile','tape','tyre','print','metal','wood','good','bad','muted','line','surface','ink','evac-green','evac-red','shell-in','servo','path-w','path-d'];
function readColors(){
  const s = getComputedStyle(document.querySelector('.demo'));
  TOK.forEach(k => { C[k] = s.getPropertyValue('--' + k).trim() || '#888'; });
  demos.forEach(d => { d.dirty = true; });
}

/* ---------- drawing helpers ---------- */
const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
const txt = (c, s, x, y, col, size = 14, align = 'left') => { c.font = '500 ' + size + 'px Figtree, system-ui, sans-serif'; c.fillStyle = col; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y); };
const disc = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, PI * 2); };
function zig(c, x1, y1, x2, y2, n, amp){
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  c.beginPath(); c.moveTo(x1, y1);
  for (let i = 1; i < n; i++){ const t = i / n, s = i % 2 ? amp : -amp; c.lineTo(x1 + dx * t + nx * s, y1 + dy * t + ny * s); }
  c.lineTo(x2, y2); c.stroke();
}
function box(c, x, y, w, h, label, col, dashed){
  c.save(); c.strokeStyle = col; c.lineWidth = 2.5; c.setLineDash(dashed ? [7, 5] : []); c.strokeRect(x, y, w, h); c.setLineDash([]);
  if (label){ c.font = '500 14px Figtree, system-ui, sans-serif'; const tw = c.measureText(label).width + 10; const ly = y - 20 < 2 ? y + h : y - 20;
    c.fillStyle = col; c.fillRect(x - 1, ly, tw, 20); c.fillStyle = C.stage; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(label, x + 4, ly + 10.5); }
  c.restore();
}

/* ---------- demo runner ---------- */
function demo(id, W, H, draw){
  const root = document.getElementById(id), cv = $('canvas', root), ctx = cv.getContext('2d');
  const d = { root, cv, ctx, W, H, t: 0, playing: !RM, visible: true, dirty: true, draw, scale: 1 };
  d.fit = () => { const w = cv.clientWidth || W, dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = Math.round(w * dpr); cv.height = Math.round(w * H / W * dpr); d.scale = cv.width / W; d.dirty = true; };
  const pp = $('.pp', root);
  d.setPlaying = p => { d.playing = p; pp.textContent = p ? 'Pause' : 'Play'; d.dirty = true; };
  pp.addEventListener('click', () => d.setPlaying(!d.playing));
  d.setPlaying(d.playing);
  root.addEventListener('input', () => { d.dirty = true; });
  root.addEventListener('change', () => { d.dirty = true; });
  demos.push(d);
  return d;
}

/* =====================================================================
   1 · SUSPENSION — two chassis halves rolling about a longitudinal rod
   ===================================================================== */
{
  const P = 660, L = 130, R = 30, TR = 120, RIDE = 22;    // mm, illustrative
  const BUMPS = [{ x: 150, side: 0 }, { x: 345, side: 1 }, { x: 540, side: 2 }];   // 0 near (left) side, 1 far (right) side, 2 full width
  const hIn = $('#s-height'), onIn = $('#s-on');
  let acc = { all: 0, tot: 0 }, key = '';
  const terr = (side, x, hb) => { x = ((x % P) + P) % P; let h = 0;
    for (const b of BUMPS){ if (b.side !== 2 && b.side !== side) continue; let dx = Math.abs(x - b.x); dx = Math.min(dx, P - dx); if (dx < 46) h = Math.max(h, hb * Math.pow(Math.cos(dx / 46 * PI / 2), 2)); }
    return h; };
  demo('demo-susp', 720, 340, (c, t, dt) => {
    const hb = +hIn.value, on = onIn.checked, k = hb + '|' + on;
    if (k !== key){ key = k; acc = { all: 0, tot: 0 }; }
    set($('#s-height-o'), hb + ' mm');
    const xr = t * 85, xf = xr + L / 2, xb = xr - L / 2;
    const h = { nf: terr(0, xf, hb), ff: terr(1, xf, hb), nr: terr(0, xb, hb), fr: terr(1, xb, hb) };
    const z = Object.assign({}, h); let lifted = null, gap = 0;
    if (!on){ const warp = (h.nf + h.fr) - (h.ff + h.nr); if (Math.abs(warp) > .3){ gap = Math.abs(warp); lifted = warp > 0 ? 'nr' : 'fr'; z[lifted] += gap; } }
    const rollF = Math.atan((z.nf - z.ff) / TR), rollR = Math.atan((z.nr - z.fr) / TR);
    const twist = Math.abs(rollF - rollR) * 180 / PI;

    // ---------- side view (robot's left side, driving right) ----------
    const S = 1.55, X0 = 232, Y0 = 292, FX = 22, FY = -18;
    const wx = x => X0 + (x - xr) * S;
    c.save(); c.beginPath(); c.rect(0, 0, 474, 340); c.clip();
    const ground = (side, ox, oy) => { c.beginPath(); for (let px = -40; px <= 520; px += 6){ const y = Y0 + oy - terr(side, xr + (px - ox - X0) / S, hb) * S; if (px === -40) c.moveTo(px, y); else c.lineTo(px, y); } };
    const wheel = (xw, zz, ox, oy, a) => { const cx = wx(xw) + ox, cy = Y0 + oy - (zz + R) * S;
      c.globalAlpha = a; c.fillStyle = C.tyre; disc(c, cx, cy, R * S); c.fill(); c.fillStyle = C.print; disc(c, cx, cy, R * S * .64); c.fill();
      c.fillStyle = C.tyre; const an = xr / R; for (let i = 0; i < 3; i++){ const q = an + i * 2.094; disc(c, cx + Math.cos(q) * R * S * .38, cy + Math.sin(q) * R * S * .38, 4.5); c.fill(); }
      c.globalAlpha = 1; return [cx, cy]; };
    c.globalAlpha = .55; c.fillStyle = C.floor; ground(1, FX, FY); c.lineTo(520, 340); c.lineTo(-40, 340); c.closePath(); c.fill(); c.globalAlpha = 1;
    wheel(xf, z.ff, FX, FY, .45); wheel(xb, z.fr, FX, FY, .45);
    c.fillStyle = C.floor; ground(0, 0, 0); c.lineTo(520, 340); c.lineTo(-40, 340); c.closePath(); c.fill();
    c.strokeStyle = C.muted; c.lineWidth = 1.5; ground(0, 0, 0); c.stroke();

    // body: both halves share pitch; each half's near edge sits at its own roll
    const cF = (z.nf + z.ff) / 2, cR = (z.nr + z.fr) / 2, dF = (z.nf - z.ff) / 2, dR = (z.nr - z.fr) / 2;
    const yAt = (x, off) => Y0 - (cR + (cF - cR) * (x - xb) / L + off + R + RIDE) * S;
    const half = (x1, x2, off) => { c.beginPath(); c.moveTo(wx(x1), yAt(x1, off) - 20); c.lineTo(wx(x2), yAt(x2, off) - 20); c.lineTo(wx(x2), yAt(x2, off) + 16); c.lineTo(wx(x1), yAt(x1, off) + 16); c.closePath(); c.fillStyle = C.print; c.fill(); };
    c.strokeStyle = C.metal; c.lineWidth = 9; c.lineCap = 'round';
    c.beginPath(); c.moveTo(wx(xb + 10), yAt(xb + 10, 0) - 2); c.lineTo(wx(xf - 10), yAt(xf - 10, 0) - 2); c.stroke(); c.lineCap = 'butt';
    if (on){ half(xb - 30, xr - 5, dR); half(xr + 5, xf + 30, dF); } else half(xb - 30, xf + 30, dF);
    // rear handle and front camera mast, for orientation
    c.strokeStyle = C.print; c.lineWidth = 6; const h1 = xb - 22, h2 = xb + 16;
    c.beginPath(); c.moveTo(wx(h1), yAt(h1, dR) - 20); c.lineTo(wx(h1), yAt(h1, dR) - 44); c.lineTo(wx(h2), yAt(h2, dR) - 44); c.lineTo(wx(h2), yAt(h2, dR) - 20); c.stroke();
    c.fillStyle = C['stage-ink']; c.globalAlpha = .85; c.fillRect(wx(xf + 14), yAt(xf + 14, dF) - 50, 12, 30); c.globalAlpha = 1;
    // near wheels, fixed to their half (no springs)
    const wF = wheel(xf, z.nf, 0, 0, 1), wR = wheel(xb, z.nr, 0, 0, 1);
    c.strokeStyle = C.metal; c.lineWidth = 6; [[wF, xf, dF], [wR, xb, dR]].forEach(([w, x, off]) => { c.beginPath(); c.moveTo(w[0], w[1]); c.lineTo(w[0], yAt(x, off) + 16); c.stroke(); });
    if (on) txt(c, 'rod', wx(xr), yAt(xr, (dF + dR) / 2) - 34, C['stage-ink'], 13, 'center');
    if (lifted === 'nr'){ c.strokeStyle = C.bad; c.lineWidth = 3; const gy = Y0 - h.nr * S; c.beginPath(); c.moveTo(wR[0] - 24, gy); c.lineTo(wR[0] + 24, gy); c.stroke(); c.beginPath(); c.moveTo(wR[0], gy); c.lineTo(wR[0], gy - gap * S); c.stroke(); }
    if (lifted === 'fr'){ const cx = wx(xb) + FX, gy = Y0 + FY - h.fr * S; c.strokeStyle = C.bad; c.lineWidth = 3; c.beginPath(); c.moveTo(cx - 24, gy); c.lineTo(cx + 24, gy); c.stroke(); }
    txt(c, 'side view →', 14, 22, C.muted, 13);
    c.restore();

    // ---------- view from behind ----------
    const bx = 486, by = 10, bw = 222, bh = 192, EX = bx + 106, GY = by + 172, kk = .95, HT = TR / 2 * kk;
    c.fillStyle = C.surface; c.strokeStyle = C.line; c.lineWidth = 1.5; rr(c, bx, by, bw, bh, 8); c.fill(); c.stroke();
    txt(c, 'from behind', bx + 10, by + 16, C.muted, 13);
    txt(c, on ? 'twist ' + twist.toFixed(1) + '°' : 'locked', bx + bw - 10, by + 16, on ? C['stage-ink'] : C.muted, 13, 'right');
    const section = (zl, zr, hl, hr, dx, dy, ghost) => {
      c.save(); c.globalAlpha = ghost ? .38 : 1;
      c.fillStyle = C.floor; [[-1, hl], [1, hr]].forEach(([sg, hh]) => { if (hh > .2){ rr(c, EX + dx + sg * HT - 15, GY + dy - hh * kk, 30, hh * kk + 1, 3); c.fill(); } });
      c.strokeStyle = C.muted; c.lineWidth = 1.5; c.beginPath(); c.moveTo(EX + dx - 96, GY + dy); c.lineTo(EX + dx + 96, GY + dy); c.stroke();
      const yl = GY + dy - (zl + R) * kk, yr = GY + dy - (zr + R) * kk;
      c.translate(EX + dx, (yl + yr) / 2); c.rotate(Math.atan2(yr - yl, 2 * HT));
      c.fillStyle = C.tyre; rr(c, -HT - 11, -R * kk, 22, 2 * R * kk, 5); c.fill(); rr(c, HT - 11, -R * kk, 22, 2 * R * kk, 5); c.fill();
      c.fillStyle = C.print; rr(c, -HT + 11, -26, 2 * HT - 22, 30, 6); c.fill();
      c.fillStyle = C.metal; disc(c, 0, -12, 7); c.fill(); c.strokeStyle = C['stage-ink']; c.lineWidth = 1.5; c.stroke();
      c.restore();
    };
    section(z.nf, z.ff, h.nf, h.ff, 12, -12, true);
    section(z.nr, z.fr, h.nr, h.fr, 0, 0, false);
    txt(c, 'faint: front half', bx + 10, by + 34, C.muted, 11);
    if (lifted) txt(c, 'wheel lifted', EX + (lifted === 'nr' ? -HT : HT), by + bh - 8, C.bad, 12, 'center');

    // ---------- top view: which wheels touch ----------
    const ix = 486, iy = 212, iw = 222, ih = 120;
    c.fillStyle = C.surface; c.strokeStyle = C.line; c.lineWidth = 1.5; rr(c, ix, iy, iw, ih, 8); c.fill(); c.stroke();
    if (on){ c.strokeStyle = C.metal; c.lineWidth = 4; c.beginPath(); c.moveTo(ix + 56, iy + 56); c.lineTo(ix + 168, iy + 56); c.stroke(); }
    c.fillStyle = C.print; c.globalAlpha = .9;
    if (on){ rr(c, ix + 64, iy + 38, 44, 36, 5); c.fill(); rr(c, ix + 114, iy + 38, 44, 36, 5); c.fill(); } else { rr(c, ix + 64, iy + 38, 94, 36, 5); c.fill(); }
    c.globalAlpha = 1;
    if (on){ c.strokeStyle = C.metal; c.lineWidth = 4; c.beginPath(); c.moveTo(ix + 104, iy + 56); c.lineTo(ix + 118, iy + 56); c.stroke(); }
    const pads = { fr: [ix + 60, iy + 24], ff: [ix + 162, iy + 24], nr: [ix + 60, iy + 88], nf: [ix + 162, iy + 88] };
    Object.keys(pads).forEach(kx => { const p = pads[kx], up = lifted === kx; rr(c, p[0] - 16, p[1] - 7, 32, 14, 5);
      if (up){ c.strokeStyle = C.bad; c.lineWidth = 2.5; c.setLineDash([4, 3]); c.stroke(); c.setLineDash([]); } else { c.fillStyle = C.tyre; c.fill(); } });
    txt(c, 'rear', ix + 26, iy + 56, C.muted, 12, 'center'); txt(c, 'front', ix + 198, iy + 56, C.muted, 12, 'center');
    txt(c, 'top view', ix + iw / 2, iy + ih - 10, C.muted, 12, 'center');

    acc.tot += dt; if (!lifted) acc.all += dt;
    set($('#s-wheels'), (lifted ? 3 : 4) + ' / 4'); cls($('#s-wheels'), 'v ' + (lifted ? 'no' : 'ok'));
    set($('#s-twist'), on ? twist.toFixed(1) + '°' : '0°, locked');
    set($('#s-all'), acc.tot > 0.2 ? Math.round(100 * acc.all / acc.tot) + '%' : '—');
  });
}

/* =====================================================================
   2 · DEBRIS REMOVER — side view, blade on two vertical linear guides
   ===================================================================== */
{
  const P = 1000, S = 1.3, X0 = 330, Y0 = 286, V = 95;          // mm, mm/s, illustrative
  const L = 130, R = 30, AHEAD = 50, BW = 8, BH = 30, TRAVEL = 26, DOWN = 14, DROP = 280, DH = 5, DW = 10;
  const TAN = Math.tan(24 * PI / 180), UP0 = 480, UP1 = UP0 + 40 / TAN, TOP1 = UP1 + 170, DN1 = TOP1 + 40 / TAN;
  const OFFS = [110, 340, 400, 900, 960];
  const REST = { guides: 2, low: 2, high: 26 };
  const terr = x => { x = ((x % P) + P) % P; let h = 0; const b = Math.abs(x - 230);
    if (b < 40) h = 12 * Math.pow(Math.cos(b / 40 * PI / 2), 2);
    if (x >= UP0 && x < UP1) h = (x - UP0) * TAN; else if (x >= UP1 && x < TOP1) h = 40; else if (x >= TOP1 && x < DN1) h = 40 - (x - TOP1) * TAN;
    return h; };
  const wc = x => { let m = -1e9; for (let dx = -R; dx <= R; dx += 2) m = Math.max(m, terr(x + dx) + Math.sqrt(R * R - dx * dx)); return m - R; };
  const gmax = (a, b) => { let m = -1e9; for (let x = a; x <= b; x += 1) m = Math.max(m, terr(x)); return m; };
  const modeOf = () => $('#d-guides').checked ? 'guides' : $('#d-low').checked ? 'low' : 'high';
  let key = null, st;
  const lapSpawn = k => { if (st.laps.has(k)) return; st.laps.add(k); OFFS.forEach(o => st.deb.push({ x: k * P + o, s: 0, push: 0, fade: 1 })); };
  const reset = () => { st = { pos: 0, z: REST.guides, stall: 0, laps: new Set(), deb: [], aside: 0, under: 0, caught: 0, lift: 0 }; };
  demo('demo-debris', 720, 340, (c, t, dt) => {
    const mode = modeOf();
    if (mode !== key){ key = mode; reset(); }
    lapSpawn(Math.floor((st.pos + 700) / P));
    // stalled after catching an edge: hold, then restart the lap
    if (st.stall > 0){ st.stall -= dt; if (st.stall <= 0){ const k = Math.floor(st.pos / P); st.pos = k * P; st.deb = st.deb.filter(d => d.x < k * P); st.laps.delete(k); lapSpawn(k); st.z = REST[mode]; } }
    else st.pos += V * dt;
    const xr = st.pos, xf = xr + L / 2, xb = xr - L / 2, hf = wc(xf), hb = wc(xb);
    const lineZ = x => hb + (hf - hb) * (x - xb) / L;
    const xd = xf + AHEAD, g = gmax(xd - BW / 2, xd + BW / 2), rest = lineZ(xd) + REST[mode];
    let caught = false;
    if (mode === 'guides'){
      // the guides travel both ways: up over bumps, and down where the floor falls away
      const target = Math.min(Math.max(rest - DOWN, g), rest + TRAVEL);
      st.z = target > st.z ? target : Math.max(target, st.z - DROP * dt);
      if (g > rest + TRAVEL + .5) caught = true;
      st.lift = st.z - (rest - 2);
    } else { st.z = rest; if (g > rest + .5) caught = true; }
    if (caught && st.stall <= 0 && dt > 0){ st.stall = 1.6; st.caught++; }
    // debris: pushed while the blade is below its top, otherwise it goes under
    const face = xd + BW / 2;
    for (const d of st.deb){
      if (d.s === 0 && face >= d.x - DW / 2){ if (st.z < terr(d.x) + DH){ d.s = 1; } else { d.s = 3; st.under++; } }
      if (d.s === 1){
        if (st.z >= terr(d.x) + DH){ d.s = 3; st.under++; continue; }
        const nx = face + DW / 2; d.push += Math.max(0, nx - d.x); d.x = Math.max(d.x, nx);
        if (d.push > 60){ d.s = 2; st.aside++; }
      }
      if (d.s === 2) d.fade = Math.max(0, d.fade - dt * 2.2);
    }
    st.deb = st.deb.filter(d => d.x > xr - 400 && !(d.s === 2 && d.fade <= 0));

    const sx = x => X0 + (x - xr) * S, sy = z => Y0 - z * S;
    // floor
    c.fillStyle = C.floor; c.beginPath(); c.moveTo(-10, 340);
    for (let px = -10; px <= 730; px += 3) c.lineTo(px, sy(terr(xr + (px - X0) / S)));
    c.lineTo(730, 340); c.closePath(); c.fill();
    c.strokeStyle = C.muted; c.lineWidth = 1.5; c.beginPath();
    for (let px = -10; px <= 730; px += 3){ const y = sy(terr(xr + (px - X0) / S)); if (px === -10) c.moveTo(px, y); else c.lineTo(px, y); } c.stroke();
    // debris
    for (const d of st.deb){ if (d.s === 2) c.globalAlpha = d.fade; c.fillStyle = C.wood; rr(c, sx(d.x) - DW * S / 2, sy(terr(d.x) + DH), DW * S, DH * S, 2); c.fill(); c.globalAlpha = 1; }
    // body (pitched with the wheels)
    const bz = x => lineZ(x) + R + 6, x1 = xb - 34, x2 = xf + 24;
    c.fillStyle = C.print; c.beginPath(); c.moveTo(sx(x1), sy(bz(x1) + 34)); c.lineTo(sx(x2), sy(bz(x2) + 34)); c.lineTo(sx(x2), sy(bz(x2))); c.lineTo(sx(x1), sy(bz(x1))); c.closePath(); c.fill();
    c.fillStyle = C['stage-ink']; c.globalAlpha = .85; c.fillRect(sx(xf + 4) - 6, sy(bz(xf + 4) + 70), 12, 36 * S); c.globalAlpha = 1;
    // wheels
    [[xf, hf], [xb, hb]].forEach(([x, h], i) => { const cx = sx(x), cy = sy(h + R);
      c.fillStyle = C.tyre; disc(c, cx, cy, R * S); c.fill(); c.fillStyle = C.print; disc(c, cx, cy, R * S * .64); c.fill();
      c.fillStyle = C.tyre; const an = xr / R; for (let k = 0; k < 3; k++){ const q = an + k * 2.094; disc(c, cx + Math.cos(q) * R * S * .38, cy + Math.sin(q) * R * S * .38, 4); c.fill(); } });
    // mount: bracket from the body to the blade
    const bx0 = sx(x2), by0 = sy(bz(x2) + 26), rx = sx(xd - BW / 2) - 5;
    c.strokeStyle = C.metal; c.lineWidth = 6; c.lineCap = 'round';
    if (mode === 'guides'){
      // mounted upside down: the guide blocks are fixed to the robot, the rails ride up and down with the blade
      const cb = rest + BH + TRAVEL + 2, ct = cb + 12;          // fixed guide block
      c.beginPath(); c.moveTo(bx0, by0); c.lineTo(rx, sy((cb + ct) / 2)); c.stroke();
      c.lineWidth = 4; c.lineCap = 'butt'; c.strokeStyle = C['stage-ink'];
      [rx - 3, rx + 3].forEach(x => { c.beginPath(); c.moveTo(x, sy(st.z + BH - 2)); c.lineTo(x, sy(st.z + BH + TRAVEL + DOWN + 20)); c.stroke(); });
      c.fillStyle = C.metal; rr(c, rx - 9, sy(ct), 18, 12 * S, 2); c.fill(); c.strokeStyle = C['stage-ink']; c.lineWidth = 1.5; c.stroke();
    } else { c.beginPath(); c.moveTo(bx0, by0); c.lineTo(rx + 2, sy(st.z + BH * .6)); c.stroke(); c.lineCap = 'butt'; }
    // blade
    c.fillStyle = C.metal; rr(c, sx(xd - BW / 2), sy(st.z + BH), BW * S, BH * S, 2); c.fill();
    c.strokeStyle = C['stage-ink']; c.lineWidth = 1.5; c.stroke();
    // lift marker
    if (mode === 'guides' && Math.abs(st.lift) > 1.5){
      const ax = sx(xd + BW / 2) + 14, z0 = rest - 2, up = st.lift > 0, k = up ? 6 : -6; c.strokeStyle = C.orange; c.lineWidth = 2;
      c.beginPath(); c.moveTo(ax, sy(z0)); c.lineTo(ax, sy(st.z)); c.stroke();
      c.beginPath(); c.moveTo(ax - 5, sy(st.z) + k); c.lineTo(ax, sy(st.z)); c.lineTo(ax + 5, sy(st.z) + k); c.stroke();
      txt(c, up ? 'lifted' : 'dropped', ax + 10, sy((z0 + st.z) / 2), C.orange, 13);
    }
    if (st.stall > 0){
      c.strokeStyle = C.bad; c.lineWidth = 3; disc(c, sx(xd), sy(st.z), 16); c.stroke();
      txt(c, 'caught on the edge', sx(xd), sy(st.z + BH) - 18, C.bad, 13, 'center');
    }
    txt(c, mode === 'guides' ? 'blade on 2 linear guides' : mode === 'low' ? 'blade fixed low' : 'blade fixed high', 14, 22, C['stage-ink'], 13);
    txt(c, 'side view · driving this way →', 706, 22, C.muted, 13, 'right');

    set($('#d-lift'), mode === 'guides' ? (st.lift > 1.5 ? 'Lifted' : st.lift < -1.5 ? 'Dropped' : 'On the floor') : 'Fixed');
    set($('#d-aside'), String(st.aside)); set($('#d-under'), String(st.under)); set($('#d-caught'), String(st.caught));
    cls($('#d-under'), 'v ' + (st.under ? 'no' : 'ok')); cls($('#d-caught'), 'v ' + (st.caught ? 'no' : 'ok'));
  });
}

/* =====================================================================
   3 · TOUCH BUMPER + ToF — 8 columns of rays, 8 × 8 distance grid
   ===================================================================== */
{
  const dIn = $('#t-dist'), SC = .45, OX = 150, CY = 170, FAR = 560;
  const ANG = Array.from({ length: 8 }, (_, i) => (-26.25 + 7.5 * i) * PI / 180);
  const d = demo('demo-tof', 720, 340, (c, t) => {
    const mode = $('#t-exit').checked ? 'exit' : 'block';
    if (d.playing){ const ph = (t * .11 + .24) % 1, tri = ph < .5 ? 1 - ph * 2 : (ph - .5) * 2; dIn.value = Math.round(tri * 100) * 5; }
    let mm = +dIn.value; if (mode === 'exit') mm = Math.max(80, mm);
    set($('#t-dist-o'), mm + ' mm');
    const cols = ANG.map(a => { const lat = mm * Math.tan(a);
      if (mode === 'block'){ const hit = Math.abs(lat) < 55; return { a, hit, v: (hit ? Math.max(mm, 4) : FAR) / Math.cos(a) }; }
      const open = lat > 15 && lat < 135; return { a, hit: !open, v: open ? Infinity : mm / Math.cos(a) }; });
    const pressed = mode === 'block' && mm <= 4;

    c.fillStyle = C.tile; c.fillRect(10, 20, 432, 300);
    // far wall / obstacle / wall with opening
    c.strokeStyle = C.metal; c.lineWidth = 7;
    if (mode === 'block'){ c.beginPath(); c.moveTo(OX + FAR * SC, 24); c.lineTo(OX + FAR * SC, 316); c.stroke();
      c.fillStyle = C['stage-ink']; rr(c, OX + 6 + mm * SC, CY - 55 * SC, 36, 110 * SC, 4); c.fill(); }
    else { const x = OX + 6 + mm * SC; c.beginPath(); c.moveTo(x, 24); c.lineTo(x, CY + 15 * SC); c.moveTo(x, CY + 135 * SC); c.lineTo(x, 316); c.stroke();
      txt(c, 'opening', x + 10, CY + 75 * SC, C.good, 14); }
    // rays
    cols.forEach(o => { const len = (isFinite(o.v) ? o.v : 640) * SC, ex = OX + 6 + Math.cos(o.a) * len, ey = CY + Math.sin(o.a) * len;
      c.save(); c.beginPath(); c.rect(10, 20, 432, 300); c.clip();
      c.strokeStyle = C.tyre; c.globalAlpha = .55; c.lineWidth = 2; c.setLineDash(isFinite(o.v) ? [] : [5, 6]); c.beginPath(); c.moveTo(OX + 6, CY); c.lineTo(ex, ey); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
      if (isFinite(o.v)){ c.fillStyle = C.tyre; disc(c, ex, ey, 4); c.fill(); } c.restore(); });
    // robot
    c.fillStyle = C.tyre; [[-88, -52], [-30, -52], [-88, 38], [-30, 38]].forEach(p => { rr(c, OX + p[0], CY + p[1], 36, 14, 4); c.fill(); });
    c.fillStyle = C.print; rr(c, OX - 100, CY - 40, 92, 80, 10); c.fill();
    const bx = OX + (pressed ? -3 : 4);
    c.strokeStyle = C.metal; c.lineWidth = 2; zig(c, OX - 8, CY - 26, bx, CY - 26, 5, 4); zig(c, OX - 8, CY + 26, bx, CY + 26, 5, 4);
    c.strokeStyle = pressed ? C.bad : C.metal; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(bx, CY - 46); c.lineTo(bx, CY + 46); c.stroke(); c.lineCap = 'butt';
    if (pressed){ c.strokeStyle = C.bad; c.lineWidth = 2; disc(c, bx, CY, 18 + (t * 40 % 16)); c.stroke(); }
    txt(c, 'bumper', OX - 4, CY + 66, pressed ? C.bad : C.muted, 13, 'center');

    // 8 × 8 grid
    const gx = 468, gy = 50, cell = 30;
    txt(c, 'ToF picture, 8 × 8 zones', gx, 30, C['stage-ink'], 14);
    let near = Infinity;
    for (let r = 0; r < 8; r++) for (let i = 0; i < 8; i++){
      const o = cols[i]; let v = o.v; if (mode === 'block' && o.hit && r < 3) v = FAR / Math.cos(o.a);
      if (v < near) near = v;
      const x = gx + i * cell, y = gy + r * cell;
      if (!isFinite(v)){ c.strokeStyle = C.good; c.lineWidth = 1.5; c.setLineDash([3, 3]); c.strokeRect(x + 2, y + 2, cell - 5, cell - 5); c.setLineDash([]); continue; }
      c.fillStyle = C.tyre; c.fillRect(x + 1, y + 1, cell - 3, cell - 3);
      c.globalAlpha = clamp(1 - v / 620, 0, 1); c.fillStyle = C.print; c.fillRect(x + 1, y + 1, cell - 3, cell - 3); c.globalAlpha = 1;
    }
    c.fillStyle = C.print; c.fillRect(gx, 304, 14, 14); txt(c, 'near', gx + 20, 312, C.muted, 13);
    c.fillStyle = C.tyre; c.fillRect(gx + 76, 304, 14, 14); txt(c, 'far', gx + 96, 312, C.muted, 13);
    if (mode === 'exit'){ c.strokeStyle = C.good; c.lineWidth = 1.5; c.setLineDash([3, 3]); c.strokeRect(gx + 142, 305, 12, 12); c.setLineDash([]); txt(c, 'nothing', gx + 160, 312, C.muted, 13); }

    set($('#t-near'), (pressed ? 0 : Math.round(near)) + ' mm');
    set($('#t-bump'), pressed ? 'Pressed' : 'Not pressed'); cls($('#t-bump'), 'v ' + (pressed ? 'no' : ''));
    const open = cols.map((o, i) => isFinite(o.v) ? 0 : i + 1).filter(Boolean);
    set($('#t-state'), mode === 'block' ? (pressed ? 'LINE_OBSTACLE · drive around it' : 'LINE_FOLLOW')
      : (open.length ? 'EVAC_EXIT · opening in columns ' + open[0] + '–' + open[open.length - 1] : 'EVAC_EXIT · no opening in view'));
  });
  dIn.addEventListener('input', () => d.setPlaying(false));
}

/* =====================================================================
   4a · IN-WHEEL SERVO — cut through the axle + outer face cut away
   ===================================================================== */
{
  const wIn = $('#w-weight'), RATIO = 78 / (64 + 78);   // ball ring speed with the inner race held still
  const cy = 156, FL = cy + 120, o = 18, X = x => x + o, SX = 556;
  const hatch = (c, col) => { c.save(); c.clip(); c.strokeStyle = col; c.globalAlpha = .45; c.lineWidth = 1; c.beginPath();
    for (let k = -340; k < 720; k += 7){ c.moveTo(k, 340); c.lineTo(k + 340, 0); } c.stroke(); c.restore(); };
  const part = (c, fill, hatchCol) => { c.fillStyle = fill; c.fill(); c.strokeStyle = C['stage-ink']; c.lineWidth = 1; c.stroke(); if (hatchCol) hatch(c, hatchCol); };
  const ring = (c, r1, r2) => { c.beginPath(); c.arc(SX, cy, r2, 0, PI * 2); c.moveTo(SX + r1, cy); c.arc(SX, cy, r1, 0, PI * 2, true); };
  const balloon = (c, n, x, y) => { disc(c, X(x), y, 9.5); c.fillStyle = C.surface; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 1.5; c.stroke(); txt(c, String(n), X(x), y + .5, C.ink, 12, 'center'); };
  function flow(c, pts, col, t){
    const P = pts.map(p => [X(p[0]), p[1]]);
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); P.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]));
    c.strokeStyle = C.surface; c.lineWidth = 8; c.stroke();
    c.strokeStyle = col; c.lineWidth = 3.5; c.setLineDash([9, 6]); c.lineDashOffset = -t * 28; c.stroke(); c.setLineDash([]);
    const a = P[P.length - 1], b = P[P.length - 2], g = Math.atan2(a[1] - b[1], a[0] - b[0]);
    c.fillStyle = col; c.beginPath(); c.moveTo(a[0] + 4 * Math.cos(g), a[1] + 4 * Math.sin(g));
    c.lineTo(a[0] - 12 * Math.cos(g - .5), a[1] - 12 * Math.sin(g - .5)); c.lineTo(a[0] - 12 * Math.cos(g + .5), a[1] - 12 * Math.sin(g + .5)); c.closePath(); c.fill();
    c.restore();
  }
  demo('demo-wheel', 720, 340, (c, t) => {
    const weight = wIn.checked, th = t * 1.5, phi = th * RATIO;
    c.fillStyle = C.floor; c.fillRect(0, FL, 720, 340 - FL);

    // ---- cut through the axle: inboard on the left, outboard on the right ----
    c.save(); c.strokeStyle = C.muted; c.lineWidth = 1; c.setLineDash([14, 4, 2, 4]); c.beginPath(); c.moveTo(X(14), cy); c.lineTo(X(312), cy); c.stroke(); c.restore();
    c.beginPath(); c.rect(X(40), cy - 120, 14, 146); part(c, C['stage-ink'], C.stage);                         // 1 chassis
    c.beginPath(); c.rect(X(54), cy - 66, 12, 132); c.rect(X(66), cy - 64, 174, 14); c.rect(X(66), cy + 50, 174, 14);
    c.rect(X(234), cy - 50, 6, 38); c.rect(X(234), cy + 12, 6, 38); part(c, C['shell-in'], C.ink);                // 2 inner shell
    c.fillStyle = C.metal; [cy - 40, cy + 40].forEach(y => { c.fillRect(X(34), y - 3, 34, 6); c.fillRect(X(31), y - 7, 5, 14); });
    c.beginPath(); c.rect(X(76), cy - 36, 148, 72); part(c, C.servo, C.tile);                                  // 3 servo body
    c.fillStyle = C.metal; c.fillRect(X(224), cy - 5, 26, 10); c.fillRect(X(250), cy - 30, 7, 60);              // shaft + 7 horn
    [cy - 19, cy + 19].forEach(y => c.fillRect(X(257), y - 2.5, 12, 5));
    c.beginPath(); c.rect(X(150), cy - 96, 116, 18); c.rect(X(150), cy + 78, 116, 18);
    c.rect(X(266), cy - 96, 14, 88); c.rect(X(266), cy + 8, 14, 88); part(c, C.print, null);                    // 5 outer shell
    c.beginPath(); c.rect(X(150), cy - 120, 130, 24); c.rect(X(150), cy + 96, 130, 24); part(c, C.tyre, null);  // 6 tyre
    [cy - 71, cy + 71].forEach(y => { disc(c, X(196), y, 7); c.fillStyle = C.metal; c.fill(); c.strokeStyle = C['stage-ink']; c.lineWidth = 1; c.stroke(); }); // 4 balls

    if (weight){ flow(c, [[47, cy - 106], [47, cy + 16], [60, cy + 40], [100, cy + 57], [196, cy + 57], [196, FL - 1]], C['path-w'], t);
      txt(c, 'weight', X(47), cy - 128, C['path-w'], 13, 'center'); }
    else { flow(c, [[150, cy], [253, cy], [253, cy - 19], [273, cy - 19], [273, cy - 87], [262, cy - 107]], C['path-d'], t);
      txt(c, 'turning force', X(262), cy - 130, C['path-d'], 13, 'center'); }
    [[1, 26, cy - 60], [2, 110, cy - 57], [3, 110, cy - 14], [4, 222, cy - 71], [5, 176, cy - 87], [6, 214, cy - 108], [7, 253, cy + 44]].forEach(b => balloon(c, b[0], b[1], b[2]));

    // ---- outer face cut away ----
    ring(c, 96, 120); c.fillStyle = C.tyre; c.fill();
    c.save(); c.strokeStyle = C.tile; c.globalAlpha = .35; c.lineWidth = 3; c.beginPath();
    for (let i = 0; i < 24; i++){ const a = th + i * PI / 12; c.moveTo(SX + Math.cos(a) * 108, cy + Math.sin(a) * 108); c.lineTo(SX + Math.cos(a) * 118, cy + Math.sin(a) * 118); }
    c.stroke(); c.restore();
    ring(c, 78, 96); part(c, C.print, null);
    c.fillStyle = C['stage-ink']; for (let i = 0; i < 6; i++){ const a = th + i * PI / 3; disc(c, SX + Math.cos(a) * 87, cy + Math.sin(a) * 87, 3.5); c.fill(); }
    for (let i = 0; i < 16; i++){ const a = phi + i * PI / 8; disc(c, SX + Math.cos(a) * 71, cy + Math.sin(a) * 71, 6.5); c.fillStyle = C.metal; c.fill(); c.strokeStyle = C['stage-ink']; c.lineWidth = 1; c.stroke(); }
    ring(c, 50, 64); part(c, C['shell-in'], C.ink);
    c.beginPath(); c.rect(SX - 31, cy - 20, 62, 40); part(c, C.servo, C.tile);
    c.save(); c.translate(SX, cy); c.rotate(th); c.fillStyle = C.metal; rr(c, -30, -4.5, 60, 9, 4); c.fill(); rr(c, -4.5, -30, 9, 60, 4); c.fill();
    c.fillStyle = C['stage-ink']; [[-24, 0], [24, 0], [0, -24], [0, 24]].forEach(p => { disc(c, p[0], p[1], 2.2); c.fill(); });
    disc(c, 0, 0, 6); c.fillStyle = C.metal; c.fill(); c.strokeStyle = C['stage-ink']; c.lineWidth = 1; c.stroke(); c.restore();
    // direction of travel
    const ea = -1.25, ex = SX + Math.cos(ea) * 131, ey = cy + Math.sin(ea) * 131, tx = -Math.sin(ea), ty = Math.cos(ea), nx = Math.cos(ea), ny = Math.sin(ea);
    c.strokeStyle = C.muted; c.fillStyle = C.muted; c.lineWidth = 2; c.beginPath(); c.arc(SX, cy, 131, -2.3, ea); c.stroke();
    c.beginPath(); c.moveTo(ex + tx * 9, ey + ty * 9); c.lineTo(ex + nx * 6 - tx * 3, ey + ny * 6 - ty * 3); c.lineTo(ex - nx * 6 - tx * 3, ey - ny * 6 - ty * 3); c.closePath(); c.fill();

    set($('#w-path'), weight ? 'chassis → inner shell → balls → outer shell → tyre → floor' : 'servo → horn → outer shell → tyre');
    set($('#w-turns'), (th / (2 * PI)).toFixed(2));
    set($('#w-balls'), (phi / (2 * PI)).toFixed(2));
  });
}

/* =====================================================================
   4 · LOW CENTRE OF MASS — static load share on a ramp
   ===================================================================== */
{
  const aIn = $('#c-ang'), lowIn = $('#c-low');
  const PX = 96, PY = 296, S = 1.5, L = 130, R = 27, A0 = 262;
  const d = demo('demo-slope', 720, 340, (c, t) => {
    if (d.playing){ const ph = (t * .09 + .28) % 1; aIn.value = Math.round((ph < .5 ? ph * 2 : 2 - ph * 2) * 45); }
    const deg = +aIn.value, th = deg * PI / 180, low = lowIn.checked, hc = low ? 30 : 78, k = hc * S;
    const share = .5 - (hc / L) * Math.tan(th), tipped = share <= 0;
    set($('#c-ang-o'), deg + '°');

    c.fillStyle = C.floor; c.fillRect(0, PY, 720, 44);
    c.save(); c.translate(PX, PY); c.rotate(-25 * PI / 180); c.setLineDash([6, 6]); c.strokeStyle = C.muted; c.lineWidth = 1.5; c.beginPath(); c.moveTo(70, 0); c.lineTo(600, 0); c.stroke(); c.restore();
    txt(c, '25° · steepest Rescue Line ramp', 706, 22, C.muted, 13, 'right');
    c.strokeStyle = C.muted; c.lineWidth = 1.5; c.beginPath(); c.arc(PX, PY, 58, -th, 0); c.stroke();

    c.save(); c.translate(PX, PY); c.rotate(-th);
    c.fillStyle = C.tile; c.fillRect(0, 0, 580, 10); c.fillStyle = C.tape; c.fillRect(0, -1.5, 580, 3.5);
    const aR = A0 - L * S / 2, aF = A0 + L * S / 2;
    c.fillStyle = tipped ? C.bad : C.good; c.fillRect(aR, 12, aF - aR, 5);
    if (tipped){ c.translate(aR, 0); c.rotate(-.44); c.translate(-aR, 0); }
    if (!low){ c.fillStyle = C['stage-ink']; c.globalAlpha = .85; rr(c, A0 - 36, -152, 72, 72, 8); c.fill(); c.fillRect(A0 - 6, -84, 12, 14); c.globalAlpha = 1;
      c.fillStyle = C.servo; [A0 - 80, A0 + 50].forEach(x => { rr(c, x, -102, 30, 26, 3); c.fill(); }); }
    c.fillStyle = C.print; rr(c, aR - 26, -74, L * S + 52, 44, 10); c.fill();
    if (low){ c.fillStyle = C['stage-ink']; c.globalAlpha = .85; rr(c, A0 - 44, -46, 88, 22, 5); c.fill(); c.globalAlpha = 1; }
    [aR, aF].forEach(a => { c.fillStyle = C.tyre; disc(c, a, -R * S, R * S); c.fill(); c.fillStyle = C.print; disc(c, a, -R * S, R * S * .62); c.fill();
      if (low){ c.fillStyle = C.servo; rr(c, a - 13, -R * S - 9, 26, 18, 3); c.fill(); } });
    // centre of mass symbol
    c.fillStyle = C.surface; disc(c, A0, -k, 11); c.fill(); c.fillStyle = C.ink;
    c.beginPath(); c.moveTo(A0, -k); c.arc(A0, -k, 11, 0, PI / 2); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(A0, -k); c.arc(A0, -k, 11, PI, PI * 1.5); c.closePath(); c.fill();
    c.strokeStyle = C.ink; c.lineWidth = 2; disc(c, A0, -k, 11); c.stroke();
    c.restore();

    // plumb line from the centre of mass (position before any tipping)
    const cs = Math.cos(th), sn = Math.sin(th), X = PX + A0 * cs - k * sn, Y = PY - A0 * sn - k * cs, af = A0 - k * Math.tan(th), fy = PY - af * sn;
    c.strokeStyle = tipped ? C.bad : C.good; c.fillStyle = c.strokeStyle; c.lineWidth = 3; c.beginPath(); c.moveTo(X, Y + 12); c.lineTo(X, fy - 8); c.stroke();
    c.beginPath(); c.moveTo(X, fy); c.lineTo(X - 7, fy - 12); c.lineTo(X + 7, fy - 12); c.closePath(); c.fill();
    txt(c, 'weight', X + 12, (Y + fy) / 2, tipped ? C.bad : C.good, 13);
    txt(c, deg + '°', PX + 70, PY - 12, C['stage-ink'], 14);

    set($('#c-share'), Math.max(0, Math.round(share * 100)) + '%');
    set($('#c-tip'), Math.round(Math.atan(L / (2 * hc)) * 180 / PI) + '°');
    set($('#c-status'), tipped ? 'Tips over' : share < .2 ? 'Nose is light' : 'Planted');
    cls($('#c-status'), 'v ' + (tipped ? 'no' : share < .2 ? '' : 'ok'));
  });
  aIn.addEventListener('input', () => d.setPlaying(false));
}

/* ---------- shared: what the IR camera sees ---------- */
function irBall(c, b){
  c.fillStyle = 'rgba(0,0,0,.34)'; c.beginPath(); c.ellipse(b.x, b.y + b.r * .92, b.r * 1.05, b.r * .26, 0, 0, PI * 2); c.fill();
  const g = c.createRadialGradient(b.x - b.r * .2, b.y - b.r * .25, b.r * .1, b.x, b.y, b.r);
  if (b.type === 'dead'){ g.addColorStop(0, '#1c1d1f'); g.addColorStop(1, '#050506'); }
  else { g.addColorStop(0, '#4b4e52'); g.addColorStop(.7, '#303236'); g.addColorStop(1, '#9a9da2'); }
  c.fillStyle = g; disc(c, b.x, b.y, b.r); c.fill();
  if (b.type !== 'dead'){ c.fillStyle = '#ffffff'; [-1, 1].forEach(s => { disc(c, b.x + s * b.r * .24, b.y - b.r * .34, Math.max(1.6, b.r * .1)); c.fill(); }); }
}
function irScene(c, w, h, o){
  const hz = h * .38, wh = h * .2;
  c.fillStyle = '#0b0c0e'; c.fillRect(0, 0, w, h);
  c.fillStyle = '#7d8084'; c.fillRect(0, hz - wh, w, wh);
  const g = c.createLinearGradient(0, hz, 0, h); g.addColorStop(0, '#74777b'); g.addColorStop(1, '#d0d2d5'); c.fillStyle = g; c.fillRect(0, hz, w, h - hz);
  if (o.green){ c.fillStyle = '#4f5155'; c.beginPath(); c.moveTo(0, hz); c.lineTo(w * .28, hz); c.lineTo(0, hz + h * .2); c.closePath(); c.fill(); }
  if (o.red){ c.fillStyle = '#a9abae'; c.beginPath(); c.moveTo(w, hz); c.lineTo(w * .72, hz); c.lineTo(w, hz + h * .2); c.closePath(); c.fill(); c.strokeStyle = '#5c5e62'; c.lineWidth = 2; c.stroke(); }
  (o.blobs || []).forEach(b => { c.fillStyle = b.col; c.beginPath(); c.ellipse(b.x, b.y, b.rx, b.ry, 0, 0, PI * 2); c.fill(); });
  (o.balls || []).forEach(b => irBall(c, b));
  const v = c.createRadialGradient(w / 2, h * .55, h * .35, w / 2, h * .55, w * .72); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.5)'); c.fillStyle = v; c.fillRect(0, 0, w, h);
}

/* =====================================================================
   5 · IR CAMERA — the same zone in visible light and in infrared
   ===================================================================== */
{
  const lIn = $('#i-light'), sunIn = $('#i-sun'), wallIn = $('#i-wall');
  const FW = 352, FH = 264, LIVE = { x: 122, y: 190, r: 29, type: 'live' }, DEAD = { x: 250, y: 164, r: 22, type: 'dead' };
  function visScene(c, Lg, sun, wall){
    const hz = FH * .38;
    c.fillStyle = '#434854'; c.fillRect(0, 0, FW, FH);
    c.fillStyle = '#f3f1ea'; c.fillRect(0, hz - FH * .2, FW, FH * .2);
    c.fillStyle = '#eceae4'; c.fillRect(0, hz, FW, FH - hz);
    c.fillStyle = '#2fa650'; c.beginPath(); c.moveTo(0, hz); c.lineTo(FW * .28, hz); c.lineTo(0, hz + FH * .2); c.closePath(); c.fill();
    if (sun){ c.fillStyle = 'rgba(255,253,238,.9)'; c.beginPath(); c.moveTo(50, FH); c.lineTo(140, 128); c.lineTo(214, 128); c.lineTo(208, FH); c.closePath(); c.fill();
      c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(302, 232, 24, 9, 0, 0, PI * 2); c.fill(); c.fillRect(150, hz - FH * .2, 60, FH * .2); }
    [LIVE, DEAD].forEach(b => { c.fillStyle = 'rgba(40,44,60,.22)'; c.beginPath(); c.ellipse(b.x + 5, b.y + b.r * .92, b.r * 1.05, b.r * .26, 0, 0, PI * 2); c.fill(); });
    let g = c.createRadialGradient(DEAD.x - 6, DEAD.y - 7, 2, DEAD.x, DEAD.y, DEAD.r); g.addColorStop(0, '#3a3a3c'); g.addColorStop(1, '#070708'); c.fillStyle = g; disc(c, DEAD.x, DEAD.y, DEAD.r); c.fill();
    g = c.createLinearGradient(0, LIVE.y - LIVE.r, 0, LIVE.y + LIVE.r);
    if (sun){ g.addColorStop(0, '#ffffff'); g.addColorStop(.5, '#f6f5ee'); g.addColorStop(1, '#eceae2'); }
    else { g.addColorStop(0, '#8d919b'); g.addColorStop(.42, '#f4f3ee'); g.addColorStop(.5, '#b8bac0'); g.addColorStop(1, '#e6e4de'); }
    c.fillStyle = g; disc(c, LIVE.x, LIVE.y, LIVE.r); c.fill();
    const E = .3 + 1.4 * Lg;
    c.fillStyle = E < 1 ? 'rgba(4,6,12,' + ((1 - E) * .92).toFixed(3) + ')' : 'rgba(255,255,255,' + Math.min(.78, (E - 1)).toFixed(3) + ')'; c.fillRect(0, 0, FW, FH);
    if (wall){ c.globalCompositeOperation = 'lighter'; [64, 176, 288].forEach(x => { const gw = c.createRadialGradient(x, hz - FH * .1, 2, x, hz - FH * .1, 80); gw.addColorStop(0, 'rgba(255,246,228,.95)'); gw.addColorStop(1, 'rgba(255,246,228,0)'); c.fillStyle = gw; c.fillRect(0, 0, FW, FH); }); c.globalCompositeOperation = 'source-over'; }
  }
  const bb = b => [b.x - b.r - 5, b.y - b.r - 5, b.r * 2 + 10, b.r * 2 + 10];
  const d = demo('demo-ir', 720, 264, (c, t) => {
    if (d.playing){ const ph = (t * .08 + .25) % 1; lIn.value = Math.round((ph < .5 ? ph * 2 : 2 - ph * 2) * 100); }
    const Lg = +lIn.value / 100, sun = sunIn.checked, wall = wallIn.checked, E = .3 + 1.4 * Lg;
    set($('#i-light-o'), Lg < .25 ? 'Dim' : Lg < .7 ? 'Normal' : 'Harsh');
    // how much each ball stands out for the colour camera (illustrative model)
    const live = 60 - 70 * Math.abs(E - 1) - (sun ? 30 : 0) - (wall ? 22 : 0) > 40;
    const dead = 95 * Math.min(1, E / .8) - (E > 1 ? (E - 1) * 35 : 0) - (wall ? 12 : 0) > 40;

    c.save(); c.beginPath(); c.rect(0, 0, FW, FH); c.clip(); visScene(c, Lg, sun, wall);
    box(c, ...bb(LIVE), live ? 'Live' : 'missed', live ? C.good : C.bad, !live);
    box(c, ...bb(DEAD), dead ? 'Dead' : 'missed', dead ? C.good : C.bad, !dead);
    if (sun) box(c, 274, 218, 56, 28, 'false Live', C.bad, false);
    c.restore();
    c.save(); c.translate(368, 0); c.beginPath(); c.rect(0, 0, FW, FH); c.clip();
    irScene(c, FW, FH, { green: true, balls: [LIVE, DEAD] });
    if (wall){ c.fillStyle = '#6d7075'; [64, 176, 288].forEach(x => c.fillRect(x - 14, FH * .28 - 3, 28, 6)); }
    c.fillStyle = 'rgba(255,255,255,' + (Math.max(0, Lg - .5) * .05).toFixed(3) + ')'; c.fillRect(0, 0, FW, FH);
    box(c, ...bb(LIVE), 'Live', C.good, false); box(c, ...bb(DEAD), 'Dead', C.good, false);
    c.restore();

    const nv = (live ? 1 : 0) + (dead ? 1 : 0);
    set($('#i-vis'), nv + ' of 2'); cls($('#i-vis'), 'v ' + (nv === 2 ? 'ok' : 'no'));
    set($('#i-ir'), '2 of 2');
    set($('#i-false'), sun ? '1' : '0'); cls($('#i-false'), 'v ' + (sun ? 'no' : 'ok'));
  });
  lIn.addEventListener('input', () => d.setPlaying(false));
}

/* =====================================================================
   6 · AI VICTIM DETECTION — boxes, threshold, UART list
   ===================================================================== */
{
  const thrIn = $('#a-thr'), list = $('#a-uart'), W = 440, H = 330, hz = H * .38;
  const VICT = [
    { cls: 'Live', x: 118, y: 236, r: 34, conf: .88, real: true, type: 'live' },
    { cls: 'Dead', x: 236, y: 214, r: 25, conf: .81, real: true, type: 'dead' },
    { cls: 'Live', x: 326, y: 166, r: 16, conf: .61, real: true, type: 'live' },
    { cls: 'Live', x: 374, y: 276, rx: 27, ry: 11, conf: .24, real: false }
  ];
  const CORN = [
    { cls: 'Green', bx: [2, hz - 4, W * .28 + 4, H * .2 + 8], conf: .86, real: true },
    { cls: 'Red', bx: [W * .72 - 6, hz - 4, W * .28 + 4, H * .2 + 8], conf: .79, real: true },
    { cls: 'Green', bx: [176, 196, 84, 38], conf: .19, real: false }
  ];
  let stamp = -1;
  demo('demo-ai', W, H, (c, t, dt, d) => {
    const thr = +thrIn.value, corners = $('#a-corners').checked;
    set($('#a-thr-o'), thr.toFixed(2));
    let dets;
    if (corners){
      irScene(c, W, H, { green: true, red: true, blobs: [{ x: 218, y: 215, rx: 38, ry: 13, col: 'rgba(40,42,46,.55)' }] });
      dets = CORN.map((o, i) => ({ cls: o.cls, real: o.real, conf: clamp(o.conf + .03 * Math.sin(t * 1.3 + i * 2), 0, .99), bx: o.bx }));
    } else {
      const objs = VICT.map((o, i) => Object.assign({}, o, { x: o.x + Math.sin(t * .5 + i * 1.7) * 9 }));
      irScene(c, W, H, { green: true, blobs: [{ x: objs[3].x, y: objs[3].y, rx: 27, ry: 11, col: 'rgba(240,241,243,.85)' }], balls: objs.slice(0, 3) });
      dets = objs.map((o, i) => ({ cls: o.cls, real: o.real, conf: clamp(o.conf + .03 * Math.sin(t * 1.3 + i * 2), 0, .99),
        bx: o.r ? [o.x - o.r - 5, o.y - o.r - 5, o.r * 2 + 10, o.r * 2 + 10] : [o.x - o.rx - 4, o.y - o.ry - 4, o.rx * 2 + 8, o.ry * 2 + 8] }));
    }
    dets.forEach(o => { o.sent = o.conf >= thr;
      if (o.sent) box(c, o.bx[0], o.bx[1], o.bx[2], o.bx[3], o.cls + ' ' + o.conf.toFixed(2), o.real ? C.good : C.bad, false);
      else { c.save(); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.5; c.setLineDash([4, 5]); c.strokeRect(o.bx[0], o.bx[1], o.bx[2], o.bx[3]); c.restore(); } });

    const now = Math.floor(t * 4);
    if (now !== stamp || d.dirty){ stamp = now;
      list.textContent = '';
      dets.slice().sort((a, b) => b.conf - a.conf).forEach(o => { const li = document.createElement('li'); if (!o.sent) li.className = 'drop';
        li.textContent = o.cls.padEnd(6) + 'x=' + String(Math.round(o.bx[0] + o.bx[2] / 2)).padStart(3) + ' y=' + String(Math.round(o.bx[1] + o.bx[3] / 2)).padStart(3) + '  ' + o.conf.toFixed(2); list.appendChild(li); });
    }
    const sent = dets.filter(o => o.sent), fa = sent.filter(o => !o.real).length, miss = dets.filter(o => o.real && !o.sent).length;
    set($('#a-sent'), String(sent.length));
    set($('#a-false'), String(fa)); cls($('#a-false'), 'v ' + (fa ? 'no' : 'ok'));
    set($('#a-missed'), String(miss)); cls($('#a-missed'), 'v ' + (miss ? 'no' : 'ok'));
  });
}

/* =====================================================================
   7 · ARM + GRIPPERS — one evacuation, step by step
   ===================================================================== */
{
  const ARM = { L: { ring: [44, -17], bucket: [12, -17] }, R: { ring: [44, 17] } };
  const B0 = { A: { x: 258, y: 96, type: 'live', drop: [650, 52] }, B: { x: 408, y: 226, type: 'live', drop: [668, 76] }, D: { x: 214, y: 262, type: 'dead', drop: [664, 290] } };
  const STEPS = [
    { label: 'EVAC_SEARCH · K230 looks for victims', dur: 1.4 },
    { label: 'Live victim seen · liftDown()', ball: 'A', arm: 'L', dur: 1.9 },
    { label: 'grabLeft(closed) · check the ball has left the view', grab: 'A', arm: 'L', dur: 1.1 },
    { label: 'store() · first ball drops into the left bucket', store: true, dur: 1.0 },
    { label: 'Second live victim · liftDown()', ball: 'B', arm: 'L', dur: 2.0 },
    { label: 'grabLeft(closed) · left side is full', grab: 'B', arm: 'L', dur: 1.1 },
    { label: 'Dead victim · right gripper only', ball: 'D', arm: 'R', dur: 2.2 },
    { label: 'grabRight(closed) · liftCarry()', grab: 'D', arm: 'R', dur: 1.1 },
    { label: 'Full · drive to the green corner', to: [578, 104], dur: 2.6 },
    { label: 'releaseLive() · both live victims out', drop: 'live', dur: 1.2 },
    { label: 'Drive to the red corner', to: [584, 246], dur: 1.9 },
    { label: 'releaseDead()', drop: 'dead', dur: 1.2 },
    { label: 'EVAC_EXIT · find the way out', to: [86, 170], dur: 2.8 }
  ];
  let st;
  const local = (p, o) => { const cs = Math.cos(p.h), sn = Math.sin(p.h); return [p.x + o[0] * cs - o[1] * sn, p.y + o[0] * sn + o[1] * cs]; };
  function plan(){
    const s = STEPS[st.i]; st.from = Object.assign({}, st.pose); st.tgt = null;
    if (s.ball){ const b = st.balls[s.ball], o = ARM[s.arm].ring; let h = Math.atan2(b.y - st.from.y, b.x - st.from.x), x = b.x, y = b.y;
      for (let k = 0; k < 4; k++){ const cs = Math.cos(h), sn = Math.sin(h); x = b.x - (o[0] * cs - o[1] * sn); y = b.y - (o[0] * sn + o[1] * cs); h = Math.atan2(y - st.from.y, x - st.from.x); }
      st.tgt = { x, y, h }; }
    else if (s.to) st.tgt = { x: s.to[0], y: s.to[1], h: Math.atan2(s.to[1] - st.from.y, s.to[0] - st.from.x) };
  }
  function reset(){ st = { i: 0, u: 0, pose: { x: 86, y: 170, h: 0 }, balls: {} }; Object.keys(B0).forEach(k => { st.balls[k] = Object.assign({ state: 'floor' }, B0[k]); }); plan(); }
  function finish(){
    const s = STEPS[st.i];
    if (st.tgt) st.pose = Object.assign({}, st.tgt);
    if (s.grab){ const b = st.balls[s.grab]; b.state = 'held'; b.arm = s.arm; b.slot = 'ring'; }
    if (s.store) Object.values(st.balls).forEach(b => { if (b.state === 'held' && b.arm === 'L') b.slot = 'bucket'; });
    if (s.drop) Object.values(st.balls).forEach(b => { if (b.state === 'held' && b.type === s.drop) b.state = 'done'; });
    st.i++; st.u = 0;
    if (st.i >= STEPS.length) reset(); else plan();
  }
  reset();
  const d = demo('demo-arm', 720, 340, (c, t, dt) => {
    if (dt > 0){ st.u += dt / STEPS[st.i].dur; if (st.u >= 1) finish(); }
    const s = STEPS[st.i], u = st.u;
    if (st.tgt){ let dh = st.tgt.h - st.from.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); const m = ease((u - .3) / .7);
      st.pose = { x: lerp(st.from.x, st.tgt.x, m), y: lerp(st.from.y, st.tgt.y, m), h: st.from.h + dh * ease(u / .3) }; }
    const p = st.pose;

    // arena
    c.fillStyle = C.tile; c.fillRect(30, 25, 660, 290);
    c.fillStyle = C['evac-green']; c.beginPath(); c.moveTo(690, 25); c.lineTo(598, 25); c.lineTo(690, 117); c.closePath(); c.fill();
    c.fillStyle = C['evac-red']; c.beginPath(); c.moveTo(690, 315); c.lineTo(598, 315); c.lineTo(690, 223); c.closePath(); c.fill();
    c.strokeStyle = C['stage-ink']; c.lineWidth = 4; c.strokeRect(30, 25, 660, 290);
    c.fillStyle = C.tile; c.fillRect(26, 138, 8, 64); c.fillStyle = C.metal; c.fillRect(28, 138, 5, 64);
    txt(c, 'live victims', 590, 42, C.tape, 13, 'right'); txt(c, 'dead victim', 590, 300, C.tape, 13, 'right'); txt(c, 'entrance', 42, 126, C.tape, 13);

    // camera view fan while searching
    if (st.i === 0){ c.save(); c.translate(p.x, p.y); c.rotate(p.h + Math.sin(u * PI * 2) * .5); c.fillStyle = C.tyre; c.globalAlpha = .16; c.beginPath(); c.moveTo(30, 0); c.arc(30, 0, 330, -.45, .45); c.closePath(); c.fill(); c.restore(); }

    // robot
    c.save(); c.translate(p.x, p.y); c.rotate(p.h);
    c.fillStyle = C.tyre; [[-30, -34], [8, -34], [-30, 24], [8, 24]].forEach(q => { rr(c, q[0], q[1], 24, 10, 3); c.fill(); });
    c.fillStyle = C.print; rr(c, -34, -25, 62, 50, 8); c.fill();
    c.fillStyle = C['stage-ink']; c.fillRect(22, -7, 9, 14);
    c.strokeStyle = C['stage-ink']; c.lineWidth = 1.5; rr(c, ARM.L.bucket[0] - 11, ARM.L.bucket[1] - 11, 22, 22, 4); c.stroke();
    const holding = a => Object.values(st.balls).some(b => b.state === 'held' && b.arm === a && b.slot === 'ring');
    ['L', 'R'].forEach(a => { const o = ARM[a].ring; c.strokeStyle = C.metal; c.lineWidth = 3.5; c.beginPath(); c.moveTo(28, o[1] * .5); c.lineTo(o[0] - 12, o[1]); c.stroke(); disc(c, o[0], o[1], holding(a) ? 11 : 13); c.stroke(); });
    c.restore();

    // balls
    Object.keys(st.balls).forEach(k => { const b = st.balls[k]; let q = [b.x, b.y];
      if (b.state === 'floor' && s.grab === k) q = [lerp(b.x, local(p, ARM[s.arm].ring)[0], ease(u)), lerp(b.y, local(p, ARM[s.arm].ring)[1], ease(u))];
      else if (b.state === 'held'){ let o = ARM[b.arm][b.slot];
        if (s.store && b.arm === 'L' && b.slot === 'ring'){ const r = ARM.L.ring, bk = ARM.L.bucket, e = ease(u); o = [lerp(r[0], bk[0], e), lerp(r[1], bk[1], e)]; }
        q = local(p, o);
        if (s.drop === b.type){ const e = ease(u); q = [lerp(q[0], b.drop[0], e), lerp(q[1], b.drop[1], e)]; } }
      else if (b.state === 'done') q = b.drop;
      if (b.type === 'dead'){ c.fillStyle = '#111214'; disc(c, q[0], q[1], 9); c.fill(); c.strokeStyle = '#6b6f78'; c.lineWidth = 1.5; c.stroke(); }
      else { const g = c.createRadialGradient(q[0] - 3, q[1] - 3, 1, q[0], q[1], 9); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#8e949f'); c.fillStyle = g; disc(c, q[0], q[1], 9); c.fill(); c.strokeStyle = '#4d525c'; c.lineWidth = 1.5; c.stroke(); } });

    const bs = Object.values(st.balls), held = (a) => bs.filter(b => b.state === 'held' && b.arm === a).length, done = ty => bs.filter(b => b.state === 'done' && b.type === ty).length;
    set($('#m-step'), s.label);
    set($('#m-held'), 'left ' + held('L') + '/2 · right ' + held('R') + '/1');
    set($('#m-done'), 'live ' + done('live') + '/2 · dead ' + done('dead') + '/1');
  });
  $('#m-next').addEventListener('click', () => { finish(); d.setPlaying(false); });
  $('#m-reset').addEventListener('click', () => { reset(); d.dirty = true; });
}

/* =====================================================================
   8 · PACKET INSPECTOR — frame formats from the firmware
   ===================================================================== */
{
  const hex = v => v.toString(16).toUpperCase().padStart(2, '0');
  const bytesEl = $('#p-bytes');
  const LAYERS = ['state_machine', 'actions', 'processing', 'sensors', 'drivers'];
  const USE = {
    xiao: { state_machine: 'LINE_Follow', actions: 'Drive · line PID', processing: 'XiaoDecode · CommandFilter', sensors: 'XIAO_link', drivers: 'yacheEncodedSerial' },
    k230: { state_machine: 'EVAC_Search', processing: 'K230Decode · checkVictim', sensors: 'K230_link' },
    sts:  { actions: 'Drive · 9 ms timer ISR', drivers: 'yacheSTS · SyncWriteSpe' }
  };
  const INFO = {
    xiao: { baud: 4e6, every: 'every camera frame, at 4 Mbps' },
    k230: { baud: 115200, every: 'per detection, at 115200 baud' },
    sts:  { baud: 1e6, every: 'every 9 ms, at 1 Mbps' }
  };
  function frameXiao(t){
    const com = clamp(Math.round(127 + 80 * Math.sin(t * .8)), 0, 254);
    return [{ k: 'h', b: [0xFF], l: 'start' }, { k: 'm', b: [0x02], l: 'register 0x02, line position' }, { k: 'd', b: [com], l: com + (com === 127 ? ', centred on the line' : ' (127 = centred)') }];
  }
  function frameK230(t){
    const dx = Math.round(Math.sin(t * .6) * 30);
    const boxes = [{ cls: 1, name: 'Live', conf: .88 + .03 * Math.sin(t * 1.3), x1: 120, y1: 250, x2: 210, y2: 340 }, { cls: 0, name: 'Dead', conf: .81 + .03 * Math.sin(t * 1.1 + 2), x1: 380, y1: 210, x2: 440, y2: 270 }];
    const f = [{ k: 'h', b: [0xAA, 0x55], l: 'sync' }, { k: 'm', b: [boxes.length], l: boxes.length + ' boxes' }];
    let chk = 0xAA ^ 0x55 ^ boxes.length;
    boxes.forEach((o, i) => { const sc = clamp(Math.floor(o.conf * 255), 0, 255), x1 = o.x1 + dx, x2 = o.x2 + dx;
      const b = [o.cls, sc, x1 >> 8, x1 & 255, o.y1 >> 8, o.y1 & 255, x2 >> 8, x2 & 255, o.y2 >> 8, o.y2 & 255];
      b.forEach(v => { chk ^= v; });
      f.push({ k: 'd', b, l: 'box ' + (i + 1) + ': class ' + o.cls + ' (' + o.name + '), score ' + sc + '/255, x1 y1 x2 y2' }); });
    f.push({ k: 'c', b: [chk & 255], l: 'XOR of every byte before it' });
    return f;
  }
  function frameSts(t){
    const corr = 22 * Math.sin(t * .9), base = 45;
    const pw = [base + corr * .65, base - corr * 1.3, base + corr * .65, base - corr * 1.3];   // FL FR BL BR, the asymmetric mix
    const inv = [1, -1, 1, -1], names = ['front left', 'front right', 'rear left', 'rear right'];
    const f = [{ k: 'h', b: [0xFF, 0xFF], l: 'header' }, { k: 'm', b: [0xFE, 0x24, 0x83], l: 'all servos, length 36, SYNC WRITE' }, { k: 'm', b: [0x29, 0x07], l: 'from register 41, 7 bytes each' }];
    let sum = 0xFE + 0x24 + 0x83 + 0x29 + 0x07;
    pw.forEach((v, i) => { const sp = Math.round(clamp(v, -100, 100) * 40 * inv[i]); let u = Math.abs(sp); if (sp < 0) u |= 0x8000;
      const b = [i + 1, 0, 0, 0, 0, 0, u & 255, (u >> 8) & 255];
      b.forEach(x => { sum += x; });
      f.push({ k: 'd', b, l: names[i] + ': speed ' + (sp > 0 ? '+' : '') + sp + (inv[i] < 0 ? ', mirrored side' : '') }); });
    f.push({ k: 'c', b: [(~sum) & 255], l: 'checksum' });
    return f;
  }
  const BUILD = { xiao: frameXiao, k230: frameK230, sts: frameSts };
  let stamp = -1, lastLink = '';
  const node = (c, x, y, w, h, title, sub, on) => { c.fillStyle = C.surface; c.strokeStyle = on ? C.ink : C.line; c.lineWidth = on ? 2 : 1.5; rr(c, x, y, w, h, 8); c.fill(); c.stroke();
    txt(c, title, x + 12, y + 18, on ? C.ink : C.muted, 13); txt(c, sub, x + 12, y + 36, C.muted, 12); };
  const wire = (c, x1, x2, y, label, on) => { c.strokeStyle = on ? C.ink : C.line; c.lineWidth = on ? 2.5 : 1.5; c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y); c.stroke(); txt(c, label, (x1 + x2) / 2, y - 10, on ? C.ink : C.muted, 11, 'center'); };
  const packets = (c, x1, x2, y, period, n, w, col, t) => { c.fillStyle = col; for (let i = 0; i < n; i++){ const u = ((t / period) + i / n) % 1; const x = x1 + (x2 - x1) * u; rr(c, Math.min(x, x - w * Math.sign(x2 - x1)), y - 4, w, 8, 2); c.fill(); } };
  demo('demo-sys', 720, 250, (c, t, dt, d) => {
    const link = $('#p-k230').checked ? 'k230' : $('#p-sts').checked ? 'sts' : 'xiao', use = USE[link];
    // wires and packets first, nodes on top
    wire(c, 206, 276, 56, '4 Mbps', link === 'xiao'); wire(c, 206, 276, 136, '115200', link === 'k230'); wire(c, 206, 276, 211, 'I²C', false);
    wire(c, 476, 546, 96, '1 Mbps', link === 'sts'); wire(c, 476, 546, 186, 'PWM', false);
    c.save(); c.beginPath(); c.rect(206, 0, 70, 250); c.rect(476, 0, 70, 250); c.clip();
    packets(c, 206, 276, 56, link === 'xiao' ? .45 : 1.6, link === 'xiao' ? 5 : 2, 7, link === 'xiao' ? C.print : C.line, t);
    packets(c, 206, 276, 136, link === 'k230' ? 1.1 : 2.2, 1, link === 'k230' ? 30 : 12, link === 'k230' ? C.print : C.line, t);
    if (link === 'k230') packets(c, 276, 206, 136, 1.0, 1, 6, C.blue, t + .5);
    packets(c, 476, 546, 96, link === 'sts' ? .5 : 1.8, link === 'sts' ? 3 : 1, link === 'sts' ? 18 : 8, link === 'sts' ? C.print : C.line, t);
    c.restore();
    node(c, 16, 30, 190, 52, 'ESP32-S3 Sense', 'line camera, 160 × 120', link === 'xiao');
    node(c, 16, 110, 190, 52, 'K230D Zero', 'YOLOv8n victim detector', link === 'k230');
    node(c, 16, 188, 190, 46, 'IMU · ToF · bumper', 'local sensors', false);
    node(c, 546, 70, 160, 52, '4× STS3032', 'wheel servos', link === 'sts');
    node(c, 546, 160, 160, 52, 'KRS-3301 · HS-45HB', 'arm and claws', false);
    // Teensy and its five layers
    c.fillStyle = C.surface; c.strokeStyle = C.ink; c.lineWidth = 2; rr(c, 276, 12, 200, 228, 10); c.fill(); c.stroke();
    txt(c, 'Teensy 4.1', 288, 28, C.ink, 13); txt(c, 'calls go down ↓', 464, 28, C.muted, 11, 'right');
    LAYERS.forEach((name, i) => { const y = 42 + i * 39, on = !!use[name];
      rr(c, 284, y, 184, 35, 5);
      if (on){ c.globalAlpha = .22; c.fillStyle = C.print; c.fill(); c.globalAlpha = 1; c.strokeStyle = C.print; c.lineWidth = 1.5; c.stroke(); }
      else { c.fillStyle = C.stage; c.fill(); c.strokeStyle = C.line; c.lineWidth = 1; c.stroke(); }
      txt(c, name, 292, y + 11, on ? C.ink : C.muted, 11);
      if (on) txt(c, use[name], 292, y + 25, C.ink, 11); });

    const now = Math.floor(t * 2);
    if (now !== stamp || link !== lastLink || d.dirty){ stamp = now; lastLink = link;
      const f = BUILD[link](t), n = f.reduce((a, x) => a + x.b.length, 0), us = n * 10 / INFO[link].baud * 1e6;
      bytesEl.innerHTML = f.map(x => '<div class="fld k' + x.k + '"><div class="bs">' + x.b.map(v => '<span>' + hex(v) + '</span>').join('') + '</div><small>' + x.l + '</small></div>').join('');
      set($('#p-len'), n + ' bytes');
      set($('#p-time'), us < 1000 ? (us < 100 ? us.toFixed(1) : Math.round(us)) + ' µs' : (us / 1000).toFixed(2) + ' ms');
      set($('#p-every'), INFO[link].every);
    }
  });
}

/* =====================================================================
   8b · LINE FOLLOWING — XIAO arc ROI + vector error, Teensy PD + wheel clamp
   ===================================================================== */
{
const LF = (() => {
  const PI = Math.PI;
  // track: closed polyline in mm, screen coords (y down), driven clockwise
  const pts = [];
  const arc = (cx, cy, r, a0, a1, n) => { for (let i = 0; i <= n; i++){ const a = a0 + (a1 - a0) * i / n; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
  pts.push([150, 0]); pts.push([560, 0]);                    // top straight, then a sharp 90° corner
  pts.push([600, 0]);
  pts.push([600, 260]);
  arc(450, 260, 150, 0, PI / 2, 12);                          // bottom-right curve r150
  for (let i = 1; i <= 16; i++){ const x = 450 - i * 20; pts.push([x, 410 + 28 * Math.sin(i / 16 * 2 * PI)]); } // wave
  arc(130, 290, 120, PI / 2, PI, 10);                         // bottom-left curve r120
  pts.push([10, 150]);
  arc(150, 150, 140, PI, PI * 1.5, 12);                       // top-left curve r140
  const N = pts.length;
  const segs = []; for (let i = 0; i < N; i++){ const a = pts[i], b = pts[(i + 1) % N]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) > .01) segs.push([a[0], a[1], b[0], b[1]]); }
  const dist = (x, y) => { let m = 1e9; for (const s of segs){ const dx = s[2] - s[0], dy = s[3] - s[1], L2 = dx * dx + dy * dy; let t = ((x - s[0]) * dx + (y - s[1]) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = s[0] + t * dx - x, ey = s[1] + t * dy - y; const d = ex * ex + ey * ey; if (d < m) m = d; } return Math.sqrt(m); };
  const TAPE = 19;                     // tape width, mm
  // camera: 160x120, simple ground-plane mapping (illustrative)
  const K = .7, F0 = 40;              // mm per px, mm from robot centre to the bottom row
  const pix2w = (r, px, py) => { const f = F0 + (120 - py) * K, l = (px - 80) * K, c = Math.cos(r.h), s = Math.sin(r.h); return [r.x + f * c - l * s, r.y + f * s + l * c]; };
  const w2pix = (r, x, y) => { const dx = x - r.x, dy = y - r.y, c = Math.cos(r.h), s = Math.sin(r.h); const f = dx * c + dy * s, l = -dx * s + dy * c; return [80 + l / K, 120 - (f - F0) / K]; };
  // arc ROI loop, from hardware_config.h (Y shifted +7): bottom -> right side -> top arc -> left side
  const E = { BOTTOM: 0, RIGHT: 1, TOP: 2, LEFT: 3 };
  const roi = [];
  const line = (x0, y0, x1, y1, e) => { const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0))); for (let i = 0; i < n; i++) roi.push([x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, e]); };
  const TX = 80, TY = 10, LX = 28, RX = 132, SY = 40, BY = 91, BLX = 40, BRX = 120;
  line(BLX, BY, BRX, BY, E.BOTTOM); line(BRX, BY, RX, SY, E.RIGHT);
  { const dx = RX - TX, cy = (SY * SY - TY * TY + dx * dx) / (2 * (SY - TY)), r = cy - TY, a0 = Math.atan2(SY - cy, RX - TX), a1 = Math.atan2(SY - cy, LX - TX), n = Math.round(Math.abs(a1 - a0) * r);
    for (let i = 0; i < n; i++){ const a = a0 + (a1 - a0) * i / n; roi.push([TX + r * Math.cos(a), cy + r * Math.sin(a), E.TOP]); } }
  line(LX, SY, BLX, BY, E.LEFT);
  const P = roi.length, RUN_MIN = 5;
  function crossings(r){
    const blk = roi.map(p => { const w = pix2w(r, p[0], p[1]); return dist(w[0], w[1]) <= TAPE / 2; });
    let start = -1; for (let i = 0; i < P; i++) if (!blk[i]){ start = i; break; }
    if (start < 0) return [];
    const out = []; let k = 0;
    while (k < P){ const i = (start + k) % P; if (!blk[i]){ k++; continue; } let len = 0; while (k < P && blk[(start + k) % P]){ len++; k++; }
      if (len >= RUN_MIN){ const mid = roi[(i + Math.floor(len / 2)) % P]; out.push({ x: mid[0], y: mid[1], e: mid[2], w: len }); } }
    return out;
  }
  // IN = bottom-edge crossing nearest centre, else the nearest-to-robot crossing (firmware tracks it over frames)
  function pickIn(cs){ let b = -1; cs.forEach((c, i) => { if (c.e === E.BOTTOM && (b < 0 || Math.abs(c.x - 80) < Math.abs(cs[b].x - 80))) b = i; });
    if (b < 0) cs.forEach((c, i) => { if (b < 0 || c.y > cs[b].y) b = i; }); return b; }
  // selectSteeringOut: top edge first, then sides, then bottom; ties -> nearest image centre
  function pickOut(cs, inI){ let b = -1, br = 9, bd = 1e9; cs.forEach((c, i) => { if (i === inI) return; const rk = c.e === E.TOP ? 0 : (c.e === E.LEFT || c.e === E.RIGHT) ? 1 : 2, d = Math.abs(c.x - 80);
    if (b < 0 || rk < br || (rk === br && d < bd)){ b = i; br = rk; bd = d; } }); return b; }
  // vectorError + arcAngleError
  function errorByte(inC, outC){
    const side = (outC.e === E.LEFT || outC.e === E.RIGHT) && outC.y >= 55, tight = outC.y >= 55;
    let dy = inC.y - outC.y; if (dy < 1) dy = 1;
    const ang = Math.atan2(outC.x - inC.x, dy) * 180 / PI;
    let err = 127 + ang * 1.1 * (side ? 2 : 1);
    if (!tight) err += (((inC.x + outC.x) / 2) - 80) * 0.45 + (inC.x - 80) * 0.7;
    return { err: Math.round(Math.max(0, Math.min(254, err))), ang, side, tight };
  }
  function camera(r){
    const cs = crossings(r), inI = pickIn(cs), outI = inI >= 0 ? pickOut(cs, inI) : -1;
    let res = { cs, inI, outI, err: 127, ang: 0, side: false, tight: false };
    if (inI >= 0 && outI >= 0) Object.assign(res, errorByte(cs[inI], cs[outI]));
    return res;
  }
  // Teensy runLinePID, flat profile
  const KP = 1.7, KD = 1.4, BASE = 70, TIGHT_BASE = 10, TIGHT_REV = 1.05;
  function pid(st, err, tight, dt){
    const raw = (err - 127) * (200 / 127), der = (raw - st.last) / dt; st.last = raw;
    const corr = KP * raw + KD * der, base = tight ? TIGHT_BASE : BASE;
    let L = Math.max(-70, Math.min(base, base + corr)), R = Math.max(-70, Math.min(base, base - corr));
    if (tight){ if (L < 0) L *= TIGHT_REV; if (R < 0) R *= TIGHT_REV; }
    return { raw, corr, base, L, R };
  }
  return { pts, roi, E, TAPE, K, F0, pix2w, w2pix, camera, pid, BASE };
})();
  const W = 125, V = 2.4, CAM_DT = .02, LOOP_DT = .002;          // illustrative: track width mm, mm/s per power unit, 50 fps, 2 ms loop
  const S = .6, OX = 28, OY = 58;                                   // track view scale + offset
  const IX = 456, IY = 52, IS = 1.5;                                 // camera inset: 160x120 at 1.5x
  let r, st, cam, out, tc, acc, trail;
  const reset = () => { r = { x: 200, y: 0, h: 0 }; st = { last: 0 }; cam = LF.camera(r); out = LF.pid(st, 127, false, LOOP_DT); tc = 0; acc = 0; trail = []; };
  reset();
  demo('demo-lf', 720, 360, (c, t, dt) => {
    const slow = $('#lf-slow').checked;
    acc += dt * (slow ? .25 : 1);
    while (acc >= LOOP_DT){
      acc -= LOOP_DT; tc += LOOP_DT;
      if (tc >= CAM_DT){ tc -= CAM_DT; cam = LF.camera(r); if (cam.inI < 0){ reset(); break; } }
      out = LF.pid(st, cam.err, cam.tight, LOOP_DT);
      const v = (out.L + out.R) / 2 * V, w = (out.L - out.R) * V / W;
      r.h += w * LOOP_DT; r.x += v * Math.cos(r.h) * LOOP_DT; r.y += v * Math.sin(r.h) * LOOP_DT;
      if (!trail.length || Math.hypot(trail[trail.length - 1][0] - r.x, trail[trail.length - 1][1] - r.y) > 6){ trail.push([r.x, r.y]); if (trail.length > 140) trail.shift(); }
    }
    const tx = x => OX + x * S, ty = y => OY + y * S;
    // field
    c.fillStyle = C.tile; rr(c, 8, 36, 430, 316, 8); c.fill();
    c.strokeStyle = C.tape; c.lineWidth = LF.TAPE * S; c.lineJoin = 'round'; c.beginPath();
    LF.pts.forEach((p, i) => i ? c.lineTo(tx(p[0]), ty(p[1])) : c.moveTo(tx(p[0]), ty(p[1]))); c.closePath(); c.stroke();
    // trail of the robot centre
    c.strokeStyle = C.orange; c.lineWidth = 2; c.globalAlpha = .55; c.beginPath(); trail.forEach((p, i) => i ? c.lineTo(tx(p[0]), ty(p[1])) : c.moveTo(tx(p[0]), ty(p[1]))); c.stroke(); c.globalAlpha = 1;
    // robot body + wheels
    c.save(); c.translate(tx(r.x), ty(r.y)); c.rotate(r.h);
    c.fillStyle = C.tyre; [[-50, -70], [30, -70], [-50, 56], [30, 56]].forEach(p => { rr(c, p[0] * S, p[1] * S, 40 * S, 14 * S, 3); c.fill(); });
    c.globalAlpha = .82; c.fillStyle = C.print; rr(c, -75 * S, -56 * S, 150 * S, 112 * S, 8); c.fill(); c.globalAlpha = 1;
    c.restore();
    // camera ROI projected onto the floor
    c.strokeStyle = C.blue; c.lineWidth = 1.5; c.setLineDash([4, 3]); c.beginPath();
    LF.roi.forEach((p, i) => { const w = LF.pix2w(r, p[0], p[1]); i ? c.lineTo(tx(w[0]), ty(w[1])) : c.moveTo(tx(w[0]), ty(w[1])); }); c.closePath(); c.stroke(); c.setLineDash([]);
    txt(c, 'top view · dashed = what the line camera scans', 16, 22, C.muted, 12);

    // camera inset (160 x 120)
    const px = x => IX + x * IS, py = y => IY + y * IS;
    txt(c, 'line camera · 160 × 120', IX, 22, C.muted, 12);
    c.save(); rr(c, IX, IY, 160 * IS, 120 * IS, 6); c.clip();
    c.fillStyle = C.tile; c.fillRect(IX, IY, 160 * IS, 120 * IS);
    c.strokeStyle = C.tape; c.lineWidth = LF.TAPE / LF.K * IS; c.lineJoin = 'round'; c.beginPath();
    LF.pts.forEach((p, i) => { const q = LF.w2pix(r, p[0], p[1]); i ? c.lineTo(px(q[0]), py(q[1])) : c.moveTo(px(q[0]), py(q[1])); }); c.closePath(); c.stroke();
    c.strokeStyle = C.blue; c.lineWidth = 1.5; c.setLineDash([4, 3]); c.beginPath();
    LF.roi.forEach((p, i) => i ? c.lineTo(px(p[0]), py(p[1])) : c.moveTo(px(p[0]), py(p[1]))); c.closePath(); c.stroke(); c.setLineDash([]);
    // side-gain / tight-slow zone: the sides below y = 55
    c.strokeStyle = C.orange; c.lineWidth = 3; c.globalAlpha = .5;
    [[120, 91, 128.7, 55], [40, 91, 31.3, 55]].forEach(s => { c.beginPath(); c.moveTo(px(s[0]), py(s[1])); c.lineTo(px(s[2]), py(s[3])); c.stroke(); }); c.globalAlpha = 1;
    const cs = cam.cs;
    cs.forEach((q, i) => { if (i === cam.inI || i === cam.outI) return; c.fillStyle = C.muted; disc(c, px(q.x), py(q.y), 5); c.fill(); });
    if (cam.inI >= 0 && cam.outI >= 0){
      const a = cs[cam.inI], b = cs[cam.outI];
      c.strokeStyle = C.orange; c.lineWidth = 3; c.beginPath(); c.moveTo(px(a.x), py(a.y)); c.lineTo(px(b.x), py(b.y)); c.stroke();
      const an = Math.atan2(py(b.y) - py(a.y), px(b.x) - px(a.x));
      c.beginPath(); c.moveTo(px(b.x), py(b.y)); c.lineTo(px(b.x) - 11 * Math.cos(an - .45), py(b.y) - 11 * Math.sin(an - .45)); c.moveTo(px(b.x), py(b.y)); c.lineTo(px(b.x) - 11 * Math.cos(an + .45), py(b.y) - 11 * Math.sin(an + .45)); c.stroke();
    }
    if (cam.inI >= 0){ const q = cs[cam.inI]; c.fillStyle = C.blue; disc(c, px(q.x), py(q.y), 6); c.fill(); txt(c, 'IN', px(q.x) + 10, py(q.y) - 8, C.blue, 12); }
    if (cam.outI >= 0){ const q = cs[cam.outI]; c.fillStyle = C.orange; disc(c, px(q.x), py(q.y), 6); c.fill(); txt(c, 'OUT', px(q.x) + (q.x > 120 ? -36 : 10), py(q.y) + 12, C.orange, 12); }
    c.strokeStyle = C['stage-ink']; c.globalAlpha = .35; c.lineWidth = 1; c.beginPath(); c.moveTo(px(80), IY); c.lineTo(px(80), IY + 120 * IS); c.stroke(); c.globalAlpha = 1;
    c.restore();
    c.strokeStyle = C.line; c.lineWidth = 1.5; rr(c, IX, IY, 160 * IS, 120 * IS, 6); c.stroke();
    const mode = cam.tight ? 'tight turn: angle only, ×2, base 10' : cam.side ? 'side out: angle ×2' : 'normal: angle + offset';
    txt(c, mode, IX, IY + 120 * IS + 18, cam.tight ? C.orange : C['stage-ink'], 12);
    txt(c, 'blue dot = IN  ·  orange = OUT', IX, IY + 120 * IS + 38, C.muted, 12);
    txt(c, 'orange edges = tight-turn zone', IX, IY + 120 * IS + 56, C.muted, 12);

    const e = cam.err;
    set($('#lf-err'), (e < 125 ? '← ' : '') + e + (e > 129 ? ' →' : ''));
    set($('#lf-ang'), (cam.ang >= 0 ? '+' : '−') + Math.abs(cam.ang).toFixed(0) + '°');
    set($('#lf-lr'), Math.round(out.L) + ' / ' + Math.round(out.R));
    set($('#lf-base'), String(out.base)); cls($('#lf-base'), 'v' + (out.base < 70 ? ' no' : ''));
  });
}

/* =====================================================================
   9 · COMMAND FILTER — the course scrolls under the camera; every frame is voted on in a 15-slot ring buffer
   ===================================================================== */
{
  // FEAT_* codes from config.h
  const CAT = {
    none:   { name: 'line',      col: () => C.line },
    red:    { name: 'red',       col: () => C['evac-red'],   thr: 5, cmd: 2 },
    silver: { name: 'silver',    col: () => C.metal,         thr: 4, cmd: 3 },
    gl:     { name: 'green L',   col: () => C['evac-green'], thr: 4, cmd: 7 },
    gr:     { name: 'green R',   col: () => C['evac-green'], thr: 4, cmd: 8 },
    gb:     { name: 'both green', col: () => C['evac-green'], cmd: 1 },
    lost:   { name: 'line lost', col: () => C.ink,           thr: 3, cmd: 4 }
  };
  const BARS = ['red', 'silver', 'gl', 'gr', 'lost'];
  const GLITCH = ['red', 'silver', 'gl', 'gr', 'lost'];
  // the course, in mm along the line; it loops
  const SEG = [['line', 200], ['gl', 36], ['line', 170], ['gr', 36], ['line', 170], ['gb', 36], ['line', 170],
               ['lost', 100], ['line', 170], ['silver', 40], ['line', 170], ['red', 90], ['line', 160]];
  const LEN = SEG.reduce((a, s) => a + s[1], 0), STEP = 4, SCAN = 75;   // 4 mm per frame; scan row 75 mm ahead of the frame's bottom edge
  const at = d => { d = ((d % LEN) + LEN) % LEN; let x = 0; for (const s of SEG){ if (d < x + s[1]) return { t: s[0], a: x, b: x + s[1] }; x += s[1]; } return { t: 'line', a: 0, b: 0 }; };
  const nIn = $('#v-noise'), FOLLOW = 'Following the line with the PID';
  let ring = new Array(15).fill(null), head = 0, acc = 0, pos = 0, state = 'LINE_FOLLOW', action = FOLLOW, hold = 0, cool = 0, wrong = 0, last = 'none yet', glitch = false, moving = true;
  const count = () => { const n = { none: 0, red: 0, silver: 0, gl: 0, gr: 0, lost: 0, gb: 0 };
    ring.forEach(f => { if (!f) return; if (f === 'gb'){ n.gl++; n.gr++; n.gb++; } else n[f]++; }); return n; };
  const clear = () => { ring.fill(null); };
  const isU = n => (n.gl >= 5 && n.gr >= 2) || (n.gr >= 5 && n.gl >= 2) || (n.gl >= 3 && n.gr >= 3);
  function fire(cat, truth){
    const k = CAT[cat]; last = k.cmd + ' · ' + (cat === 'gb' ? 'U-turn' : k.name); if (cat !== truth) wrong++;
    if (cat === 'gl' || cat === 'gr'){ action = 'cmd ' + k.cmd + ' · green turn: forward 52 mm, turn ' + (cat === 'gl' ? '−90°' : '+90°') + ', last 35° until centred'; hold = 1.6; cool = 3; clear(); }
    else if (cat === 'gb'){ action = 'cmd 1 · both green: 180° spin, then find the line again'; hold = 1.6; cool = 3; clear(); }
    else if (cat === 'red'){ state = 'STALLED_RED'; action = 'cmd 2 · red tile: motors off, end of the run'; moving = false; hold = 2.6; }
    else if (cat === 'silver'){ state = 'EVAC_ENTRY'; action = 'cmd 3 · silver tape: entering the evacuation zone'; hold = 2.6; clear(); }
    else { state = 'LINE_GAP'; action = 'cmd 4 · line lost: gap routine, drive straight'; }
  }
  function step(){
    if (moving) pos += STEP;
    const truth = at(pos + SCAN).t, noise = +nIn.value / 100;
    const tcat = truth === 'line' ? 'none' : truth;
    glitch = Math.random() < noise;
    let f = tcat;
    if (glitch){ const opts = GLITCH.filter(g => g !== tcat); f = opts[Math.floor(Math.random() * opts.length)]; }
    ring[head] = f; head = (head + 1) % 15;   // overwrite the oldest slot, move the write head
    const n = count();
    if (cool > 0) cool -= .1;
    if (hold > 0){ hold -= .1; if (hold <= 0){
        if (state === 'STALLED_RED'){ pos = 0; moving = true; clear(); action = 'Course restarts'; }
        else action = FOLLOW;
        if (state !== 'LINE_GAP') state = 'LINE_FOLLOW'; }
      return; }
    if (state === 'LINE_FOLLOW'){
      if (n.red >= 5) fire('red', tcat);
      else if (n.silver >= 4) fire('silver', tcat);
      else if (cool <= 0 && isU(n)) fire('gb', tcat);
      else if (cool <= 0 && n.gl >= 4) fire('gl', tcat);
      else if (cool <= 0 && n.gr >= 4) fire('gr', tcat);
      else if (n.lost >= 3) fire('lost', tcat);
    } else if (state === 'LINE_GAP'){ if (n.lost < 3){ state = 'LINE_FOLLOW'; action = 'Line found again, back to the PID'; } }
  }
  demo('demo-vote', 720, 430, (c, t, dt) => {
    if (dt > 0){ acc += dt; while (acc >= .1){ acc -= .1; step(); } }
    const n = count(), newest = ring[(head + 14) % 15];
    set($('#v-noise-o'), nIn.value + '%');

    // camera frame: the course scrolls down as the robot drives forward
    const fx = 16, fy = 40, fw = 150, fh = 150, y = d => fy + fh - (d - pos);
    txt(c, 'camera · driving ↑', fx, 22, C.muted, 13);
    c.save(); rr(c, fx, fy, fw, fh, 8); c.clip();
    c.fillStyle = C.tile; c.fillRect(fx, fy, fw, fh);
    const lx = fx + 62, lw = 26;
    c.fillStyle = C.tape;
    for (let k = -1; k <= 1; k++){ let x = 0; for (const s of SEG){ const a = x + k * LEN, b = a + s[1]; x += s[1];
      if (s[0] !== 'lost' && b > pos - 4 && a < pos + fh + 4) c.fillRect(lx, y(b) - .5, lw, s[1] + 1); } }
    // features, drawn at their place on the course
    for (let k = -1; k <= 1; k++){
      let x = 0; for (const s of SEG){ const a = x + k * LEN, b = a + s[1]; x += s[1];
        if (b < pos - 10 || a > pos + fh + 10) continue;
        if (s[0] === 'gl' || s[0] === 'gr' || s[0] === 'gb'){
          c.fillStyle = C.tape; c.fillRect(fx, y(b) - 4, fw, 22);                 // the crossing line just past the squares
          c.fillStyle = C['evac-green'];
          if (s[0] !== 'gr') c.fillRect(lx - 30, y(b) + 22, 26, 26);              // square on the left of the line, before the crossing
          if (s[0] !== 'gl') c.fillRect(lx + lw + 4, y(b) + 22, 26, 26);
        }
        if (s[0] === 'red'){ c.fillStyle = C['evac-red']; c.fillRect(fx, y(b), fw, s[1]); }
        if (s[0] === 'silver'){ const g = c.createLinearGradient(fx, 0, fx + fw, 0); g.addColorStop(0, '#9ea4ad'); g.addColorStop(.5, '#eef0f3'); g.addColorStop(1, '#9ea4ad'); c.fillStyle = g; c.fillRect(fx, y(b), fw, s[1]); }
      } }
    // scan row
    const sy = y(pos + SCAN); c.strokeStyle = C.orange; c.lineWidth = 1.5; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(fx, sy); c.lineTo(fx + fw, sy); c.stroke(); c.setLineDash([]);
    if (glitch && newest){ c.globalAlpha = .45; c.fillStyle = CAT[newest].col(); c.fillRect(fx, sy - 10, fw, 20); c.globalAlpha = 1; }
    c.restore();
    c.strokeStyle = glitch ? C.bad : C.line; c.lineWidth = glitch ? 3 : 1.5; rr(c, fx, fy, fw, fh, 8); c.stroke();
    if (newest) txt(c, 'scan row reads: ' + CAT[newest].name + (glitch ? ' (bad frame)' : ''), fx, fy + fh + 16, glitch ? C.bad : C.ink, 12);

    // votes against thresholds (a both-green frame counts for L and R)
    txt(c, 'votes', 200, 22, C.muted, 13); txt(c, 'have / need', 704, 22, C.muted, 12, 'right');
    BARS.forEach((cat, i) => { const yy = 50 + i * 27, k = CAT[cat], v = n[cat], met = v >= k.thr, bx = 300, u = 22;
      txt(c, k.name, 200, yy, C.ink, 12);
      c.fillStyle = C.line; rr(c, bx, yy - 7, 15 * u, 14, 4); c.fill();
      if (v){ c.globalAlpha = met ? 1 : .6; c.fillStyle = k.col(); rr(c, bx, yy - 7, v * u, 14, 4); c.fill(); c.globalAlpha = 1; }
      c.fillStyle = C.ink; c.fillRect(bx + k.thr * u - 1, yy - 11, 2, 22);
      txt(c, v + ' / ' + k.thr, 704, yy, met ? C.ink : C.muted, 12, 'right'); });
    txt(c, 'U-turn: both greens build up (5 + 2, or 3 + 3)', 200, 50 + 5 * 27, isU(n) ? C.ink : C.muted, 12);

    // ring buffer drawn as the array it is in memory: 15 fixed slots, a write head that wraps back to slot 0
    const ax = 16, ay = 264, gap = 4, cw = (688 - 14 * gap) / 15, ch = 30, nw = (head + 14) % 15;
    txt(c, 'ring buffer · last 15 frames (array in memory)', ax, ay - 36, C.muted, 13);
    for (let k = 0; k < 15; k++){
      const x = ax + k * (cw + gap), f = ring[k];
      rr(c, x, ay, cw, ch, 4);
      if (f){ c.fillStyle = CAT[f].col(); c.fill(); } else { c.strokeStyle = C.line; c.lineWidth = 1; c.stroke(); }
      if (k === nw && f){ c.strokeStyle = C.ink; c.lineWidth = 2.5; rr(c, x, ay, cw, ch, 4); c.stroke(); }
      if (k === head){ c.setLineDash([3, 3]); c.strokeStyle = C.orange; c.lineWidth = 2; rr(c, x - 2, ay - 2, cw + 4, ch + 4, 5); c.stroke(); c.setLineDash([]); }
      if (f === 'gl' || f === 'gr' || f === 'gb') txt(c, f === 'gl' ? 'L' : f === 'gr' ? 'R' : 'LR', x + cw / 2, ay + ch / 2, '#FFFFFF', 12, 'center');
      txt(c, String(k), x + cw / 2, ay + ch + 12, C.muted, 10, 'center');
    }
    const hx = ax + head * (cw + gap) + cw / 2; c.fillStyle = C.orange;
    c.beginPath(); c.moveTo(hx, ay - 4); c.lineTo(hx - 6, ay - 13); c.lineTo(hx + 6, ay - 13); c.closePath(); c.fill();
    txt(c, 'write head: overwrites the oldest', Math.min(Math.max(hx, 110), 610), ay - 21, C.orange, 11, 'center');
    const lx2 = ax + 14 * (cw + gap) + cw / 2, fx0 = ax + cw / 2, wy = ay + ch + 22;
    c.strokeStyle = C.muted; c.lineWidth = 1.2; c.setLineDash([4, 3]);
    c.beginPath(); c.moveTo(lx2, ay + ch + 16); c.lineTo(lx2, wy); c.lineTo(fx0, wy); c.lineTo(fx0, ay + ch + 16); c.stroke(); c.setLineDash([]);
    c.fillStyle = C.muted; c.beginPath(); c.moveTo(fx0, ay + ch + 15); c.lineTo(fx0 - 4, ay + ch + 21); c.lineTo(fx0 + 4, ay + ch + 21); c.closePath(); c.fill();
    txt(c, 'after 14, back to 0', 360, wy + 11, C.muted, 11, 'center');

    // state
    ['LINE_FOLLOW', 'STALLED_RED', 'EVAC_ENTRY', 'LINE_GAP'].forEach((s, i) => { const x = 16 + i * 174, w = 162, on = s === state;
      rr(c, x, 354, w, 30, 15); if (on){ c.fillStyle = C.ink; c.fill(); } else { c.strokeStyle = C.line; c.lineWidth = 1.5; c.stroke(); }
      txt(c, s, x + w / 2, 369, on ? C.surface : C.muted, 12, 'center'); });
    txt(c, action, 16, 412, C.ink, 13);

    set($('#v-cmd'), last); set($('#v-state'), state);
    set($('#v-wrong'), String(wrong)); cls($('#v-wrong'), 'v ' + (wrong ? 'no' : 'ok'));
  });
}

/* =====================================================================
   10 · QUANTIZATION RESULTS — numbers from the team's test reports
   ===================================================================== */
{
  const Q = [
    { fam: 'anchor', name: 'AI Cube export', how: 'Kld u8/u8', mb: '1.35', r05: .026, r4: 0, bsi: .022 },
    { fam: 'anchor', name: 'MixQuant, best of four', how: 'u8 + up to 126 int16 layers', mb: '1.3–1.5', r05: .11, r4: .01, bsi: .02, note: 'upper bounds across four variants' },
    { fam: 'anchor', name: 'QAT distillation', how: '400 steps + Squant, Kld u8/u8', mb: '1.35', r05: .276, r4: .184, bsi: .006 },
    { fam: 'anchor', name: 'Float reference', how: 'not quantized', mb: '3.98', r05: .987, r4: .987, bsi: .532 },
    { fam: 'yolo', name: 'Squant', how: 'Kld u8/u8', mb: '6.4', r05: 1, r4: .909, bsi: .714 },
    { fam: 'yolo', name: 'MixQuant', how: 'u8 + selective int16', mb: '2.9', r05: 1, r4: .970, bsi: .716 },
    { fam: 'yolo', name: '128 calibration images', how: 'Squant, Kld u8/u8', mb: '3.1', r05: .970, r4: .909, bsi: .712 },
    { fam: 'yolo', name: '74 calibration images', how: 'Squant, Kld u8/u8', mb: '3.1', r05: 1, r4: .970, bsi: .704 },
    { fam: 'yolo', name: 'int16 activations', how: 'uint8 weights + Squant', mb: '3.4', r05: 1, r4: .970, bsi: .732, best: true },
    { fam: 'yolo', name: 'Float reference', how: 'not quantized', mb: '11.6', r05: 1, r4: .970, bsi: .729 }
  ];
  const DEF = {
    bsi: 'Best-box IoU measures the overlap between each labelled object and the highest-scoring box of its class.',
    r4: 'Recall at IoU ≥ 0.5, counting only boxes the model scores 0.4 or higher.',
    r05: 'Recall at IoU ≥ 0.5, counting boxes the model scores 0.05 or higher.'
  };
  const rows = $('#q-rows');
  const table = $('#q-table');
  const format = (sample, key) => (sample.note ? '≤ ' : '') + sample[key].toFixed(3);
  for (const [family, title] of [['anchor', 'Anchor-based detector'], ['yolo', 'YOLOv8n']]) {
    const group = document.createElement('h3');
    group.className = 'qgrp';
    group.textContent = title;
    rows.append(group);
    for (const [index, sample] of Q.entries()) {
      if (sample.fam !== family) continue;
      const row = document.createElement('div');
      row.className = 'qrow';
      row.dataset.index = index;
      row.innerHTML = '<div class="qname"></div><svg class="qtrack" viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden="true"><rect class="qbar" height="5"/></svg><span class="qval"></span>';
      const name = row.querySelector('.qname');
      name.textContent = sample.name;
      const details = document.createElement('small');
      details.textContent = sample.how + ' · ' + sample.mb + ' MB';
      name.append(details);
      rows.append(row);
    }
  }
  table.innerHTML = '<caption>Validation on 50 images. For the four anchor-based MixQuant variants, values are upper bounds.</caption><thead><tr><th>Model</th><th>Quantization</th><th>Size (MB)</th><th>Best-box IoU</th><th>Recall at score ≥ 0.4</th><th>Recall at score ≥ 0.05</th></tr></thead><tbody></tbody>';
  for (const sample of Q) {
    const row = table.tBodies[0].insertRow();
    const family = sample.fam === 'yolo' ? 'YOLOv8n' : 'Anchor-based';
    const model = document.createElement('th');
    model.scope = 'row';
    model.textContent = family + ' · ' + sample.name;
    row.append(model);
    for (const value of [sample.how, sample.mb, format(sample, 'bsi'), format(sample, 'r4'), format(sample, 'r05')]) {
      row.insertCell().textContent = value;
    }
  }
  const update = () => {
    const metric = document.querySelector('input[name="q-m"]:checked').value;
    for (const row of rows.querySelectorAll('.qrow')) {
      const sample = Q[row.dataset.index];
      row.querySelector('.qbar').setAttribute('width', 100 * sample[metric]);
      row.querySelector('.qval').textContent = format(sample, metric);
    }
    set($('#q-def'), DEF[metric]);
  };
  $('#demo-quant').addEventListener('change', update);
  update();
}

/* ---------- boot ---------- */
readColors();
demos.forEach(d => d.fit());
if (window.ResizeObserver) {
  const byCanvas = new Map(demos.map(d => [d.cv, d]));
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) byCanvas.get(entry.target).fit();
  });
  demos.forEach(d => observer.observe(d.cv));
}
else window.addEventListener('resize', () => demos.forEach(d => d.fit()));
if (window.IntersectionObserver){
  const io = new IntersectionObserver(es => es.forEach(e => { const d = demos.find(x => x.root === e.target); if (d){ d.visible = e.isIntersecting; if (e.isIntersecting) d.dirty = true; } }), { rootMargin: '120px' });
  demos.forEach(d => io.observe(d.root));
}
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => demos.forEach(d => { d.dirty = true; }));
let last = performance.now();
function frame(now){
  const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
  for (const d of demos){
    if (!d.visible || (!d.playing && !d.dirty)) continue;
    if (d.playing) d.t += dt;
    const c = d.ctx; c.setTransform(d.scale, 0, 0, d.scale, 0, 0); c.clearRect(0, 0, d.W, d.H);
    try { d.draw(c, d.t, d.playing ? dt : 0, d); } catch (err){ console.error(d.root.id, err); }
    d.dirty = false;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();

/* ---------- Highlights: a hand-drawn line from each key to its part on the robot ---------- */
(() => {
'use strict';
const map = document.querySelector('.map');
if (!map) return;
const svg = map.querySelector('.map-lines');
const items = Array.from(map.querySelectorAll('.map-item'));
const pinOf = item => map.querySelector('.' + item.dataset.pin);
const paths = items.map(() => svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'path')));
const wide = window.matchMedia('(min-width: 981px)');
const f = n => n.toFixed(1);

function draw(){
  if (!wide.matches) return;
  const box = map.getBoundingClientRect();
  items.forEach((item, i) => {
    const a = item.querySelector('.cap').getBoundingClientRect(), b = pinOf(item).getBoundingClientRect();
    const fromLeft = a.right < b.left;
    const sx = (fromLeft ? a.right + 16 : a.left - 16) - box.left, sy = a.top + a.height / 2 - box.top;
    const ex = b.left + b.width / 2 - box.left, ey = b.top + b.height / 2 - box.top;
    const ang = Math.atan2(ey - sy, ex - sx), rim = b.width / 2 + 4;
    const tx = ex - Math.cos(ang) * rim, ty = ey - Math.sin(ang) * rim;
    const dx = tx - sx, dy = ty - sy;
    // Leave the key level, sag a little like a pen stroke, then turn in to the pin.
    const sag = Math.min(22, Math.hypot(dx, dy) * .07);
    paths[i].setAttribute('d', `M ${f(sx)} ${f(sy)} C ${f(sx + dx * .45)} ${f(sy + sag)}, ${f(sx + dx * .8)} ${f(ty - dy * .25 + sag * .5)}, ${f(tx)} ${f(ty)}`);
  });
}
new ResizeObserver(draw).observe(map);
wide.addEventListener('change', draw);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);

// Pointing at a key, its links or its pin lights up all three.
items.forEach((item, i) => {
  const cap = item.querySelector('.cap'), pin = pinOf(item);
  const on = state => { cap.classList.toggle('is-on', state); pin.classList.toggle('is-on', state); paths[i].classList.toggle('is-on', state); };
  for (const el of [item, pin]) {
    el.addEventListener('pointerenter', () => on(true));
    el.addEventListener('pointerleave', () => on(false));
    el.addEventListener('focusin', () => on(true));
    el.addEventListener('focusout', () => on(false));
  }
});
})();
