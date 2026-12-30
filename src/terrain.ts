import * as THREE from 'three';
import type { Dem } from './data';
import { GLSL, U } from './environment';

export class Terrain {
  readonly group = new THREE.Group();
  readonly axis: THREE.Mesh;
  private tiles = new Map<number, THREE.Mesh>();
  private rect = { value: new THREE.Vector4(0, 0, -1, -1) };
  private morph = { value: 0 };
  private mat: THREE.ShaderMaterial; private tileMat: THREE.ShaderMaterial;
  active = -1;

  constructor(private dem: Dem, tex: THREE.Texture) {
    const uniforms = { ...U, uTex: { value: tex }, uBox: { value: new THREE.Vector4(dem.x0, dem.z0, dem.x1, dem.z1) }, uRect: this.rect, uMorph: this.morph, uYs: { value: dem.yScale } };
    const make = (tile: boolean) => new THREE.ShaderMaterial({ uniforms, defines: tile ? { TILE: 1 } : {}, vertexShader: VERT, fragmentShader: FRAG });
    this.mat = make(false); this.tileMat = make(true);

    const { w, h } = dem, pos = new Float32Array(w * h * 3), idx = new Uint32Array((w - 1) * (h - 1) * 6);
    for (let r = 0, i = 0; r < h; r++) for (let c = 0; c < w; c++, i += 3) {
      pos[i] = dem.x0 + ((dem.x1 - dem.x0) * c) / (w - 1);
      pos[i + 1] = dem.grid[r * w + c];
      pos[i + 2] = dem.z0 + ((dem.z1 - dem.z0) * r) / (h - 1);
    }
    fillIndex(idx, w, h);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    const base = new THREE.Mesh(g, this.mat); base.frustumCulled = false;
    this.group.add(base);
    this.axis = this.makeAxis(); this.group.add(this.axis);
  }

  private tile(k: number) {
    let m = this.tiles.get(k);
    if (m) return m;
    const { dem } = this, n = dem.meta.stopTiles.size, H = dem.tileHalf, [cx, cz] = dem.tileCenter(k), step = (2 * H) / (n - 1);
    const pos = new Float32Array(n * n * 3), hi = new Float32Array(n * n), nor = new Float32Array(n * n * 3), bl = new Float32Array(n * n);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const i = r * n + c, x = cx - H + c * step, z = cz - H + r * step;
      const f = dem.tileBlend(k, x, z), b = dem.baseElev(x, z);
      pos.set([x, b, z], i * 3); bl[i] = f; hi[i] = b + (dem.tiles[(k * n + r) * n + c] - b) * f;
      const t = (rr: number, cc: number) => dem.tiles[(k * n + Math.min(n - 1, Math.max(0, rr))) * n + Math.min(n - 1, Math.max(0, cc))] * dem.yScale;
      const v = new THREE.Vector3(-(t(r, c + 1) - t(r, c - 1)) / (2 * step), 1, -(t(r + 1, c) - t(r - 1, c)) / (2 * step)).normalize();
      nor.set([v.x, v.y, v.z], i * 3);
    }
    const idx = new Uint32Array((n - 1) * (n - 1) * 6); fillIndex(idx, n, n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aHi', new THREE.BufferAttribute(hi, 1));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aBlend', new THREE.BufferAttribute(bl, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    m = new THREE.Mesh(g, this.tileMat); m.frustumCulled = false; m.visible = false;
    this.tiles.set(k, m); this.group.add(m);
    return m;
  }

  /** Show the detailed tile k (or none), morphing it in by 0..1. */
  setTile(k: number, morph: number) {
    this.morph.value = morph;
    if (k === this.active) return;
    if (this.active >= 0) this.tile(this.active).visible = false;
    this.active = k;
    if (k >= 0) {
      this.tile(k).visible = true;
      const [cx, cz] = this.dem.tileCenter(k), H = this.dem.tileHalf - 0.15;
      this.rect.value.set(cx - H, cz - H, cx + H, cz + H);
    } else this.rect.value.set(0, 0, -1, -1);
  }

  private makeAxis() {
    const pts = this.dem.thalweg.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    const n = pts.length, pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), side = new Float32Array(n * 4), idx: number[] = [];
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z);
      const nx = (-(b.z - a.z) / l), nz = ((b.x - a.x) / l), y = p.y + 0.22;
      pos.set([p.x, y, p.z, p.x, y, p.z], i * 6); side.set([nx, nz, -nx, -nz], i * 4); uv.set([i, 0, i, 1], i * 4);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aSide', new THREE.BufferAttribute(side, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40,
      vertexShader: 'attribute vec2 aSide; varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vW=position; float w=clamp(distance(position,cameraPosition)*.0042,.012,1.5); vW.xz+=aSide*w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }',
      fragmentShader: GLSL + `varying vec2 vUv; varying vec3 vW; void main(){ float e=1.-abs(vUv.y*2.-1.); float d=distance(vW,cameraPosition);
        float pulse=.55+.45*pow(.5+.5*sin(vUv.x*.42-uTime*1.4),6.);
        float a=smoothstep(0.,.7,e)*pulse*uAxis*(1.-fogAmt(d,.55))*(1.-uAbove*(1.-uDrain)); gl_FragColor=vec4(vec3(1.,.66,.30)*a*(.65+uDrain*1.6),1.); }`,
    }));
    m.frustumCulled = false; m.renderOrder = 5;
    return m;
  }
}

