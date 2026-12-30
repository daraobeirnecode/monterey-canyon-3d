import * as THREE from 'three';
import type { Dem } from './data';

/** Uniforms shared by the sky, sea surface, terrain and particles. */
export const U = {
  uTime: { value: 0 },
  uSun: { value: new THREE.Vector3(-0.62, 0.24, 0.52).normalize() },
  uAbove: { value: 1 },
  uDrain: { value: 0 },
  uWater: { value: new THREE.Color() },
  uFog: { value: 0.001 },
  uRay: { value: 0 },
  uDown: { value: 0 },
  uLamp: { value: 0 },
  uLampPos: { value: new THREE.Vector3() },
  uLampDir: { value: new THREE.Vector3(0, 0, -1) },
  uLampSide: { value: new THREE.Vector3(1, 0, 0) },
  uGlowPos: { value: [new THREE.Vector3(0, 1e4, 0), new THREE.Vector3(0, 1e4, 0)] },
  uGlowCol: { value: [new THREE.Color(0), new THREE.Color(0)] },
  uAxis: { value: 0.5 },
};

export const GLSL = /* glsl */ `
uniform float uTime, uAbove, uDrain, uFog, uRay, uDown, uLamp, uAxis;
uniform vec3 uSun, uWater, uLampPos, uLampDir, uLampSide;
uniform vec3 uGlowPos[2]; uniform vec3 uGlowCol[2];
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
vec3 skyCol(vec3 d){
  float h=max(d.y,0.);
  float toSun=max(dot(d,uSun),0.);
  float flat_=dot(normalize(d.xz+1e-5),normalize(uSun.xz))*.5+.5;
  vec3 hor=mix(vec3(.84,.55,.40),vec3(1.05,.62,.28),flat_*flat_);
  vec3 mid=mix(vec3(.33,.40,.55),vec3(.58,.50,.46),flat_*.7);
  vec3 zen=vec3(.060,.150,.31);
  vec3 c=mix(hor,mid,smoothstep(0.,.13,h)); c=mix(c,zen,smoothstep(.08,.55,h));
  c+=vec3(1.,.62,.28)*(pow(toSun,9.)*.28+pow(toSun,120.)*.8);
  c+=vec3(9.,6.5,3.6)*smoothstep(.99955,.9998,toSun);
  float cl=fbm(d.xz/(h+.09)*vec2(.55,1.5)+3.)*smoothstep(.03,.16,h)*smoothstep(.85,.25,h);
  c=mix(c,mix(vec3(.95,.72,.58),vec3(1.2,.86,.55),flat_),smoothstep(.46,.86,cl*1.35)*.6);
  return c;
}
vec3 medium(vec3 d){
  vec3 c;
  if(uAbove>.5) c=skyCol(d);
  else {
    c=uWater*(mix(.34,1.,smoothstep(-.9,.12,d.y))+smoothstep(.0,.95,d.y)*1.7);
    if(uRay>.003){
      float a=atan(d.x,d.z);
      float r=noise(vec2(a*9.,uTime*.11))*noise(vec2(a*23.+4.,uTime*.17+3.));
      c+=uWater*r*uRay*3.2*smoothstep(-.35,.7,d.y);
    }
  }
  return mix(c,mix(vec3(.010,.024,.036),vec3(.030,.066,.088),smoothstep(-.5,.5,d.y)),uDrain);
}
float fogAmt(float dist,float k){ float f=uFog*k*dist; return 1.-exp(-f*f); }
`;

/** Atmosphere keyed on camera depth in metres. */
const KEYS: { d: number; water: string; fog: number; ray: number; down: number; lamp: number }[] = [
  { d: 0, water: '#1b8794', fog: 0.02, ray: 0.5, down: 0.8, lamp: 0 },
  { d: 80, water: '#127a92', fog: 0.027, ray: 0.6, down: 0.72, lamp: 0 },
  { d: 200, water: '#0b5f88', fog: 0.028, ray: 0.62, down: 0.55, lamp: 0.12 },
  { d: 400, water: '#0a4078', fog: 0.03, ray: 0.5, down: 0.36, lamp: 0.35 },
  { d: 700, water: '#082352', fog: 0.032, ray: 0.26, down: 0.2, lamp: 0.65 },
  { d: 1000, water: '#050f2a', fog: 0.034, ray: 0.04, down: 0.085, lamp: 0.95 },
  { d: 1400, water: '#030814', fog: 0.035, ray: 0, down: 0.03, lamp: 1.1 },
  { d: 4000, water: '#02060e', fog: 0.036, ray: 0, down: 0.018, lamp: 1.15 },
];
const cA = new THREE.Color(), cB = new THREE.Color();

