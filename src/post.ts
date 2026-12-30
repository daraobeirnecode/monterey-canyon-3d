import * as THREE from 'three';
import { NOISE } from './atmosphere';
import { G, G_DECL } from './optics';

/** Objects on this layer are true light producers (photophores, lures, comb rows). Only they bloom. */
export const GLOW = 2;
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

/** HDR scene -> headlight and sun-shaft scattering -> bioluminescence bloom -> lens -> ACES. */
export class Post {
  private hdr: THREE.WebGLRenderTarget; private vol: THREE.WebGLRenderTarget; private glow: THREE.WebGLRenderTarget; private b1: THREE.WebGLRenderTarget; private b2: THREE.WebGLRenderTarget; private c1: THREE.WebGLRenderTarget; private c2: THREE.WebGLRenderTarget;
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private sc = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mVol: THREE.ShaderMaterial; private mBlur: THREE.ShaderMaterial; readonly mOut: THREE.ShaderMaterial; private black = new THREE.Color(0);
  constructor(private r: THREE.WebGLRenderer, mobile: boolean) {
    const rt = (o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.hdr = rt({ depthBuffer: true, samples: mobile ? 2 : 4 }); this.hdr.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
    this.vol = rt(); this.glow = rt(); this.b1 = rt(); this.b2 = rt(); this.c1 = rt(); this.c2 = rt();
    this.sc.add(this.quad); this.quad.frustumCulled = false;
    this.mVol = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, defines: mobile ? { STEPS: 12 } : { STEPS: 22, FINE: 1 },
      uniforms: { ...G, tD: { value: this.hdr.depthTexture }, uPI: { value: new THREE.Matrix4() }, uCW: { value: new THREE.Matrix4() }, uSeed: { value: 0 } },
      fragmentShader: G_DECL + /* glsl */ `varying vec2 vUv; uniform highp sampler2D tD; uniform mat4 uPI,uCW; uniform float uSeed;
      ${NOISE}
      void main(){
        if(uAbove>.5){ gl_FragColor=vec4(0.); return; }
        float z=texture2D(tD,vUv).r; vec4 p=uPI*vec4(vUv*2.-1.,z*2.-1.,1.); vec3 e=p.xyz/p.w; float Z=-e.z; float D=min(length(e),4000.); vec3 v=normalize(e), c=vec3(0.);
        float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uSeed);
        if(uLampI>.001){ float M=min(D,22.), a=log(.15), b=log(max(M,.16));
          for(int i=0;i<STEPS;i++){ float s0=exp(mix(a,b,(float(i)+j)/float(STEPS))), ds=s0*(b-a)/float(STEPS); vec3 q=v*s0; float mk=1.;
            #ifdef FINE
            { vec3 w=(uCW*vec4(q,1.)).xyz; mk=.55+.9*noise(w.xz*.9+vec2(w.y*.8+uTime*.05,-w.y*.6)); } // drifting silt
            #endif
            for(int k=0;k<2;k++){ vec3 l=q-uLampP[k]; float r=length(l); l/=r; float ca=dot(l,uLampD[k]);
              float cone=.28*smoothstep(.93,.999,ca)+.85*smoothstep(.976,.993,ca); float ph=.35+.65*pow(.5+.5*dot(l,-v),2.);
              c+=vec3(.52,.82,1.)*cone*ph*mk*ds*exp(-uExt*(s0+r)*.8)/(.5+r*r); } }
          c*=uLampI*uVolK*.024; }
        if(uRay>.01){ vec3 w=normalize(mat3(uCW)*v), o=uCW[3].xyz; float M=min(D,170.); vec2 sl=uSun.xz/(uSun.y+.55); vec3 g=vec3(0.);
          for(int i=0;i<STEPS;i++){ float s0=M*pow((float(i)+j)/float(STEPS),1.4), ds=M*1.4*pow((float(i)+.5)/float(STEPS),.4)/float(STEPS); vec3 q=o+w*s0; q.y-=uSea; if(q.y>0.) break; vec2 u=q.xz-sl*q.y;
            float n=noise(u*.055+vec2(uTime*.10,0.))*noise(u*.13-vec2(0.,uTime*.13)+9.); n=smoothstep(.20,.58,n); g+=vec3(.34,.95,.90)*n*(.35+.9*n)*exp(q.y/90.)*exp(-s0*.011)*ds; }
          float sd=max(dot(w,normalize(vec3(sl.x,1.,sl.y))),0.); c+=g*uRay*.0105*(.30+1.1*sd*sd+1.6*pow(sd,14.)); }
        gl_FragColor=vec4(c,Z); }` });
    this.mBlur = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } },
      fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=texture2D(t,vUv).rgb*.1964; c+=(texture2D(t,vUv+d*1.41).rgb+texture2D(t,vUv-d*1.41).rgb)*.2969; c+=(texture2D(t,vUv+d*3.29).rgb+texture2D(t,vUv-d*3.29).rgb)*.0945; c+=(texture2D(t,vUv+d*5.18).rgb+texture2D(t,vUv-d*5.18).rgb)*.0104; gl_FragColor=vec4(c,1.); }' });
    this.mOut = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, defines: mobile ? {} : { FINE: 1 },
      uniforms: { ...G, tD: { value: this.hdr.depthTexture }, uNF: { value: new THREE.Vector2(0.05, 5000) }, uVeil: { value: new THREE.Vector2() }, tS: { value: this.hdr.texture }, tV: { value: this.vol.texture }, tB: { value: this.b1.texture }, tC: { value: this.c1.texture }, uRes: { value: new THREE.Vector2() }, uSeed: { value: 0 } },
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D tS,tV,tB,tC; uniform highp sampler2D tD; uniform vec2 uRes,uNF,uVeil; uniform float uAbove,uSeed,uDrain;
      ${NOISE}
      void main(){ vec2 q=vUv-.5; float a=uRes.x/uRes.y; float r2=dot(q*vec2(min(a,1.6),1.),q*vec2(min(a,1.6),1.)); float u=1.-uAbove;
        vec2 o=q*r2*.0018*u; vec3 c=vec3(texture2D(tS,vUv+o).r,texture2D(tS,vUv).g,texture2D(tS,vUv-o).b);
        vec2 t=1./uRes*2.; vec3 v;
        #ifdef FINE
        if(uAbove<.5){ // half-resolution beams, joined to full-resolution edges by depth
          float zd=texture2D(tD,vUv).r, Z=uNF.x*uNF.y/(uNF.y-zd*(uNF.y-uNF.x)), ws=0.; v=vec3(0.);
          for(int i=0;i<9;i++){ vec2 k=vec2(float(i%3)-1.,float(i/3)-1.); vec4 s=texture2D(tV,vUv+k*t); float w=exp(-dot(k,k)*.5)*(1e-3+exp(-abs(s.a-Z)/(.04*Z)*1.5)); v+=s.rgb*w; ws+=w; } v/=ws;
        } else v=vec3(0.);
        #else
        v=texture2D(tV,vUv).rgb*.4+(texture2D(tV,vUv+t).rgb+texture2D(tV,vUv-t).rgb+texture2D(tV,vUv+vec2(t.x,-t.y)).rgb+texture2D(tV,vUv+vec2(-t.x,t.y)).rgb)*.15;
        #endif
        c+=v+texture2D(tB,vUv).rgb*.55+texture2D(tC,vUv).rgb*.60;
        c*=1.-smoothstep(.12,.95,r2)*mix(.22,.72,u);
        if(uAbove>.5){ // daylight grade: firmer contrast, cool shade, warm sun
          float l=max(dot(c,vec3(.2126,.7152,.0722)),1e-4), k=pow(l/.20,mix(.06,.16,uDrain)); c=mix(vec3(l),c,1.08)*k; c*=mix(vec3(.97,.99,1.04),vec3(1.03,1.,.95),smoothstep(.03,.35,l)); }
        if(uVeil.x>.002){ // a moment of aerated water streaming past as the camera crosses the surface
          vec2 b=vec2(q.x*a,q.y)*15.*exp(-uVeil.y*2.2); b+=1.6*vec2(noise(b*.6),noise(b*.6+9.)); float m=fbm(b)*.6+fbm(b*3.1+4.)*.4;
          c=mix(c,mix(vec3(.10,.36,.40),vec3(.40,.68,.70),smoothstep(.25,.80,m)),clamp(uVeil.x*(.55+.6*m+r2),0.,1.)); }
        float n=fract(sin(dot(gl_FragCoord.xy+uSeed*91.,vec2(12.9898,78.233)))*43758.5453)-.5; c+=n*(.0022+.010*sqrt(max(c,0.)))*u;
        gl_FragColor=vec4(max(c,0.),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb+=n/255.; }` });
  }
  setSize(w: number, h: number) {
    this.hdr.setSize(w, h); const s = (t: THREE.WebGLRenderTarget, k: number) => t.setSize(Math.max(2, Math.round(w / k)), Math.max(2, Math.round(h / k)));
    s(this.vol, 2); s(this.glow, 2); s(this.b1, 4); s(this.b2, 4); s(this.c1, 12); s(this.c2, 12); this.mOut.uniforms.uRes.value.set(w, h);
  }
  private pass(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.sc, this.cam); }
  private blur(src: THREE.Texture, a: THREE.WebGLRenderTarget, b: THREE.WebGLRenderTarget, k: number) {
    const u = this.mBlur.uniforms; u.t.value = src; u.d.value.set(k / a.width, 0); this.pass(this.mBlur, b); u.t.value = b.texture; u.d.value.set(0, k / a.height); this.pass(this.mBlur, a);
  }
  /** Compile an object's shaders for this pipeline without blocking, so its first frame does not stall. */
  precompile(o: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene) { const r = this.r, t = r.getRenderTarget(); r.setRenderTarget(this.hdr); const p = r.compileAsync(o, camera, scene); r.setRenderTarget(t); return p; }
  private was = -1; private clock = 0; private crossed = -99;
  /** x = strength, y = seconds since. Strongest as the camera passes through the sea surface, gone within about a second. Never shown when time stands still (reduced motion) or after a jump. */
  private veil() {
    const above = G.uAbove.value, now = G.uTime.value, dt = now - this.clock; this.clock = now;
    if (this.was >= 0 && above !== this.was && dt > 0 && Math.abs(G.uCamY.value - G.uSea.value) < 60 * G.uVE.value) this.crossed = now; this.was = above;
    const t = now - this.crossed; this.mOut.uniforms.uVeil.value.set(dt > 0 && t >= 0 && t < 0.9 ? 0.95 * Math.exp(-t / 0.22) * (1 - t / 0.9) : 0, t);
  }
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, hasGlow: boolean, seed: number) {
    const r = this.r; r.setRenderTarget(this.hdr); r.render(scene, camera);
    this.mVol.uniforms.uPI.value.copy(camera.projectionMatrixInverse); this.mVol.uniforms.uCW.value.copy(camera.matrixWorld); this.mVol.uniforms.uSeed.value = seed; this.pass(this.mVol, this.vol);
    // Bloom input holds only the GLOW layer, so lit rock, bone and mucus can never bloom.
    const mask = camera.layers.mask, auto = r.shadowMap.autoUpdate; r.setRenderTarget(this.glow); r.setClearColor(this.black, 1); r.clear();
    if (hasGlow) { camera.layers.set(GLOW); r.shadowMap.autoUpdate = false; r.render(scene, camera); camera.layers.mask = mask; r.shadowMap.autoUpdate = auto; }
    this.blur(this.glow.texture, this.b1, this.b2, 1.3); this.blur(this.b1.texture, this.c1, this.c2, 1.6);
    this.mOut.uniforms.uNF.value.set(camera.near, camera.far); this.veil();
    this.mOut.uniforms.uSeed.value = seed; this.pass(this.mOut, null);
  }
}
