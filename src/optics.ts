import * as THREE from 'three';
import { AIR } from './atmosphere';

/**
 * One set of optics for every material. The uniforms below are attached to all built-in
 * materials, and the stock fog chunk is replaced with per-channel Beer-Lambert absorption
 * plus view-dependent in-scatter (underwater) or coastal haze (above water).
 */
export const G = {
  uTime: { value: 0 }, uVE: { value: 1 }, uAbove: { value: 1 }, uDrain: { value: 0 },
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  /** World height of the sea surface: 0 normally, falling below the deepest seafloor as the bay drains. */
  uSea: { value: 0 },
  /** Water radiance looking up, level and down. */
  uWHi: { value: new THREE.Color() }, uWMid: { value: new THREE.Color() }, uWLo: { value: new THREE.Color() },
  /** Absorption per metre (red, green, blue) and scattering per metre. */
  uExt: { value: new THREE.Vector3(0.35, 0.07, 0.045) }, uKs: { value: 0.01 },
  uDownH: { value: 60 }, uCamY: { value: 0 }, uRay: { value: 0 }, uCaus: { value: 0 }, uPlume: { value: 0 },
  uLampI: { value: 0 }, uVolK: { value: 1 },
  uLampP: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uLampD: { value: [new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0, -1)] },
  uContour: { value: 0 },
};
const unit = (az: number, el: number) => { const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180; return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };
/**
 * Sun directions. In air: 12 degrees up at azimuth 290, which the sun really reaches at this latitude near the June solstice.
 * Terrain shadows follow this value. Underwater: higher, for the shafts.
 */
export const SUN_AIR = unit(290, 12), SUN_SEA = new THREE.Vector3(-0.62, 0.42, 0.30).normalize();
export const LAMP = { angle: 0.56, penumbra: 0.85, decay: 1.65 };

export const G_DECL = /* glsl */ `
uniform float uTime,uVE,uAbove,uDrain,uKs,uDownH,uCamY,uRay,uCaus,uPlume,uLampI,uVolK,uContour,uSea;
uniform vec3 uSun,uWHi,uWMid,uWLo,uExt;
uniform vec3 uLampP[2]; uniform vec3 uLampD[2];
vec3 waterCol(vec3 d){ return d.y>0. ? mix(uWMid,uWHi,pow(d.y,1.35)) : mix(uWMid,uWLo,pow(min(1.,-d.y*1.7),.7)); }
${AIR}
/** 1 inside the mapped surroundings, easing to 0 toward their rim, where everything has become haze. */
float mapped(vec2 p,vec4 b){ return smoothstep(140000.,75000.,length(p-(b.xy+b.zw)*.5)); }
/** Light reaching a point from the headlights, ignoring surface orientation. View space. */
float lampAt(vec3 p){ float s=0.; for(int i=0;i<2;i++){ vec3 l=p-uLampP[i]; float r=length(l); s+=smoothstep(${Math.cos(LAMP.angle).toFixed(4)},${Math.cos(LAMP.angle * (1 - LAMP.penumbra)).toFixed(4)},dot(l/r,uLampD[i]))*pow(r,-${LAMP.decay.toFixed(2)})*exp(-r*.05); } return s*uLampI; }
vec3 medium(vec3 col,vec3 vp,vec3 dW,float wy){
  float r=length(vp);
  vec3 res;
  if(uAbove>.5){
    if(wy<uSea){ // seen through the sea surface: depth-tinted, with clarity raised so the canyon shows
      float dep=(uSea-wy)/uVE, path=dep*.95+min(r,12000.)*.004*smoothstep(0.,300.,dep);
      // From high up the clarity is exaggerated. Near the surface it returns to coastal water, so the sea reads as sea.
      float low=smoothstep(5000.,150.,uCamY-uSea);
      vec3 T=exp(-path*mix(vec3(.0046,.00085,.00042),vec3(.30,.085,.075),low*low)); vec3 S=mix(vec3(.018,.150,.175),vec3(.0012,.010,.036),smoothstep(40.,1150.,dep));
      col=col*T*mix(1.,.95,smoothstep(0.,6.,dep))+S*(1.-T.g)*mix(.8,.38,low);
    }
    res=airMedium(col,r,dW,wy);
  } else { vec3 T=exp(-uExt*r); float s=1.-exp(-uKs*r); res=col*T+waterCol(dW)*s; }
  return res;
}`;

