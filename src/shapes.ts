import * as THREE from 'three';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Repeatable pseudo-random numbers so every visit looks the same. */
export function rng(seed: number) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

export interface SkinOpts {
  color: THREE.ColorRepresentation; rim?: THREE.ColorRepresentation; rimPower?: number; rimGain?: number;
  rough?: number; opacity?: number; emissive?: THREE.ColorRepresentation; glow?: number; side?: THREE.Side; vertexColors?: boolean;
  /** Travelling body wave along local x: amplitude, wavenumber, speed, x where it starts (grows toward -x). */
  wave?: [number, number, number, number]; waveAxis?: 'y' | 'z';
  /** Mottled surface tint 0..1 */
  mottle?: number; mottleScale?: number; add?: boolean;
}
export const swim = { value: 0 };

/** Standard material with a fresnel rim, mottling and an optional swimming wave. */
export function skin(o: SkinOpts) {
  const transparent = o.opacity !== undefined && o.opacity < 1;
  const m = new THREE.MeshStandardMaterial({
    color: o.color, roughness: o.rough ?? 0.55, metalness: 0, transparent, opacity: o.opacity ?? 1,
    emissive: o.emissive ?? 0x000000, emissiveIntensity: o.glow ?? 1, side: o.side ?? THREE.FrontSide, depthWrite: !transparent,
    vertexColors: o.vertexColors ?? false, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const rim = new THREE.Color(o.rim ?? '#000000'), w = o.wave;
  m.onBeforeCompile = (s) => {
    s.uniforms.uSwim = swim; s.uniforms.uRim = { value: rim };
    s.vertexShader = 'uniform float uSwim; varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vL=position;
      ${w ? `{ float g=clamp((${w[3].toFixed(3)}-position.x),0.,3.); transformed.${o.waveAxis ?? 'z'}+=sin(position.x*${w[1].toFixed(3)}+uSwim*${w[2].toFixed(3)})*${w[0].toFixed(3)}*g; }` : ''}`);
    s.fragmentShader = `uniform vec3 uRim; varying vec3 vL;
      float h3(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n3(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
        return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
        mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
      ` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.mottle ? `diffuseColor.rgb*=mix(1.,.35+1.3*n3(vL*${(o.mottleScale ?? 14).toFixed(2)})*n3(vL*${((o.mottleScale ?? 14) * 0.37).toFixed(2)}+3.)*1.6,${o.mottle.toFixed(2)});` : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float fr=pow(1.-abs(dot(normalize(vViewPosition),normalize(vNormal))),${(o.rimPower ?? 2.6).toFixed(2)});
          totalEmissiveRadiance+=uRim*fr*${(o.rimGain ?? 1).toFixed(3)};
          ${transparent ? 'diffuseColor.a=clamp(diffuseColor.a+fr*.75,0.,1.);' : ''} }`);
  };
  m.customProgramCacheKey = () => JSON.stringify(o);
  return m;
}

export const glowMat = (color: THREE.ColorRepresentation, gain = 2.5) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain) });

/** Body loft along x. Profile rows: [x, radiusY, radiusZ, centreY]. */
export function loft(profile: [number, number, number, number?][], rings = 40, seg = 24, bump?: (x: number, a: number) => number) {
  const curve = new THREE.CatmullRomCurve3(profile.map((p) => V(p[0], p[1], p[2])), false, 'centripetal');
  const cy = new THREE.CatmullRomCurve3(profile.map((p) => V(p[0], p[3] ?? 0, 0)), false, 'centripetal');
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const p = curve.getPoint(i / rings), c = cy.getPoint(i / rings).y;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2, k = 1 + (bump ? bump(p.x, a) : 0);
      pos.push(p.x, c + Math.cos(a) * Math.max(0, p.y) * k, Math.sin(a) * Math.max(0, p.z) * k);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + ((j + 1) % seg), d = a + seg, e = b + seg;
    idx.push(a, b, d, b, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return orient(g);
}
/** Flip winding if the surface faces inward. */
function orient(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = g.attributes.normal; g.computeBoundingBox();
  const c = g.boundingBox!.getCenter(V()); let s = 0; const a = V(), b = V();
  for (let i = 0; i < p.count; i += 7) s += a.fromBufferAttribute(p, i).sub(c).dot(b.fromBufferAttribute(n, i));
  if (s < 0) { const ix = g.index!.array as Uint16Array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.computeVertexNormals(); }
  return g;
}

/** Thin rayed fin from an outline in the x/y plane. */
export function fin(pts: [number, number][], mat: THREE.Material) {
  const s = new THREE.Shape(); s.moveTo(...pts[0]); s.splineThru(pts.slice(1).map((p) => new THREE.Vector2(...p))); s.closePath();
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 12), mat);
  return m;
}

