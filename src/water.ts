import * as THREE from 'three';
import type { Dem } from './data';
import { G, G_DECL } from './optics';

const N2 = /* glsl */ `
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.; a*=.5; } return s; }
vec3 skyCol(vec3 d){
  float h=max(d.y,0.), s=max(dot(d,uSun),0.);
  vec3 c=mix(vec3(.50,.64,.80),vec3(.22,.40,.68),smoothstep(0.,.22,h)); c=mix(c,vec3(.085,.20,.43),smoothstep(.12,.85,h)); c=mix(hazeCol(d),c,smoothstep(-.01,.05,h));
  c+=vec3(1.,.80,.55)*(pow(s,8.)*.16+pow(s,90.)*.45)+vec3(14.,11.,8.)*smoothstep(.99985,.99995,s);
  float cl=fbm(d.xz/(h+.10)*vec2(.55,1.1)+2.)*smoothstep(.02,.10,h); c=mix(c,vec3(.93,.92,.90),smoothstep(.50,.86,cl*1.35)*.55); return c; }
`;
const sky = () => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    uniforms: G, side: THREE.BackSide, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position*10.,1.); gl_Position=p.xyww; }',
    fragmentShader: G_DECL + N2 + /* glsl */ `varying vec3 vD; void main(){ vec3 d=normalize(vD), c;
      if(uAbove>.5){ c=d.y>0.?skyCol(d):mix(hazeCol(d),vec3(.012,.020,.028),smoothstep(-.05,-.3,d.y)); c=mix(c,mix(vec3(.055,.075,.095),vec3(.17,.22,.27),smoothstep(-.4,.35,d.y)),uDrain); }
      else c=waterCol(d); gl_FragColor=vec4(c,1.); }`,
  }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
};
export const makeSky = sky;

/** Sea surface. From above: Fresnel sky reflection over see-through water. From below: Snell's window. */
export function makeSea(dem: Dem, relief: THREE.IUniform) {
  const g = new THREE.RingGeometry(0.1, 1, 128, 48); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y), k = (r ** 3 * 140000) / r; p.setXYZ(i, x * k, 0, y * k); } }
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...G, tRelief: relief, uBox: { value: new THREE.Vector4(dem.x0, dem.z0, dem.x1, dem.z1) } }, defines: dem.mobile ? { WAVES: 8 } : { WAVES: 12 },
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=vec4(position.x+cameraPosition.x,0.,position.z+cameraPosition.z,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: G_DECL + N2 + /* glsl */ `varying vec3 vW; uniform vec4 uBox;
    /** Slope of summed trochoidal waves, 110 m swell down to 1 m chop, each faded before it aliases. */
    vec2 slope(vec2 p,float dist){ vec2 g=vec2(0.); float f=.057,a=.85,th=.75; vec2 w=vec2(noise(p*.011),noise(p*.011+7.))*3.;
      for(int i=0;i<WAVES;i++){ float fade=1.-smoothstep(60./f,300./f,dist); vec2 d=vec2(cos(th),sin(th)); float ph=dot(p,d)*f+dot(w,d)*2.+uTime*sqrt(9.8*f)*.8+float(i)*1.7;
        g+=d*cos(ph)*exp(sin(ph)-1.)*a*fade; th+=2.399*.62; f*=1.47; a*=.93; } return g*.16; }
    void main(){
      vec3 v=vW-cameraPosition; float dist=length(v); v/=dist; vec2 s=slope(vW.xz,dist);
      if(uAbove>.5){
        if(uCut.w>.5&&dot(vW.xz,uCut.xy)<uCut.z) discard;
        vec3 n=normalize(vec3(-s.x,1.,-s.y)); vec3 r=reflect(v,n); r.y=abs(r.y)+.015;
        float wind=fbm(vW.xz*vec2(.00022,.00042)); float c=max(dot(-v,n),0.);
        // Far waves blur into roughness, which lowers grazing reflectance.
        float F=.02+.98*pow(1.-c,5.); F=min(F,mix(.40,.09,smoothstep(1500.,12000.,dist)))*mix(.62,1.15,wind)*mix(1.,.62,smoothstep(.02,.35,c));
        vec3 h=normalize(uSun-v); float gl=pow(max(dot(n,h),0.),420.)*5.+pow(max(dot(normalize(vec3(n.x*.4,1.,n.z*.4)),h),0.),60.)*.10;
        F=mix(F,.5,smoothstep(28000.,75000.,dist)); bool outb=vW.x<uBox.x||vW.z<uBox.y||vW.x>uBox.z||vW.z>uBox.w;
        vec3 body=vec3(.010,.050,.085); float a=outb?1.:F; vec3 col=skyCol(r)*F*.92+vec3(1.,.86,.66)*gl+(outb?body*(1.-F):vec3(0.));
        float hz=1.-exp(-dist/80000.); hz=mix(hz,1.,smoothstep(60000.,125000.,dist)); if(outb) col=mix(col,hazeCol(v),hz); else { col=mix(col,hazeCol(v)*a,hz*.25); }
        gl_FragColor=vec4(col,a);
      } else {
        // Refraction to air inside the 48.6 degree cone, total internal reflection outside it.
        vec3 n=normalize(vec3(s.x*2.2/(1.+dist*.012),-1.,s.y*2.2/(1.+dist*.012))); float c=dot(-v,n), k=1.-1.777*(1.-c*c); vec3 col;
        vec3 deep=waterCol(normalize(vec3(v.x,-abs(v.y)*.6,v.z)))*1.15;
        { float kk=max(k,0.); vec3 t=normalize(1.333*v+(1.333*c-sqrt(kk))*n); t.y=abs(t.y)+.02; float F=max(.02+.98*pow(1.-sqrt(kk),5.),1.-smoothstep(.0,.22,k));
          col=mix(skyCol(t)*vec3(.55,1.,.98)*1.5,deep,F); col+=vec3(.9,1.,.9)*pow(max(dot(t,uSun),0.),40.)*3.; }
        vec3 T=exp(-uExt*dist*.8); float f=1.-exp(-uKs*dist*1.0); gl_FragColor=vec4(col*T+waterCol(v)*f,1.);
      }
    }`,
  }));
  m.frustumCulled = false; m.renderOrder = 8; return m;
}

