'use strict';
/* EVIL DARK — game.js */
const $ = id => document.getElementById(id);
const SAVE_KEY = 'evildark_save_v1';
const LOAD_R = 2;

let renderer, scene, camera, torch, sun;
let W = innerWidth, H = innerHeight, PR = 1;
const chunks = new Map();
const enemies = [];
const killed = new Map();
const proj = [];
const fx = [];
const keys = {};
let time = 0, shake = 0, lastBiome = null, started = false;

/* ---------- صوت بسيط ---------- */
let AC = null;
function initAudio() { if (AC) return; try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }
function tone(f0, f1, d, type, vol) {
  if (!AC) return;
  try {
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
    o.type = type || 'square'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d);
    g.gain.setValueAtTime(vol || .06, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d + .02);
  } catch (e) { }
}
const SFX = {
  swing: () => tone(520, 200, .1, 'sine', .07), hit: () => tone(240, 80, .09, 'square', .07),
  fire: () => tone(340, 70, .3, 'sawtooth', .06), slam: () => tone(110, 30, .4, 'sawtooth', .1),
  hurt: () => tone(160, 50, .22, 'sawtooth', .08), pick: () => tone(700, 1300, .12, 'sine', .06),
  heal: () => tone(400, 900, .25, 'sine', .07),
  lvl: () => { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, f * 1.01, .18, 'triangle', .08), i * 90)); },
  die: () => tone(200, 30, .8, 'sawtooth', .1)
};

/* ---------- اللاعب ---------- */
const P = {
  pos: new THREE.Vector3(0, 0, 7), face: Math.PI, lvl: 1, xp: 0, hp: 100, mp: 50, gold: 0, potions: 3,
  maxhp: 100, maxmp: 50, dmg: 9, dead: false, atkCd: 0, s1: 0, s2: 0, pot: 0, lunge: 0, hurtT: 0, inv: 0,
  group: new THREE.Group(), mixer: null, acts: {}, cur: null, atkHeld: false, mv: 0, swingT: -1, swingHit: true, saved: null, bone: null
};
const xpNeed = l => Math.floor(40 * Math.pow(l, 1.55));
function calcStats() { P.maxhp = 100 + (P.lvl - 1) * 20; P.maxmp = 50 + (P.lvl - 1) * 7; P.dmg = 9 + (P.lvl - 1) * 3.2; }
calcStats();

function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, lvl: P.lvl, xp: P.xp, hp: P.dead ? P.maxhp : P.hp, mp: P.mp, gold: P.gold, potions: P.potions, x: P.pos.x, z: P.pos.z })); } catch (e) { }
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!s || s.v !== 1) return;
    P.lvl = s.lvl; calcStats(); P.xp = s.xp; P.hp = Math.min(s.hp, P.maxhp); P.mp = Math.min(s.mp, P.maxmp);
    P.gold = s.gold; P.potions = s.potions; P.pos.set(s.x, 0, s.z);
  } catch (e) { }
}

/* ---------- تحميل الفامباير ---------- */
const b64 = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; };
const texLoader = new THREE.TextureLoader();
function tex(path) { const t = texLoader.load(path); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
function loadFBX(url) { return new Promise((res, rej) => new THREE.FBXLoader().load(url, res, undefined, rej)); }

async function buildVampire() {
  const D = await (await fetch('assets/vampire/vampire.json')).json();
  const bones = D.bones.map(b => {
    const o = new THREE.Bone(); o.name = b.n;
    o.position.fromArray(b.pos); o.quaternion.fromArray(b.q); o.scale.fromArray(b.s); return o;
  });
  const m = new THREE.Group();
  D.bones.forEach((b, i) => { if (b.p >= 0) bones[b.p].add(bones[i]); else m.add(bones[i]); });
  m.updateMatrixWorld(true);
  const sk = new THREE.Skeleton(bones);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b64(D.p)), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b64(D.n)), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b64(D.u)), 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Uint16Array.from(new Uint8Array(b64(D.si))), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(b64(D.sw)), v => v / 255), 4));
  g.setIndex(new THREE.BufferAttribute(D.nv < 65536 ? new Uint16Array(b64(D.i)) : new Uint32Array(b64(D.i)), 1));
  D.groups.forEach(gr => g.addGroup(gr.start, gr.count, gr.mat));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 100, 0), 300);

  const emi = tex('assets/vampire/emission.jpg');
  const mat0 = new THREE.MeshLambertMaterial({ skinning: true, map: tex('assets/vampire/diffuse.jpg'), emissive: 0xffffff, emissiveMap: emi, side: THREE.DoubleSide });
  const mat1 = new THREE.MeshLambertMaterial({ skinning: true, map: tex('assets/vampire/diffuse_t.png'), transparent: true, alphaTest: .45, side: THREE.DoubleSide });
  const sm = new THREE.SkinnedMesh(g, [mat0, mat1]);
  sm.frustumCulled = false; m.add(sm); sm.bind(sk, new THREE.Matrix4());
  m.scale.setScalar(.0095);
  P.model = m; P.group.add(m);
  P.bone = {
    arm: m.getObjectByName('mixamorigRightArm'), fore: m.getObjectByName('mixamorigRightForeArm'),
    spine: m.getObjectByName('mixamorigSpine1'), spine2: m.getObjectByName('mixamorigSpine2')
  };

  P.mixer = new THREE.AnimationMixer(m);
  const files = { idle: 'idle', run: 'run', death: 'death' };
  for (const k in files) {
    const obj = await loadFBX('assets/anim/' + files[k] + '.fbx');
    const clip = obj.animations.sort((a, b) => b.duration - a.duration)[0];
    clip.tracks.forEach(t => {
      t.name = t.name.replace(/mixamorig1/g, 'mixamorig');
      if (/Hips\.position$/.test(t.name)) {
        const v = t.values, x = v[0], z = v[2];
        for (let i = 0; i < v.length; i += 3) {
          v[i] = x; v[i + 2] = z;
          if (k === 'death') v[i + 1] *= 1.2856; // مقاس الورك: هذا المقطع جاء من هيكل أقصر
        }
      }
    });
    const a = P.mixer.clipAction(clip);
    if (k === 'death') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    P.acts[k] = a;
  }
  playAnim('idle', 0);
}
function playAnim(name, fade) {
  if (P.cur === name) return;
  const a = P.acts[name]; if (!a) return;
  const prev = P.acts[P.cur];
  a.reset(); a.play();
  if (prev && fade) prev.crossFadeTo(a, fade, false); else if (prev) prev.stop();
  P.cur = name;
}

