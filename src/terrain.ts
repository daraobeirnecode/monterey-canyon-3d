import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { sample, type Dem, type Raster } from './data';
import { fbm, noise, ridged, smooth } from './noise';
import { G, SUN_AIR } from './optics';
import type { SurfaceMaps } from './textures';

type Kind = 'region' | 'tile' | 'patch' | 'prop';

/** PBR ground: slope- and depth-driven mud, bedded rock and coastal land, textured triplanar in world space. */
export function groundMaterial(kind: Kind, maps: SurfaceMaps, shared: Record<string, THREE.IUniform>, opts: { low?: boolean; tint?: string } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: opts.tint ?? '#ffffff', roughness: 0.92, metalness: 0 });
  m.defines = { ...m.defines, ['K_' + kind.toUpperCase()]: 1, ...(opts.low ? { LOW: 1 } : {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, shared, { tRock: { value: maps.rock }, tMud: { value: maps.mud } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 vP,vWp,vNw; uniform float uVE,uMorph;
      #ifdef K_TILE
      attribute float aHi;
      #endif`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      #if defined(K_REGION)||defined(K_TILE)
      objectNormal=normalize(vec3(objectNormal.x*uVE,objectNormal.y,objectNormal.z*uVE));
      #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef K_TILE
      transformed.y=mix(position.y,aHi,uMorph);
      #endif
      #if defined(K_REGION)||defined(K_TILE)
      transformed.y*=uVE;
      #endif
      vP=transformed; vNw=normalize(mat3(modelMatrix)*objectNormal);`)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n vWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>
      varying vec3 vP,vWp,vNw; uniform sampler2D tRock,tMud,tRelief,tFar,tShade,tShadeFar; uniform vec4 uBox,uFar,uRect,uHole; uniform float uMorph;
      vec3 gN; float gR,gAO,gSun;
      vec3 unpackN(vec4 r){ return normalize(vec3((r.x*2.-1.)*uVE,r.y,(r.z*2.-1.)*uVE)); }
      vec4 S(sampler2D t,vec2 u){ vec4 a=texture2D(t,u); a.xy=a.xy*2.-1.; return a; }
      /** Triplanar rock and mud at one scale. xyz = tilt, w packs height and tone. */
      void layer(vec3 p,vec3 w,float L,float seed,out vec3 rt,out vec2 rh,out vec3 mt,out vec2 mh){
        vec3 q=p/L+seed*.37; vec4 a=S(tRock,q.zy),b=S(tRock,q.xy),c=S(tMud,q.xz);
        rt=vec3(0.,a.y,a.x)*w.x+vec3(b.x,b.y,0.)*w.z; float k=w.x+w.z+1e-3;
        rt+=vec3(c.x,0.,c.y)*w.y*.8; rh=(a.zw*w.x+b.zw*w.z+c.zw*w.y);
        mt=vec3(c.x,0.,c.y)*(w.y+.35)+rt*.18; mh=c.zw; }
      float iso(float e,float s){ float x=e/s,w=fwidth(x); float d=abs(fract(x-.5)-.5); return (1.-smoothstep(w*.5,w*1.5,d))*(1.-smoothstep(.15,.5,w)); }
      float caus(vec2 p){ float t=uTime*.4; vec2 q=p*.42; float a=0.; for(int i=0;i<3;i++){ q+=vec2(sin(q.y*1.7+t),cos(q.x*1.5-t*.9))*.55; a+=abs(sin(q.x+q.y)); } return pow(max(0.,1.-a*.42),3.); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        #ifdef K_REGION
        if(vWp.x>uRect.x&&vWp.x<uRect.z&&vWp.z>uRect.y&&vWp.z<uRect.w) discard;
        #endif
        #ifdef K_TILE
        if(vWp.x>uHole.x&&vWp.x<uHole.z&&vWp.z>uHole.y&&vWp.z<uHole.w) discard;
        #endif
        vec3 n=normalize(vNw); float dist=length(vFogV), e=vWp.y/uVE; gAO=1.;
        vec2 ruv=(vWp.xz-uBox.xy)/(uBox.zw-uBox.xy);
        #if defined(K_REGION)||defined(K_TILE)
        { vec4 r=texture2D(tRelief,ruv); vec3 rn=unpackN(r); gAO=r.w;
          #ifdef K_REGION
          if(uAbove>.5){ // ease into the coarser surroundings over the last 2 km
            vec2 eb=min(vWp.xz-uBox.xy,uBox.zw-vWp.xz); float k=smoothstep(0.,2000.,min(eb.x,eb.y)); vec4 q=texture2D(tFar,(vWp.xz-uFar.xy)/(uFar.zw-uFar.xy)); rn=normalize(mix(unpackN(q),rn,k)); gAO=mix(q.w,gAO,k); }
          n=rn;
          #else
          n=normalize(mix(rn,n,uMorph));
          #endif
        }
        #endif
        // Cast shadows in air: tShade holds the height below which each point is hidden from the sun by other terrain.
        gSun=1.;
        if(uAbove>.5){ vec2 eb=min(vWp.xz-uBox.xy,uBox.zw-vWp.xz); float k=smoothstep(0.,2000.,min(eb.x,eb.y)), s=k>0.?texture2D(tShade,ruv).r:0.; if(k<1.) s=mix(texture2D(tShadeFar,(vWp.xz-uFar.xy)/(uFar.zw-uFar.xy)).r,s,k); gSun=smoothstep(-14.,22.,e-s); }
        #ifdef K_PROP
        float slope=1.;
        #else
        float slope=1.-n.y;
        #endif
        vec3 w=pow(abs(n),vec3(5.)); w/=w.x+w.y+w.z;
        // Texture scale follows distance (factor 4 per level), so detail stays crisp from 1 m to 50 km.
        float lod=max(0.,log2(max(dist,.2)/2.2)*.5), l=floor(lod), f=smoothstep(.25,.9,lod-l), L=2.6*exp2(2.*l);
        #ifdef K_PROP
        vec3 p=vWp-uSite;
        #else
        vec3 p=vP;
        #endif
        vec3 rt,mt,rt2,mt2; vec2 rh,mh,rh2,mh2; layer(p,w,L,l,rt,rh,mt,mh); layer(p,w,L*4.,l+1.,rt2,rh2,mt2,mh2);
        #ifndef LOW
        { vec3 a,b; vec2 c,d; layer(p,w,L*16.,l+2.,a,c,b,d); rt2+=a*.8; rh2=mix(rh2,c,.4); mt2+=b*.6; mh2=mix(mh2,d,.4); }
        #endif
        rt=mix(rt,rt2*.85,f)+rt2*.45; rh=mix(rh,rh2,f*.7+.15); mt=mix(mt,mt2*.85,f)+mt2*.35; mh=mix(mh,mh2,f*.7+.15);
        float far=smoothstep(150.,2500.,dist), ang=acos(clamp(n.y,-1.,1.))*57.3;
        // Mud drapes gentle ground and ledge tops; bare rock shows on steep faces.
        float rock=smoothstep(15.,35.,ang/mix(1.,mix(1.,1.6,step(1.5,uVE)),far)+(rh.x-.5)*26.*(1.-far*.6)-rt.y*8.);
        #ifdef K_PROP
        rock=smoothstep(.72,.35,n.y+(mh.x-.45)*.5);
        #endif
        vec3 tilt=mix(mt*.5,rt*1.7,rock)*mix(1.,.22,far); if(uAbove>.5) tilt*=mix(.42,1.,far); /* softer in hard sunlight */ vec3 nn=normalize(n+tilt);
        float cav=mix(mh.x,rh.x,rock); float occ=mix(smoothstep(.05,.62,cav),1.,.38);
        vec3 col; float R;
        if(e>0.&&uAbove>.5){
          float d=mh.y, big=texture2D(tMud,vWp.xz/5200.).w, mid=texture2D(tMud,vWp.xz/900.+.3).w;
          vec3 sand=mix(vec3(.50,.43,.31),vec3(.62,.55,.42),d), gold=mix(vec3(.30,.235,.115),vec3(.42,.335,.17),d), scrub=mix(vec3(.060,.078,.038),vec3(.125,.135,.068),d), wood=mix(vec3(.022,.036,.020),vec3(.050,.064,.034),d), rk=mix(vec3(.13,.12,.11),vec3(.27,.25,.22),rh.y);
          float wet=smoothstep(.50,.72,big*.55+mid*.45+clamp(-n.x*.0+n.z*-.55,-.2,.3)+smoothstep(80.,500.,e)*.22);
          col=mix(gold,scrub,smoothstep(.36,.58,mid*.6+big*.4+smoothstep(20.,240.,e)*.12)); col=mix(col,wood,wet);
          float farm=smoothstep(60.,10.,e)*smoothstep(.06,.01,slope); vec2 fq=floor(vWp.xz/vec2(420.,300.)); float fh=fract(sin(dot(fq,vec2(12.9,78.2)))*43758.5); col=mix(col,mix(vec3(.10,.125,.055),vec3(.27,.22,.14),fh),farm*.75);
          col=mix(sand,col,smoothstep(4.,15.,e+mid*8.-4.)); col=mix(col,rk,smoothstep(.16,.42,slope)*.75);
          col*=mix(.72,1.15,occ); R=.93;
        } else {
          float d=max(-e,0.);
          vec3 mudA=mix(vec3(.30,.27,.19),vec3(.225,.225,.175),smoothstep(20.,200.,d)); mudA=mix(mudA,vec3(.225,.207,.180),smoothstep(400.,1600.,d)); mudA=mix(mudA,vec3(.245,.226,.198),smoothstep(2200.,3000.,d));
          vec3 mud=mudA*(.58+.80*mh.y)*mix(.82,1.08,occ);
          vec3 rk=mix(vec3(.040,.038,.036),vec3(.250,.222,.186),smoothstep(.15,.85,rh.y)); rk=mix(rk,vec3(.17,.105,.060),smoothstep(.55,.85,rh2.y)*.35); rk*=mix(.35,1.18,smoothstep(.10,.60,rh.x));
          if(uAbove>.5) rk=mix(rk,vec3(.150,.134,.112),.5*(1.-far));
          // Silt settles on every upward-facing step.
          rk=mix(rk,mud*.92,smoothstep(.30,.75,nn.y)*.72);
          col=mix(mud,rk,rock); if(uAbove>.5) col*=mix(vec3(1.72,1.62,1.44),vec3(.92,.94,1.0),smoothstep(60.,2600.,d)); // pale shelf sand to darker deep mud R=mix(.93,.80,rock)-.06*(rh.x-.5);
        }
        if(uAbove>.5) col*=mix(1.,smoothstep(.05,.95,gAO),.55*uDrain); diffuseColor.rgb*=col; gN=nn; gR=R; gAO*=occ;
        if(uContour>.01&&e<0.){ float c=max(iso(e,100.)*.45,iso(e,500.)); if(uAbove<.5) c=max(c,iso(e,10.)*.4*(1.-smoothstep(60.,220.,dist))); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.72,.72),c*.62*uContour); }
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal=normalize((viewMatrix*vec4(gN,0.)).xyz);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if(uCaus>.01&&uAbove<.5) totalEmissiveRadiance+=diffuseColor.rgb*caus(vP.xz)*uCaus*vec3(.5,1.,.92)*max(gN.y,0.)*exp((vWp.y-uSea)/uVE/45.)*2.2;`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n if(uAbove>.5){ reflectedLight.directDiffuse*=gSun; reflectedLight.directSpecular=vec3(0.); /* dry ground has no gloss */ }')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        irradiance*=gAO*(uAbove>.5?1.:exp(clamp((vWp.y-uCamY)/(uDownH*uVE),-3.,2.2)));`);
    // The surroundings dissolve into haze well before their edge.
    if (kind === 'region') s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', `#include <fog_fragment>
      if(uAbove>.5){ gl_FragColor.rgb=mix(hazeCol(normalize((vec4(vFogV,0.)*viewMatrix).xyz)),gl_FragColor.rgb,mapped(vWp.xz,uFar)); }`);
    if (kind === 'prop') s.fragmentShader = s.fragmentShader.replace('uniform sampler2D tRock', 'uniform vec3 uSite; uniform sampler2D tRock');
  };
  m.customProgramCacheKey = () => 'ground-' + kind + (opts.low ? '-low' : '');
  return m;
}

/** Packed normal (RGB) and broad ambient occlusion (A) from an elevation grid. */
function reliefTexture(g: Raster) {
  const { w, h, z } = g, px = new Uint8Array(w * h * 4), dx = (g.x1 - g.x0) / (w - 1), dz = (g.z1 - g.z0) / (h - 1);
  const blur = (src: Float32Array, r: number) => {
    const a = new Float32Array(w * h), b = new Float32Array(w * h), k = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x <= r; x++) s += src[o + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { a[o + x] = s * k; s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += a[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { b[y * w + x] = s * k; s += a[Math.min(h - 1, y + r + 1) * w + x] - a[Math.max(0, y - r) * w + x]; } }
    return b;
  };
  const q = 40.5 / dx, b1 = blur(z, Math.max(2, Math.round(6 * q))), b2 = blur(z, Math.max(4, Math.round(32 * q)));
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const c0 = Math.max(0, c - 1), c1 = Math.min(w - 1, c + 1), r0 = Math.max(0, r - 1), r1 = Math.min(h - 1, r + 1), j = r * w + c, i = j * 4;
    let nx = -(z[r * w + c1] - z[r * w + c0]) / ((c1 - c0) * dx), nz = -(z[r1 * w + c] - z[r0 * w + c]) / ((r1 - r0) * dz); const l = 1 / Math.hypot(nx, 1, nz); nx *= l; nz *= l;
    px[i] = (nx * 0.5 + 0.5) * 255; px[i + 1] = l * 255; px[i + 2] = (nz * 0.5 + 0.5) * 255;
    px[i + 3] = 255 * Math.min(1, Math.max(0.16, 0.86 + (z[j] - b1[j]) / 260 + (z[j] - b2[j]) / 1500));
  }
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

/**
 * Terrain shadows for the fixed sun in air. Sweeping away from the sun, each cell keeps the height (true metres)
 * of the shadow cast over it by everything up-sun. The sun azimuth is within 45 degrees of west, so columns are swept west to east.
 */
function shadowGrid(g: Raster, ve: number, seed?: (z: number) => number): Float32Array {
  const { w, h, z } = g, dx = (g.x1 - g.x0) / (w - 1), dz = (g.z1 - g.z0) / (h - 1), H = new Float32Array(w * h), flat = Math.hypot(SUN_AIR.x, SUN_AIR.z);
  const dr = ((SUN_AIR.z / -SUN_AIR.x) * dx) / dz, drop = ((dx * flat) / -SUN_AIR.x) * (SUN_AIR.y / flat) / ve;
  for (let r = 0; r < h; r++) H[r * w] = seed ? seed(g.z0 + r * dz) : -9000;
  for (let c = 1; c < w; c++) for (let r = 0; r < h; r++) {
    const p = Math.min(h - 1.001, Math.max(0, r + dr)), i = p | 0, f = p - i, a = i * w + c - 1, b = a + w;
    H[r * w + c] = Math.max(z[a], H[a]) * (1 - f) + Math.max(z[b], H[b]) * f - drop;
  }
  return H;
}
function shadowTexture(H: Float32Array, w: number, h: number) {
  const px = new Uint16Array(H.length); for (let i = 0; i < px.length; i++) px[i] = THREE.DataUtils.toHalfFloat(H[i]);
  const t = new THREE.DataTexture(px, w, h, THREE.RedFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** The 0 m contour of a grid as polylines (marching squares). Short loops such as ponds are dropped. */
function shoreline(g: Raster, minKm: number, keep: (x: number, z: number) => boolean): THREE.Vector2[][] {
  const { w, h, z } = g, dx = (g.x1 - g.x0) / (w - 1), dz = (g.z1 - g.z0) / (h - 1), next = new Map<number, number[]>(), at = (k: number) => { // edge id: 2 * cell + (0 = eastward edge, 1 = southward edge)
    const i = k >> 1, j = k & 1 ? i + w : i + 1, t = z[i] / (z[i] - z[j]), c = i % w, r = (i / w) | 0; return k & 1 ? new THREE.Vector2(g.x0 + c * dx, g.z0 + (r + t) * dz) : new THREE.Vector2(g.x0 + (c + t) * dx, g.z0 + r * dz); };
  const join = (a: number, b: number) => { for (const [p, q] of [[a, b], [b, a]]) { const l = next.get(p); if (l) l.push(q); else next.set(p, [q]); } };
  for (let r = 0; r < h - 1; r++) for (let c = 0; c < w - 1; c++) {
    const i = r * w + c, a = z[i] > 0, b = z[i + 1] > 0, d = z[i + w] > 0, e = z[i + w + 1] > 0; if (a === b && b === d && d === e) continue; if (!keep(g.x0 + c * dx, g.z0 + r * dz)) continue;
    const s: number[] = []; if (a !== b) s.push(2 * i); if (b !== e) s.push(2 * (i + 1) + 1); if (d !== e) s.push(2 * (i + w)); if (a !== d) s.push(2 * i + 1); for (let k = 0; k + 1 < s.length; k += 2) join(s[k], s[k + 1]);
  }
  const done = new Set<number>(), out: THREE.Vector2[][] = [];
  const walk = (k: number) => { const l: number[] = []; for (let n: number | undefined = k; n !== undefined && !done.has(n); n = next.get(n)!.find((q) => !done.has(q))) { done.add(n); l.push(n); } return l; };
  for (const k of next.keys()) if (!done.has(k)) { const f = walk(k), b = next.get(k)!.find((q) => !done.has(q)), l = (b === undefined ? f : [...walk(b).reverse(), ...f]).map(at); let len = 0; for (let i = 1; i < l.length; i++) len += l[i].distanceTo(l[i - 1]); if (len > minKm * 1000) out.push(l); }
  return out;
}

/** Mesh coordinates along one axis: even inside the detailed box, then steadily wider out to the far edge. */
function meshAxis(n: number, a: number, b: number, lo: number, hi: number, side: number) {
  const st = (b - a) / (n - 1), grow = (len: number) => { let p = 1.0001, q = 1.5; for (let i = 0; i < 50; i++) { const g = (p + q) / 2; if ((st * g * (g ** side - 1)) / (g - 1) < len) p = g; else q = g; } const o: number[] = []; let s = 0, d = st; for (let i = 0; i < side; i++) { d *= p; s += d; o.push(Math.min(len, s)); } return o; };
  return [...grow(a - lo).reverse().map((d) => a - d), ...Array.from({ length: n }, (_, i) => a + st * i), ...grow(hi - b).map((d) => b + d)];
}

function indexGrid(n: number, m: number) {
  const idx = new Uint32Array((n - 1) * (m - 1) * 6); let k = 0;
  for (let r = 0; r < m - 1; r++) for (let c = 0; c < n - 1; c++) { const a = r * n + c, b = a + 1, d = a + n, e = d + 1; idx.set([a, d, b, b, d, e], k); k += 6; }
  return new THREE.BufferAttribute(idx, 1);
}

/** A cleared, silty shelf under seafloor subjects. r = flat radius in metres. */
export interface Pad { x: number; z: number; r: number; tilt?: number }

/**
 * Near-field mesh around one stop: about 0.15 m spacing at the centre, 2 m at the rim.
 * Its base is the real tile surface. The ledges, gullies and roughness on top are procedural.
 */
export class Patch {
  readonly mesh: THREE.Mesh; readonly half: number; private ax: Float32Array; private y: Float32Array; readonly n: number;
  constructor(readonly dem: Dem, readonly k: number, readonly cx: number, readonly cz: number, out: [number, number], mat: THREE.Material, pad: Pad | null) {
    const n = (this.n = dem.mobile ? 176 : 352), H = (this.half = dem.mobile ? 80 : 105), t = dem.tiles[k]!, a = dem.mobile ? 0.17 : 0.2, ax = (this.ax = new Float32Array(n)), ve = dem.ve;
    for (let i = 0; i < n; i++) { const u = (i / (n - 1)) * 2 - 1; ax[i] = H * (a * u + (1 - a) * u * Math.abs(u) ** 2.4); }
    const y = (this.y = new Float32Array(n * n)), pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3);
    const [ox, oz] = out, tx = -oz, tz = ox, base = (x: number, z: number) => dem.tileCubic(t, x, z) * ve;
    const rough = (lx: number, lz: number) => {
      const x = cx + lx, z = cz + lz, b = base(x, z), gx = (base(x + 5, z) - b) / 5, gz = (base(x, z + 5) - b) / 5, ang = Math.atan(Math.hypot(gx, gz)) * 57.3;
      const rock = smooth(13, 33, ang + 9 * noise(lx / 21, lz / 21)), al = lx * tx + lz * tz, dn = lx * ox + lz * oz;
      let h = b + fbm(lx / 26, lz / 26, 3) * (0.8 + 2.6 * rock);
      // Gullies and buttresses run down the slope.
      const wv = noise(lx / 17 + 5, lz / 17) * 3.2; h += rock * (ridged((al + wv) / 11, dn / 44, 3) - 0.42) * 4.4; h -= rock * smooth(0.75, 0.98, 1 - Math.abs(noise((al + wv * 0.6) / 5.5 + 40, dn / 40))) * 0.9;
      // Bedding ledges: resistant layers stand out as steps.
      for (const [T, k2, s] of [[2.3, 0.8, 0], [0.62, 0.62, 9]] as const) {
        const q = h / T + noise(lx / 31 + s, lz / 31) * 0.7 + noise(lx / 6 + s, lz / 6) * 0.22, f = q - Math.floor(q), step = smooth(0.5, 0.96, f) * 0.86 + f * 0.14;
        h += T * (step - f) * rock * k2 * smooth(-0.35, 0.25, noise(lx / 13 + 3 * s, lz / 13 + 2));
      }
      h += rock * (ridged(lx / 2.3, lz / 2.3, 4) - 0.4) * 0.52 + fbm(lx / 1.5, lz / 1.5, 3) * (0.018 + 0.187 * rock);
      const rim = 1 - smooth(0.72, 0.96, Math.max(Math.abs(lx), Math.abs(lz)) / H);
      const rimBase = rim < 1 ? dem.elev(x, z, k) * ve : b; return rimBase + (h - rimBase) * rim;
    };
    const yc = pad ? rough(pad.x - cx, pad.z - cz) : 0;
    for (let r = 0, i = 0; r < n; r++) for (let c = 0; c < n; c++, i++) {
      const lx = ax[c], lz = ax[r]; let h = rough(lx, lz);
      if (pad) {
        const px = cx + lx - pad.x, pz = cz + lz - pad.z, d = Math.hypot(px, pz) * (1 + 0.28 * noise(lx / 2.1 + 9, lz / 2.1)), e = px * ox + pz * oz;
        const w = 1 - smooth(pad.r, pad.r * 1.9 + 1.2, d); if (w > 0) h += (yc - e * (pad.tilt ?? 0.06) + fbm(lx / 2.6, lz / 2.6, 3) * 0.055 - h) * w;
      }
      y[i] = h; pos.set([lx, h, lz], i * 3);
    }
    for (let r = 0, i = 0; r < n; r++) for (let c = 0; c < n; c++, i++) {
      const c0 = Math.max(0, c - 1), c1 = Math.min(n - 1, c + 1), r0 = Math.max(0, r - 1), r1 = Math.min(n - 1, r + 1);
      const gx = (y[r * n + c1] - y[r * n + c0]) / (ax[c1] - ax[c0]), gz = (y[r1 * n + c] - y[r0 * n + c]) / (ax[r1] - ax[r0]), l = 1 / Math.hypot(gx, 1, gz); nor.set([-gx * l, l, -gz * l], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(indexGrid(n, n));
    this.mesh = new THREE.Mesh(g, mat); this.mesh.position.set(cx, 0, cz); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.visible = false;
  }
  contains(x: number, z: number) { return Math.max(Math.abs(x - this.cx), Math.abs(z - this.cz)) < this.half - 0.5; }
  heightAt(x: number, z: number): number {
    const { ax, n, y } = this, find = (v: number) => { let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (ax[m] <= v) a = m; else b = m; } return a; };
    const lx = x - this.cx, lz = z - this.cz, c = find(lx), r = find(lz), fx = (lx - ax[c]) / (ax[c + 1] - ax[c]), fz = (lz - ax[r]) / (ax[r + 1] - ax[r]), i = r * n + c;
    return fx + fz <= 1 ? y[i] + (y[i + 1] - y[i]) * fx + (y[i + n] - y[i]) * fz : y[i + n + 1] + (y[i + n] - y[i + n + 1]) * (1 - fx) + (y[i + 1] - y[i + n + 1]) * (1 - fz);
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}

export class Terrain {
  readonly group = new THREE.Group(); readonly axis: THREE.Line;
  /** The 0 m line along the coast, shown while the water is away. */
  readonly shore = new THREE.Group(); private shoreMat: LineMaterial; private shade = new Map<number, [THREE.Texture, THREE.Texture]>();
  private tiles = new Map<number, THREE.Mesh>(); readonly patches = new Map<number, Patch>();
  private morph = { value: 0 }; private rect = { value: new THREE.Vector4(0, 0, -1, -1) }; private hole = { value: new THREE.Vector4(0, 0, -1, -1) };
  readonly shared: Record<string, THREE.IUniform>; private tileMat: THREE.Material; private patchMat: THREE.Material;
  active = -1; private patch: Patch | null = null;
  constructor(private dem: Dem, readonly maps: SurfaceMaps) {
    this.shared = { tRelief: { value: reliefTexture(dem.near) }, tFar: { value: reliefTexture(dem.far) }, tShade: { value: null }, tShadeFar: { value: null }, uFar: { value: new THREE.Vector4(dem.far.x0, dem.far.z0, dem.far.x1, dem.far.z1) }, uBox: { value: new THREE.Vector4(dem.x0, dem.z0, dem.x1, dem.z1) }, uRect: this.rect, uHole: this.hole, uMorph: this.morph };
    const low = dem.mobile, mk = (k: Kind) => groundMaterial(k, maps, this.shared, { low }); this.tileMat = mk('tile'); this.patchMat = mk('patch');
    // One continuous mesh: the detailed box at full density, then the surroundings at growing spacing. No joins, so no seams.
    const side = low ? 56 : 120, X = meshAxis(dem.w, dem.x0, dem.x1, dem.far.x0, dem.far.x1, side), Z = meshAxis(dem.h, dem.z0, dem.z1, dem.far.z0, dem.far.z1, side), w = X.length, h = Z.length, pos = new Float32Array(w * h * 3), cl = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
    for (let r = 0, i = 0; r < h; r++) for (let c = 0; c < w; c++, i += 3) {
      const x = X[c], z = Z[r], ix = cl(x, dem.x0, dem.x1), iz = cl(z, dem.z0, dem.z1), d = Math.hypot(x - ix, z - iz); let y: number;
      if (d < 0.5) y = dem.grid[(r - side) * dem.w + c - side]; else { y = sample(dem.far, x, z); if (d < 6000) y += (dem.baseElev(ix, iz) - sample(dem.far, ix, iz)) * (1 - smooth(0, 6000, d)); }
      pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(indexGrid(w, h)); g.computeVertexNormals();
    const base = new THREE.Mesh(g, mk('region')); base.frustumCulled = false; this.group.add(base);
    this.axis = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ffb65c', transparent: true, opacity: 0.8, fog: false })); this.axis.frustumCulled = false; this.axis.visible = false; this.group.add(this.axis); this.updateAxis();
    this.shoreMat = new LineMaterial({ color: '#fdf6e4', linewidth: low ? 1.5 : 1.8, transparent: true, depthWrite: false });
    const inside = (x: number, z: number) => x > dem.x0 && x < dem.x1 && z > dem.z0 && z < dem.z1;
    for (const l of [...shoreline(dem.near, 8, () => true), ...shoreline(dem.far, 25, (x, z) => !inside(x, z) && x > dem.x0 - 60000 && x < dem.x1 + 60000 && z > dem.z0 - 45000 && z < dem.z1 + 60000)]) { const m = new Line2(new LineGeometry().setPositions(l.flatMap((p) => [p.x, 18, p.y])), this.shoreMat); m.frustumCulled = false; m.renderOrder = 3; this.shore.add(m); }
    this.group.add(this.shore); this.setShade();
  }
  /** Use (and on first use, compute) the sun shadows for the current vertical scale. */
  setShade() {
    const { dem } = this; let s = this.shade.get(dem.ve);
    if (!s) { const F = shadowGrid(dem.far, dem.ve), f = { ...dem.far, z: F }, N = shadowGrid(dem.near, dem.ve, (z) => sample(f, dem.x0, z)); s = [shadowTexture(N, dem.near.w, dem.near.h), shadowTexture(F, dem.far.w, dem.far.h)]; this.shade.set(dem.ve, s); }
    this.shared.tShade.value = s[0]; this.shared.tShadeFar.value = s[1];
  }
  setShore(opacity: number) { this.shore.visible = opacity > 0.01; this.shoreMat.opacity = opacity * 0.9; }
  updateAxis() { const d = this.dem; this.axis.geometry.dispose(); this.axis.geometry = new THREE.BufferGeometry().setFromPoints(d.thalweg.map((p) => new THREE.Vector3(p.x, Math.max(p.elev, d.baseElev(p.x, p.z)) * d.ve + 45, p.z))); }
  private tile(k: number) {
    let m = this.tiles.get(k); if (m) return m;
    const { dem } = this, t = dem.tiles[k]!, n = t.n, H = t.half, st = (2 * H) / (n - 1), pos = new Float32Array(n * n * 3), hi = new Float32Array(n * n), nor = new Float32Array(n * n * 3);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const i = r * n + c, lx = -H + c * st, lz = -H + r * st, x = t.cx + lx, z = t.cz + lz, b = dem.baseElev(x, z), f = dem.tileBlend(t, x, z);
      pos.set([lx, b, lz], i * 3); hi[i] = b + (t.z[i] - b) * f;
      const q = (rr: number, cc: number) => t.z[Math.min(n - 1, Math.max(0, rr)) * n + Math.min(n - 1, Math.max(0, cc))], gx = (q(r, c + 1) - q(r, c - 1)) / (2 * st), gz = (q(r + 1, c) - q(r - 1, c)) / (2 * st), l = 1 / Math.hypot(gx, 1, gz);
      nor.set([-gx * l, l, -gz * l], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aHi', new THREE.BufferAttribute(hi, 1)); g.setIndex(indexGrid(n, n));
    m = new THREE.Mesh(g, this.tileMat); m.position.set(t.cx, 0, t.cz); m.frustumCulled = false; m.visible = false; this.tiles.set(k, m); this.group.add(m); return m;
  }
  makePatch(k: number, cx: number, cz: number, out: [number, number], pad: Pad | null) {
    let p = this.patches.get(k); if (p) return p; p = new Patch(this.dem, k, cx, cz, out, this.patchMat, pad); this.patches.set(k, p); this.group.add(p.mesh); return p;
  }
  /** Build a tile mesh ahead of its first use. */
  prebuild(k: number) { if (this.dem.tiles[k]) this.tile(k); }
  /** Show detail for stop tile k (or none). morph eases the tile in; the near patch appears once it is fully in. */
  setTile(k: number, morph: number) {
    if (k >= 0 && !this.dem.tiles[k]) k = -1;
    this.morph.value = morph;
    if (k !== this.active) {
      if (this.active >= 0) this.tile(this.active).visible = false;
      this.active = k;
      if (k >= 0) { const t = this.dem.tiles[k]!, H = t.half - 12; this.tile(k).visible = true; this.rect.value.set(t.cx - H, t.cz - H, t.cx + H, t.cz + H); } else this.rect.value.set(0, 0, -1, -1);
    }
    const p = k >= 0 && morph > 0.999 ? this.patches.get(k) ?? null : null;
    if (p !== this.patch) {
      if (this.patch) this.patch.mesh.visible = false; this.patch = p;
      if (p) { p.mesh.visible = true; const q = p.half - 1.5; this.hole.value.set(p.cx - q, p.cz - q, p.cx + q, p.cz + q); } else this.hole.value.set(0, 0, -1, -1);
    }
  }
  /** Ground height in world units, including procedural detail where a near patch exists. */
  ground(x: number, z: number, k = this.active) { const p = k >= 0 ? this.patches.get(k) : undefined; return p?.contains(x, z) ? p.heightAt(x, z) : this.dem.groundY(x, z, k); }
  resetPatches() { this.setTile(-1, 0); this.patches.forEach((p) => p.dispose()); this.patches.clear(); this.updateAxis(); this.setShade(); }
}
