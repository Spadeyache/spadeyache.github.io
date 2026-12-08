(() => {
'use strict';
const $ = s => document.querySelector(s), PI = Math.PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

/* ================= physics core (toy model, for intuition) =================
   Units: cm, s. Grip budgets and forces are normalised so a tire on flat ground
   has budget 1.0 (total robot weight = 4 budgets).                              */
const GEO = { a: 7, b: 8.5, h: 6, L: 14, W: 17, cam: 12 };
const WHEELS = [['FL', 7, -8.5], ['FR', 7, 8.5], ['BL', -7, -8.5], ['BR', -7, 8.5]]; // x forward, z right

// sf = sine of nose-up angle, sr = sine of right-side-up angle, ny = cos of total tilt
function budgets(sf, sr, ny){
  const base = ny / 4, tf = sf * GEO.h / (2 * GEO.L), tr = sr * GEO.h / (2 * GEO.W);
  const N = { FL: base - tf + tr, FR: base - tf - tr, BL: base + tf + tr, BR: base + tf - tr };
  const B = {}; for (const k in N) B[k] = Math.max(.04, N[k] / .25);
  return B;
}
// friction circle: what is left for holding sideways after pushing with force F
const holdOf = (B, F) => Math.abs(F) >= B ? 0 : Math.sqrt(B * B - F * F);
// the turning axis sits toward the axle that can hold sideways best (saturating blend)
function axisOf(C){
  const cf = C.FL + C.FR, cr = C.BL + C.BR;
  if (cf + cr < 1e-6) return 0;
  return GEO.a * Math.tanh(3 * (cf - cr) / (cf + cr));
}
/* Split each side's force between its front and rear motor.
   mode 'tank'  : same power front and rear, nothing capped (tires may spin)
   mode 'model' : lever 1 caps each motor at what its tire can use;
                  lever 2 picks the front/rear split that puts the axis nearest pTarget */
function allocate(mode, SL, SR, B, pTarget){
  const tryAlpha = (al, cap) => {
    const F = { FL: al * SL, BL: (1 - al) * SL, FR: al * SR, BR: (1 - al) * SR };
    let lost = 0; const spin = {}, A = {}, C = {};
    for (const k in F){
      let f = F[k];
      if (cap){ const m = .92 * B[k]; if (Math.abs(f) > m){ lost += Math.abs(f) - m; f = Math.sign(f) * m; } F[k] = f; }
      spin[k] = Math.abs(f) > B[k];
      A[k] = spin[k] ? Math.sign(f) * B[k] * .8 : f;      // a spinning tire pushes less
      C[k] = spin[k] ? 0 : holdOf(B[k], f);
    }
    return { al, F, A, C, spin, p: axisOf(C), lost };
  };
  if (mode === 'tank') return tryAlpha(.5, false);
  const aLoad = (B.FL + B.FR) / (B.FL + B.FR + B.BL + B.BR);
  let best = null, bestJ = 1e9;
  for (let i = 0; i <= 20; i++){
    const r = tryAlpha(i / 20, true);
    const J = Math.pow((r.p - pTarget) / GEO.a, 2) + 3 * r.lost * r.lost + .15 * Math.pow(r.al - aLoad, 2);
    if (J < bestJ){ bestJ = J; best = r; }
  }
  return best;
}

/* ================= the course ================= */
const smooth = (x, a, b) => x <= a ? 0 : x >= b ? 1 : (t => t * t * (3 - 2 * t))((x - a) / (b - a));
const DEG = Math.PI / 180;
const COURSE = {
  len: 540, up: 25, side: 20, sideUp: 8, down: 25,
  grade: s => COURSE.up * DEG * (smooth(s, 60, 74) - smooth(s, 166, 180)) + COURSE.sideUp * DEG * (smooth(s, 206, 220) - smooth(s, 316, 330)) - COURSE.down * DEG * (smooth(s, 360, 374) - smooth(s, 456, 470)),
  roll: s => -COURSE.side * DEG * (smooth(s, 206, 220) - smooth(s, 316, 330)),   // negative = right side lower
  kappa: s => (s > 88 && s < 122 ? 1 / 85 : 0) - (s > 126 && s < 160 ? 1 / 85 : 0) + (s > 234 && s < 306 ? 1 / 75 : 0) - (s > 382 && s < 448 ? 1 / 62 : 0),
  segs: [[0, 60, 'flat'], [60, 180, 'climb'], [180, 206, 'flat'], [206, 330, 'side slope'], [330, 360, 'flat'], [360, 470, 'descent'], [470, 540, 'flat']]
};
function buildCourse(){
  const n = COURSE.len + 1, X = new Float64Array(n), Z = new Float64Array(n), TH = new Float64Array(n), H = new Float64Array(n), G = new Float64Array(n), R = new Float64Array(n);
  let x = 0, z = 0, th = 0, hgt = 0;
  for (let i = 0; i < n; i++){
    X[i] = x; Z[i] = z; TH[i] = th; H[i] = hgt; G[i] = Math.tan(COURSE.grade(i)); R[i] = Math.tan(COURSE.roll(i));
    th += COURSE.kappa(i + .5); x += Math.cos(th); z += Math.sin(th); hgt += Math.tan(COURSE.grade(i + .5));
  }
  return { n, X, Z, TH, H, G, R };
}
// nearest centreline sample to (x,z), searching around a hint
function project(cs, x, z, hint){
  let best = hint, bd = 1e18;
  const lo = Math.max(0, hint - 40), hi = Math.min(cs.n - 1, hint + 40);
  for (let i = lo; i <= hi; i++){ const dx = x - cs.X[i], dz = z - cs.Z[i], d = dx * dx + dz * dz; if (d < bd){ bd = d; best = i; } }
  const th = cs.TH[best], d = -(x - cs.X[best]) * Math.sin(th) + (z - cs.Z[best]) * Math.cos(th);   // + = right of the line
  return { i: best, d };
}
// terrain gradient (plan x,z) at sample i, lateral offset d
function gradAt(cs, i){
  const th = cs.TH[i], tx = Math.cos(th), tz = Math.sin(th), rx = -tz, rz = tx;
  return { gx: cs.G[i] * tx + cs.R[i] * rx, gz: cs.G[i] * tz + cs.R[i] * rz };
}
const heightAt = (cs, i, d) => cs.H[i] + d * cs.R[i];

/* ================= a line-following robot ================= */
const CTRL = { v: 24, kp: 1.6, kd: .02, lat: .05, kD: .32, Ds: .35, R0: .2, kv: .04, g: 260, kg: 16, ksl: 34, hold: .5 };
function makeBot(cs, mode){
  const i0 = 8;
  return { mode, cs, x: cs.X[i0], z: cs.Z[i0], psi: cs.TH[i0], v: CTRL.v * .6, w: 0, si: i0, ci: i0 + 12, eHist: [], eF: 0, eD: 0, lost: 0, lostEvents: [], t: 0,
    st: null, p: 0, done: false, lostTimer: 0, offline: 0, maxE: 0 };
}
function stepBot(bot, dt){
  const cs = bot.cs, f = [Math.cos(bot.psi), Math.sin(bot.psi)], r = [-f[1], f[0]];
  const pr = project(cs, bot.x, bot.z, bot.si); bot.si = pr.i;
  // terrain under the robot
  const g = gradAt(cs, pr.i), sF = g.gx * f[0] + g.gz * f[1], sR = g.gx * r[0] + g.gz * r[1];
  const nrm = 1 / Math.sqrt(1 + g.gx * g.gx + g.gz * g.gz);
  const sinF = sF * nrm, sinR = sR * nrm;       // small-angle-safe sines of the robot's pitch and roll
  const B = budgets(sinF, sinR, nrm);
  // camera: where is the line?
  const cx = bot.x + GEO.cam * f[0], cz = bot.z + GEO.cam * f[1];
  const pc = project(cs, cx, cz, bot.ci); bot.ci = pc.i;
  const lx = cs.X[pc.i], lz = cs.Z[pc.i], e = (lx - cx) * r[0] + (lz - cz) * r[1];   // + = line to the right
  bot.e = e; bot.maxE = Math.max(bot.maxE, Math.abs(e));
  bot.eHist.push(e); const lagN = Math.round(CTRL.lat / dt); while (bot.eHist.length > lagN + 1) bot.eHist.shift();
  const eL = bot.eHist[0];
  const prevF = bot.eF; bot.eF = eL; bot.eD = .8 * bot.eD + .2 * (eL - prevF) / dt;
  const seen = Math.abs(eL) < 9;
  let wCmd;
  if (seen){ wCmd = CTRL.kp * eL + CTRL.kd * bot.eD; bot.lostTimer = 0; }
  else { wCmd = bot.lastCmd || 0; bot.lostTimer += dt; }
  wCmd = Math.max(-3, Math.min(3, wCmd)); bot.lastCmd = wCmd;
  // forces: thrust to hold speed against gravity, plus the steering difference
  const T = 4 * sinF + CTRL.R0 + CTRL.kv * (CTRL.v - bot.v), D = CTRL.kD * wCmd + CTRL.Ds * Math.tanh(wCmd / .4);
  const SL = T / 2 + D, SR = T / 2 - D;
  const st = allocate(bot.mode, SL, SR, B, 0); bot.st = st; bot.B = B; bot.sinF = sinF; bot.sinR = sinR;
  // yaw from what the tires actually delivered, plus gravity swinging the free end downhill
  const Dach = ((st.A.FL + st.A.BL) - (st.A.FR + st.A.BR)) / 2;
  const dEff = Dach - CTRL.Ds * Math.tanh(wCmd / .4) * Math.min(1, Math.abs(Dach) / (Math.abs(D) + 1e-6));
  const gR = -sinR;                                   // gravity along robot-right (+ = pulled right)
  let w = dEff / CTRL.kD + CTRL.kg * (st.p / GEO.a) * (-gR);
  bot.w = w; bot.p = st.p;
  // speed
  const net = (st.A.FL + st.A.FR + st.A.BL + st.A.BR) - 4 * sinF - CTRL.R0;
  bot.v = Math.max(0, Math.min(70, bot.v + CTRL.g * net / 4 * dt));
  // sideways: rotation about the axis moves the centre, and weak grip lets gravity slide it
  let vr = -w * st.p;
  const hold = CTRL.hold * (st.C.FL + st.C.FR + st.C.BL + st.C.BR), need = 4 * Math.abs(gR);
  bot.slide = hold < need ? CTRL.ksl * (need - hold) * Math.sign(gR) : 0;
  vr += bot.slide;
  bot.psi += w * dt;
  bot.x += (f[0] * bot.v + r[0] * vr) * dt; bot.z += (f[1] * bot.v + r[1] * vr) * dt;
  bot.t += dt;
  // off the line for good: put it back and remember where
  if (Math.abs(pr.d) > 22 || bot.lostTimer > 1.2){
    bot.lostEvents.push({ i: pr.i, x: bot.x, z: bot.z }); bot.lost++;
    const j = Math.min(cs.n - 1, pr.i + 4); bot.x = cs.X[j]; bot.z = cs.Z[j]; bot.psi = cs.TH[j]; bot.si = j; bot.ci = j + 12; bot.eHist = []; bot.lostTimer = 0; bot.eD = 0;
  }
  if (pr.i >= cs.n - 20) bot.done = true;
  bot.s = pr.i; bot.d = pr.d;
  return bot;
}


// The diagram uses the same palette for its 3D materials and its HTML legend.
const style = getComputedStyle(document.documentElement);
const TK = {};
for (const key of ['stage', 'floor', 'grid', 'side', 'tape', 'ink', 'muted', 'surface', 'line', 'body', 'tank', 'tire', 'hub', 'grip', 'push', 'slip', 'axis', 'path', 'ref', 'base']) {
  TK[key] = style.getPropertyValue('--' + key).trim();
}
function tm(material, key, property = 'color') {
  material[property].set(TK[key]);
  return material;
}

function createRenderer(stage) {
  const canvas = stage.querySelector('canvas');
  const options = { antialias: true, alpha: false };
  try {
    if (window.THREE) {
      const context = canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
      if (context) return new THREE.WebGLRenderer({ canvas, context, antialias: true });
    }
  } catch (error) {
    // Browsers may deny context creation when no GPU is available.
  }
  stage.classList.add('no-webgl');
  canvas.removeAttribute('tabindex');
  const message = document.createElement('p');
  message.className = 'nogl';
  message.textContent = stage.id === 's1'
    ? 'The 3D view needs WebGL. Use the eight steps below to follow the model.'
    : 'The 3D run needs WebGL. The chart below shows the completed simulated run.';
  stage.append(message);
  return null;
}

/* ---------------- tiny orbit: drag, arrow keys, double-click to reset ---------------- */
function orbit(el, st){
  let drag = null;
  el.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, az: st.az, el: st.el }; try { el.setPointerCapture(e.pointerId); } catch (_){} });
  el.addEventListener('pointermove', e => { if (!drag) return; st.az = drag.az + (e.clientX - drag.x) * .008; st.el = clamp(drag.el + (e.clientY - drag.y) * .006, .08, 1.45); st.touched = true; });
  const end = () => { drag = null; }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('dblclick', () => { st.touched = false; if (st.reset) st.reset(); });
  el.addEventListener('keydown', e => { const k = e.key; if (k === 'Home') { st.touched = false; st.reset(); e.preventDefault(); return; } else if (k === 'ArrowLeft') st.az -= .12; else if (k === 'ArrowRight') st.az += .12; else if (k === 'ArrowUp') st.el = clamp(st.el + .08, .08, 1.45); else if (k === 'ArrowDown') st.el = clamp(st.el - .08, .08, 1.45); else return; st.touched = true; e.preventDefault(); });
}
function placeCam(cam, t, az, el, dist){ cam.position.set(t.x + dist * Math.cos(el) * Math.cos(az), t.y + dist * Math.sin(el), t.z + dist * Math.cos(el) * Math.sin(az)); cam.lookAt(t); }
const ease = (cur, tgt, dt, rate) => cur + (tgt - cur) * (1 - Math.exp(-dt * rate));

