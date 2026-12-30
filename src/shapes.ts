import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, G_DECL } from './optics';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Repeatable pseudo-random numbers so every visit looks the same. */
export function rng(seed: number) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

export interface SkinOpts {
  color: THREE.ColorRepresentation; rough?: number; side?: THREE.Side; vertexColors?: boolean;
  /** Blotched second colour: amount 0..1 and spatial frequency. */
  tint?: THREE.ColorRepresentation; mottle?: number; mottleScale?: number;
  /** Fine skin relief: height in model units and spatial frequency. */
  bump?: number; bumpScale?: number;
  /** Thin tissue: base opacity, extra opacity toward the silhouette, and how much lamp light it scatters through. */
  opacity?: number; edge?: number; edgePower?: number; through?: number;
  /** Velvet sheen and specular strength. Ultra-black skin uses spec close to 0. */
  sheen?: number; sheenColor?: THREE.ColorRepresentation; spec?: number; coat?: number; irid?: number;
  /** Real bioluminescence only. */
  emissive?: THREE.ColorRepresentation; glow?: number;
  /** Fin rays fanning from a point in the fin's own plane: x, y, rays per radian. */
  rays?: [number, number, number];
  /** Travelling body wave along local x: amplitude, wavenumber, speed, x where it starts (grows toward -x). */
  wave?: [number, number, number, number];
  /** Body curl along a turning path, from the same x as `wave`. The value is curvature toward +z. Share one object across all parts of an animal. */
  bend?: { value: number };
  /** Breathing: scales y and z by 1 + value, fading in between two x positions [from, to]. */
  swell?: { u: { value: number }; x: [number, number] };
  /** Current sway for a rooted colony, in the space all its parts share: tip travel at 1 unit of height, and the y of the root. */
  sway?: [number, number];
  /** Current sway for small instanced plumes rooted at their own origin: tip travel at 1 unit of height. */
  plume?: number;
  /** Overlapping fish scales: rows per unit along x, scales per radian around the body, strength 0..1, x where they end toward the head. */
  scales?: [number, number, number, number];
  /** Pale cross-bands along x: bands per unit, strength 0..1. */
  bands?: [number, number];
  /** Fine streaks running from the centre of a bell to its rim: streak frequency, strength 0..1. */
  streaks?: [number, number];
}
export const swim = { value: 0 };
const deforms = (o: SkinOpts) => !!(o.wave || o.sway || o.plume);
/** Vertex motion shared by the visible material and its shadow. Driven only by `uSwim`, which stands still under reduced motion. */
function motion(o: SkinOpts) {
  const w = o.wave, f = (v: number) => v.toFixed(4);
  return `#include <begin_vertex>
    float ph=0.;
    #ifdef USE_INSTANCING
    ph=float(gl_InstanceID)*2.4;
    #endif
    ${o.swell ? `transformed.yz*=1.+uSwell*smoothstep(${f(o.swell.x[0])},${f(o.swell.x[1])},position.x);` : ''}
    ${w ? `{ float g=clamp((${w[3].toFixed(3)}-position.x),0.,3.); transformed.z+=sin(position.x*${w[1].toFixed(3)}+uSwim*${w[2].toFixed(3)}+ph)*${w[0].toFixed(3)}*g+uBend*.5*g*g; }` : ''}
    ${o.plume ? `{ float h=max(position.y,0.); h*=h*${f(o.plume)}; transformed.x+=(sin(uSwim*.9+ph)+.35*sin(uSwim*2.3+ph*1.7))*h; transformed.z+=cos(uSwim*.7+ph*1.3)*h*.8; }` : ''}
    ${o.sway ? `{ vec3 q=position;
      #ifdef USE_INSTANCING
      q=(instanceMatrix*vec4(position,1.)).xyz;
      #endif
      float h=max(q.y-${f(o.sway[1])},0.), k=h*h/(.6+h)*${f(o.sway[0])};
      // Slow surge shared by the whole fan, then a smaller flutter that runs through the outer twigs.
      vec3 d=vec3(.45*sin(uSwim*.42+q.x*.8)+.22*sin(uSwim*1.15+q.x*4.+q.y*3.),-.10*sin(uSwim*.42+q.x*2.),sin(uSwim*.55+q.x*1.2+q.y*.6)+.30*sin(uSwim*1.35+q.x*5.-q.y*3.))*k;
      #ifdef USE_INSTANCING
      mat3 im=mat3(instanceMatrix); d=transpose(im)*d/dot(im[0],im[0]);
      #endif
      transformed+=d; }` : ''}`;
}
const MOTION_U = 'uniform float uSwim,uBend,uSwell;\n', bindMotion = (u: Record<string, THREE.IUniform>, o: SkinOpts) => { u.uSwim = swim; u.uBend = o.bend ?? { value: 0 }; u.uSwell = o.swell?.u ?? { value: 0 }; };
/** Live values stay out of the program cache key, so an animated bend never recompiles a shader. */
const keyOf = (o: SkinOpts) => JSON.stringify({ ...o, bend: !!o.bend, swell: o.swell?.x });