/* ---------- عالم: chunks ---------- */
function updateChunks(all) {
  const cx = Math.floor(P.pos.x / CS), cz = Math.floor(P.pos.z / CS);
  for (const [k, c] of chunks) {
    if (Math.abs(c.cx - cx) > LOAD_R + 1 || Math.abs(c.cz - cz) > LOAD_R + 1) { scene.remove(c.group); disposeChunk(c); chunks.delete(k); }
  }
  const need = [];
  for (let i = -LOAD_R; i <= LOAD_R; i++) for (let j = -LOAD_R; j <= LOAD_R; j++) {
    const k = (cx + i) + ',' + (cz + j);
    if (!chunks.has(k)) need.push([cx + i, cz + j, i * i + j * j]);
  }
  need.sort((a, b) => a[2] - b[2]);
  const n = all ? need.length : Math.min(1, need.length);
  for (let i = 0; i < n; i++) { const c = buildChunk(need[i][0], need[i][1]); chunks.set(c.key, c); scene.add(c.group); }
}
function collide(p, r) {
  const cx = Math.floor(p.x / CS), cz = Math.floor(p.z / CS);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const c = chunks.get((cx + i) + ',' + (cz + j)); if (!c) continue;
    for (const o of c.obs) {
      const dx = p.x - o.x, dz = p.z - o.z, rr = o.r + r, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), k = (rr - d) / d; p.x += dx * k; p.z += dz * k; }
    }
  }
}

/* ---------- المؤثرات ---------- */
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
let GLOW; const PART = []; let partI = 0;
function initParticles() {
  GLOW = glowTexture();
  for (let i = 0; i < 90; i++) {
    const m = new THREE.SpriteMaterial({ map: GLOW, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    const s = new THREE.Sprite(m); s.visible = false; scene.add(s);
    PART.push({ s, life: 0, max: 1, v: new THREE.Vector3(), size: 1, g: 0 });
  }
}
function burst(x, y, z, color, n, speed, size, life, grav) {
  for (let i = 0; i < n; i++) {
    const p = PART[partI++ % PART.length], a = Math.random() * 6.283, e = Math.random() * 1.2 - .1;
    p.s.position.set(x, y, z); p.s.material.color.set(color); p.s.visible = true;
    p.v.set(Math.cos(a) * speed * (.4 + Math.random() * .6), e * speed * .8 + speed * .25, Math.sin(a) * speed * (.4 + Math.random() * .6));
    p.life = p.max = life * (.6 + Math.random() * .6); p.size = size * (.6 + Math.random() * .8); p.g = grav || 0;
    p.s.scale.setScalar(p.size);
  }
}
function updateParticles(dt) {
  for (const p of PART) {
    if (p.life <= 0) continue;
    p.life -= dt; if (p.life <= 0) { p.s.visible = false; continue; }
    p.v.y -= p.g * dt; p.s.position.addScaledVector(p.v, dt);
    const k = p.life / p.max; p.s.material.opacity = Math.min(1, k * 1.6); p.s.scale.setScalar(p.size * (.5 + k * .7));
  }
}
function addFlat(geo, color, x, y, z, rotY, life, grow) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.position.set(x, y, z); m.rotation.y = rotY; scene.add(m); fx.push({ m, life, max: life, grow });
}
const SLASH_G = new THREE.RingGeometry(.9, 2.7, 20, 1, -1.0, 2.0).rotateX(-Math.PI / 2);
const RING_G = new THREE.RingGeometry(.85, 1, 36).rotateX(-Math.PI / 2);
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.life -= dt; const k = Math.max(0, f.life / f.max);
    f.m.material.opacity = k * .9; f.m.scale.setScalar(1 + (1 - k) * f.grow);
    if (f.life <= 0) { scene.remove(f.m); f.m.material.dispose(); fx.splice(i, 1); }
  }
}

/* أرقام الضرر (عناصر DOM) */
const DN = []; let dnI = 0; const _pv = new THREE.Vector3();
function initDN() {
  for (let i = 0; i < 24; i++) { const d = document.createElement('div'); d.className = 'dn'; d.style.display = 'none'; $('dnlayer').appendChild(d); DN.push({ d, t: 9, p: new THREE.Vector3() }); }
}
function dmgText(pos, text, cls) {
  const o = DN[dnI++ % DN.length]; o.d.textContent = text; o.d.className = 'dn ' + (cls || ''); o.d.style.display = 'block';
  o.t = 0; o.p.copy(pos); o.p.x += (Math.random() - .5) * .6;
}
function updateDN(dt) {
  for (const o of DN) {
    if (o.t > 1) { if (o.d.style.display !== 'none') o.d.style.display = 'none'; continue; }
    o.t += dt * 1.1; _pv.copy(o.p); _pv.y += o.t * 1.4; _pv.project(camera);
    o.d.style.transform = 'translate(' + ((_pv.x * .5 + .5) * W | 0) + 'px,' + ((-_pv.y * .5 + .5) * H | 0) + 'px) translate(-50%,-50%)';
    o.d.style.opacity = Math.min(1, (1 - o.t) * 2.2);
  }
}

