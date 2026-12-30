import * as THREE from 'three';
import type { Dem } from './data';
import { fbm, noise, ridged, smooth } from './noise';
import { G } from './optics';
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
      varying vec3 vP,vWp,vNw; uniform sampler2D tRock,tMud,tRelief; uniform vec4 uBox,uRect,uHole; uniform float uMorph;
      vec3 gN; float gR,gAO;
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
        #if defined(K_REGION)||defined(K_TILE)
        if(uCut.w>.5&&dot(vWp.xz,uCut.xy)<uCut.z) discard;
        #endif
        #ifdef K_REGION
        if(vWp.x>uRect.x&&vWp.x<uRect.z&&vWp.z>uRect.y&&vWp.z<uRect.w) discard;
        #endif
        #ifdef K_TILE
        if(vWp.x>uHole.x&&vWp.x<uHole.z&&vWp.z>uHole.y&&vWp.z<uHole.w) discard;
        #endif
        vec3 n=normalize(vNw); float dist=length(vFogV), e=vWp.y/uVE; gAO=1.;
        vec2 ruv=(vWp.xz-uBox.xy)/(uBox.zw-uBox.xy);
        #if defined(K_REGION)||defined(K_TILE)
        { vec4 r=texture2D(tRelief,ruv); vec3 rn=normalize(vec3((r.x*2.-1.)*uVE,r.y,(r.z*2.-1.)*uVE)); gAO=r.w;
          #ifdef K_REGION
          n=rn;
          #else
          n=normalize(mix(rn,n,uMorph));
          #endif
        }
        #endif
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
        vec3 tilt=mix(mt*.5,rt*1.7,rock)*mix(1.,.22,far); vec3 nn=normalize(n+tilt);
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
          // Silt settles on every upward-facing step.
          rk=mix(rk,mud*.92,smoothstep(.30,.75,nn.y)*.72);
          col=mix(mud,rk,rock); if(uAbove>.5) col*=1.5; R=mix(.93,.80,rock)-.06*(rh.x-.5);
        }
        diffuseColor.rgb*=col; gN=nn; gR=R; gAO*=occ;
        if(uContour>.01&&e<0.){ float c=max(iso(e,100.)*.45,iso(e,500.)); if(uAbove<.5) c=max(c,iso(e,10.)*.4*(1.-smoothstep(60.,220.,dist))); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.72,.72),c*.62*uContour); }
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal=normalize((viewMatrix*vec4(gN,0.)).xyz);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if(uCaus>.01&&uAbove<.5) totalEmissiveRadiance+=diffuseColor.rgb*caus(vP.xz)*uCaus*vec3(.5,1.,.92)*max(gN.y,0.)*exp(vWp.y/uVE/45.)*2.2;`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        irradiance*=gAO*(uAbove>.5?1.:exp(clamp((vWp.y-uCamY)/(uDownH*uVE),-3.,2.2)));`);
    if (kind === 'prop') s.fragmentShader = s.fragmentShader.replace('uniform sampler2D tRock', 'uniform vec3 uSite; uniform sampler2D tRock');
  };
  m.customProgramCacheKey = () => 'ground-' + kind + (opts.low ? '-low' : '');
  return m;
}

/** Packed normal (RGB) and broad ambient occlusion (A) from the full merged grid. */
function reliefTexture(dem: Dem) {
  const { rw: w, rh: h, relief: z } = dem, px = new Uint8Array(w * h * 4), dx = (dem.x1 - dem.x0) / (w - 1), dz = (dem.z1 - dem.z0) / (h - 1);
  const blur = (src: Float32Array, r: number) => {
    const a = new Float32Array(w * h), b = new Float32Array(w * h), k = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x <= r; x++) s += src[o + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { a[o + x] = s * k; s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += a[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { b[y * w + x] = s * k; s += a[Math.min(h - 1, y + r + 1) * w + x] - a[Math.max(0, y - r) * w + x]; } }
    return b;
  };
  const q = w / 2048, b1 = blur(z, Math.max(2, Math.round(6 * q))), b2 = blur(z, Math.max(6, Math.round(32 * q)));
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const c0 = Math.max(0, c - 1), c1 = Math.min(w - 1, c + 1), r0 = Math.max(0, r - 1), r1 = Math.min(h - 1, r + 1), j = r * w + c, i = j * 4;
    let nx = -(z[r * w + c1] - z[r * w + c0]) / ((c1 - c0) * dx), nz = -(z[r1 * w + c] - z[r0 * w + c]) / ((r1 - r0) * dz); const l = 1 / Math.hypot(nx, 1, nz); nx *= l; nz *= l;
    px[i] = (nx * 0.5 + 0.5) * 255; px[i + 1] = l * 255; px[i + 2] = (nz * 0.5 + 0.5) * 255;
    px[i + 3] = 255 * Math.min(1, Math.max(0.16, 0.86 + (z[j] - b1[j]) / 260 + (z[j] - b2[j]) / 1500));
  }
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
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
  private tiles = new Map<number, THREE.Mesh>(); readonly patches = new Map<number, Patch>();
  private morph = { value: 0 }; private rect = { value: new THREE.Vector4(0, 0, -1, -1) }; private hole = { value: new THREE.Vector4(0, 0, -1, -1) };
  readonly shared: Record<string, THREE.IUniform>; private tileMat: THREE.Material; private patchMat: THREE.Material;
  active = -1; private patch: Patch | null = null;
  constructor(private dem: Dem, readonly maps: SurfaceMaps) {
    this.shared = { tRelief: { value: reliefTexture(dem) }, uBox: { value: new THREE.Vector4(dem.x0, dem.z0, dem.x1, dem.z1) }, uRect: this.rect, uHole: this.hole, uMorph: this.morph };
    const low = dem.mobile, mk = (k: Kind) => groundMaterial(k, maps, this.shared, { low }); this.tileMat = mk('tile'); this.patchMat = mk('patch');
    const { w, h } = dem, pos = new Float32Array(w * h * 3);
    for (let r = 0, i = 0; r < h; r++) for (let c = 0; c < w; c++, i += 3) { pos[i] = dem.x0 + ((dem.x1 - dem.x0) * c) / (w - 1); pos[i + 1] = dem.grid[r * w + c]; pos[i + 2] = dem.z0 + ((dem.z1 - dem.z0) * r) / (h - 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(indexGrid(w, h)); g.computeVertexNormals();
    const base = new THREE.Mesh(g, mk('region')); base.frustumCulled = false; this.group.add(base);
    this.axis = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ffb65c', transparent: true, opacity: 0.8, fog: false })); this.axis.frustumCulled = false; this.axis.visible = false; this.group.add(this.axis); this.updateAxis();
  }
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
  resetPatches() { this.setTile(-1, 0); this.patches.forEach((p) => p.dispose()); this.patches.clear(); this.updateAxis(); }
}