/* ---------------- the robot and its overlays ----------------
   Body x forward, z right, ground at y = 0. With xray on, the ground overlays draw on top of
   everything and the body turns see-through, so the circles under the robot stay readable. */
const R0 = 5.2;   // cm of circle radius per unit of grip budget
function overlayMat(key, xray, opacity){ const m = new THREE.MeshBasicMaterial({ transparent: true, opacity: opacity == null ? 1 : opacity, depthWrite: false, depthTest: !xray, side: THREE.DoubleSide }); return tm(m, key); }
function makeArrow(key, xray, width){
  const g = new THREE.Group(), inner = new THREE.Group(), mat = overlayMat(key, xray, 1); g.add(inner);
  const shaftG = new THREE.PlaneGeometry(1, width || 1.1); shaftG.rotateX(-PI / 2); shaftG.translate(.5, 0, 0);
  const sh = new THREE.Shape(); sh.moveTo(0, -1.6); sh.lineTo(2.6, 0); sh.lineTo(0, 1.6); sh.lineTo(0, -1.6);
  const headG = new THREE.ShapeGeometry(sh); headG.rotateX(-PI / 2);
  const shaft = new THREE.Mesh(shaftG, mat), head = new THREE.Mesh(headG, mat); inner.add(shaft, head); shaft.renderOrder = head.renderOrder = 14;
  return { g, mat, set(len){ const L = Math.abs(len); g.visible = L > .6; shaft.scale.x = Math.max(.01, L - 2.6); head.position.x = Math.max(0, L - 2.6); inner.rotation.y = len < 0 ? PI : 0; } };
}
function makeRobot(bodyKey, xray, beamH){
  const g = new THREE.Group();
  const std = (key, o) => tm(new THREE.MeshStandardMaterial(Object.assign({ roughness: .62, metalness: .04 }, o || {})), key);
  const shell = [std('tire', { roughness: .8 }), std(bodyKey), std('tire', { roughness: .8 })];
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(21, 2.2, 11), shell[0]); chassis.position.y = 4.4;
  const upper = new THREE.Mesh(new THREE.BoxGeometry(15, 4.2, 10.4), shell[1]); upper.position.set(-1, 7.6, 0);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(9, .7, 7), shell[2]); deck.position.set(-2, 10, 0);
  const camBox = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.4, 3.6), shell[0]); camBox.position.set(10.6, 6.4, 0);
  [chassis, upper, deck, camBox].forEach(m => { m.castShadow = true; g.add(m); });
  const wheels = WHEELS.map(([k, x, z]) => {
    const mat = std('tire', { roughness: .85 }); mat.emissive = new THREE.Color(0x000000);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 2.6, 28), mat); w.position.set(x, 3.2, z); w.rotation.set(PI / 2, 0, 0); w.castShadow = true;
    w.add(new THREE.Mesh(new THREE.BoxGeometry(.8, 2.75, 5), std('hub'))); g.add(w);
    const motor = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.4, 2.2), shell[0]); motor.position.set(x, 3.6, Math.sign(z) * 6.2); g.add(motor);
    return { k, x, z, mesh: w, mat, ang: 0, spin: 0 };
  });
  const ov = new THREE.Group(); g.add(ov);
  const discG = new THREE.CircleGeometry(1, 48); discG.rotateX(-PI / 2);
  const ringG = new THREE.RingGeometry(.92, 1, 64); ringG.rotateX(-PI / 2);
  const holdG = new THREE.PlaneGeometry(1, 1); holdG.rotateX(-PI / 2);
  const discMat = overlayMat('grip', xray, .18), holdMat = overlayMat('grip', xray, 1);
  const tires = wheels.map(w => {
    const disc = new THREE.Mesh(discG, discMat); disc.position.set(w.x, .12, w.z); disc.renderOrder = 11;
    const ringMat = overlayMat('grip', xray, 1);
    const ring = new THREE.Mesh(ringG, ringMat); ring.position.set(w.x, .14, w.z); ring.renderOrder = 12;
    const arrow = makeArrow('push', xray); arrow.g.position.set(w.x, .2, w.z);
    const slide = makeArrow('path', xray, .9); slide.g.position.set(w.x, .22, w.z); slide.g.rotation.y = -PI / 2;
    const hold = new THREE.Mesh(holdG, holdMat); hold.position.set(w.x, .24, w.z); hold.renderOrder = 15;
    ov.add(disc, ring, arrow.g, slide.g, hold);
    return { w, disc, ring, ringMat, arrow, slide, hold };
  });
  const axisMat = tm(new THREE.MeshBasicMaterial({ transparent: true, opacity: .92, depthWrite: false }), 'axis');
  const axis = new THREE.Group(); g.add(axis);
  const H = beamH || 22;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.38, .38, H, 12), axisMat); beam.position.y = H / 2; beam.renderOrder = 16;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.6, 16), axisMat); cap.position.y = H + 1.2; cap.renderOrder = 16;
  const aRingG = new THREE.RingGeometry(1.2, 2.3, 40); aRingG.rotateX(-PI / 2);
  const aRing = new THREE.Mesh(aRingG, overlayMat('axis', xray, 1)); aRing.position.y = .3; aRing.renderOrder = 17;
  axis.add(beam, cap, aRing);
  const camRingG = new THREE.RingGeometry(1.1, 1.8, 32); camRingG.rotateX(-PI / 2);
  const camSpot = new THREE.Mesh(camRingG, overlayMat('path', xray, 1)); camSpot.position.set(GEO.cam, .32, 0); camSpot.renderOrder = 18; g.add(camSpot);
  const ghostG = new THREE.RingGeometry(1.5, 1.95, 40); ghostG.rotateX(-PI / 2);
  const ghost = new THREE.Mesh(ghostG, overlayMat('ref', xray, 1)); ghost.position.set(0, .28, 0); ghost.renderOrder = 13; g.add(ghost);
  const leverG = new THREE.PlaneGeometry(1, .7); leverG.rotateX(-PI / 2);
  const lever = new THREE.Mesh(leverG, overlayMat('axis', xray, .9)); lever.position.y = .26; lever.renderOrder = 13; g.add(lever);
  const r = { g, wheels, tires, axis, camSpot, ghost, lever, pVis: 0, shell };
  r.see = clear => shell.forEach(m => { m.transparent = clear; m.opacity = clear ? .38 : 1; m.depthWrite = !clear; });
  r.show = (B, st, o) => {
    tires.forEach(t => {
      const k = t.w.k, b = B ? B[k] : 1, spin = !!(st && st.spin[k]), F = st ? st.F[k] : 0, C = st ? st.C[k] : b;
      t.disc.visible = t.ring.visible = !!o.discs;
      t.disc.scale.set(R0 * b, 1, R0 * b); t.ring.scale.set(R0 * b, 1, R0 * b);
      t.ringMat.color.set(spin ? TK.slip : TK.grip);
      t.arrow.mat.color.set(spin ? TK.slip : TK.push);
      t.arrow.set(o.arrows ? R0 * F : 0);
      t.hold.visible = !!o.holds && C > .03; t.hold.position.x = t.w.x + R0 * F; t.hold.scale.set(.9, 1, 2 * R0 * C);
      t.slide.set(0);
      t.w.mat.emissive.set(spin ? TK.slip : '#000000'); t.w.mat.emissiveIntensity = spin ? .6 : 0;
      t.w.spin = spin ? Math.sign(F) : 0;
    });
    axis.visible = !!o.axis; axis.position.x = r.pVis;
    ghost.visible = !!o.ghost; camSpot.visible = o.cam !== false;
    lever.visible = !!o.lever; lever.position.x = (r.pVis + GEO.cam) / 2; lever.scale.x = Math.max(.01, GEO.cam - r.pVis);
  };
  r.roll = (vL, vR, dt) => { wheels.forEach(w => { const v = (w.z < 0 ? vL : vR) + w.spin * 70; w.ang -= v * dt / 3.2; w.mesh.rotation.set(PI / 2, w.ang, 0); }); };
  return r;
}
// a flat ribbon arc on the ground, centre (cx,cz), radius r, angles -A..A (same sense as heading psi)
function makeArc(key, width, opacity, order){
  const N = 56, pos = new Float32Array((N + 1) * 6), idx = [];
  for (let i = 0; i < N; i++){ const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
  const mat = overlayMat(key, true, opacity), mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = order; mesh.frustumCulled = false;
  const dotG = new THREE.CircleGeometry(width * .95, 20); dotG.rotateX(-PI / 2);
  const dots = [0, 1].map(() => { const d = new THREE.Mesh(dotG, mat); d.renderOrder = order; mesh.add(d); return d; });
  return { mesh, set(cx, cz, r, A){ dots.forEach((d, j) => { const t = j ? A : -A; d.position.set(cx + r * Math.cos(t), .37, cz + r * Math.sin(t)); }); for (let i = 0; i <= N; i++){ const t = -A + 2 * A * i / N, c = Math.cos(t), s = Math.sin(t), o = i * 6;
      pos[o] = cx + (r - width / 2) * c; pos[o + 1] = .36; pos[o + 2] = cz + (r - width / 2) * s; pos[o + 3] = cx + (r + width / 2) * c; pos[o + 4] = .36; pos[o + 5] = cz + (r + width / 2) * s; }
      geo.attributes.position.needsUpdate = true; } };
}
function makeTrail(n, key){
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setDrawRange(0, 0);
  const line = new THREE.Line(geo, tm(new THREE.LineBasicMaterial({ transparent: true, opacity: .95 }), key));
  line.frustumCulled = false; line.renderOrder = 7;
  let count = 0;
  return { line, clear(){ count = 0; geo.setDrawRange(0, 0); },
    push(x, y, z){ if (count >= n){ pos.copyWithin(0, 3); count = n - 1; } pos[count * 3] = x; pos[count * 3 + 1] = y; pos[count * 3 + 2] = z; count++; geo.attributes.position.needsUpdate = true; geo.setDrawRange(0, count); } };
}
function lights(scene, shadow){
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7c889a, .55));
  const dir = new THREE.DirectionalLight(0xffffff, .66); dir.position.set(45, 110, 85); scene.add(dir); scene.add(dir.target);
  if (shadow){ dir.castShadow = true; dir.shadow.mapSize.set(1024, 1024); const c = dir.shadow.camera; c.left = -100; c.right = 100; c.top = 100; c.bottom = -100; c.near = 10; c.far = 420; dir.shadow.bias = -.0006; }
  return dir;
}
function fit(renderer, cam, el){ const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return false; const pr = renderer.getPixelRatio(); if (renderer.domElement.width !== Math.round(w * pr) || renderer.domElement.height !== Math.round(h * pr)) renderer.setSize(w, h, false); if (cam){ cam.aspect = w / h; cam.updateProjectionMatrix(); } return true; }