/**
 * Cutaway for the opening view: a vertical slice through the bay, showing the real
 * depth profile with water above and schematic rock below.
 */
export class Section {
  readonly group = new THREE.Group(); readonly dir: THREE.Vector2; readonly d: number;
  readonly floor: { x: number; z: number; elev: number };
  constructor(private dem: Dem, lat: number, lon: number, azimuthDeg: number) {
    const [px, pz] = dem.toXZ(lat, lon), a = (azimuthDeg * Math.PI) / 180, L = (this.dir = new THREE.Vector2(Math.sin(a), -Math.cos(a))); this.d = px * L.x + pz * L.y;
    const tx = -L.y, tz = L.x, pts: { x: number; z: number; e: number; s: number }[] = [], step = 40; // t = right along the slice
    for (let s = -60000; s <= 60000; s += step) { const x = px + tx * s, z = pz + tz * s; if (x > dem.x0 && x < dem.x1 && z > dem.z0 && z < dem.z1) pts.push({ x, z, e: dem.baseElev(x, z), s }); }
    let f = pts[0]; for (const p of pts) if (Math.abs(p.s) < 5000 && p.e < f.e) f = p; this.floor = { x: f.x, z: f.z, elev: f.e };
    const strip = (lo: (e: number) => number, hi: (e: number) => number, mat: THREE.Material) => {
      const n = pts.length, pos = new Float32Array(n * 6), at = new Float32Array(n * 4), idx: number[] = [];
      pts.forEach((p, i) => { pos.set([p.x, lo(p.e), p.z, p.x, hi(p.e), p.z], i * 6); at.set([p.s, p.e, p.s, p.e], i * 4); if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(at, 2)); g.setIndex(idx); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; this.group.add(m); return m;
    };
    const vs = 'attribute vec2 aS; varying vec2 vS; varying float vE; varying vec3 vW; uniform float uVE; void main(){ vS=aS; vE=position.y; vW=vec3(position.x,position.y*uVE,position.z); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }';
    strip(() => -14000, (e) => e, new THREE.ShaderMaterial({ uniforms: G, side: THREE.DoubleSide, vertexShader: vs, fragmentShader: G_DECL + N2.replace(/vec3 skyCol[\s\S]*$/, '') + /* glsl */ `varying vec2 vS; varying float vE; varying vec3 vW; void main(){
      float d=vS.y-vE; float w=fbm(vec2(vS.x/2600.,vE/900.))*420.; float b=(vE+w*.8+vS.x*.035); float bed=noise(vec2(b/38.,vS.x/9000.))*.5+noise(vec2(b/120.,3.))*.5; float gr=fbm(vec2(vS.x/60.,vE/26.));
      vec3 c=mix(vec3(.075,.068,.060),vec3(.135,.120,.100),bed)*(.45+1.1*gr); c=mix(vec3(.23,.21,.17),c,smoothstep(12.,60.,d+gr*40.)); c*=exp(-max(d-120.,0.)/1500.)*.92+.06;
      c+=vec3(.34,.40,.38)*(1.-smoothstep(0.,14.,d)); gl_FragColor=vec4(c,1.); }` }));
    const water = strip((e) => Math.min(e, 0), () => 0, new THREE.ShaderMaterial({ uniforms: G, side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: vs, fragmentShader: G_DECL + N2.replace(/vec3 skyCol[\s\S]*$/, '') + /* glsl */ `varying vec2 vS; varying float vE; varying vec3 vW; void main(){
      if(vS.y>=0.) discard; float d=-vE; vec3 c=mix(vec3(.060,.40,.44),vec3(.014,.115,.215),smoothstep(0.,520.,d)); c=mix(c,vec3(.004,.028,.075),smoothstep(350.,2300.,d));
      float ray=pow(noise(vec2((vS.x-d*.55)/210.,uTime*.05)),2.)*exp(-d/330.); c+=vec3(.10,.30,.30)*ray*.9;
      float a=mix(.42,.20,smoothstep(0.,900.,d)); float px=fwidth(vE); a=max(a,(1.-smoothstep(0.,2.2*px,d))*.95); c+=vec3(.55,.80,.80)*(1.-smoothstep(0.,2.*px,d));
      float bl=max(1.-smoothstep(0.,1.1*px,abs(d-200.)),1.-smoothstep(0.,1.1*px,abs(d-1000.)))*step(.5,fract(vS.x/360.)); c+=vec3(.25,.42,.46)*bl*.55; a=max(a,bl*.55); gl_FragColor=vec4(c,a); }` }));
    water.renderOrder = 9; this.group.visible = false;
  }
  update(cam: THREE.Vector3, drain: number) {
    const on = drain < 0.01 && cam.y > 0 && cam.x * this.dir.x + cam.z * this.dir.y < this.d; this.group.visible = on; void this.dem;
    G.uCut.value.set(this.dir.x, this.dir.y, this.d, on ? 1 : 0);
  }
}

/** Marine snow in true metres. Flakes glow only where the headlight cones reach them. */
export function makeSnow(count: number) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(count * 3), s = new Float32Array(count * 2); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) { p.set([rnd(), rnd(), rnd()], i * 3); s[i * 2] = rnd(); s[i * 2 + 1] = rnd(); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 2));
  const uPx = { value: 900 }, uFade = { value: 1 };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...G, uPx, uFade }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: G_DECL + /* glsl */ `attribute vec2 aS; varying float vA,vK; varying vec3 vC; uniform float uPx,uFade;
    void main(){ float cl=aS.x<.42?0.:aS.x<.80?1.:2.; float box=cl<.5?2.4:cl<1.5?6.:15.;
      float bub=step(.90,aS.y)*smoothstep(14.,2.,-cameraPosition.y);
      vec3 q=position*box; q.y+=uTime*mix(-.008-.022*aS.y,.25,bub); q.x+=sin(uTime*.21+aS.y*40.)*.05+uTime*.018; q.z+=cos(uTime*.17+aS.y*60.)*.05;
      vec3 w=mod(q-cameraPosition,box)-box*.5+cameraPosition; vec4 mv=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*mv; float d=length(mv.xyz);
      // Mostly sub-millimetre specks, with a few aggregates several millimetres across.
      float mm=(.30+1.1*pow(fract(aS.y*13.7),4.)+3.6*pow(fract(aS.y*71.3),18.))*(cl<.5?.7:cl<1.5?1.2:1.9); float px=uPx*mm*.001/max(d,.05)*2.2;
      float lit=lampAt(mv.xyz)*1.5; float amb=dot(uWMid,vec3(.3,.5,.4))*.8;
      vA=smoothstep(box*.5,box*.36,d)*smoothstep(.12,.34,d)*min(1.,px*px/2.2)*step(w.y,-.05)*(1.-uAbove)*uFade/(1.+max(0.,px-7.)*.16);
      vC=vec3(1.,.95,.86)*exp(-uExt*d*1.6)*min(lit,2.6)+uWHi*.25*amb*8.*.3; vK=aS.y*50.; gl_PointSize=clamp(px,1.5,26.); }`,
    fragmentShader: 'varying float vA,vK; varying vec3 vC; void main(){ vec2 q=gl_PointCoord-.5; float a=atan(q.y,q.x), r=length(q)*(1.+.22*sin(a*2.+vK)+.10*sin(a*3.+vK*3.)); float k=exp(-r*r*26.)*smoothstep(.5,.36,r)*vA; if(k<.003) discard; gl_FragColor=vec4(vC*k,1.); }' }));
  m.frustumCulled = false; m.renderOrder = 20; return { mesh: m, uPx, uFade };
}