/* ---------- الوحوش ---------- */
const ETYPES = [
  { name: 'Ghoul', hp: 42, dmg: 6, spd: 2.7, xp: 14, gold: [3, 8], col: 0x6f8a5a, eye: 0xffe14a, sc: 1.0 },
  { name: 'Bone Walker', hp: 56, dmg: 9, spd: 3.1, xp: 20, gold: [5, 12], col: 0xd8cfb8, eye: 0xff5a3a, sc: 1.05 },
  { name: 'Wraith', hp: 72, dmg: 12, spd: 3.5, xp: 30, gold: [8, 18], col: 0x7a5fb8, eye: 0x7fffe0, sc: 1.1, float: true },
  { name: 'Hell Brute', hp: 170, dmg: 21, spd: 2.9, xp: 75, gold: [20, 40], col: 0xb03a2e, eye: 0xffd24a, sc: 1.7, horns: true }
];
const EG = {
  body: new THREE.CylinderGeometry(.34, .28, .95, 7), head: new THREE.SphereGeometry(.26, 7, 5),
  arm: new THREE.BoxGeometry(.16, .72, .16).translate(0, -.34, 0), leg: new THREE.BoxGeometry(.2, .66, .2).translate(0, -.32, 0),
  horn: new THREE.ConeGeometry(.07, .32, 4), eye: new THREE.BoxGeometry(.09, .05, .05), tail: new THREE.ConeGeometry(.36, 1.0, 6).rotateX(Math.PI),
  bar: new THREE.PlaneGeometry(1, .1), barF: new THREE.PlaneGeometry(1, .1).translate(.5, 0, 0), shadow: new THREE.CircleGeometry(.6, 10).rotateX(-Math.PI / 2)
};
const NG = {
  body: NI(new THREE.CylinderGeometry(.34, .28, .95, 7)), head: NI(new THREE.SphereGeometry(.26, 7, 5)), eye: NI(new THREE.BoxGeometry(.09, .05, .05)),
  horn: NI(new THREE.ConeGeometry(.07, .32, 4)), tail: NI(new THREE.ConeGeometry(.36, 1.0, 6).rotateX(Math.PI))
};
const E_BAR_BG = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .65, depthTest: false });
const E_BAR_FG = new THREE.MeshBasicMaterial({ color: 0xd8342e, depthTest: false });
const SHADOW_M = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .35, depthWrite: false });
ETYPES.forEach(t => { t.mat = new THREE.MeshLambertMaterial({ color: t.col }); t.eyeMat = new THREE.MeshBasicMaterial({ color: t.eye }); });

const TORSO = {};
function torsoGeo(type) {
  if (TORSO[type]) return TORSO[type];
  const T = ETYPES[type], M = new Merger();
  M.add(NG.body, 0, 1.0, 0, 1, 1, 1, 0, 0, 0, T.col, 1);
  M.add(NG.head, 0, 1.68, 0, 1, 1, 1, 0, 0, 0, T.col, 1.05);
  [-.1, .1].forEach(x => M.add(NG.eye, x, 1.7, .22, 1, 1, 1, 0, 0, 0, T.eye, 2.2));
  if (T.float) M.add(NG.tail, 0, .45, 0, 1, 1, 1, 0, 0, 0, T.col, .9);
  if (T.horns) [-.16, .16].forEach(x => M.add(NG.horn, x, 1.95, 0, 1, 1, 1, 0, 0, x < 0 ? .4 : -.4, T.eye, 1));
  return TORSO[type] = M.build();
}
function makeEnemy(type, level, spawn) {
  const T = ETYPES[type], g = new THREE.Group(), s = T.sc;
  g.add(new THREE.Mesh(torsoGeo(type), MAT_PROPS));
  const mkArm = x => { const a = new THREE.Mesh(EG.arm, T.mat); a.position.set(x, 1.42, 0); g.add(a); return a; };
  const armL = mkArm(-.47), armR = mkArm(.47);
  let legL = null, legR = null;
  if (!T.float) {
    legL = new THREE.Mesh(EG.leg, T.mat); legL.position.set(-.17, .66, 0); g.add(legL);
    legR = new THREE.Mesh(EG.leg, T.mat); legR.position.set(.17, .66, 0); g.add(legR);
  }
  const body = g, head = g;
  g.scale.setScalar(s);
  const root = new THREE.Group(); root.add(g);
  const sh = new THREE.Mesh(EG.shadow, SHADOW_M); sh.scale.setScalar(s * 1.1); sh.position.y = .05; root.add(sh);
  const bar = new THREE.Group(); bar.position.y = 2.55 * s; bar.renderOrder = 10;
  const bb = new THREE.Mesh(EG.bar, E_BAR_BG); bb.scale.set(1.2, 1, 1); bar.add(bb);
  const bf = new THREE.Mesh(EG.barF, E_BAR_FG); bf.position.x = -.6; bf.position.z = .01; bf.scale.set(1.2, 1, 1); bar.add(bf);
  bar.visible = false; root.add(bar);
  const hp = T.hp * (1 + .32 * (level - 1));
  const e = {
    type, T, level, g, root, body, head, armL, armR, legL, legR, bar, bf, sc: s, hp, maxhp: hp,
    dmg: T.dmg * (1 + .13 * (level - 1)), pos: new THREE.Vector3(spawn.x, 0, spawn.z), home: { x: spawn.x, z: spawn.z },
    state: 'idle', cd: 1, windup: 0, face: Math.random() * 6.28, phase: Math.random() * 6, kb: new THREE.Vector3(),
    wt: 1 + Math.random() * 2, wx: spawn.x, wz: spawn.z, deadT: 0, sid: spawn.id, hitT: 0,
    aggro: 12 + Math.min(6, level), leash: 28, reach: 1.55 * s
  };
  root.position.set(e.pos.x, heightAt(e.pos.x, e.pos.z), e.pos.z);
  scene.add(root);
  return e;
}
function chunkOf(x, z) { return [Math.floor(x / CS), Math.floor(z / CS)]; }
const MAX_E = 16;
function updateSpawns() {
  const [pcx, pcz] = chunkOf(P.pos.x, P.pos.z), now = performance.now();
  if (enemies.length < MAX_E) {
    const cand = [];
    for (const c of chunks.values()) {
      if (Math.abs(c.cx - pcx) > 1 || Math.abs(c.cz - pcz) > 1) continue;
      for (const s of c.spawns) {
        if (s.live) continue;
        const kt = killed.get(s.id); if (kt && now - kt < 100000) continue;
        cand.push([Math.hypot(s.x - P.pos.x, s.z - P.pos.z), s]);
      }
    }
    cand.sort((a, b) => a[0] - b[0]);
    for (const [, s] of cand) {
      if (enemies.length >= MAX_E) break;
      const B = biomeAt(s.x, s.z), dist = Math.hypot(s.x, s.z), tier = Math.min(3, Math.floor(dist / 110) + (B.id === 2 ? 1 : 0));
      const type = Math.min(tier, Math.floor(Math.pow(s.r, .7) * (tier + 1)));
      const level = Math.max(1, dangerAt(s.x, s.z) + (s.r2 < .3 ? 1 : 0));
      const e = makeEnemy(type, level, s); e.spawn = s; s.live = true; enemies.push(e);
    }
  }
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i], [ecx, ecz] = chunkOf(e.home.x, e.home.z);
    if (Math.abs(ecx - pcx) > 2 || Math.abs(ecz - pcz) > 2) removeEnemy(i, false);
  }
}
function removeEnemy(i, dead) {
  const e = enemies[i]; scene.remove(e.root); if (e.spawn) e.spawn.live = false; enemies.splice(i, 1);
  if (target === e) target = null;
}
let target = null;

