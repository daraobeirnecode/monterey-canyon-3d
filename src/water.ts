import * as THREE from 'three';
import type { Dem } from './data';
import { NOISE, SKY } from './atmosphere';
import { G, G_DECL } from './optics';

const N2 = NOISE + SKY;
const sky = () => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    uniforms: G, side: THREE.BackSide, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position*10.,1.); gl_Position=p.xyww; }',
    fragmentShader: G_DECL + N2 + /* glsl */ `varying vec3 vD; void main(){ vec3 d=normalize(vD), c;
      if(uAbove>.5){ c=d.y>0.?skyCol(d):hazeCol(d); }
      else c=waterCol(d); gl_FragColor=vec4(c,1.); }`,
  }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
};
export const makeSky = sky;

/** Sea surface. From above: Fresnel sky reflection over see-through water. From below: Snell's window. */
export function makeSea(dem: Dem) {
  const g = new THREE.RingGeometry(0.004, 1, 128, 56); /* radius is cubed below, so this leaves no hole over the camera */ { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y), k = (r ** 3 * 140000) / r; p.setXYZ(i, x * k, 0, y * k); } }
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...G, uBox: { value: new THREE.Vector4(dem.far.x0, dem.far.z0, dem.far.x1, dem.far.z1) } }, defines: dem.mobile ? { WAVES: 8 } : { WAVES: 12 },
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 vW; uniform float uSea; void main(){ vec4 w=vec4(position.x+cameraPosition.x,uSea,position.z+cameraPosition.z,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: G_DECL + N2 + /* glsl */ `varying vec3 vW; uniform vec4 uBox;
    /** Summed trochoidal waves, 110 m swell down to 1 m chop, each faded before it aliases. xy = slope, z = curvature, positive in troughs. */
    vec3 slope(vec2 p,float dist){ vec3 g=vec3(0.); float f=.057,a=.85; vec2 w=vec2(noise(p*.011),noise(p*.011+7.))*3.;
      for(int i=0;i<WAVES;i++){ float fade=1.-smoothstep(60./f,300./f,dist); float th=.75+1.3*sin(float(i)*2.399+.6); /* spread about the wind */ vec2 d=vec2(cos(th),sin(th)); float ph=dot(p,d)*f+dot(w,d)*2.+uTime*sqrt(9.8*f)*.8+float(i)*1.7;
        float cs=cos(ph), sn=sin(ph), ex=exp(sn-1.)*a*fade; g+=vec3(d*cs,cs*cs-sn)*ex; f*=1.47; a*=.93; } return g*.16; }
    void main(){
      vec3 v=vW-cameraPosition; float dist=length(v); v/=dist; vec3 s=slope(vW.xz,dist);
      if(uAbove>.5){
        vec3 n=normalize(vec3(-s.x,1.,-s.y)); vec3 r=reflect(v,n); r.y=abs(r.y)+.015;
        float wind=fbm(vW.xz*vec2(.00022,.00042)); float c=max(dot(-v,n),0.);
        // Far waves blur into roughness, which lowers grazing reflectance.
        float F=.02+.98*pow(1.-c,5.); F=min(F,mix(.40,.09,smoothstep(1500.,12000.,dist)))*mix(.62,1.15,wind)*mix(1.,.62,smoothstep(.02,.35,c));
        vec3 h=normalize(uSun-v); float gl=pow(max(dot(n,h),0.),420.)*5.+pow(max(dot(normalize(vec3(n.x*.4,1.,n.z*.4)),h),0.),60.)*.10;
        F=mix(F,.5,smoothstep(28000.,75000.,dist)); float outb=1.-mapped(vW.xz,uBox);
        vec3 body=vec3(.010,.050,.085); float a=mix(F,1.,outb); vec3 col=skyCol(r)*F*.92+vec3(1.,.86,.66)*gl+body*(1.-F)*outb;
        float hz=1.-exp(-dist/80000.); hz=mix(hz,1.,smoothstep(60000.,125000.,dist)); col=mix(col,hazeCol(v)*a,hz*mix(.25,1.,outb));
        // A draining sea thins out as it sinks into the canyon.
        gl_FragColor=vec4(col,a)*(1.-smoothstep(.75,1.,uDrain));
      } else {
        // Refraction to air inside the 48.6 degree cone, total internal reflection outside it.
        float am=1.35/(1.+dist*.005); vec3 n=normalize(vec3(s.x*am,-1.,s.y*am)); float c=dot(-v,n), k=1.-1.777*(1.-c*c); vec3 col;
        // Outside the window the surface is a mirror of the darker water below, broken by the same waves.
        vec3 deep=waterCol(normalize(vec3(v.x+s.x*1.6,-abs(v.y)*.6-.05,v.z+s.y*1.6)))*(1.05+.45*clamp(s.z*am,-1.,1.));
        { float kk=max(k,0.); vec3 t=normalize(1.333*v+(1.333*c-sqrt(kk))*n); t.y=abs(t.y)+.02;
          // Scattering along the path softens the rim of the window with distance.
          float soft=mix(.10,.55,1.-exp(-dist/90.)), F=max(.02+.98*pow(1.-sqrt(kk),5.),1.-smoothstep(-soft*.25,soft,k));
          // Crests act as lenses, troughs spread the light.
          float lens=clamp(1.-s.z*1.5/(1.+dist*.02),.35,2.4);
          col=mix(skyCol(t)*vec3(.50,.92,.95)*lens,deep,F); float sd=max(dot(t,uSun),0.); col+=vec3(1.,.98,.82)*(pow(sd,320.)*5.+pow(sd,30.)*.32)*lens*(1.-F); }
        vec3 T=exp(-uExt*dist*.8); float f=1.-exp(-uKs*dist*1.0); gl_FragColor=vec4(col*T+waterCol(v)*f,1.);
      }
    }`,
  }));
  m.frustumCulled = false; m.renderOrder = 8; return m;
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
      float bub=step(.90,aS.y)*smoothstep(14.,2.,uSea-cameraPosition.y);
      vec3 q=position*box; q.y+=uTime*mix(-.008-.022*aS.y,.25,bub); q.x+=sin(uTime*.21+aS.y*40.)*.05+uTime*.018; q.z+=cos(uTime*.17+aS.y*60.)*.05;
      vec3 w=mod(q-cameraPosition,box)-box*.5+cameraPosition; vec4 mv=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*mv; float d=length(mv.xyz);
      // Mostly sub-millimetre specks, with a few aggregates several millimetres across.
      float mm=(.30+1.1*pow(fract(aS.y*13.7),4.)+3.6*pow(fract(aS.y*71.3),18.))*(cl<.5?.7:cl<1.5?1.2:1.9); float px=uPx*mm*.001/max(d,.05)*2.2;
      float core=0.; for(int i=0;i<2;i++) core=max(core,smoothstep(.86,.985,dot(normalize(mv.xyz-uLampP[i]),uLampD[i]))); float lit=lampAt(mv.xyz)*mix(.55,2.1,core); /* flakes flare as they cross the beam core */ float amb=dot(uWMid,vec3(.3,.5,.4))*.8;
      vA=smoothstep(box*.5,box*.36,d)*smoothstep(.12,.34,d)*min(1.,px*px/2.2)*step(w.y,uSea-.05)*(1.-uAbove)*uFade/(1.+max(0.,px-7.)*.16);
      vC=vec3(1.,.95,.86)*exp(-uExt*d*1.6)*min(lit,3.)+uWHi*.25*amb*8.*.3; vK=aS.y*50.; gl_PointSize=clamp(px,1.5,26.); }`,
    fragmentShader: 'varying float vA,vK; varying vec3 vC; void main(){ vec2 q=gl_PointCoord-.5; float a=atan(q.y,q.x), r=length(q)*(1.+.22*sin(a*2.+vK)+.10*sin(a*3.+vK*3.)); float k=exp(-r*r*26.)*smoothstep(.5,.36,r)*vA; if(k<.003) discard; gl_FragColor=vec4(vC*k,1.); }' }));
  m.frustumCulled = false; m.renderOrder = 20; return { mesh: m, uPx, uFade };
}