function fillIndex(idx: Uint32Array, w: number, h: number) {
  let k = 0;
  for (let r = 0; r < h - 1; r++) for (let c = 0; c < w - 1; c++) {
    const a = r * w + c, b = a + 1, d = a + w, e = d + 1;
    idx.set([a, d, b, b, d, e], k); k += 6;
  }
}

const VERT = /* glsl */ `
varying vec3 vW; varying float vE;
uniform float uYs, uMorph;
#ifdef TILE
attribute float aHi, aBlend; varying vec4 vN;
#endif
void main(){
  vE=position.y;
  #ifdef TILE
  vE=mix(position.y,aHi,uMorph); vN=vec4(normal,aBlend*uMorph);
  #endif
  vW=vec3(position.x,vE*uYs,position.z);
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

const FRAG = GLSL + /* glsl */ `
varying vec3 vW; varying float vE;
uniform sampler2D uTex; uniform vec4 uBox, uRect;
#ifdef TILE
varying vec4 vN;
#endif
float iso(float e,float step_){ float x=e/step_, w=fwidth(x); float d=abs(fract(x-.5)-.5); return (1.-smoothstep(w*.55,w*1.7,d))*(1.-smoothstep(.12,.45,w)); }
float caustic(vec2 p){ float t=uTime*.35;
  vec2 w=vec2(noise(p*.8+t),noise(p*.8-t+9.))*1.4;
  float a=1.-abs(2.*noise(p*1.7+w+t*.6)-1.), b=1.-abs(2.*noise(p*2.3-w-t*.5+4.)-1.);
  return pow(a,7.)*1.3+pow(b,9.)+pow(a*b,5.)*1.6; }