export interface Lights { hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight; lamp: THREE.SpotLight; fill: THREE.PointLight }

export function updateAtmosphere(depth: number, drain: number, L: Lights) {
  U.uDrain.value = drain;
  U.uAbove.value = depth < 0 ? 1 : 0;
  let k: { fog: number; ray: number; down: number; lamp: number };
  if (depth < 0) {
    k = { fog: 0.00125, ray: 0, down: 1.5, lamp: 0 };
    U.uWater.value.set(KEYS[0].water);
  } else {
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].d < depth) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = Math.min(1, Math.max(0, (depth - a.d) / (b.d - a.d)));
    const m = (p: 'fog' | 'ray' | 'down' | 'lamp') => a[p] + (b[p] - a[p]) * t;
    k = { fog: m('fog'), ray: m('ray'), down: m('down'), lamp: m('lamp') };
    U.uWater.value.copy(cA.set(a.water)).lerp(cB.set(b.water), t);
  }
  U.uFog.value = THREE.MathUtils.lerp(k.fog, 0.00035, drain);
  U.uRay.value = k.ray * (1 - drain); U.uDown.value = k.down; U.uLamp.value = k.lamp * (1 - drain);
  L.hemi.color.copy(U.uWater.value).lerp(cB.set('#ffffff'), 0.25);
  L.hemi.groundColor.copy(U.uWater.value).multiplyScalar(0.4);
  L.hemi.intensity = 0.5 + k.down * 1.6 + drain;
  L.sun.color.set(depth < 0 ? '#ffd9a8' : '#bfefff');
  L.sun.intensity = k.down * 1.8;
  L.lamp.intensity = k.lamp * 7.5;
  L.fill.intensity = k.lamp * 0.9;
}

export function heightTexture(dem: Dem) {
  // RGB = packed normal, A = depth 0..3500 m, from the 848 x 664 relief grid.
  const { width: w, height: h } = dem.meta.relief, z = dem.relief;
  const px = new Uint8Array(w * h * 4);
  const dx = (dem.x1 - dem.x0) / (w - 1), dz = (dem.z1 - dem.z0) / (h - 1), s = dem.yScale;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const c0 = Math.max(0, c - 1), c1 = Math.min(w - 1, c + 1), r0 = Math.max(0, r - 1), r1 = Math.min(h - 1, r + 1);
    let nx = (-(z[r * w + c1] - z[r * w + c0]) * s) / ((c1 - c0) * dx);
    let nz = (-(z[r1 * w + c] - z[r0 * w + c]) * s) / ((r1 - r0) * dz);
    const l = 1 / Math.hypot(nx, 1, nz); nx *= l; nz *= l;
    const i = (r * w + c) * 4;
    px[i] = (nx * 0.5 + 0.5) * 255; px[i + 1] = l * 255; px[i + 2] = (nz * 0.5 + 0.5) * 255;
    px[i + 3] = Math.min(255, (Math.max(0, -z[r * w + c]) / 3500) * 255);
  }
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export function makeSky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position*10.,1.); gl_Position=p.xyww; }',
    fragmentShader: GLSL + 'varying vec3 vD; void main(){ vec3 d=normalize(vD); vec3 c=medium(d); c+=(hash(gl_FragCoord.xy)-.5)/255.; gl_FragColor=vec4(max(c,0.),1.); }',
  }));
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