function updateEnemy(e, dt) {
  if (e.state === 'dead') {
    e.deadT += dt; const k = Math.min(1, e.deadT / .35);
    e.g.rotation.x = -k * 1.5; e.root.position.y = heightAt(e.pos.x, e.pos.z) - Math.max(0, e.deadT - 1) * .8;
    e.bar.visible = false; return e.deadT > 2;
  }
  const dx = P.pos.x - e.pos.x, dz = P.pos.z - e.pos.z, dp = Math.hypot(dx, dz);
  const safe = Math.hypot(P.pos.x, P.pos.z) < TOWN_R;
  const hd = Math.hypot(e.home.x - e.pos.x, e.home.z - e.pos.z);
  e.cd -= dt; e.hitT -= dt;
  let mx = 0, mz = 0, sp = 0;
  const wantFight = !P.dead && !safe && dp < e.aggro && hd < e.leash;
  if (wantFight) e.state = dp < e.reach + .15 ? 'attack' : 'chase';
  else if (e.state === 'chase' || e.state === 'attack' || (e.state === 'return' && hd > 2)) e.state = hd > 2 ? 'return' : 'idle';
  else e.state = 'idle';

  if (e.state === 'chase') { mx = dx / dp; mz = dz / dp; sp = e.T.spd; }
  else if (e.state === 'return') { const d = Math.max(.01, hd); mx = (e.home.x - e.pos.x) / d; mz = (e.home.z - e.pos.z) / d; sp = e.T.spd * 1.2; e.hp = Math.min(e.maxhp, e.hp + e.maxhp * .1 * dt); }
  else if (e.state === 'attack') {
    e.face = Math.atan2(dx, dz);
    if (e.windup > 0) { e.windup -= dt; if (e.windup <= 0) { if (dp < e.reach + .9) hurtPlayer(e.dmg * (.85 + Math.random() * .3), e.pos.x, e.pos.z); e.cd = 1.2; } }
    else if (e.cd <= 0) e.windup = .45;
  } else {
    e.wt -= dt;
    if (e.wt <= 0) { e.wt = 2 + Math.random() * 3; const a = Math.random() * 6.28, r = Math.random() * 4; e.wx = e.home.x + Math.cos(a) * r; e.wz = e.home.z + Math.sin(a) * r; if (Math.random() < .35) e.wx = e.pos.x, e.wz = e.pos.z; }
    const d = Math.hypot(e.wx - e.pos.x, e.wz - e.pos.z);
    if (d > .5) { mx = (e.wx - e.pos.x) / d; mz = (e.wz - e.pos.z) / d; sp = e.T.spd * .35; }
  }
  if (sp > 0) e.face = Math.atan2(mx, mz);
  e.pos.x += (mx * sp + e.kb.x) * dt; e.pos.z += (mz * sp + e.kb.z) * dt;
  e.kb.multiplyScalar(Math.max(0, 1 - dt * 7));
  if (dp < .9 + e.sc * .3 && !P.dead) { e.pos.x -= dx / dp * (.9 + e.sc * .3 - dp) * .6; e.pos.z -= dz / dp * (.9 + e.sc * .3 - dp) * .6; }
  collide(e.pos, .45 * e.sc);
  // الوحوش لا تدخل المدينة
  const dc = Math.hypot(e.pos.x, e.pos.z); if (dc < TOWN_R - 2 && dc > .01) { e.pos.x *= (TOWN_R - 2) / dc; e.pos.z *= (TOWN_R - 2) / dc; }

  const gy = heightAt(e.pos.x, e.pos.z);
  e.root.position.set(e.pos.x, gy, e.pos.z);
  let da = e.face - e.g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); e.g.rotation.y += da * Math.min(1, dt * 10);
  e.phase += dt * (1.5 + sp * 2.2); const sw = Math.sin(e.phase) * Math.min(1, sp / 1.5);
  if (e.legL) { e.legL.rotation.x = sw * .8; e.legR.rotation.x = -sw * .8; }
  e.armL.rotation.x = -sw * .6;
  if (e.windup > 0) e.armR.rotation.x = -2.3 + (.45 - e.windup) * 0; else if (e.cd > 1.0 && e.state === 'attack') e.armR.rotation.x = .9; else e.armR.rotation.x = sw * .6;
  e.g.position.y = e.T.float ? .5 + Math.sin(time * 2 + e.phase) * .15 : Math.abs(Math.sin(e.phase)) * .06 * (sp > 1 ? 1 : 0);
  const sq = e.hitT > 0 ? .88 : 1; e.g.scale.set(e.sc / sq, e.sc * sq, e.sc / sq);
  if (e.bar.visible) e.bar.quaternion.copy(camera.quaternion);
  return false;
}
function damageEnemy(e, amount, crit, knockFrom) {
  if (e.state === 'dead') return;
  e.hp -= amount; e.hitT = .12; target = e; showTarget(e);
  dmgText(_pv.set(e.pos.x, heightAt(e.pos.x, e.pos.z) + 2.3 * e.sc, e.pos.z), Math.round(amount) + (crit ? '!' : ''), crit ? 'crit' : '');
  e.bar.visible = true; e.bf.scale.x = Math.max(.001, e.hp / e.maxhp) * 1.2;
  const dx = e.pos.x - knockFrom.x, dz = e.pos.z - knockFrom.z, d = Math.max(.1, Math.hypot(dx, dz));
  e.kb.set(dx / d * 5 / e.sc, 0, dz / d * 5 / e.sc);
  burst(e.pos.x, heightAt(e.pos.x, e.pos.z) + 1.2, e.pos.z, crit ? 0xffd24a : 0xff6a3a, crit ? 10 : 6, 4, .5, .4, 6);
  SFX.hit();
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  e.state = 'dead'; e.deadT = 0; e.bar.visible = false;
  if (e.spawn) killed.set(e.spawn.id, performance.now());
  const gold = Math.round((e.T.gold[0] + Math.random() * (e.T.gold[1] - e.T.gold[0])) * (1 + .2 * (e.level - 1)));
  P.gold += gold; gainXp(Math.round(e.T.xp * (1 + .15 * (e.level - 1))));
  const y = heightAt(e.pos.x, e.pos.z) + 1.3;
  dmgText(_pv.set(e.pos.x, y + .8, e.pos.z), '+' + gold + ' gold', 'gold');
  burst(e.pos.x, y, e.pos.z, 0xffd24a, 12, 5, .45, .7, 9); SFX.pick();
  if (Math.random() < .14 + (e.type >= 3 ? .3 : 0)) { P.potions++; dmgText(_pv.set(e.pos.x, y + 1.5, e.pos.z), '+1 potion', 'heal'); }
  if (target === e) { $('target').style.opacity = 0; }
}
function gainXp(n) {
  P.xp += n;
  while (P.xp >= xpNeed(P.lvl)) {
    P.xp -= xpNeed(P.lvl); P.lvl++; calcStats(); P.hp = P.maxhp; P.mp = P.maxmp;
    dmgText(_pv.set(P.pos.x, P.pos.y + 3.2, P.pos.z), 'LEVEL ' + P.lvl, 'lvl');
    burst(P.pos.x, P.pos.y + 1, P.pos.z, 0x7fe6ff, 30, 7, .7, 1, 3); SFX.lvl(); save();
  }
}