/* =====================================================================
   PART 1 · the theory, one idea per step
   ===================================================================== */
const STEPS = [
  {
    t: "Turning means sliding",
    s: "To turn in place, one side drives forward while the other reverses. The tires slide sideways around a common point, the turning axis.",
    short: "Sliding",
    leg: ["push", "slide", "axis"]
  },
  {
    t: "How much grip does a tire have?",
    s: "Each circle shows how much force a tire can carry before it slips. A tire carrying more weight has a larger circle.",
    short: "Grip",
    leg: ["disc"]
  },
  {
    t: "Slopes shift the load",
    s: "The downhill tires carry more of the robot’s weight, so their circles grow. The circles under the uphill tires shrink.",
    short: "Weight",
    leg: ["disc", "weight"]
  },
  {
    t: "The turning axis follows the load",
    s: "The downhill tires resist sideways motion while the uphill tires slide more easily. The turning point shifts toward the rear on a climb and toward the front on a descent.",
    short: "Axis",
    leg: ["disc", "axis", "flat"]
  },
  {
    t: "The camera sees a different turn",
    s: "The line camera sits at the nose. With the same steering, it swings farther on a climb and less on a descent. A controller tuned on flat ground can overshoot or lag behind the line.",
    short: "Camera",
    leg: ["axis", "lever", "path", "ref"]
  },
  {
    t: "Driving uses some of the grip",
    s: "The arrow shows the tire pushing forward. The bar shows how much grip remains to resist sliding sideways. Once the push uses all the available grip, the tire spins.",
    short: "Push and grip",
    leg: ["disc", "push", "hold", "spin"]
  },
  {
    t: "Match the power to each tire",
    s: "Equal power can spin the lightly loaded tires. The model reduces the power sent to those wheels and assigns more to the wheels that can use it.",
    short: "Match grip",
    leg: ["disc", "push", "hold", "spin"]
  },
  {
    t: "Bring the turning point back",
    s: "The wheels doing less pushing can hold more firmly sideways. On a climb the rear wheels push harder. On a descent the front wheels brake harder. The axis shifts toward the middle, bringing the camera’s path closer to its path on flat ground.",
    short: "Shift the axis",
    leg: ["disc", "push", "hold", "axis", "flat", "path", "ref"]
  }
];
const P1 = 25, SIDE = 20;   // slope angles used in Part 1, degrees
const SCEN = { flat: [0, 0, 'flat ground'], climb: [P1, 0, 'climbing ' + P1 + '°'], descent: [-P1, 0, 'descending ' + P1 + '°'], side: [0, -SIDE, 'side slope ' + SIDE + '°'] };
// camera per step: azimuth, elevation, distance, target x, and 1 = ride along with the tilted tile
const VIEW = [ [2.25, .78, 82, 1.5, 0], [2.25, .86, 80, 1.5, 0], [1.66, .3, 118, 1.5, 0], [2.05, .62, 96, 1.5, 1], [2.2, 1.08, 66, 7, 1], [2.3, 1.0, 68, 1.5, 1], [2.25, .9, 84, 1.5, 1], [2.2, 1.02, 82, 4, 1] ];
let S1 = null;
const stepRenderer = createRenderer($('#s1'));
if (stepRenderer){
  const box = $('#s1'), cv = box.querySelector('canvas');
  const renderer = stepRenderer;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(TK.stage);
  const cam = new THREE.PerspectiveCamera(34, 16 / 9, 1, 3000);
  lights(scene, true);
  // the tile: a finite slab, so its tilt reads against the background
  const slope = new THREE.Group(); scene.add(slope);
  const LX = 150, LZ = 96;
  const sideMat = tm(new THREE.MeshStandardMaterial({ roughness: 1 }), 'side'), topMat = tm(new THREE.MeshStandardMaterial({ roughness: .95 }), 'floor');
  const slab = new THREE.Mesh(new THREE.BoxGeometry(LX, 6, LZ), [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]); slab.position.y = -3; slab.receiveShadow = true; slope.add(slab);
  const gl = []; for (let x = -LX / 2; x <= LX / 2 + .1; x += 15) gl.push(x, .04, -LZ / 2, x, .04, LZ / 2); for (let z = -LZ / 2; z <= LZ / 2 + .1; z += 16) gl.push(-LX / 2, .04, z, LX / 2, .04, z);
  const gridG = new THREE.BufferGeometry(); gridG.setAttribute('position', new THREE.Float32BufferAttribute(gl, 3));
  slope.add(new THREE.LineSegments(gridG, tm(new THREE.LineBasicMaterial({}), 'grid')));
  const tapeG = new THREE.PlaneGeometry(LX, 1.9); tapeG.rotateX(-PI / 2);
  const tape = new THREE.Mesh(tapeG, tm(new THREE.MeshBasicMaterial({}), 'tape')); tape.position.y = .07; slope.add(tape);
  // level floor and a post under the tile, so the tilt reads against something level
  scene.fog = tm(new THREE.Fog(0xffffff, 240, 620), 'stage');
  const baseG = new THREE.PlaneGeometry(2400, 2400); baseG.rotateX(-PI / 2);
  const base = new THREE.Mesh(baseG, tm(new THREE.MeshStandardMaterial({ roughness: 1 }), 'base')); base.position.y = -52; base.receiveShadow = true; scene.add(base);
  const bgrid = new THREE.GridHelper(1200, 40, 0x888888, 0x888888); bgrid.position.y = -51.9; tm(bgrid.material, 'grid'); scene.add(bgrid);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(3, 4.2, 44, 20), tm(new THREE.MeshStandardMaterial({ roughness: .8 }), 'side')); post.position.y = -30; post.castShadow = true; scene.add(post);
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 40, 16), tm(new THREE.MeshStandardMaterial({ roughness: .8 }), 'side')); hinge.rotation.x = PI / 2; hinge.position.y = -8.5; scene.add(hinge);
  const rb = makeRobot('body', true, 14); slope.add(rb.g);
  const camArc = makeArc('path', 1.5, 1, 12), refArc = makeArc('ref', .75, 1, 14);
  // a ghost camera that swings with the same steering on flat ground, riding the reference arc
  const ghostCamG = new THREE.RingGeometry(1.0, 1.6, 32); ghostCamG.rotateX(-PI / 2);
  const ghostCam = new THREE.Mesh(ghostCamG, overlayMat('ref', true, 1)); ghostCam.renderOrder = 19; slope.add(ghostCam); slope.add(camArc.mesh, refArc.mesh);
  // weight arrow, drawn through everything
  const wMat = tm(new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true }), 'ink');
  const wArrow = new THREE.Group(), wShaft = new THREE.Mesh(new THREE.CylinderGeometry(.45, .45, 12, 10), wMat), wHead = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.6, 16), wMat);
  wShaft.position.y = -6; wHead.position.y = -13.8; wHead.rotation.x = PI; wArrow.add(wShaft, wHead); wShaft.renderOrder = wHead.renderOrder = 20; scene.add(wArrow);
  const orb = { az: VIEW[0][0], el: VIEW[0][1], touched: false };
  orb.reset = () => { orb.az = VIEW[st.step][0]; orb.el = VIEW[st.step][1]; };
  orbit(cv, orb);
  const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3(), wantP = new THREE.Vector3(), wantT = new THREE.Vector3(), offW = new THREE.Vector3(), offR = new THREE.Vector3(), upR = new THREE.Vector3();
  let camInit = false;
  const st = { step: 0, t: 0, pitch: 0, roll: 0, playing: !reduce, dist: VIEW[0][2], rel: 0, chip: '' };
  const q = new THREE.Quaternion(), vF = new THREE.Vector3(), vR = new THREE.Vector3(), vU = new THREE.Vector3(), vC = new THREE.Vector3();
  const chip = $('#s1-chip');
  const setChip = s => { if (st.chip !== s){ st.chip = s; chip.textContent = 'Simulated · ' + s; } };
  // yaw psi about a pivot at body x = pVis, the robot centre resting at the slab origin when psi = 0
  function pose(r, psi){ const p = r.pVis; r.g.position.set(p - p * Math.cos(psi), 0, -p * Math.sin(psi)); r.g.rotation.set(0, -psi, 0); }
  function tiltOf(r){ slope.updateMatrixWorld(true); r.g.getWorldQuaternion(q); vF.set(1, 0, 0).applyQuaternion(q); vR.set(0, 0, 1).applyQuaternion(q); vU.set(0, 1, 0).applyQuaternion(q); return { sf: vF.y, sr: vR.y, ny: vU.y }; }
  const steer = w => CTRL.kD * w + CTRL.Ds * Math.tanh(w / .4);
  const split = (mode, B, sf, w, thrust) => { const T = (4 * sf + CTRL.R0) * thrust, D = steer(w); return allocate(mode, T / 2 + D, T / 2 - D, B, 0); };
  const cycle = (t, list) => { const tot = list.reduce((a, x) => a + x[1], 0); let u = t % tot; for (const x of list){ if (u < x[1]) return x[0]; u -= x[1]; } return list[0][0]; };

  function frame(dtIn, playing){
    const s = st.step, t = st.t, dt = playing ? dtIn : 1;
    let scen = 'flat', mode = 'tank', psi = 0, w = 0, A = 0, thrust = 1, vL = 0, vR2 = 0, label = null, axisOn = false;
    let o = { discs: false, arrows: false, holds: false, axis: false, ghost: false, lever: false, arcs: false, weight: false, slide: false, clear: true };
    const swing = (amp, f) => { psi = amp * Math.sin(f * t); w = amp * f * Math.cos(f * t); A = amp; };
    if (s === 0){ w = .6; psi = w * t; thrust = 0; o = Object.assign(o, { arrows: true, slide: true, axis: true, clear: false }); vL = 9 * w; vR2 = -9 * w; label = 'flat ground · turning in place'; }
    else if (s === 1){ o.discs = true; }
    else if (s === 2){ scen = cycle(t, [['climb', 3.4], ['flat', 1.4], ['descent', 3.4], ['flat', 1.4], ['side', 3.4], ['flat', 1.4]]); o.discs = true; o.weight = true; }
    else if (s === 3){ scen = cycle(t, [['climb', 6.8], ['descent', 6.8]]); swing(.45, 1.3); thrust = 0; o = Object.assign(o, { discs: true, axis: true, ghost: true }); axisOn = true;
      label = SCEN[scen][2] + (scen === 'climb' ? ' · turns around the rear' : ' · turns around the front'); }
    else if (s === 4){ scen = cycle(t, [['climb', 6.8], ['descent', 6.8]]); swing(.5, 1.3); thrust = 0; o = Object.assign(o, { axis: true, lever: true, arcs: true }); axisOn = true;
      label = SCEN[scen][2] + (scen === 'climb' ? ' · camera swings farther' : ' · camera swings less'); }
    else if (s === 5){ scen = 'climb'; const u = t % 7.5; thrust = u < 5 ? 1.8 * u / 5 : u < 6.5 ? 1.8 : 1.8 * (7.5 - u); o = Object.assign(o, { discs: true, arrows: true, holds: true }); vL = vR2 = 4 + 6 * thrust;
      label = 'climbing ' + P1 + '° · pushing harder and harder'; }
    else if (s === 6){ scen = 'climb'; mode = cycle(t, [['tank', 4.8], ['model', 4.8]]); swing(.3, 1.6); o = Object.assign(o, { discs: true, arrows: true, holds: true }); vL = vR2 = 8;
      label = mode === 'tank' ? 'same power on all four motors' : 'each motor matched to its tire'; }
    else if (s === 7){ const k = cycle(t, [['climb|tank', 4.8], ['climb|model', 4.8], ['descent|tank', 4.8], ['descent|model', 4.8]]).split('|'); scen = k[0]; mode = k[1];
      swing(.5, 1.3); o = Object.assign(o, { discs: true, arrows: true, holds: true, axis: true, ghost: true, arcs: true }); axisOn = true; vL = vR2 = 5;
      label = scen === 'climb' ? (mode === 'tank' ? 'climbing · same power' : 'climbing · rear pushes, front holds') : (mode === 'tank' ? 'descending · same power' : 'descending · front brakes, rear holds'); }
    // tilt the tile
    st.pitch = ease(st.pitch, SCEN[scen][0], dt, 3.2); st.roll = ease(st.roll, SCEN[scen][1], dt, 3.2);
    const P = st.pitch * PI / 180, R = st.roll * PI / 180;
    slope.rotation.set(R, 0, P);
    setChip(label || SCEN[scen][2]);
    // where the axis sits: computed for a steady turn at the scenario's tilt, so the arcs stay clean
    const sf0 = Math.sin(P) * Math.cos(R), B0 = budgets(sf0, -Math.sin(R), Math.cos(P) * Math.cos(R));
    const pWant = axisOn ? split(mode, B0, sf0, .35, thrust).p : 0;
    rb.pVis = ease(rb.pVis, pWant, dt, 5);
    pose(rb, psi);
    const tl = tiltOf(rb), B = budgets(tl.sf, tl.sr, tl.ny), stt = split(mode, B, tl.sf, w, thrust);
    rb.show(B, (s === 1 || s === 2) ? null : stt, o);
    rb.see(o.clear);
    if (s === 0) rb.tires.forEach(tt => { tt.arrow.set(R0 * (tt.w.z < 0 ? 1 : -1) * clamp(w, -1, 1) * 2); tt.arrow.mat.color.set(TK.push); tt.w.mat.emissiveIntensity = 0; tt.w.spin = 0; });
    if (o.slide) rb.tires.forEach(tt => tt.slide.set(1.6 * w * (tt.w.x - rb.pVis)));
    rb.roll(vL, vR2, playing ? dt : 0);
    // camera arcs: this robot's camera path, and the same steering on flat ground
    camArc.mesh.visible = refArc.mesh.visible = ghostCam.visible = o.arcs;
    if (o.arcs){ camArc.set(rb.pVis, 0, GEO.cam - rb.pVis, A); refArc.set(0, 0, GEO.cam, A); ghostCam.position.set(GEO.cam * Math.cos(psi), .34, GEO.cam * Math.sin(psi)); }
    // weight from the centre of mass, straight down
    slope.updateMatrixWorld(true); vC.set(0, 7, 0); rb.g.localToWorld(vC); wArrow.position.copy(vC); wArrow.visible = o.weight;
    // camera
    const V = VIEW[s];
    st.dist = ease(st.dist, V[2], dt, 3); st.rel = ease(st.rel, V[4], dt, 2.5);
    if (!orb.touched){ orb.az = ease(orb.az, V[0], dt, 2.5); orb.el = ease(orb.el, V[1], dt, 2.5); }
    offW.set(Math.cos(orb.el) * Math.cos(orb.az), Math.sin(orb.el), Math.cos(orb.el) * Math.sin(orb.az)).multiplyScalar(st.dist);
    offR.copy(offW).applyQuaternion(slope.quaternion); offW.lerp(offR, st.rel);
    wantT.set(V[3], 4, 0).applyMatrix4(slope.matrixWorld); wantP.copy(wantT).add(offW);
    if (!camInit){ camPos.copy(wantP); camTgt.copy(wantT); camInit = true; }
    const kc = 1 - Math.exp(-dt * (orb.touched ? 18 : 5)); camPos.lerp(wantP, kc); camTgt.lerp(wantT, kc);
    upR.set(0, 1, 0).applyQuaternion(slope.quaternion); cam.up.set(0, 1, 0).lerp(upR, st.rel).normalize();
    cam.position.copy(camPos); cam.lookAt(camTgt);
  }
  let visible = true;
  if ('IntersectionObserver' in window) new IntersectionObserver(es => es.forEach(e => { visible = e.isIntersecting; })).observe(box);
  const motionControl = $('#s1-play');
  const syncMotion = () => { motionControl.textContent = st.playing ? 'Pause animation' : 'Play animation'; };
  motionControl.addEventListener('click', () => { st.playing = !st.playing; syncMotion(); });
  syncMotion();
  frame(0, true);
  S1 = {
    render(dt){
      if (!visible || !fit(renderer, cam, box)) return;
      if (st.playing) st.t += dt;
      frame(dt, st.playing);
      renderer.render(scene, cam);
    },
    go(i){ st.step = (i + STEPS.length) % STEPS.length; st.t = 0; orb.touched = false; renderUI(); },
    st
  };
}
// step UI
if (!stepRenderer) $('#s1-play').hidden = true;
const stepsOl = $('#s1-steps'), legendLis = document.querySelectorAll('#s1-legend li');
let cur = 0;
const curStep = () => S1 ? S1.st.step : cur;
const goStep = i => { if (S1) S1.go(i); else { cur = (i + STEPS.length) % STEPS.length; renderUI(); } };
STEPS.forEach((x, i) => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.innerHTML = '<b>' + (i + 1) + '</b><span>' + x.short + '</span>'; b.setAttribute('aria-label', 'Step ' + (i + 1) + ': ' + x.t); b.addEventListener('click', () => goStep(i)); li.appendChild(b); stepsOl.appendChild(li); });
function renderUI(){ const i = curStep(), S = STEPS[i]; $('#s1-num').textContent = i + 1; $('#s1-title').textContent = S.t; $('#s1-text').textContent = S.s;
  stepsOl.querySelectorAll('button').forEach((b, j) => { if (j === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
  legendLis.forEach(li => { li.hidden = !S.leg.includes(li.dataset.k); }); }
$('#s1-prev').addEventListener('click', () => goStep(curStep() - 1));
$('#s1-next').addEventListener('click', () => goStep(curStep() + 1));
renderUI();

/* =====================================================================
   PART 2 · live line following, split screen
   ===================================================================== */
let S2 = null;
const runRenderer = createRenderer($('#s2'));
if (runRenderer){
  const box = $('#s2'), cv = box.querySelector('canvas');
  const renderer = runRenderer;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setScissorTest(true);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(TK.stage);
  lights(scene, false);
  const cs = buildCourse();
  const LANE_B = 4000;
  // terrain ribbon, tile seams, edge skirt and tape for one lane
  function makeLane(dz){
    const g = new THREE.Group(); g.position.z = dz;
    const step = 2, W = 36, cols = 13, rows = Math.floor((cs.n - 1) / step) + 1;
    const pt = (i, d, lift) => { const th = cs.TH[i]; return [cs.X[i] - d * Math.sin(th), cs.H[i] + d * cs.R[i] + (lift || 0), cs.Z[i] + d * Math.cos(th)]; };
    const pos = new Float32Array(rows * cols * 3), idx = [];
    for (let r = 0; r < rows; r++){ const i = Math.min(cs.n - 1, r * step); for (let c = 0; c < cols; c++){ const p = pt(i, -W + 2 * W * c / (cols - 1)); pos.set(p, (r * cols + c) * 3); } }
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++){ const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1; idx.push(a, b, d, b, e, d); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, tm(new THREE.MeshStandardMaterial({ roughness: .95, side: THREE.DoubleSide }), 'floor')));
    const sk = [], sIdx = [];
    for (let r = 0; r < rows; r++){ const i = Math.min(cs.n - 1, r * step); [-W, W].forEach(d => { const p = pt(i, d); sk.push(p[0], p[1], p[2], p[0], -8, p[2]); }); }
    for (let r = 0; r < rows - 1; r++) for (let j = 0; j < 2; j++){ const a = r * 4 + j * 2, b = a + 1, c2 = a + 4, d = a + 5; sIdx.push(a, b, c2, c2, b, d); }
    const skG = new THREE.BufferGeometry(); skG.setAttribute('position', new THREE.Float32BufferAttribute(sk, 3)); skG.setIndex(sIdx);
    g.add(new THREE.Mesh(skG, tm(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 'side')));
    const seam = [];
    for (let s = 0; s < cs.n; s += 30) seam.push(...pt(s, -W, .06), ...pt(s, W, .06));
    [-W / 2, W / 2].forEach(d => { for (let s = 0; s < cs.n - 4; s += 4) seam.push(...pt(s, d, .06), ...pt(s + 4, d, .06)); });
    const seamG = new THREE.BufferGeometry(); seamG.setAttribute('position', new THREE.Float32BufferAttribute(seam, 3));
    g.add(new THREE.LineSegments(seamG, tm(new THREE.LineBasicMaterial({}), 'grid')));
    const tp = [], tIdx = [];
    for (let i = 0; i < cs.n; i++) tp.push(...pt(i, -.95, .09), ...pt(i, .95, .09));
    for (let i = 0; i < cs.n - 1; i++){ const a = i * 2; tIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const tG = new THREE.BufferGeometry(); tG.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tG.setIndex(tIdx);
    g.add(new THREE.Mesh(tG, tm(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 'tape')));
    scene.add(g); return g;
  }
  makeLane(0); makeLane(LANE_B);
  const blobG = new THREE.CircleGeometry(1, 32); blobG.rotateX(-PI / 2);
  const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .16, depthWrite: false });
  const views = [
    { mode: 'tank', dz: 0, r: makeRobot('tank', false, 14), trail: makeTrail(1600, 'tank') },
    { mode: 'model', dz: LANE_B, r: makeRobot('body', false, 14), trail: makeTrail(1600, 'body') }
  ];
  views.forEach(v => { scene.add(v.r.g); const blob = new THREE.Mesh(blobG, blobMat); blob.scale.set(14, 1, 11); blob.position.y = .1; v.r.g.add(blob); scene.add(v.trail.line); v.cam = new THREE.PerspectiveCamera(40, 1, 1, 4000); v.tgt = new THREE.Vector3(); v.marks = []; });
  const lostMat = overlayMat('slip', false, .9), lostG = new THREE.RingGeometry(3, 4.4, 32); lostG.rotateX(-PI / 2);
  const orb = { az: 0, el: .5, touched: false }; orb.reset = () => { orb.az = 0; orb.el = .5; }; orbit(cv, orb);
  const sim = { playing: !reduce, speed: 1, acc: 0, wait: 0, trace: [[], []] };
  function reset(){
    views.forEach(v => { v.bot = makeBot(cs, v.mode); v.trail.clear(); v.marks.forEach(m => scene.remove(m)); v.marks = []; v.hs = v.bot.psi; v.lostSeen = 0; v.snap = true; });
    sim.trace = [[], []]; sim.wait = 0; sim.acc = 0;
  }
  reset();
  const vF = new THREE.Vector3(), vN = new THREE.Vector3(), vR = new THREE.Vector3(), M = new THREE.Matrix4(), cp = new THREE.Vector3(), tw = new THREE.Vector3();
  function placeBot(v){
    const b = v.bot, pr = project(cs, b.x, b.z, b.si), g = gradAt(cs, pr.i);
    vN.set(-g.gx, 1, -g.gz).normalize(); vF.set(Math.cos(b.psi), 0, Math.sin(b.psi)); vF.addScaledVector(vN, -vF.dot(vN)).normalize(); vR.crossVectors(vF, vN);
    M.makeBasis(vF, vN, vR); v.r.g.quaternion.setFromRotationMatrix(M);
    v.r.g.position.set(b.x, heightAt(cs, pr.i, pr.d), b.z + v.dz);
  }
  const SEGNAME = s => { const g = COURSE.segs.find(x => s >= x[0] && s < x[1]); return g ? g[2] : 'flat'; };
  const LABEL = { 'flat': 'flat', 'climb': 'climb ' + COURSE.up + '°', 'side slope': 'side slope ' + COURSE.side + '°', 'descent': 'descent ' + COURSE.down + '°' };
  const ovSA = $('#s2-sa'), ovSB = $('#s2-sb');
  let visible = true;
  if ('IntersectionObserver' in window) new IntersectionObserver(es => es.forEach(e => { visible = e.isIntersecting; })).observe(box);
  function simStep(dt){
    let allDone = true;
    views.forEach((v, j) => { const b = v.bot; if (b.done) return; allDone = false;
      stepBot(b, dt);
      const tr = sim.trace[j], s = b.s; if (!tr.length || s - tr[tr.length - 1][0] >= 1) tr.push([s, Math.abs(b.e)]);
      if (b.lost > v.lostSeen){ v.lostSeen = b.lost; const ev = b.lostEvents[b.lostEvents.length - 1], m = new THREE.Mesh(lostG, lostMat), pr = project(cs, ev.x, ev.z, ev.i);
        m.position.set(ev.x, heightAt(cs, pr.i, pr.d) + .3, ev.z + v.dz); m.renderOrder = 9; scene.add(m); v.marks.push(m); v.trail.clear(); }
    });
    return allDone;
  }
  S2 = {
    render(dt){
      if (!visible) return;
      const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
      const pr = Math.min(2, window.devicePixelRatio || 1); if (renderer.domElement.width !== Math.round(w * pr) || renderer.domElement.height !== Math.round(h * pr)) renderer.setSize(w, h, false);
      if (sim.playing){
        sim.acc += Math.min(dt, .05) * sim.speed;
        let done = false;
        while (sim.acc >= 1 / 120){ sim.acc -= 1 / 120; done = simStep(1 / 120); if (done) break; }
        if (done){ sim.wait += dt; if (sim.wait > 2.5) reset(); }
      }
      const wide = w / h > 1.15;
      views.forEach(v => {
        placeBot(v); const b = v.bot;
        if (b.st){ v.r.pVis = b.p; v.r.show(b.B, b.st, { discs: true, arrows: true, holds: true, axis: true }); }
        const run = sim.playing && !b.done;
        v.r.roll(run ? b.v : 0, run ? b.v : 0, run ? dt * sim.speed : 0);
        cp.set(GEO.cam, .5, 0); v.r.g.localToWorld(cp); if (run) v.trail.push(cp.x, cp.y, cp.z);
        const k = v.snap ? 1 : 1 - Math.exp(-dt * 2.2);
        v.hs += Math.atan2(Math.sin(b.psi - v.hs), Math.cos(b.psi - v.hs)) * k;
        tw.set(v.r.g.position.x, v.r.g.position.y + 6, v.r.g.position.z);
        if (v.snap) v.tgt.copy(tw); else v.tgt.lerp(tw, 1 - Math.exp(-dt * 5));
        v.snap = false;
        placeCam(v.cam, v.tgt, v.hs + PI + .5 + orb.az, orb.el, wide ? 150 : 104);
      });
      // split screen: side by side when wide, stacked when tall
      box.classList.toggle('stacked', !wide);
      views.forEach((v, j) => {
        let x, y, vw, vh; if (wide){ vw = w / 2; vh = h; x = j * vw; y = 0; } else { vw = w; vh = h / 2; x = 0; y = j === 0 ? h / 2 : 0; }
        v.cam.aspect = vw / vh; v.cam.updateProjectionMatrix();
        renderer.setViewport(x, y, vw, vh); renderer.setScissor(x, y, vw, vh);
        renderer.render(scene, v.cam);
      });
      const la = 'Simulated · ' + LABEL[SEGNAME(views[0].bot.s || 0)], lb = 'Simulated · ' + LABEL[SEGNAME(views[1].bot.s || 0)];
      if (ovSA.textContent !== la) ovSA.textContent = la; if (ovSB.textContent !== lb) ovSB.textContent = lb;
      drawTrace();
    },
    sim, reset
  };
  const playBtn = $('#s2-play');
  const syncPlay = () => { playBtn.textContent = sim.playing ? 'Pause' : 'Play'; };
  playBtn.addEventListener('click', () => { sim.playing = !sim.playing; syncPlay(); }); syncPlay();
  $('#s2-restart').addEventListener('click', () => { reset(); sim.playing = true; syncPlay(); });
  document.querySelectorAll('input[name="s2-speed"]').forEach(el => el.addEventListener('change', () => { sim.speed = +el.value; }));
}