const NOISE3 = /* glsl */ `
float h3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float n3(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float f3(vec3 p){ return n3(p)*.55+n3(p*2.13+4.)*.28+n3(p*4.3+9.)*.17; }`;

/** Organic tissue: physical material with skin relief, blotching, sheen, and translucency that lights up in the lamps. */
export function skin(o: SkinOpts) {
  const thin = o.opacity !== undefined && o.opacity < 1, m = new THREE.MeshPhysicalMaterial({
    color: o.color, roughness: o.rough ?? 0.6, metalness: 0, transparent: thin, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide, depthWrite: !thin, vertexColors: o.vertexColors ?? false,
    emissive: o.emissive ?? 0x000000, emissiveIntensity: o.glow ?? 1, specularIntensity: o.spec ?? 0.5, sheen: o.sheen ?? 0, sheenRoughness: 0.55, sheenColor: new THREE.Color(o.sheenColor ?? '#ffffff'), clearcoat: o.coat ?? 0, clearcoatRoughness: 0.25, iridescence: o.irid ?? 0, iridescenceIOR: 1.4,
  });
  const tint = new THREE.Color(o.tint ?? '#000000'), bs = (o.bumpScale ?? 20).toFixed(2), ms = (o.mottleScale ?? 8).toFixed(2);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G); s.uniforms.uTint = { value: tint };
    bindMotion(s.uniforms, o);
    s.vertexShader = MOTION_U + 'varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', `${motion(o)}
      vL=position;
      #ifdef USE_INSTANCING
      vL+=instanceMatrix[3].xyz*7.;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\nuniform vec3 uTint; varying vec3 vL;\n${NOISE3}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.mottle ? `{ float q=f3(vL*${ms}); diffuseColor.rgb=mix(diffuseColor.rgb,uTint,smoothstep(.36,.68,q)*${o.mottle.toFixed(2)}); diffuseColor.rgb*=.80+.40*n3(vL*${ms}*3.7+2.); }` : ''}
        ${o.scales ? `{ vec2 q=vec2(vL.x*${o.scales[0].toFixed(1)},atan(vL.z,vL.y)*${o.scales[1].toFixed(1)}); float n=floor(q.x); float e=0.; for(int k=0;k<2;k++){ float c=n+float(k); vec2 d=vec2(q.x-c,fract(q.y+.5*mod(c,2.))-.5); float l=length(d*vec2(.86,1.25)); if(k==0) e=smoothstep(.62,.80,l)*(1.-smoothstep(.80,.96,l)); } diffuseColor.rgb*=1.+(.55*n3(vec3(floor(q),3.))-.30-e*1.1)*${o.scales[2].toFixed(2)}*smoothstep(${o.scales[3].toFixed(2)},${(o.scales[3] - 0.22).toFixed(2)},vL.x); diffuseColor.rgb=max(diffuseColor.rgb,vec3(0.)); }` : ''}
        ${o.bands ? `{ float b=abs(fract(vL.x*${o.bands[0].toFixed(1)}+.16*n3(vL*9.))-.5); diffuseColor.rgb=mix(diffuseColor.rgb,uTint,smoothstep(.10,.03,b)*smoothstep(.30,.62,n3(vL*vec3(${(o.bands[0] * 0.5).toFixed(1)},26.,26.)))*${o.bands[1].toFixed(2)}); }` : ''}
        ${o.streaks ? `{ float r=length(vL.xz)+1e-4; vec3 d=vec3(vL.xz/r,0.); float q=n3(d*${o.streaks[0].toFixed(1)}+vec3(0.,0.,r*1.6))*.6+n3(d*${(o.streaks[0] * 2.7).toFixed(1)}+vec3(3.,1.,r*2.4))*.4; float k=smoothstep(.30,.72,q)*smoothstep(.02,.30,r); diffuseColor.rgb=mix(diffuseColor.rgb*(1.+.35*k),uTint,k*${o.streaks[1].toFixed(2)}); diffuseColor.a*=.82+.30*k; }` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${o.rays ? `{ vec2 q=vL.xy-vec2(${o.rays[0].toFixed(3)},${o.rays[1].toFixed(3)}); float a=atan(q.y,abs(q.x))*${o.rays[2].toFixed(1)}; float ln=smoothstep(.30,.05,abs(fract(a)-.5)); diffuseColor.rgb*=.75+.35*ln; diffuseColor.a*=.72+.65*ln; }` : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${o.bump ? `{ vec3 vp=-vViewPosition; vec3 dx=dFdx(vp),dy=dFdy(vp); float k=length(dx)/max(length(dFdx(vL)),1e-7); float h=(f3(vL*${bs})+.35*n3(vL*${bs}*4.7))*${o.bump.toFixed(4)}*min(k,1e3);
          vec3 r1=cross(dy,normal),r2=cross(normal,dx); float det=dot(dx,r1)*faceDirection; vec3 gr=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); vec3 bn=abs(det)*normal-gr; if(dot(bn,bn)>0.) normal=normalize(bn); }` : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float nv=abs(dot(normalize(vViewPosition),normal)), fr=pow(1.-nv,${(o.edgePower ?? 2.2).toFixed(2)});
          // In air (water drained), a soft camera-side fill, like a photographer's reflector. Near-black skin is lifted so form and colour still read.
          if(uAbove>.5){ float lu=dot(diffuseColor.rgb,vec3(.3333)); totalEmissiveRadiance+=diffuseColor.rgb*(.25+.75*nv)*(${thin ? '.10+.9' : '.30+4.0'}*(1.-smoothstep(.004,.10,lu)))*uDrain; }
          ${o.through ? `totalEmissiveRadiance+=diffuseColor.rgb*lampAt(-vViewPosition)*(${(o.through * 0.2).toFixed(3)}+fr*${(o.through * 0.16).toFixed(3)}); totalEmissiveRadiance+=diffuseColor.rgb*uWMid*${o.through.toFixed(2)};` : ''}
          ${thin ? `diffuseColor.a=clamp(diffuseColor.a+fr*${(o.edge ?? 0.5).toFixed(3)},0.,1.);` : ''} }`);
  };
  m.customProgramCacheKey = () => keyOf(o);
  if (deforms(o) && !thin) { // the shadow has to follow the moving body
    const d = new THREE.MeshDepthMaterial(); d.onBeforeCompile = (s) => { bindMotion(s.uniforms, o); s.vertexShader = MOTION_U + s.vertexShader.replace('#include <begin_vertex>', motion(o)); };
    d.customProgramCacheKey = () => 'depth' + keyOf(o); m.userData.depth = d;
  }
  return m;
}