/* ---------- قتال اللاعب ---------- */
function nearestEnemy(maxD, cone) {
  let best = null, bd = maxD;
  const fx_ = Math.sin(P.face), fz_ = Math.cos(P.face);
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, d = Math.hypot(dx, dz);
    if (d > bd) continue;
    if (cone && d > 1.5 && (dx * fx_ + dz * fz_) / d < cone) continue;
    best = e; bd = d;
  }
  return best;
}
function doAttack() {
  if (P.dead || P.atkCd > 0) return;
  P.atkCd = .5;
  const t = nearestEnemy(6.5); if (t) P.face = Math.atan2(t.pos.x - P.pos.x, t.pos.z - P.pos.z);
  P.lunge = .2; P.swingT = 0; P.swingHit = false; SFX.swing();
}
function strikeHit() {
  addFlat(SLASH_G, 0xff4a5a, P.pos.x, P.pos.y + .9, P.pos.z, P.face - Math.PI / 2, .22, .25);
  const fx_ = Math.sin(P.face), fz_ = Math.cos(P.face);
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, d = Math.hypot(dx, dz);
    if (d > 3.0 + e.sc * .5) continue;
    if (d > 1 && (dx * fx_ + dz * fz_) / d < .2) continue;
    const crit = Math.random() < .16;
    damageEnemy(e, P.dmg * (.85 + Math.random() * .3) * (crit ? 2 : 1), crit, P.pos);
  }
}
/* حركة الضرب: نضيف دوراناً فوق حركة الهيكل (ثم نرجّعه قبل التحديث القادم) */
const _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _ax = new THREE.Vector3();
function rotW(bone, axis, ang) {
  bone.parent.getWorldQuaternion(_pq); _rq.setFromAxisAngle(axis, ang);
  const t = _pq.clone().invert().multiply(_rq).multiply(_pq); bone.quaternion.premultiply(t);
}
const easeOut = k => 1 - (1 - k) * (1 - k), smoothK = k => k * k * (3 - 2 * k);
function swingAngle(t) {
  if (t < .13) return -2.8 * easeOut(t / .13);
  if (t < .25) { const k = (t - .13) / .12; return -2.8 + 1.9 * k * k; }
  return -.9 * (1 - smoothK(Math.min(1, (t - .25) / .17)));
}
function restoreSwing() { if (P.saved) { for (const [b, q] of P.saved) b.quaternion.copy(q); P.saved = null; } }
function applySwing() {
  if (P.swingT < 0 || !P.bone || !P.bone.arm || P.dead) return;
  P.group.updateMatrixWorld(true);
  _ax.set(1, 0, 0).applyQuaternion(P.group.quaternion);
  const arm = P.bone.arm, sp = P.bone.spine;
  P.saved = [[arm, arm.quaternion.clone()], [sp, sp.quaternion.clone()]];
  rotW(sp, _ax, .3 * Math.sin(Math.PI * Math.min(1, P.swingT / .42)));
  P.group.updateMatrixWorld(true);
  rotW(arm, _ax, swingAngle(P.swingT));
}
function castSlam() {
  if (P.dead || P.s1 > 0 || P.mp < 20) return;
  P.mp -= 20; P.s1 = 6; P.lunge = .3; shake = .35; SFX.slam();
  addFlat(RING_G, 0xff9a3e, P.pos.x, P.pos.y + .15, P.pos.z, 0, .45, 5.2);
  burst(P.pos.x, P.pos.y + .3, P.pos.z, 0xffb050, 26, 9, .6, .6, 9);
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    if (Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) < 5.6 + e.sc * .4) {
      const crit = Math.random() < .2; damageEnemy(e, P.dmg * 2.3 * (.9 + Math.random() * .2) * (crit ? 1.6 : 1), crit, P.pos); e.kb.multiplyScalar(2.2);
    }
  }
}
function castFire() {
  if (P.dead || P.s2 > 0 || P.mp < 15) return;
  const t = nearestEnemy(16, .55); if (t) P.face = Math.atan2(t.pos.x - P.pos.x, t.pos.z - P.pos.z);
  P.mp -= 15; P.s2 = 2.6; P.lunge = .12; SFX.fire();
  const m = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(.3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0b0 })); m.add(core);
  const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xff7a2a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); gl.scale.setScalar(2.4); m.add(gl);
  const dir = new THREE.Vector3(Math.sin(P.face), 0, Math.cos(P.face));
  m.position.set(P.pos.x + dir.x * .8, P.pos.y + 1.3, P.pos.z + dir.z * .8); scene.add(m);
  proj.push({ m, dir, life: 1.3, dmg: P.dmg * 3.2 });
}
function updateProj(dt) {
  for (let i = proj.length - 1; i >= 0; i--) {
    const p = proj[i]; p.life -= dt; p.m.position.addScaledVector(p.dir, 20 * dt);
    p.m.position.y = Math.max(p.m.position.y, heightAt(p.m.position.x, p.m.position.z) + .9);
    burst(p.m.position.x, p.m.position.y, p.m.position.z, 0xff8a30, 1, .8, .5, .3, 0);
    let hit = p.life <= 0;
    if (!hit) for (const e of enemies) { if (e.state !== 'dead' && Math.hypot(e.pos.x - p.m.position.x, e.pos.z - p.m.position.z) < .9 + e.sc * .45) { hit = true; break; } }
    if (!hit) for (const c of chunks.values()) { for (const o of c.obs) if (Math.hypot(o.x - p.m.position.x, o.z - p.m.position.z) < o.r + .2 && p.m.position.y < 3) { hit = true; break; } if (hit) break; }
    if (hit) {
      const pos = p.m.position;
      burst(pos.x, pos.y, pos.z, 0xff7a2a, 24, 8, .7, .55, 6); addFlat(RING_G, 0xff9a3e, pos.x, pos.y - .8, pos.z, 0, .3, 2.6); shake = Math.max(shake, .15); SFX.slam();
      for (const e of enemies) {
        if (e.state === 'dead') continue;
        const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
        if (d < 3 + e.sc * .4) { const crit = Math.random() < .2; damageEnemy(e, p.dmg * (d < 1.4 ? 1 : .6) * (.9 + Math.random() * .2) * (crit ? 1.6 : 1), crit, pos); }
      }
      scene.remove(p.m); proj.splice(i, 1);
    }
  }
}
function usePotion() {
  if (P.dead || P.pot > 0 || P.potions < 1 || P.hp >= P.maxhp) return;
  P.potions--; P.pot = 1.2; P.hp = Math.min(P.maxhp, P.hp + P.maxhp * .45);
  dmgText(_pv.set(P.pos.x, P.pos.y + 2.8, P.pos.z), '+' + Math.round(P.maxhp * .45), 'heal');
  burst(P.pos.x, P.pos.y + 1, P.pos.z, 0x6aff8a, 18, 4, .6, .8, -2); SFX.heal();
}
function hurtPlayer(d, fx_, fz_) {
  if (P.dead || P.inv > 0) return;
  P.hp -= d; P.hurtT = .35; shake = Math.max(shake, .25); SFX.hurt();
  dmgText(_pv.set(P.pos.x, P.pos.y + 2.4, P.pos.z), '-' + Math.round(d), 'hurt');
  burst(P.pos.x, P.pos.y + 1.2, P.pos.z, 0xc02a2a, 8, 4, .5, .4, 6);
  $('flash').style.opacity = .85;
  if (P.hp <= 0) die();
}
function die() {
  P.hp = 0; P.dead = true; P.swingT = -1; playAnim('death', .15); SFX.die();
  setTimeout(() => { $('death').classList.add('on'); }, 900);
}
function respawn() {
  $('death').classList.remove('on');
  P.dead = false; P.hp = P.maxhp * .6; P.mp = P.maxmp * .6; P.gold = Math.floor(P.gold * .9);
  P.pos.set(0, 0, 7); P.inv = 2;
  if (P.acts.death) P.acts.death.stop(); P.cur = null; playAnim('idle', 0);
  for (let i = enemies.length - 1; i >= 0; i--) removeEnemy(i, false);
  killed.clear(); updateChunks(true); save();
}