const C = THREE.ShaderChunk as Record<string, string>;
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogV; varying float vFogY;\n#endif';
C.fog_vertex = '#ifdef USE_FOG\nvFogV=mvPosition.xyz; { vec4 fw=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nfw=instanceMatrix*fw;\n#endif\nvFogY=(modelMatrix*fw).y; }\n#endif';
C.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vFogV; varying float vFogY;\nuniform vec3 fogColor; uniform float fogDensity;\n${G_DECL}\n#endif`;
/** While the sea level moves, a wet band and a thin foam line mark its edge on the ground. Width is in pixels, so it stays fine on the flat shelf. */
C.fog_fragment = /* glsl */ `#ifdef USE_FOG
{ float px=max(fwidth(vFogY),1e-4), up=(vFogY-uSea)/px;
  if(uAbove>.5&&uDrain>.002&&uDrain<.95){ float on=smoothstep(.002,.05,uDrain)*smoothstep(.95,.85,uDrain); gl_FragColor.rgb*=1.-.38*on*step(0.,up)*exp(-max(up,0.)/5.); gl_FragColor.rgb+=vec3(.27,.29,.30)*on*exp(-min(up*up,40.)*.9); }
  gl_FragColor.rgb=medium(gl_FragColor.rgb,vFogV,normalize((vec4(vFogV,0.)*viewMatrix).xyz),vFogY); }
#endif`;
C.lights_pars_begin = C.lights_pars_begin.replace('light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );',
  'light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );\n#ifdef USE_FOG\nlight.color *= exp(-uExt*lightDistance*.8);\n#endif');
THREE.Material.prototype.onBeforeCompile = function (s) { Object.assign(s.uniforms, G); };
/** The fog object only switches the USE_FOG path on; its colour and density are unused. */
export const makeFog = () => new THREE.FogExp2(0, 1);

interface Key { d: number; hi: number[]; mid: number[]; lo: number[]; ext: number[]; ks: number; amb: number; sun: number; ray: number; caus: number; lamp: number; down: number }
/** Water colour and clarity by camera depth. Clarity is longer than reality in the ambient term so walls stay readable. */
const KEYS: Key[] = [
  { d: 0, hi: [0.060, 0.36, 0.45], mid: [0.0085, 0.105, 0.155], lo: [0.003, 0.036, 0.060], ext: [0.12, 0.017, 0.012], ks: 0.0085, amb: 1.5, sun: 1.6, ray: 1, caus: 1, lamp: 0, down: 50 },
  { d: 80, hi: [0.024, 0.25, 0.34], mid: [0.0055, 0.060, 0.112], lo: [0.002, 0.024, 0.042], ext: [0.12, 0.016, 0.012], ks: 0.0082, amb: 1.1, sun: 0.9, ray: 1, caus: 0.35, lamp: 0, down: 70 },
  { d: 200, hi: [0.010, 0.13, 0.25], mid: [0.0022, 0.027, 0.062], lo: [0.0008, 0.009, 0.022], ext: [0.12, 0.022, 0.017], ks: 0.0085, amb: 0.42, sun: 0.18, ray: 0.5, caus: 0, lamp: 0.55, down: 100 },
  { d: 300, hi: [0.0030, 0.050, 0.125], mid: [0.0009, 0.0115, 0.032], lo: [0.0004, 0.0040, 0.0115], ext: [0.060, 0.028, 0.025], ks: 0.0108, amb: 0.20, sun: 0.04, ray: 0.22, caus: 0, lamp: 1, down: 120 },
  { d: 600, hi: [0.0009, 0.0165, 0.052], mid: [0.0004, 0.0042, 0.0140], lo: [0.0002, 0.0015, 0.0048], ext: [0.055, 0.031, 0.030], ks: 0.0135, amb: 0.085, sun: 0, ray: 0, caus: 0, lamp: 1, down: 150 },
  { d: 1000, hi: [0.0005, 0.0072, 0.0250], mid: [0.0003, 0.0022, 0.0076], lo: [0.0002, 0.0009, 0.0028], ext: [0.055, 0.032, 0.031], ks: 0.0170, amb: 0.045, sun: 0, ray: 0, caus: 0, lamp: 1, down: 180 },
  { d: 2000, hi: [0.0004, 0.0036, 0.0125], mid: [0.0002, 0.0013, 0.0044], lo: [0.0001, 0.0006, 0.0018], ext: [0.055, 0.032, 0.031], ks: 0.0195, amb: 0.025, sun: 0, ray: 0, caus: 0, lamp: 1, down: 200 },
  { d: 4000, hi: [0.0003, 0.0026, 0.0090], mid: [0.0002, 0.0010, 0.0034], lo: [0.0001, 0.0005, 0.0014], ext: [0.055, 0.032, 0.031], ks: 0.0210, amb: 0.02, sun: 0, ray: 0, caus: 0, lamp: 1, down: 200 },
];
const BOUNCE = new THREE.Color('#c3c6cc');
export interface Rig { hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight; lamps: THREE.SpotLight[] }

