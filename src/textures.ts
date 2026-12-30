import * as THREE from 'three';

/**
 * Procedural, seamlessly tiling surface textures rendered once on the GPU.
 * RG = surface tilt (-dh/du, -dh/dv), B = height, A = tone.
 */
const NOISE = /* glsl */ `
precision highp float; varying vec2 vUv;
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); vec2 a=mod(i,per),b=mod(i+1.,per);
  return mix(mix(h1(a),h1(vec2(b.x,a.y)),f.x),mix(h1(vec2(a.x,b.y)),h1(b),f.x),f.y); }
float fb(vec2 u,vec2 per,int o){ float a=.5,s=0.; for(int i=0;i<o;i++){ s+=a*vn(u*per+float(i)*17.,per); per*=2.; a*=.5; } return s; }
float rg(vec2 u,vec2 per,int o){ float a=.5,s=0.; for(int i=0;i<o;i++){ float n=1.-abs(2.*vn(u*per+float(i)*31.,per)-1.); s+=a*n*n; per*=2.; a*=.5; } return s; }
/** Distance to the nearest cell border: joints and fractures. */
float crack(vec2 u,vec2 per){ vec2 p=u*per,i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),o=h2(mod(i+g,per)); float d=length(g+o-f); if(d<a){b=a;a=d;} else b=min(b,d); } return b-a; }
`;
const ROCK = NOISE + /* glsl */ `
void main(){ vec2 u=vUv; vec2 w=vec2(fb(u,vec2(4.),4),fb(u+.37,vec2(4.),4))-.5;
  // Bedding: uneven layers along v, gently warped, each with its own erosion depth.
  float v=u.y+w.x*.075; float bed=0.; bed+=vn(vec2(1.,v*11.),vec2(64.,11.))*.5+vn(vec2(7.,v*29.),vec2(64.,29.))*.28+vn(vec2(3.,v*73.),vec2(64.,73.))*.13;
  vec2 q=u+w*.09;
  float c1=smoothstep(0.,.13,crack(q*vec2(1.,1.),vec2(5.,9.))), c2=smoothstep(0.,.20,crack(q+.21,vec2(13.,21.)));
  float blocks=h1(floor(mod(q*vec2(5.,9.),vec2(5.,9.))))*.045;
  float r=rg(u+w*.05,vec2(6.),6), f=fb(u,vec2(9.),7);
  float g=fb(u+.6,vec2(70.),3);
  float h=bed*.62+blocks+r*.42+f*.46-(1.-c1)*.08*(.4+f)-(1.-c2)*.045+g*.07;
  float tone=.30+.55*vn(vec2(9.,v*17.),vec2(64.,17.))*.6+.42*f-.22*(1.-c1)+.14*g;
  gl_FragColor=vec4(h,tone,0.,1.); }`;
const MUD = NOISE + /* glsl */ `
void main(){ vec2 u=vUv; vec2 w=vec2(fb(u,vec2(3.),4),fb(u+.41,vec2(3.),4))-.5;
  // Current ripples that come and go, burrow mounds and pits, tracks and fine silt.
  float ph=(u.x*9.+u.y*3.)+w.x*3.2; float rip=pow(.5+.5*sin(6.2832*ph),1.6)*smoothstep(.46,.66,fb(u+.13,vec2(3.),3))*.022;
  float h=fb(u,vec2(4.),7)*.42+rip;
  for(int k=0;k<2;k++){ vec2 per=k==0?vec2(9.):vec2(23.); vec2 p=u*per,i=floor(p),f=fract(p); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),o=h2(mod(i+g,per)+float(k)*7.); float d=length(g+.2+.6*o-f); float s=h1(mod(i+g,per)+3.); float R=.08+.17*s;
    if(s>.62) h+=(k==0?.085:.035)*exp(-d*d/(R*R)); else if(s<.25) h-=(k==0?.075:.04)*exp(-d*d/(R*R*.35)); } }
  h+=fb(u+.8,vec2(64.),3)*.055;
  float tone=.34+.55*fb(u+.5,vec2(5.),6)+.16*(fb(u,vec2(90.),2)-.4);
  gl_FragColor=vec4(h,tone,0.,1.); }`;
/** Fresh rock faces: angular facets split by joints, hairline cracks and grain. */
const CRACK = NOISE + /* glsl */ `
/** x = distance to the nearest joint, y = height of the facet, each tipped its own way. */
vec2 facet(vec2 u,vec2 per){ vec2 p=u*per,i=floor(p),f=fract(p),id=vec2(0.),v=vec2(0.); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=mod(i+g,per),o=h2(c); float d=length(g+o-f); if(d<a){b=a;a=d;id=c;v=g+o-f;} else b=min(b,d); } return vec2(b-a,h1(id+5.)+dot(v,h2(id+11.)-.5)*1.3); }
void main(){ vec2 u=vUv, w=vec2(fb(u,vec2(5.),4),fb(u+.29,vec2(5.),4))-.5, q=u+w*.07;
  vec2 a=facet(q,vec2(6.,9.)), b=facet(q+.17,vec2(17.,23.)), c=facet(q+.53,vec2(43.,53.));
  float open=smoothstep(.35,.62,fb(u+.7,vec2(4.),3)), j=1.-smoothstep(0.,.05,a.x), k=(1.-smoothstep(0.,.07,b.x))*open, l=(1.-smoothstep(0.,.11,c.x))*(1.-open*.5);
  float h=.32+a.y*.20+b.y*.10+c.y*.045+fb(u+.4,vec2(80.),2)*.05-j*.16-k*.09-l*.035;
  gl_FragColor=vec4(h,.28+.30*fract(a.y*3.7)+.22*b.y+.18*c.y-.34*j-.26*k-.12*l,0.,1.); }`;