void main(){
  #ifndef TILE
  if(vW.x>uRect.x&&vW.x<uRect.z&&vW.z>uRect.y&&vW.z<uRect.w) discard;
  #endif
  vec2 uv=(vW.xz-uBox.xy)/(uBox.zw-uBox.xy);
  vec3 tn=texture2D(uTex,uv).rgb; vec3 n=normalize(vec3(tn.r*2.-1.,tn.g,tn.b*2.-1.));
  #ifdef TILE
  n=normalize(mix(n,normalize(vN.xyz),vN.w));
  #endif
  vec3 v=vW-cameraPosition; float dist=length(v); v/=dist;
  float slope=1.-n.y;
  float detail=fbm(vW.xz*vec2(1.3)+vW.y*.7);
  // Fine sediment grain near the camera: shading only, never geometry.
  float near=1.-smoothstep(4.,16.,dist);
  if(near>0.&&vE<0.){ vec2 p=vW.xz*5.+vW.y*3.; float e=.06; float a=fbm(p),bx=fbm(p+vec2(e,0.)),bz=fbm(p+vec2(0.,e));
    n=normalize(n-vec3(bx-a,0.,bz-a)/e*.10*near); detail=mix(detail,a,near*.5); }
  vec3 col;
  bool land=vE>0.;
  if(land){
    vec3 grass=mix(vec3(.40,.31,.13),vec3(.52,.40,.19),detail);
    vec3 wood=mix(vec3(.055,.085,.040),vec3(.10,.125,.055),detail);
    float f=smoothstep(.34,.62,detail*.75+smoothstep(60.,420.,vE)*.42+slope*.5-.08);
    col=mix(grass,wood,f);
    col=mix(vec3(.62,.52,.37),col,smoothstep(2.,16.,vE));
    col=mix(col,vec3(.36,.30,.22),smoothstep(.45,.7,slope)*.5);
  } else {
    float d=-vE;
    vec3 a=mix(vec3(.50,.47,.36),vec3(.34,.40,.37),smoothstep(20.,160.,d));
    a=mix(a,vec3(.27,.33,.36),smoothstep(200.,700.,d));
    a=mix(a,vec3(.25,.27,.33),smoothstep(900.,1700.,d));
    a=mix(a,vec3(.33,.30,.29),smoothstep(2200.,3100.,d));
    vec3 rock=mix(vec3(.13,.13,.14),vec3(.23,.20,.18),detail);
    col=mix(a,rock,smoothstep(.12,.46,slope+detail*.16-.05))*(.38+.66*detail);
  }
  float sunD=max(dot(n,uSun),0.);
  vec3 lit;
  if(uAbove>.5&&uDrain<.01){
    lit=col*(vec3(2.15,1.22,.62)*sunD*1.35+vec3(.20,.25,.37)*(.55+.45*n.y));
  } else {
    float d=max(-vE,0.);
    float down=uDown*(.35+.65*exp(-d/500.));
    lit=col*(uWater*2.6+.05)*down*(.35+.9*max(n.y,0.))+col*vec3(.8,1.,.95)*down*pow(max(n.y,0.),2.)*.55*exp(-d/160.);
    lit+=col*uWater*(.55+.6*n.y);
    if(d<230.&&uDown>.3) lit+=col*vec3(.55,.95,.85)*caustic(vW.xz*.9)*(1.-smoothstep(30.,230.,d))*uDown*.42*max(n.y,0.);
    // Twin ROV lamps: warm to port, cool to starboard.
    if(uLamp>.01){
      for(int i=0;i<2;i++){
        float sgn=float(i)*2.-1.;
        vec3 lp=uLampPos+uLampSide*sgn*.35; vec3 l=vW-lp; float ld=length(l); l/=ld;
        float cone=smoothstep(.72,.985,dot(l,normalize(uLampDir+uLampSide*sgn*.10)));
        vec3 lc=i==0?vec3(1.,.78,.52):vec3(.62,.84,1.);
        lit+=col*lc*cone*uLamp*1.25*(.12+.88*max(dot(n,-l),0.))*(.35+.65*smoothstep(.8,7.,ld))/(1.+ld*ld*.0045)*exp(-ld*vec3(.045,.018,.014));
      }
    }
    for(int i=0;i<2;i++){ vec3 l=uGlowPos[i]-vW; float q=dot(l,l); lit+=col*uGlowCol[i]*max(dot(n,normalize(l)),0.)/(.12+q); }
    float key=max(dot(n,normalize(vec3(-.62,.62,.42))),0.);
    vec3 hyp=mix(vec3(.42,.72,.66),vec3(.10,.38,.52),smoothstep(0.,900.,d)); hyp=mix(hyp,vec3(.16,.13,.42),smoothstep(900.,3200.,d));
    if(land) hyp=col*1.7;
    lit=mix(lit,hyp*(.16+1.15*key),uDrain);
  }
  if(!land){
    float ci=max(iso(vE,200.)*.62,iso(vE,500.)); ci=max(ci,iso(vE,50.)*.20*(1.-smoothstep(12.,40.,dist)));
    float vis=mix(1.-fogAmt(dist,.46),1.,uDrain);
    vec3 cc=mix(vec3(.16,.72,.78),vec3(.22,.50,.95),smoothstep(300.,1600.,-vE));
    float amt=mix(.20+.16*smoothstep(150.,1100.,-vE),.42,uDrain)*(1.-uAbove*(1.-uDrain));
    vec3 fogc=medium(v); float f=fogAmt(dist,1.);
    vec3 o=mix(lit,fogc,f)+cc*ci*amt*vis;
    // A faint slope rim keeps the walls readable after sunlight is gone.
    o+=vec3(.05,.16,.26)*pow(1.-abs(dot(n,v)),3.)*.35*vis*(1.-uDrain)*smoothstep(500.,1200.,-vE);
    lit=o;
  } else {
    float edge=min(min(vW.x-uBox.x,uBox.z-vW.x),min(vW.z-uBox.y,uBox.w-vW.z));
    float hz=1.-exp(-pow(dist*.00118,1.6));
    hz=max(hz,1.-smoothstep(0.,34.,edge));
    lit=mix(lit,medium(uAbove>.5?normalize(vec3(v.x,max(v.y,.004),v.z)):v),mix(hz,0.,uDrain));
  }
  gl_FragColor=vec4(max(lit,0.),1.);
}`;