/** A true light source (photophore, lure). Drawn in the bloom layer. */
export const glowMat = (color: THREE.ColorRepresentation, gain = 2.5) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain) });
export function glowing<T extends THREE.Object3D>(o: T): T { o.traverse((c) => { c.layers.enable(2); c.userData.noShadow = true; }); return o; }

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

/**
 * Soft-rayed fin. ray(u) gives [baseX, baseY, tipX, tipY] for u in 0..1 across the fin. The membrane is cut back
 * between rays, cupped by `camber`, and thinner than the rays. Use a double-sided skin with vertexColors.
 */
export function fan(rays: number, ray: (u: number) => [number, number, number, number], camber = 0.03, cut = 0.05, per = 8) {
  const nu = rays * per, nv = 10, pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu, w = Math.abs(Math.cos(Math.PI * u * rays)), k = Math.pow(w, 5), [bx, by, tx, ty] = ray(u), L = 1 - cut * (1 - Math.pow(w, 1.5)) - 0.07 * noise3(u * rays * 0.35, 2, 5);
    for (let j = 0; j <= nv; j++) {
      const v = (j / nv) * L; pos.push(bx + (tx - bx) * v, by + (ty - by) * v, camber * Math.sin(v * 1.9) + 0.10 * camber * Math.cos(Math.PI * u * rays * 2) * v);
      const c = 0.62 + 0.62 * k; col.push(c, c, c, (0.62 + 0.38 * k) * (1 - 0.40 * v * v));
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Evenly random surface points of an indexed mesh, weighted by triangle area: position and normal. */
export function scatter(g: THREE.BufferGeometry, r: () => number) {
  const p = g.attributes.position, n = g.attributes.normal, ix = g.index!, cum = new Float32Array(ix.count / 3), a = V(), b = V(), c = V(); let s = 0;
  for (let i = 0; i < cum.length; i++) { a.fromBufferAttribute(p, ix.getX(i * 3)); b.fromBufferAttribute(p, ix.getX(i * 3 + 1)).sub(a); c.fromBufferAttribute(p, ix.getX(i * 3 + 2)).sub(a); s += b.cross(c).length(); cum[i] = s; }
  return (pos: THREE.Vector3, nor: THREE.Vector3) => {
    const t = r() * s; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < t) lo = m + 1; else hi = m; }
    let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const i = ix.getX(lo * 3), j = ix.getX(lo * 3 + 1), k = ix.getX(lo * 3 + 2), w = 1 - u - v;
    pos.fromBufferAttribute(p, i).multiplyScalar(w).addScaledVector(a.fromBufferAttribute(p, j), u).addScaledVector(a.fromBufferAttribute(p, k), v);
    nor.fromBufferAttribute(n, i).multiplyScalar(w).addScaledVector(a.fromBufferAttribute(n, j), u).addScaledVector(a.fromBufferAttribute(n, k), v).normalize();
  };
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
  constructor(private nu: number, private nv: number, private f: (u: number, v: number, t: number, o: THREE.Vector3) => void, mat: THREE.Material, private closed = false) {
    this.pos = new THREE.BufferAttribute(new Float32Array((nu + 1) * (nv + 1) * 3), 3);
    const idx: number[] = [];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j; idx.push(a, a + nv + 1, a + 1, a + 1, a + nv + 1, a + nv + 2); }
    this.geo.setAttribute('position', this.pos); this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.update(0); if (closed) { orient(this.geo); this.weld(); } // shadows need outward normals
  }
  update(t: number) {
    const o = V(); let k = 0;
    for (let i = 0; i <= this.nu; i++) for (let j = 0; j <= this.nv; j++) { this.f(i / this.nu, j / this.nv, t, o); this.pos.setXYZ(k++, o.x, o.y, o.z); }
    this.pos.needsUpdate = true; this.geo.computeVertexNormals(); if (this.closed) this.weld();
    return this;
  }
  /** Join the shading where u = 1 meets u = 0, and at the two poles. */
  private weld() {
    const n = this.geo.attributes.normal, p = this.pos, w = this.nv + 1, last = this.nu * w;
    for (let j = 0; j < w; j++) { const x = n.getX(j) + n.getX(last + j), y = n.getY(j) + n.getY(last + j), z = n.getZ(j) + n.getZ(last + j), l = Math.hypot(x, y, z) || 1; n.setXYZ(j, x / l, y / l, z / l); n.setXYZ(last + j, x / l, y / l, z / l); }
    for (const j of [0, this.nv]) {
      const m = (this.nu >> 1) * w + j; if (Math.hypot(p.getX(j) - p.getX(m), p.getY(j) - p.getY(m), p.getZ(j) - p.getZ(m)) > 1e-3) continue;
      let x = 0, y = 0, z = 0; for (let i = 0; i <= this.nu; i++) { const k = i * w + (j ? j - 1 : 1); x += n.getX(k); y += n.getY(k); z += n.getZ(k); } const l = Math.hypot(x, y, z) || 1; for (let i = 0; i <= this.nu; i++) n.setXYZ(i * w + j, x / l, y / l, z / l);
    }
    n.needsUpdate = true;
  }
}