export function makeSea(dem: Dem, tex: THREE.Texture) {
  const g = new THREE.CircleGeometry(3000, 96); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uTex: { value: tex }, uBox: { value: new THREE.Vector4(dem.x0, dem.z0, dem.x1, dem.z1) } },
    side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: GLSL + /* glsl */ `
    varying vec3 vW; uniform sampler2D uTex; uniform vec4 uBox;
    vec2 slope(vec2 p,float dist){
      // Summed directional waves with analytic derivatives, faded before they alias.
      vec2 g=vec2(0.); float f=.42,a=1.,th=.9; vec2 w=vec2(noise(p*.13),noise(p*.13+7.))*3.;
      for(int i=0;i<13;i++){
        float fade=1.-smoothstep(50./f,240./f,dist);
        vec2 d=vec2(cos(th),sin(th)); float ph=dot(p+w,d)*f+uTime*(.5+.55*sqrt(f))+float(i)*1.7;
        g+=d*cos(ph)*exp(sin(ph)-1.)*1.6*a*fade; th+=2.399; f*=1.33; a*=.93; }
      return g*.42; }
    void main(){
      vec3 v=vW-cameraPosition; float dist=length(v); v/=dist;
      vec2 s=slope(vW.xz,dist);
      vec3 col;
      if(cameraPosition.y>0.){
        vec3 n=normalize(vec3(-s.x*.085,1.,-s.y*.085));
        vec3 r=reflect(v,n); r.y=abs(r.y)+.02;
        float fr=.03+.52*pow(1.-max(dot(-v,n),0.),5.);
        vec2 uv=(vW.xz-uBox.xy)/(uBox.zw-uBox.xy);
        vec4 b=texture2D(uTex,clamp(uv+s*.0012,0.,1.));
        float dep=(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)?.9:b.a;
        vec3 bn=normalize(vec3(b.r*2.-1.,b.g,b.b*2.-1.));
        vec3 body=mix(vec3(.030,.200,.205),vec3(.010,.090,.140),smoothstep(.006,.035,dep));
        body=mix(body,vec3(.003,.030,.085),smoothstep(.03,.24,dep));
        body*=.72+.75*clamp(dot(bn,normalize(vec3(-.6,.55,.3))),0.,1.);
        vec3 h=normalize(uSun-v);
        float gl=pow(max(dot(n,h),0.),260.)*6.;
        col=mix(body,skyCol(r),fr)+vec3(1.,.72,.42)*gl;
        float foam=smoothstep(.0032,.0,dep)*step(.0001,dep); col=mix(col,vec3(.75,.72,.66),foam*.35);
        vec3 hz=skyCol(normalize(vec3(v.x,.004,v.z)));
        col=mix(col,hz,1.-exp(-pow(dist*.00135,1.7)));
      } else {
        float c=clamp(v.y,0.,1.); vec2 q=s*.12;
        float win=smoothstep(.58,.80,c+q.x+q.y);
        float sp=pow(clamp(noise(vW.xz*2.1+s*.6+uTime*.12),0.,1.),3.);
        col=mix(uWater*(1.0+.7*(s.x+s.y)*.25),vec3(.40,.80,.78),win*.8)+vec3(.8,1.,.9)*sp*(.15+win*.7);
        col=mix(col,medium(v),fogAmt(dist,1.3));
      }
      gl_FragColor=vec4(max(col,0.),1.);
    }`,
  }));
  m.frustumCulled = false;
  return m;
}

/** Marine snow (plus a few rising bubbles near the surface), wrapped around the camera. */
export function makeSnow(count: number, px: number) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(count * 3), s = new Float32Array(count);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) { p.set([rnd(), rnd(), rnd()], i * 3); s[i] = rnd(); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
  const uPx = { value: px };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uPx }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: GLSL + /* glsl */ `
    attribute float aS; varying float vA; varying vec3 vC; uniform float uPx;
    void main(){
      float box=mix(3.2,11.,step(.35,aS));
      float bub=step(.86,fract(aS*37.))*smoothstep(-9.,-1.,cameraPosition.y);
      vec3 q=position*box; q.y+=uTime*mix(-.035-.03*aS,.55+aS,bub);
      q.x+=sin(uTime*.23+aS*40.)*.12+uTime*.012; q.z+=cos(uTime*.19+aS*60.)*.12;
      vec3 w=mod(q-cameraPosition,box)-box*.5+cameraPosition;
      vec4 mv=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*mv;
      float d=length(mv.xyz); vec3 l=w-uLampPos; float ld=length(l);
      float cone=smoothstep(.80,.97,dot(l/ld,uLampDir))*uLamp/(1.+ld*ld*.10);
      vA=smoothstep(box*.5,box*.25,d)*smoothstep(.25,.7,d)*(.10+uDown*.16+cone*.62)*(1.-uAbove)*(1.-uDrain)*step(w.y,-.02);
      vC=mix(uWater*3.+.25,vec3(1.,.95,.86),clamp(uLamp,0.,1.));
      gl_PointSize=uPx*clamp((2.2+4.5*fract(aS*13.))*(1.+bub*.7)/max(d,.4),1.1,9.);
    }`,
    fragmentShader: 'varying float vA; varying vec3 vC; void main(){ float r=length(gl_PointCoord-.5); float a=smoothstep(.5,.08,r)*vA; if(a<.004) discard; gl_FragColor=vec4(vC*a,a); }',
  }));
  m.frustumCulled = false; m.renderOrder = 20;
  return { mesh: m, uPx };
}
