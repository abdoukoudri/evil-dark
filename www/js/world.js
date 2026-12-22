'use strict';
/* EVIL DARK — world.js
   عالم لا نهائي يتولّد من دوال ضجيج ثابتة (نفس الإحداثيات = نفس العالم).
   كل chunk = أرض (مجسّم واحد) + أشياء مدمجة (مجسّم واحد) + أضواء (مجسّم واحد). */

const CS = 40;            // حجم الـ chunk بالأمتار
const SEG = 20;           // عدد مربعات الأرض في كل اتجاه
const TOWN_R = 16;        // نصف قطر المدينة الآمنة

/* ---------- ضجيج ---------- */
function hash2(ix, iz, s) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul((s || 0) | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const smooth = t => t * t * (3 - 2 * t);
function vnoise(x, z, s) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = smooth(x - ix), fz = smooth(z - iz);
  const a = hash2(ix, iz, s), b = hash2(ix + 1, iz, s), c = hash2(ix, iz + 1, s), d = hash2(ix + 1, iz + 1, s);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
function fbm(x, z, s, o) {
  let v = 0, a = .5, f = 1, n = 0;
  for (let i = 0; i < (o || 3); i++) { v += a * vnoise(x * f, z * f, s + i * 17); n += a; a *= .5; f *= 2; }
  return v / n;
}
function rng(seed) {
  seed |= 0;
  return function () {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- الارتفاع والمناطق ---------- */
function heightAt(x, z) {
  let h = (fbm(x * .011, z * .011, 1, 3) - .5) * 15 + (fbm(x * .06, z * .06, 2, 2) - .5) * 2.2;
  h *= sstep(8, 30, Math.hypot(x, z));
  return h;
}
const BIOMES = [
  { id: 0, name: 'Greenmarch', ground: 0x4f7236, tree: 0x2f6a30, trunk: 0x5a3d26, density: 12 },
  { id: 1, name: 'Gloomwood',  ground: 0x2d4a33, tree: 0x1a4a3a, trunk: 0x3d2c20, density: 34 },
  { id: 2, name: 'Ashlands',   ground: 0x6b5c4f, tree: 0x3a2f28, trunk: 0x2a211c, density: 10 }
];
function biomeAt(x, z) {
  if (Math.hypot(x, z) < 70) return BIOMES[0];
  const b = fbm(x * .0045 + 50, z * .0045 - 30, 3, 2);
  return b < .42 ? BIOMES[0] : b < .58 ? BIOMES[1] : BIOMES[2];
}
const dangerAt = (x, z) => 1 + Math.floor(Math.hypot(x, z) / 60);

/* ---------- أدوات الدمج ---------- */
const NI = g => { if (!g.index) return g; const r = g.toNonIndexed(); g.dispose(); return r; };
const BASE = {
  trunk:  NI(new THREE.CylinderGeometry(.16, .26, 1.7, 6).translate(0, .85, 0)),
  cone:   NI(new THREE.ConeGeometry(1.5, 2.3, 7).translate(0, 1.15, 0)),
  rock:   NI(new THREE.IcosahedronGeometry(1, 0)),
  tomb:   NI(new THREE.BoxGeometry(.8, 1.2, .24).translate(0, .6, 0)),
  pillar: NI(new THREE.CylinderGeometry(.5, .62, 1, 6).translate(0, .5, 0)),
  branch: NI(new THREE.CylinderGeometry(.05, .13, 1.4, 4).translate(0, .7, 0)),
  box:    NI(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0)),
  roof:   NI(new THREE.ConeGeometry(.75, 1, 4).translate(0, .5, 0).rotateY(Math.PI / 4)),
  flame:  NI(new THREE.ConeGeometry(.22, .6, 5).translate(0, .3, 0)),
  crystal:NI(new THREE.OctahedronGeometry(.3, 0).scale(1, 1.9, 1).translate(0, .6, 0)),
  pole:   NI(new THREE.CylinderGeometry(.05, .07, 1.6, 4).translate(0, .8, 0))
};
const _v = new THREE.Vector3(), _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(),
      _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _n3 = new THREE.Matrix3();

function Merger() { this.pos = []; this.nor = []; this.col = []; }
Merger.prototype.add = function (geo, x, y, z, sx, sy, sz, rx, ry, rz, color, shade) {
  _p.set(x, y, z); _s.set(sx, sy, sz); _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e);
  _m.compose(_p, _q, _s); _n3.getNormalMatrix(_m); _c.set(color);
  if (shade) _c.multiplyScalar(shade);
  const P = geo.attributes.position, N = geo.attributes.normal;
  for (let i = 0; i < P.count; i++) {
    _v.fromBufferAttribute(P, i).applyMatrix4(_m); this.pos.push(_v.x, _v.y, _v.z);
    _v.fromBufferAttribute(N, i).applyMatrix3(_n3).normalize(); this.nor.push(_v.x, _v.y, _v.z);
    this.col.push(_c.r, _c.g, _c.b);
  }
};
Merger.prototype.build = function () {
  if (!this.pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
  g.computeBoundingSphere();
  return g;
};

const MAT_GROUND = new THREE.MeshLambertMaterial({ vertexColors: true });
const MAT_PROPS = new THREE.MeshLambertMaterial({ vertexColors: true });
const MAT_GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });

/* ---------- بناء chunk ---------- */
function buildChunk(cx, cz) {
  const R = rng(hash2(cx, cz, 99) * 4294967296 | 0);
  const x0 = cx * CS, z0 = cz * CS;
  const group = new THREE.Group();
  const obs = [], spawns = [];

  // الأرض
  let g = new THREE.PlaneGeometry(CS, CS, SEG, SEG); g.rotateX(-Math.PI / 2);
  const pa = g.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const wx = pa.getX(i) + x0 + CS / 2, wz = pa.getZ(i) + z0 + CS / 2;
    pa.setXYZ(i, wx, heightAt(wx, wz), wz);
  }
  g = NI(g); g.computeVertexNormals();
  const P = g.attributes.position, cols = new Float32Array(P.count * 3);
  for (let t = 0; t < P.count; t += 3) {
    const mx = (P.getX(t) + P.getX(t + 1) + P.getX(t + 2)) / 3, mz = (P.getZ(t) + P.getZ(t + 1) + P.getZ(t + 2)) / 3,
          my = (P.getY(t) + P.getY(t + 1) + P.getY(t + 2)) / 3;
    const B = biomeAt(mx, mz);
    _c.set(B.ground);
    const n = .86 + hash2(Math.floor(mx * 3), Math.floor(mz * 3), 5) * .22;
    _c.multiplyScalar(n * (1 + my * .018));
    const town = 1 - sstep(TOWN_R - 2, TOWN_R + 6, Math.hypot(mx, mz));
    if (town > 0) _c.lerp(new THREE.Color(0x73624a), town);
    for (let k = 0; k < 3; k++) { cols[(t + k) * 3] = _c.r; cols[(t + k) * 3 + 1] = _c.g; cols[(t + k) * 3 + 2] = _c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  group.add(new THREE.Mesh(g, MAT_GROUND));

  const solid = new Merger(), glow = new Merger();
  const inTown = (x, z) => Math.hypot(x, z) < TOWN_R + 3;
  const free = (x, z, r) => { for (const o of obs) if (Math.hypot(o.x - x, o.z - z) < o.r + r) return false; return true; };

  function tree(x, z, B, s) {
    const y = heightAt(x, z), sh = .85 + R() * .3;
    if (B.id === 2) { // شجرة ميتة
      solid.add(BASE.trunk, x, y, z, s * 1.1, s * 1.5, s * 1.1, 0, 0, 0, B.trunk, sh);
      for (let i = 0; i < 3; i++)
        solid.add(BASE.branch, x, y + 1.2 * s + i * .5 * s, z, s, s, s, (R() - .5) * 1.2, R() * 6.28, .7 + R() * .5, B.trunk, sh);
    } else {
      solid.add(BASE.trunk, x, y, z, s, s, s, 0, 0, 0, B.trunk, sh);
      for (let i = 0; i < 3; i++) {
        const k = 1 - i * .26;
        solid.add(BASE.cone, x, y + (.9 + i * 1.0) * s, z, k * s, k * s, k * s, 0, R() * 6, 0, B.tree, sh * (1 + i * .08));
      }
    }
    obs.push({ x, z, r: .55 * s });
  }
  function rock(x, z, s) {
    const y = heightAt(x, z);
    solid.add(BASE.rock, x, y + .3 * s, z, s, s * .65, s * .9, R() * 3, R() * 6, R() * 3, 0x6d6f76, .8 + R() * .4);
    obs.push({ x, z, r: .85 * s });
  }

  // المدينة في الـ chunk (0,0) و (-1,-1) إلخ: نرسم حسب قرب المركز
  const near = Math.abs(cx) <= 1 && Math.abs(cz) <= 1;
  if (near) {
    const houses = [[9, 3, .3], [-9, 5, 2.2], [4, -10, 1.0], [-7, -8, -.5], [12, -6, .9]];
    for (const [hx, hz, ry] of houses) {
      if (hx < x0 || hx >= x0 + CS || hz < z0 || hz >= z0 + CS) continue;
      const y = heightAt(hx, hz);
      solid.add(BASE.box, hx, y, hz, 4.4, 2.5, 4.4, 0, ry, 0, 0x8a7358, 1);
      solid.add(BASE.roof, hx, y + 2.5, hz, 6.4, 2.3, 6.4, 0, ry, 0, 0x5b2a26, 1);
      glow.add(BASE.box, hx + Math.sin(ry) * 2.25, y + .8, hz + Math.cos(ry) * 2.25, .7, .9, .7, 0, ry, 0, 0xffb347, 1);
      obs.push({ x: hx, z: hz, r: 3.5 });
    }
    // نافورة/بئر وسط المدينة + مشاعل
    if (0 >= x0 && 0 < x0 + CS && 0 >= z0 && 0 < z0 + CS) {
      solid.add(BASE.pillar, 0, heightAt(0, 0), 0, 2.2, 1, 2.2, 0, 0, 0, 0x777a82, 1);
      glow.add(BASE.crystal, 0, heightAt(0, 0) + 1, 0, 2.2, 2.2, 2.2, 0, 0, 0, 0x7fe6ff, 1);
      obs.push({ x: 0, z: 0, r: 1.8 });
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * 6.283, tx = Math.cos(a) * 13, tz = Math.sin(a) * 13, ty = heightAt(tx, tz);
        solid.add(BASE.pole, tx, ty, tz, 1, 1.3, 1, 0, 0, 0, 0x3a2c1f, 1);
        glow.add(BASE.flame, tx, ty + 2.05, tz, 1.4, 1.4, 1.4, 0, 0, 0, 0xff9a2e, 1);
      }
    }
  }

  // الأشجار والصخور حسب المنطقة
  const cB = biomeAt(x0 + CS / 2, z0 + CS / 2);
  const nTrees = Math.round(cB.density * (.6 + R() * .8));
  for (let i = 0; i < nTrees; i++) {
    const x = x0 + R() * CS, z = z0 + R() * CS;
    if (inTown(x, z)) continue;
    const B = biomeAt(x, z);
    if (free(x, z, 1.1)) tree(x, z, B, .8 + R() * .9);
  }
  const nRocks = 3 + Math.floor(R() * 5);
  for (let i = 0; i < nRocks; i++) {
    const x = x0 + R() * CS, z = z0 + R() * CS;
    if (!inTown(x, z) && free(x, z, 1.4)) rock(x, z, .7 + R() * 1.2);
  }
  // شواهد وأعمدة مكسورة في الأراضي الرمادية، وبلّورات متوهّجة في الغابة المظلمة
  if (cB.id === 2) {
    for (let i = 0; i < 9; i++) {
      const x = x0 + R() * CS, z = z0 + R() * CS;
      if (!free(x, z, 1.2)) continue;
      const y = heightAt(x, z);
      if (R() < .6) { solid.add(BASE.tomb, x, y, z, 1, .8 + R() * .5, 1, (R() - .5) * .3, R() * 6.28, (R() - .5) * .3, 0x8d8f96, .9); obs.push({ x, z, r: .5 }); }
      else { const h = 1.5 + R() * 2.5; solid.add(BASE.pillar, x, y, z, 1, h, 1, 0, 0, 0, 0x7e7a72, 1); obs.push({ x, z, r: .6 }); }
    }
  } else if (cB.id === 1) {
    for (let i = 0; i < 7; i++) {
      const x = x0 + R() * CS, z = z0 + R() * CS;
      glow.add(BASE.crystal, x, heightAt(x, z), z, 1, 1, 1, 0, R() * 6, 0, R() < .5 ? 0x62ffd0 : 0x8f7bff, 1);
    }
  }

  const pg = solid.build(); if (pg) group.add(new THREE.Mesh(pg, MAT_PROPS));
  const gg = glow.build(); if (gg) group.add(new THREE.Mesh(gg, MAT_GLOW));

  // نقاط ظهور الوحوش (بعيدة عن المدينة)
  const cd = Math.hypot(x0 + CS / 2, z0 + CS / 2);
  if (cd > 34) {
    const n = 2 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) {
      const x = x0 + 3 + R() * (CS - 6), z = z0 + 3 + R() * (CS - 6);
      if (Math.hypot(x, z) < TOWN_R + 12 || !free(x, z, 1)) continue;
      spawns.push({ id: cx + ',' + cz + ',' + i, x, z, r: R(), r2: R() });
    }
  }
  return { cx, cz, key: cx + ',' + cz, group, obs, spawns, geoms: [g, pg, gg] };
}

function disposeChunk(c) { for (const g of c.geoms) if (g) g.dispose(); }