export const ball = (r: number, mat: THREE.Material, x = 0, y = 0, z = 0, seg = 16) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg * 0.7 | 0)), mat); m.position.set(x, y, z); return m; };

const lat = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export function noise3(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t), f = s(x - i), g = s(y - j), h = s(z - k), L = (a: number, b: number, t: number) => a + (b - a) * t;
  return L(L(L(lat(i, j, k), lat(i + 1, j, k), f), L(lat(i, j + 1, k), lat(i + 1, j + 1, k), f), g), L(L(lat(i, j, k + 1), lat(i + 1, j, k + 1), f), L(lat(i, j + 1, k + 1), lat(i + 1, j + 1, k + 1), f), g), h) * 2 - 1;
}
const fbm3 = (x: number, y: number, z: number, o: number) => { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * noise3(x, y, z); x = x * 2.03 + 11.3; y = y * 2.03 + 5.1; z = z * 2.03 + 7.9; a *= 0.5; } return s; };

/**
 * Weathered outcrop: joint-bounded block with bedding ledges, chipped edges and multi-octave roughness.
 * detail 40 gives about 17,000 smooth-shaded vertices.
 */
export function crag(seed: number, sx: number, sy: number, sz: number, mat: THREE.Material, detail = 40) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-5);
  const p = g.attributes.position, v = V(), r = rng(seed * 97 + 11), S = Math.max(sx, sy, sz);
  const planes = Array.from({ length: 13 }, () => ({ n: V(r() - 0.5, (r() - 0.5) * 0.8, r() - 0.5).normalize(), d: 0.66 + r() * 0.26 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); const q = v.clone(); let k = 1.02; for (const c of planes) { const t = v.dot(c.n); if (t > 0) { const m = c.d / t, e = 0.05; k = k + e < m ? k : m + e < k ? m : (() => { const h = 0.5 + (m - k) / (2 * e); return m + (k - m) * h - e * h * (1 - h); })(); } }
    const x = q.x * sx * k + seed * 3.1, y = q.y * sy * k, z = q.z * sz * k, F = 1 / S;
    const bed = y / (0.17 * S) + noise3(x * 1.6 * F, 3, z * 1.6 * F) * 0.7, f = bed - Math.floor(bed), hard = noise3(Math.floor(bed) * 5.3, seed, 1) * 0.5 + 0.5;
    k *= 1 + (Math.min(1, f * 7) * Math.min(1, (1 - f) * 3.2) - 0.7) * 0.085 * (0.4 + hard) + fbm3(x * 2.1 * F, y * 2.1 * F, z * 2.1 * F, 3) * 0.26 + fbm3(x * 8 * F, y * 11 * F, z * 8 * F, 4) * 0.075 - Math.max(0, 0.13 - Math.abs(noise3(x * 3.3 * F + 9, y * 2 * F, z * 3.3 * F))) * 0.75;
    p.setXYZ(i, v.x * k * sx, v.y * k * sy, v.z * k * sz);
  }
  g.computeVertexNormals(); return new THREE.Mesh(g, mat);
}

