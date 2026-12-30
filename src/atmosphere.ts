/** GLSL helpers for light in air and the sea surface. Strings only, shared by optics.ts, water.ts and post.ts. */

/** Value noise. Not part of G_DECL, because several materials define their own. */
export const NOISE = /* glsl */ `
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.; a*=.5; } return s; }
`;

/** Horizon colour and aerial perspective. Needs uSun, uDrain, uCamY, uVE. */
export const AIR = /* glsl */ `
vec3 hazeCol(vec3 d){ float s=dot(normalize(vec3(d.x,.05,d.z)),normalize(vec3(uSun.x,.05,uSun.z))), f=max(s,0.);
  return mix(mix(vec3(.42,.51,.61),vec3(.52,.54,.58),smoothstep(-.3,-1.,s)),vec3(.98,.76,.52),f*f*.75); }
/** Mean density between two heights (true metres) in air that thins exponentially with scale height H. */
float airMean(float y0,float y1,float H){ float k=(y0-y1)/H; return exp(-y1/H)*(abs(k)<.01?1.:(1.-exp(-k))/k); }
/**
 * Clear air scatters blue more than red, so distance cools and lifts the shadows before it hides anything.
 * With the bay drained, a thin second layer pools in the canyon and separates near walls from far ones.
 */
vec3 airMedium(vec3 col,float r,vec3 d,float wy){
  float y0=uCamY/uVE, y1=wy/uVE;
  float a=r*airMean(y0,y1,8000.)/mix(420000.,230000.,uDrain), b=uDrain*r*airMean(y0+3300.,y1+3300.,900.)/15000.;
  vec3 T=exp(-a*vec3(.72,1.,1.35)-b*vec3(.8,1.,1.25)); return col*T+hazeCol(d)*(1.-T); }
`;

/** Late-afternoon sky with thin high cloud. Needs NOISE, AIR and uSun. */
export const SKY = /* glsl */ `
vec3 skyCol(vec3 d){
  float h=max(d.y,0.), s=max(dot(d,uSun),0.);
  vec3 c=mix(vec3(.42,.56,.74),vec3(.19,.36,.64),smoothstep(0.,.22,h)); c=mix(c,vec3(.065,.165,.38),smoothstep(.12,.85,h)); c=mix(hazeCol(d),c,smoothstep(-.01,.09,h));
  c+=vec3(1.,.70,.40)*(pow(s,6.)*.20+pow(s,90.)*.5)+vec3(14.,10.5,7.)*smoothstep(.99985,.99995,s);
  float cl=fbm(d.xz/(h+.10)*vec2(.55,1.1)+2.)*smoothstep(.02,.12,h); vec3 lit=mix(vec3(.74,.74,.78),vec3(1.05,.86,.66),pow(s,2.));
  return mix(c,lit,smoothstep(.54,.92,cl*1.35)*.45); }
`;