/* ---------- الإدخال ---------- */
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
function initInput() {
  const zone = $('joyzone'), base = $('joybase'), knob = $('joyknob'), R = 58;
  const upd = e => {
    let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const d = Math.hypot(dx, dy);
    if (d > R) { dx = dx / d * R; dy = dy / d * R; }
    joy.x = dx / R; joy.y = dy / R; knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  };
  zone.addEventListener('pointerdown', e => {
    initAudio(); if (joy.id !== null) return; joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY;
    base.style.left = e.clientX + 'px'; base.style.top = e.clientY + 'px'; base.classList.add('on'); zone.setPointerCapture(e.pointerId); upd(e);
  });
  zone.addEventListener('pointermove', e => { if (e.pointerId === joy.id) upd(e); });
  const end = e => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; base.classList.remove('on'); knob.style.transform = ''; };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);

  const btn = (id, down, up) => {
    const el = $(id);
    el.addEventListener('pointerdown', e => { e.preventDefault(); initAudio(); el.classList.add('press'); el.setPointerCapture(e.pointerId); down(); });
    const u = () => { el.classList.remove('press'); if (up) up(); };
    el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u);
  };
  btn('b-atk', () => { P.atkHeld = true; doAttack(); }, () => { P.atkHeld = false; });
  btn('b-s1', castSlam); btn('b-s2', castFire); btn('b-pot', usePotion);
  $('respawn').addEventListener('click', respawn);
  addEventListener('keydown', e => {
    initAudio(); keys[e.code] = true;
    if (e.code === 'Space') doAttack(); if (e.code === 'Digit1') castSlam(); if (e.code === 'Digit2') castFire(); if (e.code === 'KeyQ') usePotion();
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  document.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
}

/* ---------- واجهة ---------- */
function showTarget(e) {
  const el = $('target'); el.style.opacity = 1;
  $('t-name').textContent = e.T.name + '  Lv ' + e.level; $('t-fill').style.width = Math.max(0, e.hp / e.maxhp * 100) + '%';
  clearTimeout(showTarget.t); showTarget.t = setTimeout(() => { el.style.opacity = 0; }, 3500);
}
const rc = () => $('radar').getContext('2d');
function drawRadar() {
  const c = rc(), S = 120, C = S / 2, sc = (C - 6) / 38;
  c.clearRect(0, 0, S, S);
  c.save(); c.beginPath(); c.arc(C, C, C - 2, 0, 6.283); c.clip();
  c.fillStyle = 'rgba(10,12,16,.72)'; c.fillRect(0, 0, S, S);
  c.strokeStyle = 'rgba(224,117,43,.18)'; c.lineWidth = 1;
  [.33, .66, 1].forEach(r => { c.beginPath(); c.arc(C, C, (C - 6) * r, 0, 6.283); c.stroke(); });
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    const x = C + (e.pos.x - P.pos.x) * sc, y = C + (e.pos.z - P.pos.z) * sc;
    c.fillStyle = e.state === 'chase' || e.state === 'attack' ? '#ff4a3a' : '#b0443a'; c.beginPath(); c.arc(x, y, e.type >= 3 ? 3.4 : 2.4, 0, 6.283); c.fill();
  }
  const tx = -P.pos.x, tz = -P.pos.z, td = Math.hypot(tx, tz);
  if (td > 1) {
    const k = Math.min(1, (C - 10) / (td * sc)), px = C + tx * sc * k, py = C + tz * sc * k;
    c.fillStyle = '#e0a93a'; c.beginPath(); c.moveTo(px, py - 5); c.lineTo(px + 4, py + 3); c.lineTo(px - 4, py + 3); c.closePath(); c.fill();
  }
  c.restore();
  c.fillStyle = '#7fe6ff'; c.beginPath(); c.arc(C, C, 3.2, 0, 6.283); c.fill();
  c.strokeStyle = 'rgba(224,117,43,.6)'; c.lineWidth = 2; c.beginPath(); c.arc(C, C, C - 2, 0, 6.283); c.stroke();
}
let radarT = 0;
function updateHUD(dt) {
  $('hp-f').style.width = Math.max(0, P.hp / P.maxhp * 100) + '%'; $('mp-f').style.width = Math.max(0, P.mp / P.maxmp * 100) + '%';
  $('xp-f').style.width = (P.xp / xpNeed(P.lvl) * 100) + '%';
  $('hp-t').textContent = Math.ceil(P.hp) + ' / ' + P.maxhp; $('mp-t').textContent = Math.ceil(P.mp) + ' / ' + P.maxmp;
  $('lvl').textContent = P.lvl; $('gold').textContent = P.gold; $('pots').textContent = P.potions;
  $('cd1').style.height = (P.s1 > 0 ? P.s1 / 6 * 100 : 0) + '%'; $('cd2').style.height = (P.s2 > 0 ? P.s2 / 2.6 * 100 : 0) + '%';
  $('cd3').style.height = (P.pot > 0 ? P.pot / 1.2 * 100 : 0) + '%';
  $('b-s1').classList.toggle('low', P.mp < 20); $('b-s2').classList.toggle('low', P.mp < 15); $('b-pot').classList.toggle('low', P.potions < 1);
  const f = $('flash'); f.style.opacity = Math.max(0, parseFloat(f.style.opacity || 0) - dt * 2.2);
  const town = Math.hypot(P.pos.x, P.pos.z) < TOWN_R, B = biomeAt(P.pos.x, P.pos.z), dg = dangerAt(P.pos.x, P.pos.z);
  const label = town ? 'Hollowgate  ·  Safe' : B.name + '  ·  Danger ' + dg;
  if (label !== lastBiome) { lastBiome = label; $('zone').textContent = label; $('zone').classList.toggle('safe', town); }
  radarT -= dt; if (radarT <= 0) { radarT = .12; drawRadar(); }
}