/** Broken rock: angular stones in three sizes, lying in grit. */
const SCREE = NOISE + /* glsl */ `
void main(){ vec2 u=vUv; float h=fb(u,vec2(6.),6)*.22+fb(u+.3,vec2(90.),2)*.06, tone=.42+.25*(fb(u+.6,vec2(12.),4)-.5);
  for(int k=0;k<3;k++){ vec2 per=k==0?vec2(11.):k==1?vec2(27.):vec2(67.); float size=k==0?.24:k==1?.11:.05; vec2 p=u*per,i=floor(p),f=fract(p);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=mod(i+g,per),o=h2(c+float(k)*7.),v=g+.15+.7*o-f; float s=h1(c+3.+float(k)); if(s<.42) continue;
      float t=6.2832*o.x; v=mat2(cos(t),-sin(t),sin(t),cos(t))*v; v.x*=1.+.6*o.y; float d=max(max(abs(v.x),abs(v.y)),(abs(v.x)+abs(v.y))*.74)/(.16+.34*s); // clipped box
      float top=size*s*min(1.,(1.-d)*2.6)+dot(v,o-.5)*size*.8; if(d<1.&&top>0.){ h=max(h,h*.55+top); tone=mix(tone,.12+.80*h1(c+19.),smoothstep(0.,.18,1.-d)); } } }
  gl_FragColor=vec4(h,tone,0.,1.); }`;
/** Gullies and spurs: u runs along the slope, v up it. Branches join downward. */
const GULLY = NOISE + /* glsl */ `
void main(){ vec2 u=vUv, w=vec2(fb(u,vec2(5.,4.),4),0.)-vec2(.5,0.); vec2 q=u+w*.11;
  float a=1.-abs(2.*vn(q*vec2(9.,2.),vec2(9.,2.))-1.), b=1.-abs(2.*vn((q+w*.05)*vec2(23.,5.)+7.,vec2(23.,5.))-1.), c=1.-abs(2.*vn(q*vec2(57.,13.)+3.,vec2(57.,13.))-1.);
  float cut=pow(a,5.)*.55+pow(b,5.)*.30*(1.-.5*a)+pow(c,4.)*.13; // narrow floors between broad spurs
  gl_FragColor=vec4(.86-cut+fb(u+.2,vec2(40.,18.),4)*.10,cut,0.,1.); }`;
const PACK = /* glsl */ `precision highp float; varying vec2 vUv; uniform sampler2D t; uniform float s,n;
void main(){ float e=1./n; float a=texture2D(t,vUv-vec2(e,0.)).r,b=texture2D(t,vUv+vec2(e,0.)).r,c=texture2D(t,vUv-vec2(0.,e)).r,d=texture2D(t,vUv+vec2(0.,e)).r; vec4 h=texture2D(t,vUv);
  vec2 g=-vec2(b-a,d-c)*n*.5*s; g/=sqrt(1.+dot(g,g)); gl_FragColor=vec4(g*.5+.5,clamp(h.r,0.,1.),clamp(h.g,0.,1.)); }`;

export interface SurfaceMaps { rock: THREE.Texture; mud: THREE.Texture; crack: THREE.Texture; scree: THREE.Texture; gully: THREE.Texture }
export function makeSurfaceMaps(r: THREE.WebGLRenderer, n: number): SurfaceMaps {
  const aniso = Math.min(n >= 1024 ? 8 : 4, r.capabilities.getMaxAnisotropy());
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); sc.add(quad);
  const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
  const bake = (fs: string, strength: number) => {
    const tmp = new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false });
    const out = new THREE.WebGLRenderTarget(n, n, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, anisotropy: aniso });
    const a = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs }), b = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: PACK, uniforms: { t: { value: tmp.texture }, s: { value: strength }, n: { value: n } } });
    quad.material = a; r.setRenderTarget(tmp); r.render(sc, cam); quad.material = b; r.setRenderTarget(out); r.render(sc, cam); r.setRenderTarget(null);
    a.dispose(); b.dispose(); tmp.dispose(); return out.texture;
  };
  return { rock: bake(ROCK, 0.17), mud: bake(MUD, 0.16), crack: bake(CRACK, 0.10), scree: bake(SCREE, 0.13), gully: bake(GULLY, 0.10) };
}