export function instances(g: THREE.BufferGeometry, m: THREE.Material, list: { p: THREE.Vector3; q?: THREE.Quaternion; s: number | THREE.Vector3; c?: THREE.Color }[]) {
  const im = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4(), I = new THREE.Quaternion();
  list.forEach((e, i) => { im.setMatrixAt(i, M.compose(e.p, e.q ?? I, typeof e.s === 'number' ? V(e.s, e.s, e.s) : e.s)); if (e.c) im.setColorAt(i, e.c); });
  im.frustumCulled = false;
  return im;
}

/** Small lit flecks whose positions are set on the CPU: silt, seep bubbles, food particles. Sizes in model units. Lit by the lamps, never self-lit. */
export class Motes {
  readonly pos: THREE.BufferAttribute; readonly fade: THREE.BufferAttribute; readonly mesh: THREE.Points;
  constructor(readonly n: number, size: (i: number) => number, color: THREE.ColorRepresentation, gain = 1) {
    const g = new THREE.BufferGeometry(), sz = new Float32Array(n), half = { value: 400 }, scale = { value: 1 }; for (let i = 0; i < n; i++) sz[i] = size(i);
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.fade = new THREE.BufferAttribute(new Float32Array(n).fill(1), 1);
    g.setAttribute('position', this.pos); g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1)); g.setAttribute('aFade', this.fade);
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...G, uHalf: half, uScale: scale, uC: { value: new THREE.Color(color).multiplyScalar(gain) } },
      vertexShader: G_DECL + 'attribute float aSize,aFade; uniform float uHalf,uScale; uniform vec3 uC; varying vec4 vC; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; float d=length(p.xyz), px=aSize*uScale*projectionMatrix[1][1]*uHalf/max(d,.05)*2.; vC=vec4(uC*exp(-uExt*d)*min(lampAt(p.xyz)*1.6,2.5)+uC*uWMid*2.,aFade*min(1.,px*px/2.)*(1.-uAbove)); gl_PointSize=clamp(px,1.4,40.); }',
      fragmentShader: 'varying vec4 vC; void main(){ float r=length(gl_PointCoord-.5), a=smoothstep(.5,.12,r)*vC.a; if(a<.004) discard; gl_FragColor=vec4(vC.rgb,a); }' }));
    this.mesh.frustumCulled = false; this.mesh.userData.noShadow = true;
    this.mesh.onBeforeRender = (r) => { half.value = (r.getRenderTarget()?.height ?? r.domElement.height) / 2; scale.value = this.mesh.matrixWorld.getMaxScaleOnAxis(); };
  }
  set(i: number, x: number, y: number, z: number, fade: number) { this.pos.setXYZ(i, x, y, z); this.fade.setX(i, fade); }
  flush() { this.pos.needsUpdate = this.fade.needsUpdate = true; }
}