/** depth in true metres below the present sea surface, depthBelow in metres below 0 m. above: the camera is in air. transit 0..1 lifts clarity while flying between stops, so the canyon itself is visible. */
export function updateOptics(depth: number, depthBelow: number, above: boolean, drain: number, transit: number, lampGain: number, L: Rig) {
  G.uAbove.value = above ? 1 : 0; G.uDrain.value = drain; G.uSun.value.copy(above ? SUN_AIR : SUN_SEA);
  L.sun.position.copy(G.uSun.value).multiplyScalar(1000);
  if (above) {
    G.uRay.value = G.uCaus.value = G.uLampI.value = 0; L.lamps.forEach((l) => { l.intensity = 0; });
    const low = drain * Math.min(1, depthBelow / 400); /* bounced light inside the drained canyon */ L.hemi.color.set('#a9c0e0').lerp(BOUNCE, low * 0.75); L.hemi.groundColor.set('#64594c'); L.hemi.intensity = 0.95 - 0.2 * drain + 0.7 * low; L.sun.color.set('#ffc98a'); L.sun.intensity = 7.6 + 1.8 * drain - 3 * low; return;
  }
  let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].d < depth) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = Math.min(1, Math.max(0, (depth - a.d) / (b.d - a.d))), m = (x: number, y: number) => x + (y - x) * t;
  const col = (o: { value: THREE.Color }, p: number[], q: number[], go: number[]) => { const f = (k: number) => { const v = m(p[k], q[k]); return v + (Math.max(v, go[k]) - v) * transit; }; o.value.setRGB(f(0), f(1), f(2)); };
  col(G.uWHi, a.hi, b.hi, [0.005, 0.078, 0.150]); col(G.uWMid, a.mid, b.mid, [0.0018, 0.030, 0.064]); col(G.uWLo, a.lo, b.lo, [0.0006, 0.008, 0.019]);
  G.uExt.value.set(m(a.ext[0], b.ext[0]), m(a.ext[1], b.ext[1]), m(a.ext[2], b.ext[2])).multiplyScalar(1 - transit * 0.993);
  G.uKs.value = m(a.ks, b.ks) * (1 - transit * 0.983); G.uDownH.value = m(a.down, b.down) + transit * 260;
  G.uRay.value = m(a.ray, b.ray); G.uCaus.value = m(a.caus, b.caus);
  L.hemi.color.copy(G.uWHi.value).multiplyScalar(1 / Math.max(1e-4, G.uWHi.value.b)); L.hemi.groundColor.copy(L.hemi.color).multiplyScalar(0.28);
  L.hemi.intensity = m(a.amb, b.amb) * (1 - transit) + transit * 1.25; L.sun.color.set('#c8fff2'); L.sun.intensity = m(a.sun, b.sun) + transit * 1.9;
  const I = m(a.lamp, b.lamp) * lampGain; G.uLampI.value = I;
  L.lamps.forEach((l) => { l.intensity = I; });
}