// With WebGL disabled, the same fixed-step simulation still supplies the 2D trace.
function completedTrace() {
  const course = buildCourse();
  return ['tank', 'model'].map(mode => {
    const bot = makeBot(course, mode);
    const samples = [];
    for (let tick = 0; tick < 120 * 300 && !bot.done; tick++) {
      stepBot(bot, 1 / 120);
      if (!samples.length || bot.s - samples[samples.length - 1][0] >= 1) {
        samples.push([bot.s, Math.abs(bot.e)]);
      }
    }
    return samples;
  });
}
if (!runRenderer) $('.controls').hidden = true;
const fallbackTrace = runRenderer ? null : completedTrace();
const activeTrace = () => S2 ? S2.sim.trace : fallbackTrace;

/* ---------------- error trace, with a hover readout ---------------- */
const trace = $('#trace'), tctx = trace.getContext('2d');
let hoverS = null;
const TL = 44, TT = 18;
trace.addEventListener('pointermove', e => { const r = trace.getBoundingClientRect(), R = r.width - 8; hoverS = clamp((e.clientX - r.left - TL) / (R - TL), 0, 1) * COURSE.len; drawTrace(); });
trace.addEventListener('pointerleave', () => { hoverS = null; drawTrace(); });
trace.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const current = hoverS || 0;
  hoverS = event.key === 'Home' ? 0 : event.key === 'End' ? COURSE.len
    : clamp(current + (event.key === 'ArrowRight' ? 10 : -10), 0, COURSE.len);
  const readings = activeTrace().map(series => {
    const point = nearest(series, hoverS);
    return point ? point[1].toFixed(1) + ' cm' : 'no sample yet';
  });
  $('#trace-reading').textContent = 'Simulated course at ' + hoverS.toFixed(0) + ' cm. Equal power: ' + readings[0] + '. Tilt model: ' + readings[1] + '.';
  drawTrace();
});
function nearest(tr, s){ let best = null, bd = 1e9; for (const p of tr){ const d = Math.abs(p[0] - s); if (d < bd){ bd = d; best = p; } } return bd < 6 ? best : null; }
function drawTrace(){
  const w = trace.clientWidth, h = trace.clientHeight; if (!w || !h) return;
  const pr = Math.min(2, window.devicePixelRatio || 1);
  if (trace.width !== Math.round(w * pr) || trace.height !== Math.round(h * pr)){ trace.width = Math.round(w * pr); trace.height = Math.round(h * pr); }
  const c = tctx; c.setTransform(pr, 0, 0, pr, 0, 0); c.clearRect(0, 0, w, h);
  const L = TL, R = w - 8, T = TT, Bt = h - 20, xs = s => L + (R - L) * s / COURSE.len, ys = e => Bt - (Bt - T) * Math.min(e, 12) / 12;
  c.font = '500 11px Figtree, system-ui, sans-serif'; c.textBaseline = 'middle';
  COURSE.segs.forEach(g => { if (g[2] === 'flat') return; c.fillStyle = TK.line; c.globalAlpha = .55; c.fillRect(xs(g[0]), T, xs(g[1]) - xs(g[0]), Bt - T); c.globalAlpha = 1;
    c.fillStyle = TK.muted; c.textAlign = 'center'; c.fillText(g[2], (xs(g[0]) + xs(g[1])) / 2, 8); });
  c.strokeStyle = TK.line; c.lineWidth = 1; c.textAlign = 'right'; c.fillStyle = TK.muted;
  [0, 5, 10].forEach(e => { c.beginPath(); c.moveTo(L, ys(e)); c.lineTo(R, ys(e)); c.stroke(); c.fillText(e + ' cm', L - 6, ys(e)); });
  c.textAlign = 'left'; c.fillText('0', L, h - 7); c.textAlign = 'right'; c.fillText(COURSE.len + ' cm along the course', R, h - 7);
  const samples = activeTrace();
  const cols = [TK.tank, TK.body];
  [0, 1].forEach(j => { const tr = samples[j]; if (!tr.length) return; c.strokeStyle = cols[j]; c.lineWidth = 2; c.lineJoin = 'round'; c.beginPath();
    tr.forEach((p, k) => { const x = xs(p[0]), y = ys(p[1]); if (k) c.lineTo(x, y); else c.moveTo(x, y); }); c.stroke();
    const lp = tr[tr.length - 1]; c.fillStyle = cols[j]; c.strokeStyle = TK.surface; c.lineWidth = 2; c.beginPath(); c.arc(xs(lp[0]), ys(lp[1]), 4, 0, 2 * PI); c.fill(); c.stroke(); });
  if (hoverS != null){
    const x = xs(hoverS), a = nearest(samples[0], hoverS), b = nearest(samples[1], hoverS);
    c.strokeStyle = TK.muted; c.lineWidth = 1; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x, T); c.lineTo(x, Bt); c.stroke(); c.setLineDash([]);
    [[a, 0], [b, 1]].forEach(([p, j]) => { if (!p) return; c.fillStyle = cols[j]; c.strokeStyle = TK.surface; c.lineWidth = 2; c.beginPath(); c.arc(x, ys(p[1]), 4, 0, 2 * PI); c.fill(); c.stroke(); });
    const txt = Math.round(hoverS) + ' cm · same power ' + (a ? a[1].toFixed(1) + ' cm' : '–') + ' · model ' + (b ? b[1].toFixed(1) + ' cm' : '–');
    c.font = '500 12px Figtree, system-ui, sans-serif'; const tw = c.measureText(txt).width + 16, bx = clamp(x - tw / 2, L, R - tw);
    c.fillStyle = TK.surface; c.strokeStyle = TK.line; c.lineWidth = 1; c.beginPath(); c.rect(bx, T + 4, tw, 22); c.fill(); c.stroke();
    c.fillStyle = TK.ink; c.textAlign = 'left'; c.fillText(txt, bx + 8, T + 15);
  }
}
drawTrace();
if ('ResizeObserver' in window) new ResizeObserver(drawTrace).observe(trace);

/* ---------------- loop ---------------- */
let last = performance.now();
function loop(now){ const dt = clamp((now - last) / 1000, 0, .05); last = now;
  if (!document.hidden){ if (S1) S1.render(dt); if (S2) S2.render(dt); }
  requestAnimationFrame(loop); }
if (S1 || S2) requestAnimationFrame(loop);
})();