/* ---------- الحلقة الرئيسية ---------- */
const camOff = new THREE.Vector3(0, 15.5, 11.5), camLook = new THREE.Vector3(), camPos = new THREE.Vector3();
let fpsAcc = 0, fpsN = 0, fpsT = 0;
function update(dt) {
  time += dt;
  P.atkCd -= dt; P.s1 -= dt; P.s2 -= dt; P.pot -= dt; P.hurtT -= dt; P.inv -= dt; P.lunge -= dt;
  if (P.atkHeld) doAttack();
  let ix = joy.x, iz = joy.y;
  if (keys.KeyA || keys.ArrowLeft) ix -= 1; if (keys.KeyD || keys.ArrowRight) ix += 1;
  if (keys.KeyW || keys.ArrowUp) iz -= 1; if (keys.KeyS || keys.ArrowDown) iz += 1;
  let il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; il = 1; }
  if (il < .12) { ix = iz = 0; il = 0; }
  const town = Math.hypot(P.pos.x, P.pos.z) < TOWN_R;
  if (!P.dead) {
    const speed = 5.4 * (P.lunge > 0 ? .5 : 1);
    P.pos.x += ix * speed * dt; P.pos.z += iz * speed * dt;
    collide(P.pos, .5);
    if (il > 0 && P.atkCd <= 0) { const a = Math.atan2(ix, iz); let d = a - P.face; d = Math.atan2(Math.sin(d), Math.cos(d)); P.face += d * Math.min(1, dt * 14); }
    else if (P.atkCd > 0) { let d = P.face - P.group.rotation.y; /* يبقى على اتجاه الضربة */ }
    P.mv = il;
    P.mp = Math.min(P.maxmp, P.mp + (il > 0 ? 2.5 : 5) * dt);
    P.hp = Math.min(P.maxhp, P.hp + (town ? P.maxhp * .12 : .6) * dt);
    if (town) P.mp = Math.min(P.maxmp, P.mp + 10 * dt);
    playAnim(il > 0 ? 'run' : 'idle', .15);
    if (P.acts.run) P.acts.run.timeScale = .7 + il * .5;
  }
  P.pos.y += (heightAt(P.pos.x, P.pos.z) - P.pos.y) * Math.min(1, dt * 18);
  P.group.position.set(P.pos.x + Math.sin(P.face) * Math.max(0, P.lunge) * 3, P.pos.y, P.pos.z + Math.cos(P.face) * Math.max(0, P.lunge) * 3);
  let da = P.face - P.group.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); P.group.rotation.y += da * Math.min(1, dt * 16);
  if (P.swingT >= 0) { P.swingT += dt; if (!P.swingHit && P.swingT >= .13) { P.swingHit = true; strikeHit(); } if (P.swingT > .42) P.swingT = -1; }
  restoreSwing();
  if (P.mixer) P.mixer.update(dt);
  applySwing();
  if (P.inv > 0) P.group.visible = Math.floor(time * 14) % 2 === 0; else P.group.visible = true;

  updateChunks(false); updateSpawns();
  for (let i = enemies.length - 1; i >= 0; i--) if (updateEnemy(enemies[i], dt)) removeEnemy(i, true);
  updateProj(dt); updateParticles(dt); updateFx(dt); updateDN(dt);

  // الكاميرا
  shake = Math.max(0, shake - dt * 1.6);
  camPos.set(P.pos.x + camOff.x, P.pos.y * .6 + camOff.y, P.pos.z + camOff.z);
  camera.position.lerp(camPos, Math.min(1, dt * 7));
  if (shake > 0) camera.position.add(_pv.set((Math.random() - .5) * shake, (Math.random() - .5) * shake, 0));
  camLook.set(P.pos.x, P.pos.y + 1, P.pos.z - .6); camera.lookAt(camLook);
  torch.position.set(P.pos.x, P.pos.y + 3, P.pos.z + 1); torch.intensity = .85 + Math.sin(time * 9) * .05 + Math.sin(time * 23) * .03;
  sun.position.set(P.pos.x + 30, 50, P.pos.z + 20); sun.target.position.copy(P.pos);
  updateHUD(dt);
}