/** Tapered tube whose path can be re-evaluated every frame. */
export class Tube {
  readonly geo = new THREE.BufferGeometry(); readonly mesh: THREE.Mesh;
  private pos: Float32Array; private nor: Float32Array; private pts: THREE.Vector3[];
  constructor(private n: number, private r: number, private radius: (t: number) => number, mat: THREE.Material) {
    this.pos = new Float32Array((n + 1) * r * 3); this.nor = new Float32Array((n + 1) * r * 3);
    this.pts = Array.from({ length: n + 1 }, () => V());
    const idx: number[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < r; j++) { const a = i * r + j, b = i * r + ((j + 1) % r); idx.push(a, b, a + r, b, b + r, a + r); }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3)); this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false;
  }
  update(path: (t: number, out: THREE.Vector3) => void) {
    const { n, r, pts } = this, T = V(), N = V(), B = V(), last = V(0.31, 0.9, 0.3);
    for (let i = 0; i <= n; i++) path(i / n, pts[i]);
    for (let i = 0; i <= n; i++) {
      T.subVectors(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      N.copy(last).addScaledVector(T, -last.dot(T)); if (N.lengthSq() < 1e-6) N.set(T.y, -T.x, 0.01); N.normalize(); last.copy(N); B.crossVectors(T, N);
      const R = this.radius(i / n);
      for (let j = 0; j < r; j++) {
        const a = (j / r) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = (i * r + j) * 3;
        const nx = N.x * c + B.x * s, ny = N.y * c + B.y * s, nz = N.z * c + B.z * s;
        this.nor[k] = nx; this.nor[k + 1] = ny; this.nor[k + 2] = nz;
        this.pos[k] = pts[i].x + nx * R; this.pos[k + 1] = pts[i].y + ny * R; this.pos[k + 2] = pts[i].z + nz * R;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
    return this;
  }
}

/** Grid surface f(u,v) that can be re-evaluated every frame. */
export class Sheet {
  readonly geo = new THREE.BufferGeometry(); readonly mesh: THREE.Mesh; private pos: THREE.BufferAttribute;
  constructor(private nu: number, private nv: number, private f: (u: number, v: number, t: number, o: THREE.Vector3) => void, mat: THREE.Material) {
    this.pos = new THREE.BufferAttribute(new Float32Array((nu + 1) * (nv + 1) * 3), 3);
    const idx: number[] = [];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j; idx.push(a, a + nv + 1, a + 1, a + 1, a + nv + 1, a + nv + 2); }
    this.geo.setAttribute('position', this.pos); this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.update(0);
  }
  update(t: number) {
    const o = V(); let k = 0;
    for (let i = 0; i <= this.nu; i++) for (let j = 0; j <= this.nv; j++) { this.f(i / this.nu, j / this.nv, t, o); this.pos.setXYZ(k++, o.x, o.y, o.z); }
    this.pos.needsUpdate = true; this.geo.computeVertexNormals();
    return this;
  }
}

export const ball = (r: number, mat: THREE.Material, x = 0, y = 0, z = 0, seg = 16) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg * 0.7 | 0)), mat); m.position.set(x, y, z); return m; };

/** Irregular rock: a displaced icosphere, squashed by the given scale. */
export function rock(seed: number, sx: number, sy: number, sz: number, mat: THREE.Material, detail = 4) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = V(), r = rng(seed * 97 + 11);
  const planes = Array.from({ length: 16 }, () => ({ n: V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), d: 0.68 + r() * 0.28 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let k = 1;
    for (const q of planes) { const c = v.dot(q.n); if (c > 0) k = Math.min(k, q.d / c); }
    k += 0.022 * Math.sin(v.x * 17 + seed) * Math.sin(v.y * 19) + 0.015 * Math.sin(v.z * 31 + v.y * 23);
    p.setXYZ(i, v.x * k * sx, v.y * k * sy, v.z * k * sz);
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

export function instances(g: THREE.BufferGeometry, m: THREE.Material, list: { p: THREE.Vector3; q?: THREE.Quaternion; s: number | THREE.Vector3; c?: THREE.Color }[]) {
  const im = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4(), I = new THREE.Quaternion();
  list.forEach((e, i) => { im.setMatrixAt(i, M.compose(e.p, e.q ?? I, typeof e.s === 'number' ? V(e.s, e.s, e.s) : e.s)); if (e.c) im.setColorAt(i, e.c); });
  im.frustumCulled = false;
  return im;
}