let last = 0, saveT = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (t - last) / 1000 || .016); last = t;
  if (!started) return;
  update(dt); renderer.render(scene, camera);
  saveT += dt; if (saveT > 6) { saveT = 0; save(); }
  fpsAcc += dt; fpsN++; fpsT += dt;
  if (fpsT > 2.5) {
    const avg = fpsAcc / fpsN; fpsT = fpsAcc = fpsN = 0;
    if (avg > .026 && PR > .7) setPR(PR - .15); else if (avg < .0185 && PR < Math.min(devicePixelRatio, 1.6)) setPR(PR + .1);
  }
}
function setPR(v) { PR = v; renderer.setPixelRatio(PR); renderer.setSize(W, H, false); }
function resize() { W = innerWidth; H = innerHeight; renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); }

/* ---------- الإقلاع ---------- */
const prog = (p, t) => { $('ld-bar').style.width = p + '%'; $('ld-txt').textContent = t; };
const frameWait = () => new Promise(r => requestAnimationFrame(r));
async function boot() {
  const cv = $('game');
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
  PR = Math.min(devicePixelRatio || 1, 1.4); renderer.setPixelRatio(PR); renderer.setSize(W, H, false);
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x0d1118); scene.fog = new THREE.Fog(0x0d1118, 30, 80);
  camera = new THREE.PerspectiveCamera(48, W / H, .5, 140);
  scene.add(new THREE.HemisphereLight(0x9fb2d6, 0x2a2118, .95));
  sun = new THREE.DirectionalLight(0xffcf9a, .75); scene.add(sun); scene.add(sun.target);
  torch = new THREE.PointLight(0xff9a4a, .9, 18, 1.6); scene.add(torch);
  addEventListener('resize', resize);
  initInput(); initDN(); initParticles();
  scene.add(P.group);
  const blob = new THREE.Mesh(EG.shadow, SHADOW_M); blob.scale.setScalar(1.2); blob.position.y = .06; P.group.add(blob);
  load();
  prog(10, 'Building the world…'); await frameWait();
  P.pos.y = heightAt(P.pos.x, P.pos.z); updateChunks(true);
  prog(40, 'Waking the vampire…');
  try { await buildVampire(); } catch (err) { prog(40, 'Error: ' + err.message); console.error(err); return; }
  prog(100, 'Ready');
  camera.position.set(P.pos.x + camOff.x, camOff.y, P.pos.z + camOff.z);
  updateSpawns();
  await new Promise(r => setTimeout(r, 250));
  $('loading').classList.add('off'); started = true;
  if (typeof initUpdater === 'function') initUpdater();
}
addEventListener('DOMContentLoaded', () => { boot(); requestAnimationFrame(frame); });
