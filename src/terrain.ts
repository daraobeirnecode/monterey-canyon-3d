import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { sample, type Dem, type Raster } from './data';
import { fbm, noise, ridged, smooth } from './noise';
import { G, SUN_AIR } from './optics';
import type { SurfaceMaps } from './textures';

/** One sentence for the About panel. */
export const TERRAIN_DETAIL_NOTE = 'Detail finer than the survey grid (small gullies, rock ledges, cracks, scree, sand ripples) is generated, relief shading on steep slopes is sharpened, and rock types are inferred, so none of these are survey data.';

type Kind = 'region' | 'tile' | 'patch' | 'prop';

/** PBR ground: slope- and depth-driven mud, bedded rock and coastal land, textured triplanar in world space. */
export function groundMaterial(kind: Kind, maps: SurfaceMaps, shared: Record<string, THREE.IUniform>, opts: { low?: boolean; tint?: string } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: opts.tint ?? '#ffffff', roughness: 0.92, metalness: 0 });
  m.defines = { ...m.defines, WANDER: opts.low ? '4.' : '5.' /* a blurred mip, so the bends are smooth */, ['K_' + kind.toUpperCase()]: 1, ...(opts.low ? { LOW: 1 } : {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, shared, { tRock: { value: maps.rock }, tMud: { value: maps.mud }, tCrack: { value: maps.crack }, tScree: { value: maps.scree }, tGully: { value: maps.gully } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 vP,vWp,vNw; varying float vIn; uniform float uVE,uMorph,uGrow; uniform vec2 uOrg;
      #ifdef K_TILE
      attribute float aHi,aIn;
      #endif
      #ifdef K_PATCH
      attribute vec2 aLo;
      #endif`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      #if defined(K_REGION)||defined(K_TILE)
      objectNormal=normalize(vec3(objectNormal.x*uVE,objectNormal.y,objectNormal.z*uVE));
      #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef K_TILE
      transformed.y=mix(position.y,aHi,uMorph);
      #endif
      #ifdef K_PATCH
      // Rises out of the tile surface below it, which may itself still be easing in.
      transformed.y=mix(aLo.x,aLo.y,uMorph)+(position.y-aLo.y)*uGrow;
      #endif
      #if defined(K_REGION)||defined(K_TILE)
      transformed.y*=uVE;
      #endif
      vP=transformed; vIn=1.;
      #ifdef K_TILE
      vP.xz+=modelMatrix[3].xz; vIn=aIn; // same texture origin as the regional mesh
      #endif
      #ifdef K_PATCH
      vP.xz+=uOrg;
      #endif
      vNw=normalize(mat3(modelMatrix)*objectNormal);`)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n vWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>
      varying vec3 vP,vWp,vNw; varying float vIn; uniform sampler2D tRock,tMud,tCrack,tScree,tGully,tRelief,tFar,tShade,tShadeFar,tLand,tLandFar; uniform vec4 uBox,uFar,uRect,uHole; uniform float uMorph,uGrow;
      vec3 gN; float gR,gAO,gSun;
      vec3 unpackN(vec4 r){ return normalize(vec3((r.x*2.-1.)*uVE,r.y,(r.z*2.-1.)*uVE)); }
      vec4 S(sampler2D t,vec2 u){ vec4 a=texture2D(t,u); a.xy=a.xy*2.-1.; return a; }
      /** Triplanar rock and mud at one scale. xyz = tilt, w packs height and tone. */
      void layer(vec3 p,vec3 w,float L,float seed,out vec3 rt,out vec2 rh,out vec3 mt,out vec2 mh){
        vec3 q=p/L+seed*.37; vec4 a=S(tRock,q.zy),b=S(tRock,q.xy),c=S(tMud,q.xz);
        rt=vec3(0.,a.y,a.x)*w.x+vec3(b.x,b.y,0.)*w.z; float k=w.x+w.z+1e-3;
        rt+=vec3(c.x,0.,c.y)*w.y*.8; rh=(a.zw*w.x+b.zw*w.z+c.zw*w.y);
        mt=vec3(c.x,0.,c.y)*(w.y+.35)+rt*.18; mh=c.zw; }
      /** Explicit gradients: these are read inside branches, and the scale steps with distance. */
      vec4 SG(sampler2D t,vec2 u,vec2 gx,vec2 gy){ vec4 a=textureGrad(t,u,gx,gy); a.xy=a.xy*2.-1.; return a; }
      /** Joints and cracks on steep faces at one scale. */
      vec3 crackAt(vec3 p,vec3 gx,vec3 gy,vec2 w,float L,out vec2 ht){ float k=1./L; vec4 a=SG(tCrack,p.zy*k,gx.zy*k,gy.zy*k),b=SG(tCrack,p.xy*k,gx.xy*k,gy.xy*k); ht=a.zw*w.x+b.zw*w.y; return vec3(b.x*w.y,a.y*w.x+b.y*w.y,a.x*w.x); }
      /** Slope of a train of sharp-crested ripples with phase ph, fading out before it can alias. */
      float ripple(float ph){ float a=6.2832*ph; return (cos(a)+.55*cos(2.*a+.5)+.25*cos(3.*a+1.))*(1.-smoothstep(.12,.42,fwidth(ph))); }
      float iso(float e,float s){ float x=e/s,w=fwidth(x); float d=abs(fract(x-.5)-.5); return (1.-smoothstep(w*.5,w*1.5,d))*(1.-smoothstep(.15,.5,w)); }
      float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      /** Broad patchiness about 0. Two turned, unequal samples hide the texture repeat. */
      float patchy(vec2 p,float L){ return (texture2D(tMud,p/L).w+texture2D(tMud,vec2(p.x*.829+p.y*.559,p.y*.829-p.x*.559)/(L*1.618)+.3).w-1.2)*.7; }
      /** Crop, soil and stubble tones, one per field. */
      vec3 crop(float h){ return h<.32?vec3(.070,.135,.036):h<.52?vec3(.185,.128,.086):h<.76?vec3(.135,.185,.058):vec3(.345,.280,.160); }
      /** Fields in valley-aligned blocks. Each level fades to its average before it can alias. */
      vec3 fields(vec2 p){ vec2 q=vec2(p.x*.766+p.y*.643,p.y*.766-p.x*.643), a=q/vec2(430.,250.), b=q/vec2(1720.,1250.); vec2 wa=fwidth(a),wb=fwidth(b); float fa=max(wa.x,wa.y),fb=max(wb.x,wb.y);
        vec3 c=mix(vec3(.172,.162,.086),crop(hash(floor(b)+7.)),.70*(1.-smoothstep(.2,.7,fb))); vec2 g=abs(fract(a)-.5); float road=smoothstep(.5-.035-fa,.5-fa*.5,max(g.x,g.y));
        return mix(c,mix(crop(hash(floor(a))),vec3(.25,.21,.15),road*.6),.75*(1.-smoothstep(.2,.7,fa))); }
      /** Dry-land cover inferred from elevation, slope, aspect and distance to the sea. Illustrative, not a mapped land-cover product. */
      vec3 landCol(vec3 n,float e,float slope,vec2 lc,float d,float grit,float occ,float gran){
        float sd=lc.x, big=patchy(vWp.xz,9700.), mid=patchy(vWp.xz.yx,2300.), sm=patchy(vWp.xz,310.);
        vec3 sand=mix(vec3(.47,.41,.31),vec3(.60,.54,.42),d), gold=mix(vec3(.225,.185,.098),vec3(.345,.290,.160),d), scrub=mix(vec3(.078,.086,.044),vec3(.150,.150,.078),d), wood=mix(vec3(.020,.036,.018),vec3(.052,.074,.034),d), rk=mix(vec3(.13,.12,.11),vec3(.29,.265,.225),grit);
        float sea=exp(-max(sd,0.)/17000.), north=-n.z*.9-n.x*.35; // fog-fed coast and shaded slopes stay green; the interior dries to gold
        float wet=sea*.62+north*.75+smoothstep(80.,520.,e)*.20+big*.75+mid*.75+sm*.3;
        vec3 c=mix(gold,scrub,smoothstep(.10,.42,wet)); c=mix(c,wood,smoothstep(.50,.76,wet)*smoothstep(12.,70.,e+mid*40.));
        c*=mix(.62,1.42,smoothstep(.25,.75,grit)); // shrub clumps and bare ground between them
        float farm=lc.y*smoothstep(170.,90.,e)*smoothstep(500.,1300.,sd+mid*900.); c=mix(c,fields(vWp.xz)*1.12,farm*.95);
        c=mix(c,mix(vec3(.105,.110,.052),vec3(.200,.170,.105),d),smoothstep(3.2,1.2,e+sm*2.)*smoothstep(150.,500.,sd)*(1.-smoothstep(9000.,14000.,sd))); // tidal marsh and mudflat
        float dune=smoothstep(1100.,350.,sd+(mid+sm)*900.)*smoothstep(45.,22.,e)*lc.y; c=mix(c,mix(sand*.86,scrub*1.25,smoothstep(-.02,.16,sm+mid)),dune*.85);
        c=mix(c,rk,smoothstep(.10,.30,slope+sm*.1)*.7); // sea cliffs and steep cuts
        float head=max(gran,smoothstep(.7,.2,lc.y)*.8); // rocky headlands: bare granite and terraces at the edge, sand only in coves
        c=mix(c,mix(rk,mix(vec3(.17,.165,.155),vec3(.43,.41,.375),grit),gran),head*smoothstep(260.,190.,sd+(mid+sm)*300.+(grit-.5)*160.)*.9);
        float beach=smoothstep(170.,70.,sd+sm*60.)*smoothstep(11.,5.,e)*(1.-head*smoothstep(-.12,.06,sm+mid*.6)); c=mix(c,sand*1.08,beach);
        return c*mix(.74,1.14,occ); }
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
        vec2 fuv=(vWp.xz-uFar.xy)/(uFar.zw-uFar.xy), eb=min(vWp.xz-uBox.xy,uBox.zw-vWp.xz); float inner=smoothstep(0.,5000.,min(eb.x,eb.y)); // eases into the coarser surroundings over the last 5 km
        vec2 lc=vec2(-1e4,0.); // x = signed distance to the open coast (land positive), y = broad flat lowland
        #ifndef K_PROP
        { vec4 r=texture2D(tRelief,ruv); vec3 rn=unpackN(r); gAO=r.w;
          if(uAbove>.5) lc=texture2D(tLand,ruv).rg;
          #ifdef K_REGION
          if(inner<1.){ vec4 q=texture2D(tFar,fuv); rn=normalize(mix(unpackN(q),rn,inner)); gAO=mix(q.w,gAO,inner); if(uAbove>.5) lc=mix(texture2D(tLandFar,fuv).rg,lc,inner); }
          n=rn;
          #elif defined(K_TILE)
          n=normalize(mix(rn,n,uMorph*vIn));
          #else
          n=normalize(mix(rn,n,uGrow));
          #endif
        }
        #endif
        // Cast shadows in air. tShade: x = height below which a point is hidden from the sun by other terrain, y = the DEM's own height above that.
        // The regional mesh uses y, because its triangles are coarser than the DEM and would otherwise shadow themselves in a lattice.
        gSun=1.;
        if(uAbove>.5){ vec2 a=inner>0.?texture2D(tShade,ruv).rg:vec2(0.); if(inner<1.) a=mix(texture2D(tShadeFar,fuv).rg,a,inner);
          #ifdef K_REGION
          float m=a.y;
          #elif defined(K_TILE)
          float m=mix(a.y,e-a.x,uMorph*vIn);
          #else
          float m=e-a.x;
          #endif
          gSun=smoothstep(-14.,22.,m); }
        #ifdef K_PROP
        float slope=1.;
        #else
        float slope=1.-n.y;
        #endif
        vec3 w=pow(abs(n),vec3(5.)); w/=w.x+w.y+w.z;
        // Texture scale follows distance (factor 4 per level), so detail stays crisp from 1 m to 50 km.
        float dry0=uAbove>.5?smoothstep(-20.,20.,lc.x):0., lod=max(0.,log2(max(dist,.2)/2.2)*.5), l=floor(lod), f=smoothstep(.25,.9,lod-l), L=2.6*exp2(2.*l);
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
        float slant=ang/mix(1.,mix(1.,1.6,step(1.5,uVE)),far), band=.5, ledge=0., hollow=0., cut=0.; vec3 gull=vec3(0.);
        // Granitic ground around the Monterey Peninsula and Carmel Canyon, sedimentary beds elsewhere. A broad simplification, not a geologic map.
        float gran=smoothstep(.50,.56,ruv.y+(texture2D(tMud,vWp.xz/21000.).w-.6)*.10)*smoothstep(.56,.68,ruv.x)*smoothstep(1.02,.92,ruv.x);
        #ifndef K_PROP
        { // Bedding: layers follow elevation with a slight dip and warp, so they run level around spurs and gullies.
          float H=dot(vWp.xz,vec2(.8,.6)), E=e+dot(vWp.xz,vec2(.016,-.010))+(texture2D(tMud,vWp.xz/6100.).z-.4)*90.;
          vec4 a=S(tRock,vec2(H/5200.,E/680.)), b=S(tRock,vec2(H/760.,E/92.)); float t=a.w*.55+b.w*.45, y=a.y*.55+b.y*.45;
          #ifndef LOW
          float cl=smoothstep(160.,30.,dist); if(cl>0.){ vec4 c=S(tRock,vec2(H/95.,E/13.)); t=mix(t,c.w*.5+t*.5,cl); y=mix(y,c.y*.6+y*.4,cl); }
          #endif
          // Gullies too small for the survey grid, cut straight down the slopes.
          vec2 gw=n.xz*n.xz; gw/=gw.x+gw.y+1e-5; float gk=smoothstep(9.,21.,ang)*smoothstep(40.,900.,dist)*(1.-dry0); vec2 gu=vWp.zx+textureLod(tMud,vWp.xz/5400.,WANDER).zw*1100.; // wander, so gullies never run parallel
          { vec4 g=S(tGully,vec2(gu.x/2900.,e/1300.)),h=S(tGully,vec2(gu.y/2900.+.4,e/1300.)); vec2 gx=vec2(g.x*gw.x,h.x*gw.y); cut=g.w*gw.x+h.w*gw.y;
            #ifndef LOW
            float gf=smoothstep(9000.,2500.,dist); if(gf>0.){ vec4 u=S(tGully,vec2(gu.x/610.+.2,e/300.)),v=S(tGully,vec2(gu.y/610.+.7,e/300.)); gx+=vec2(u.x*gw.x,v.x*gw.y)*.7*gf; cut=max(cut,(u.w*gw.x+v.w*gw.y)*.8*gf); }
            #endif
            gull=vec3(gx.y,0.,gx.x)*gk; cut*=gk; }
          float steep=mix(1.,smoothstep(9.,20.,slant),far); /* no level lines on gentle ground, where they would read as contours */ band=mix(.5,smoothstep(.40,.78,t),steep); ledge=y*steep; hollow=smoothstep(.86,.62,gAO); }
        #endif
        // Hard beds and spurs stand bare; hollows and gully floors collect sediment.
        float rock=smoothstep(mix(15.,9.,far),mix(35.,23.,far),slant+(rh.x-.5)*26.*(1.-far*.6)-rt.y*8.+(band-.5)*mix(5.,11.,far)-hollow*mix(2.,6.,far)+smoothstep(.10,.0,cut)*3.-cut*16.);
        #ifdef K_PROP
        rock=smoothstep(.72,.35,n.y+(mh.x-.45)*.5);
        #endif
        vec3 tilt=mix(mt*.5,rt*1.7,rock)*mix(1.,mix(.22,.42,rock),far); tilt.y+=ledge*rock*mix(.7,1.7,far); if(uAbove>.5) tilt*=mix(.60,1.,far); /* softer in hard sunlight */ tilt+=gull*mix(.55,.95,rock);
        // Crisp close detail: jointed rock on faces, broken stone on aprons, ripples on level sand.
        float chip=rh.y, joint=.5, stone=0.;
        #ifdef LOW
        float fl=1.-far; // phones and tablets skip this layer in distant views
        #else
        float fl=mix(1.,.30,far);
        #endif
        { float S0=L*.5; vec3 gx=dFdx(p),gy=dFdy(p);
          if(rock>.03&&fl>.01){ vec2 cw=w.xz+1e-4; cw/=cw.x+cw.y; vec2 ha,hb; vec3 a=crackAt(p,gx,gy,cw,S0,ha),b=crackAt(p,gx,gy,cw,S0*4.,hb); tilt+=mix(a,b,f)*rock*fl*(1.-w.y*.6); ha=mix(ha,hb,f); joint=ha.x; chip=ha.y; }
          if(rock<.97&&fl>.01){ stone=(1.-rock)*(.16+.84*smoothstep(9.,17.,slant+(mh.y-.5)*9.))*fl; vec2 q=p.xz/S0; vec4 a=SG(tScree,q,gx.xz/S0,gy.xz/S0),b=SG(tScree,q*.25,gx.xz/S0*.25,gy.xz/S0*.25); a=mix(a,b,f); tilt+=vec3(a.x,0.,a.y)*stone; chip=mix(a.w,chip,rock); joint=mix(a.z*1.4,joint,rock); }
          { float on=smoothstep(0.,.2,fl); chip=mix(rh.y,chip,on); joint=mix(.5,joint,on); } // fades with the layer, so nothing pops
          #ifndef K_PROP
          float sand=(1.-rock)*smoothstep(11.,4.,ang)*(1.-dry0), wob=mh2.y*1.1; // crest directions repeat a whole number of times per 665.6 m, so patch and tile agree
          { float near=smoothstep(45.,8.,dist)*smoothstep(.42,.60,mh2.x+.12); tilt.xz+=sand*(near*.17*ripple(dot(p.xz,vec2(2100.,1400.)/665.6)+wob*2.)*vec2(.83,.55)+smoothstep(320.,60.,dist)*.07*ripple(dot(p.xz,vec2(290.,-190.)/665.6)+wob)*vec2(.84,-.55));
            float big=textureLod(tMud,vWp.xz/5400.,WANDER).w*6.;
            #ifndef LOW
            big=patchy(vWp.zx,1700.)*2.2;
            #endif
            tilt.xz+=sand*(hollow*.10*ripple(dot(vWp.xz,vec2(.0155,.0085))+big)*vec2(.88,.48)); }
          #endif
        }
        vec3 nn=normalize(n+tilt);
        float cav=mix(mh.x,rh.x,rock); float occ=mix(smoothstep(.05,.62,cav),1.,.38);
        vec3 col; float R;
        float shoreW=max(fwidth(lc.x),12.), dry=uAbove>.5?smoothstep(-shoreW,shoreW,lc.x):0.;
        vec3 land=vec3(0.),sub=vec3(0.); R=.93;
        if(dry>0.) land=landCol(n,e,slope,lc,mh.y,mix(rh.y,chip,.6),occ,gran);
        if(dry<1.){
          float d=max(-e,0.);
          vec3 mudA=mix(vec3(.30,.27,.19),vec3(.225,.225,.175),smoothstep(20.,200.,d)); mudA=mix(mudA,vec3(.225,.207,.180),smoothstep(400.,1600.,d)); mudA=mix(mudA,vec3(.245,.226,.198),smoothstep(2200.,3000.,d));
          vec3 mud=mudA*(.58+.80*mh.y)*mix(.82,1.08,occ);
          vec3 rk=mix(vec3(.040,.038,.036),vec3(.250,.222,.186),smoothstep(.15,.85,rh.y)); rk=mix(rk,vec3(.17,.105,.060),smoothstep(.55,.85,rh2.y)*.35); rk*=mix(.35,1.18,smoothstep(.10,.60,rh.x));
          rk=mix(rk,mix(vec3(.055,.056,.060),vec3(.285,.280,.270),smoothstep(.2,.8,mix(rh.y,chip,.6))),gran*.75); rk*=mix(.62,1.22,smoothstep(.15,.75,chip))*mix(.45,1.06,smoothstep(.16,.42,joint));
          if(uAbove>.5) rk=mix(rk,vec3(.150,.134,.112),.5*(1.-far));
          #ifndef K_PROP
          rk*=mix(mix(vec3(.40,.38,.38),vec3(1.62,1.52,1.33),band),vec3(.95),gran*.7); rk*=mix(vec3(1.),mix(vec3(.40,.43,.49),vec3(.74,.75,.78),1.-far),smoothstep(mix(17.,12.,far),mix(33.,25.,far),slant)); // bare steep faces are the darkest ground // dark and pale beds
          // Talus: broken rock on aprons below the walls.
          float talus=smoothstep(7.,13.,slant)*(1.-smoothstep(20.,29.,slant))*smoothstep(.0,.6,hollow)*smoothstep(60.,160.,d); mud=mix(mud,mix(vec3(.060,.057,.053),vec3(.265,.240,.203),smoothstep(.2,.8,mix(rh2.y,chip,.65))),talus*.75); mud*=mix(1.,mix(.60,1.34,chip),min(1.,stone*1.1));
          // Canyon floors carry pale sand; narrow gullies trap darker mud.
          mud*=mix(vec3(1.),vec3(1.34,1.29,1.17),hollow*(1.-smoothstep(4.,10.,slant))*smoothstep(40.,150.,d)); mud*=1.-.42*smoothstep(.12,.5,cut);
          #endif
          // Silt settles on every upward-facing step.
          rk=mix(rk,mud*.92,smoothstep(.30,.75,nn.y)*mix(.72,.16,far));
          sub=mix(mud,rk,rock);
          #ifndef K_PROP
          if(uAbove>.5){ // pale shelf sand to darker deep mud
            float m1=patchy(vWp.xz.yx,9100.), m2=patchy(vWp.xz,2100.), shelf=1.-smoothstep(90.,170.,d);
            sub*=mix(mix(vec3(1.34,1.33,1.29),vec3(.90,.93,1.0),smoothstep(60.,2600.,d)),vec3(.94,.92,.90),rock*.85)*(1.+m1*.9+m2*.6);
            sub=mix(sub,sub*vec3(.72,.79,.85),shelf*smoothstep(22.,55.,d+m2*50.)*.8); // muddier mid shelf
            sub=mix(sub,vec3(.150,.135,.108)*(.7+.6*rh.y),shelf*smoothstep(1.6,5.,slant+m2*3.)*.6); // rough reef ground
            // Seen from afar: crests bleached, flanks dark, canyon floors pale with sand, and the slope below the shelf greyer than the shelf itself.
            sub*=mix(vec3(1.),mix(vec3(.60,.63,.69),vec3(1.34,1.31,1.25),smoothstep(.70,.98,gAO)),far*.8*smoothstep(3.,9.,ang)); sub*=mix(vec3(1.),vec3(1.55,1.50,1.38),far*smoothstep(.93,.78,gAO)*smoothstep(5.,2.,ang)*smoothstep(150.,400.,d));
            sub*=mix(vec3(1.),vec3(.74,.78,.85),far*smoothstep(130.,420.,d)*smoothstep(1.2,4.,ang)*smoothstep(-.10,.14,m1+m2*.8)); sub*=1.+.16*(1.-smoothstep(90.,140.,d));
            { // Shelf: coarse-sand patches with crisp edges, and low bedrock reefs with their beds showing, most of them off rocky shores.
              #ifdef LOW
              float pa=m1, pb=0.; vec4 rf=vec4(rh,rh);
              #else
              float pa=patchy(vWp.xz*vec2(1.,.55),3900.), pb=patchy(vWp.xz,640.)*.6; vec4 rf=texture2D(tCrack,vWp.xz/2300.);
              #endif
              float fl2=shelf*smoothstep(5.,2.,ang), pt=pa+m2*.45+(mh.y-.6)*.25, pw=fwidth(pt)+.07; sub*=mix(vec3(1.),vec3(.70,.69,.70),fl2*smoothstep(.16-pw,.16+pw,pt)*.6);
              vec4 rs=texture2D(tRock,vec2(dot(vWp.xz,vec2(.5,.866))/5200.,dot(vWp.xz,vec2(.866,-.5))/1500.));
              float shore=smoothstep(6000.,500.,-lc.x)*max(gran,smoothstep(.40,.22,ruv.y)), rv=m1*1.1+m2*1.5+pb+(rs.z-.45)*.4+(rh.y-.5)*.12+shore*.34-.60, reef=fl2*smoothstep(-.09,.09,rv);
              sub=mix(sub,mix(vec3(.045,.047,.046),mix(vec3(.190,.172,.142),vec3(.185,.187,.185),gran),smoothstep(.25,.75,mix(rs.w,rf.w,.35+.5*gran))),reef*.85); }
            sub*=mix(vec3(.70,.71,.72),vec3(1.),smoothstep(0.,420.,-lc.x)); // damp band just below 0 m
          }
          #else
          if(uAbove>.5) sub*=mix(vec3(1.72,1.62,1.44),vec3(.92,.94,1.0),smoothstep(60.,2600.,d));
          #endif
          R=mix(.93,.80,rock)-.06*(rh.x-.5);
        }
        col=mix(sub,land,dry); R=mix(R,.93,dry);
        if(uAbove>.5) col*=mix(1.,smoothstep(.05,.95,gAO),.55*uDrain);
        diffuseColor.rgb*=col; gN=nn; gR=R; gAO*=occ;
        if(uContour>.01&&e<0.&&dry<.5){ float c=max(iso(e,100.)*.45,iso(e,500.)); if(uAbove<.5) c=max(c,iso(e,10.)*.4*(1.-smoothstep(60.,220.,dist))); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.72,.72),c*.62*uContour); }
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

function boxBlur(src: Float32Array, w: number, h: number, r: number) {
  const a = new Float32Array(w * h), b = new Float32Array(w * h), k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x <= r; x++) s += src[o + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { a[o + x] = s * k; s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; } }
  const sum = new Float32Array(w), row = (y: number) => Math.min(h - 1, Math.max(0, y)) * w; // columns, a row at a time to stay in cache
  for (let y = -r; y <= r; y++) for (let x = 0, o = row(y); x < w; x++) sum[x] += a[o + x];
  for (let y = 0; y < h; y++) for (let x = 0, o = y * w, p = row(y + r + 1), q = row(y - r); x < w; x++) { b[o + x] = sum[x] * k; sum[x] += a[p + x] - a[q + x]; }
  return b;
}
/** Packed normal (RGB) and broad ambient occlusion (A) from an elevation grid. */
function reliefTexture(g: Raster) {
  const { w, h, z } = g, px = new Uint8Array(w * h * 4), dx = (g.x1 - g.x0) / (w - 1), dz = (g.z1 - g.z0) / (h - 1);
  const q = 40.5 / dx, b1 = boxBlur(z, w, h, Math.max(2, Math.round(6 * q))), b2 = boxBlur(z, w, h, Math.max(4, Math.round(32 * q)));
  // Crests and gully floors are sharpened for shading only, and only on slopes, so survey noise on the flat shelf stays quiet.
  const b0 = boxBlur(z, w, h, Math.max(1, Math.round(2 * q)));
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const c0 = Math.max(0, c - 1), c1 = Math.min(w - 1, c + 1), r0 = Math.max(0, r - 1), r1 = Math.min(h - 1, r + 1), j = r * w + c, i = j * 4, L = r * w + c0, R = r * w + c1, U = r0 * w + c, D = r1 * w + c, sx = 1 / ((c1 - c0) * dx), sz = 1 / ((r1 - r0) * dz);
    let nx = -(z[R] - z[L]) * sx, nz = -(z[D] - z[U]) * sz; const k = 0.75 * smooth(0.06, 0.24, Math.hypot(nx, nz)); nx -= k * (z[R] - b0[R] - z[L] + b0[L]) * sx; nz -= k * (z[D] - b0[D] - z[U] + b0[U]) * sz; const l = 1 / Math.hypot(nx, 1, nz); nx *= l; nz *= l;
    px[i] = (nx * 0.5 + 0.5) * 255; px[i + 1] = l * 255; px[i + 2] = (nz * 0.5 + 0.5) * 255;
    px[i + 3] = 255 * Math.min(1, Math.max(0.16, 0.86 + Math.max(-0.12, Math.min(0.12, (z[j] - b0[j]) / 70)) + (z[j] - b1[j]) / 260 + (z[j] - b2[j]) / 1500));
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
function shadowTexture(H: Float32Array, { w, h, z }: Raster) {
  const px = new Uint16Array(H.length * 2); for (let i = 0; i < H.length; i++) { px[i * 2] = THREE.DataUtils.toHalfFloat(H[i]); px[i * 2 + 1] = THREE.DataUtils.toHalfFloat(z[i] - H[i]); }
  const t = new THREE.DataTexture(px, w, h, THREE.RGFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Distance in metres to the nearest cell where `on` is set (two-pass chamfer). */
function distanceTo(on: (i: number) => boolean, w: number, h: number, dx: number, dz: number) {
  const D = new Float32Array(w * h).fill(1e7), dg = Math.hypot(dx, dz); for (let i = 0; i < D.length; i++) if (on(i)) D[i] = 0;
  for (let r = 0, i = 0; r < h; r++) for (let c = 0; c < w; c++, i++) { let v = D[i]; if (c) v = Math.min(v, D[i - 1] + dx); if (r) { v = Math.min(v, D[i - w] + dz); if (c) v = Math.min(v, D[i - w - 1] + dg); if (c < w - 1) v = Math.min(v, D[i - w + 1] + dg); } D[i] = v; }
  for (let r = h - 1, i = w * h - 1; r >= 0; r--) for (let c = w - 1; c >= 0; c--, i--) { let v = D[i]; if (c < w - 1) v = Math.min(v, D[i + 1] + dx); if (r < h - 1) { v = Math.min(v, D[i + w] + dz); if (c < w - 1) v = Math.min(v, D[i + w + 1] + dg); if (c) v = Math.min(v, D[i + w - 1] + dg); } D[i] = v; }
  return D;
}
interface Coast { /** the grid with sloughs, harbours and inland hollows lifted just above 0 m, so its 0 m contour is the open coast */ open: Raster; tex: THREE.Texture }
/** Separate the open sea from narrow inlets and low ground, and measure how far every point is from that coast. */
function coast(g: Raster, reach: number): Coast {
  const { w, h, z } = g, n = w * h, dx = (g.x1 - g.x0) / (w - 1), dz = (g.z1 - g.z0) / (h - 1);
  const edge = (v: Float32Array) => (i: number) => { const s = v[i] > 0, c = i % w; return (c > 0 && v[i - 1] > 0 !== s) || (c < w - 1 && v[i + 1] > 0 !== s) || (i >= w && v[i - w] > 0 !== s) || (i < n - w && v[i + w] > 0 !== s); };
  const toLand = distanceTo((i) => z[i] > 0, w, h, dx, dz), core = new Uint8Array(n), stack: number[] = [], add = (i: number) => { if (!core[i] && toLand[i] > reach) { core[i] = 1; stack.push(i); } };
  for (let r = 0; r < h; r++) add(r * w); while (stack.length) { const i = stack.pop()!, c = i % w; if (c) add(i - 1); if (c < w - 1) add(i + 1); if (i >= w) add(i - w); if (i < n - w) add(i + w); }
  const toCore = distanceTo((i) => core[i] === 1, w, h, dx, dz), oz = new Float32Array(n), limit = reach + Math.max(dx, dz); for (let i = 0; i < n; i++) oz[i] = z[i] <= 0 && toCore[i] > limit ? 0.5 : z[i];
  const toEdge = distanceTo(edge(oz), w, h, dx, dz), slope = new Float32Array(n), px = new Uint16Array(n * 2), half = THREE.DataUtils.toHalfFloat;
  for (let r = 1; r < h - 1; r++) for (let c = 1; c < w - 1; c++) { const i = r * w + c; slope[i] = Math.hypot((z[i + 1] - z[i - 1]) / (2 * dx), (z[i + w] - z[i - w]) / (2 * dz)); }
  const flat = boxBlur(slope, w, h, Math.max(1, Math.round(420 / dx)));
  for (let i = 0; i < n; i++) { const c = i % w, r = (i / w) | 0; let s = (oz[i] > 0 ? 1 : -1) * (toEdge[i] + dx * 0.5);
    if (Math.abs(s) < 1.6 * dx && c && r && c < w - 1 && r < h - 1) { const q = Math.hypot((oz[i + 1] - oz[i - 1]) / (2 * dx), (oz[i + w] - oz[i - w]) / (2 * dz)); s = Math.sign(s) * Math.min(Math.abs(s), Math.abs(oz[i]) / Math.max(q, 1e-4)); } // place the 0 m crossing within its cell
    px[i * 2] = half(Math.min(60000, Math.max(-60000, s))); px[i * 2 + 1] = half(1 - smooth(0.018, 0.06, flat[i])); }
  const tex = new THREE.DataTexture(px, w, h, THREE.RGFormat, THREE.HalfFloatType); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true; return { open: { ...g, z: oz }, tex };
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
    const y = (this.y = new Float32Array(n * n)), pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), lo = new Float32Array(n * n * 2);
    const [ox, oz] = out, tx = -oz, tz = ox, base = (x: number, z: number) => dem.tileCubic(t, x, z) * ve;
    const rough = (lx: number, lz: number) => {
      const x = cx + lx, z = cz + lz, b = base(x, z), gx = (base(x + 5, z) - b) / 5, gz = (base(x, z + 5) - b) / 5, ang = Math.atan(Math.hypot(gx, gz)) * 57.3;
      const rock = smooth(13, 33, ang + 9 * noise(lx / 21, lz / 21)), al = lx * tx + lz * tz, dn = lx * ox + lz * oz;
      let h = b + fbm(lx / 26, lz / 26, 3) * (0.8 + 2.6 * rock);
      // Gullies and buttresses run down the slope.
      const wv = noise(lx / 17 + 5, lz / 17) * 3.2; h += rock * (ridged((al + wv) / 11, dn / 44, 3) - 0.42) * 4.4; h -= rock * smooth(0.75, 0.98, 1 - Math.abs(noise((al + wv * 0.6) / 5.5 + 40, dn / 40))) * 0.9;
      // Bedding ledges: resistant layers stand out as steps.
      for (const [T, k2, s] of [[2.3, 0.8, 0], [0.62, 0.62, 9]] as const) {
        const q = h / T + noise(lx / 31 + s, lz / 31) * 0.7 + noise(lx / 6 + s, lz / 6) * 0.22, f = q - Math.floor(q), step = smooth(0.62, 0.95, f) * 0.9 + f * 0.1; // flat treads, sharp risers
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
      y[i] = h; pos.set([lx, h, lz], i * 3); lo[i * 2] = dem.baseElev(cx + lx, cz + lz) * ve; lo[i * 2 + 1] = dem.elev(cx + lx, cz + lz, k) * ve;
    }
    for (let r = 0, i = 0; r < n; r++) for (let c = 0; c < n; c++, i++) {
      const c0 = Math.max(0, c - 1), c1 = Math.min(n - 1, c + 1), r0 = Math.max(0, r - 1), r1 = Math.min(n - 1, r + 1);
      const gx = (y[r * n + c1] - y[r * n + c0]) / (ax[c1] - ax[c0]), gz = (y[r1 * n + c] - y[r0 * n + c]) / (ax[r1] - ax[r0]), l = 1 / Math.hypot(gx, 1, gz); nor.set([-gx * l, l, -gz * l], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aLo', new THREE.BufferAttribute(lo, 2)); g.setIndex(indexGrid(n, n));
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
  readonly shore = new THREE.Group(); private shoreMats: { m: LineMaterial; k: number }[] = []; private shade = new Map<number, [THREE.Texture, THREE.Texture]>();
  private tiles = new Map<number, THREE.Mesh>(); readonly patches = new Map<number, Patch>();
  private morph = { value: 0 }; private grow = { value: 0 }; private org = { value: new THREE.Vector2() }; private rect = { value: new THREE.Vector4(0, 0, -1, -1) }; private hole = { value: new THREE.Vector4(0, 0, -1, -1) };
  readonly shared: Record<string, THREE.IUniform>; private tileMat: THREE.Material; private patchMat: THREE.Material;
  active = -1; private patch: Patch | null = null;
  constructor(private dem: Dem, readonly maps: SurfaceMaps) {
    const cn = coast(dem.near, 150), cf = coast(dem.far, 400);
    this.shared = { tRelief: { value: reliefTexture(dem.near) }, tFar: { value: reliefTexture(dem.far) }, tShade: { value: null }, tShadeFar: { value: null }, uFar: { value: new THREE.Vector4(dem.far.x0, dem.far.z0, dem.far.x1, dem.far.z1) }, uBox: { value: new THREE.Vector4(dem.x0, dem.z0, dem.x1, dem.z1) }, uRect: this.rect, uHole: this.hole, uMorph: this.morph, uGrow: this.grow, uOrg: this.org, tLand: { value: cn.tex }, tLandFar: { value: cf.tex } };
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
    // The open coast: a pale line on a dark casing. Sloughs and harbours get a finer, fainter line, so the coast stays legible.
    const line = (color: string, linewidth: number, k: number) => { const m = new LineMaterial({ color, linewidth, transparent: true, depthWrite: false });
      m.onBeforeCompile = (s) => { s.uniforms.uCamY = G.uCamY;
        s.vertexShader = s.vertexShader.replace('void main() {', 'uniform float uCamY; varying float vHaze;\nvoid main() {')
          .replace('gl_Position = clip;', 'clip.z += projectionMatrix[3][2]*.004; /* win depth ties against ground within 0.4% of the distance */ { float cy=max(uCamY,1.), x=clip.w*8000.*(1.-exp(-cy/8000.))/cy/70000.; vHaze=exp(-x*x); } gl_Position = clip;');
        s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying float vHaze;\nvoid main() {').replace('gl_FragColor = vec4( diffuseColor.rgb, alpha );', 'gl_FragColor = vec4( diffuseColor.rgb, alpha*vHaze );'); }; this.shoreMats.push({ m, k }); return m; };
    const casing = line('#1d2a30', low ? 3.6 : 4.6, 0.5), main = line('#fffaf0', low ? 1.6 : 2.1, 0.98), fine = line('#e9efe6', low ? 0.8 : 1, 0.5);
    const inside = (x: number, z: number) => x > dem.x0 && x < dem.x1 && z > dem.z0 && z < dem.z1, near = dem.near, dxn = (near.x1 - near.x0) / (near.w - 1), dzn = (near.z1 - near.z0) / (near.h - 1);
    const inlet = (x: number, z: number) => { const i = Math.round((z - near.z0) / dzn) * near.w + Math.round((x - near.x0) / dxn), a = near.z, b = cn.open.z; return [i, i + 1, i + near.w, i + near.w + 1].some((j) => a[j] !== b[j]); };
    const draw = (l: THREE.Vector2[], mats: LineMaterial[]) => { const g = new LineGeometry().setPositions(l.flatMap((p) => [p.x, 8, p.y])); mats.forEach((m) => { const o = new Line2(g, m); o.frustumCulled = false; o.renderOrder = m === casing ? 3 : 4; this.shore.add(o); }); };
    for (const l of [...shoreline(cn.open, 8, () => true), ...shoreline(cf.open, 25, (x, z) => !inside(x, z) && x > dem.x0 - 60000 && x < dem.x1 + 60000 && z > dem.z0 - 45000 && z < dem.z1 + 60000)]) draw(l, [casing, main]);
    for (const l of shoreline(near, 2.5, inlet)) draw(l, [fine]);
    this.group.add(this.shore); this.setShade();
  }
  /** Use (and on first use, compute) the sun shadows for the current vertical scale. */
  setShade() {
    const { dem } = this; let s = this.shade.get(dem.ve);
    if (!s) { const F = shadowGrid(dem.far, dem.ve), f = { ...dem.far, z: F }, N = shadowGrid(dem.near, dem.ve, (z) => sample(f, dem.x0, z)); s = [shadowTexture(N, dem.near), shadowTexture(F, dem.far)]; this.shade.set(dem.ve, s); }
    this.shared.tShade.value = s[0]; this.shared.tShadeFar.value = s[1];
  }
  setShore(opacity: number) { this.shore.visible = opacity > 0.01; for (const { m, k } of this.shoreMats) m.opacity = opacity * k; }
  updateAxis() { const d = this.dem; this.axis.geometry.dispose(); this.axis.geometry = new THREE.BufferGeometry().setFromPoints(d.thalweg.map((p) => new THREE.Vector3(p.x, Math.max(p.elev, d.baseElev(p.x, p.z)) * d.ve + 45, p.z))); }
  private tile(k: number) {
    let m = this.tiles.get(k); if (m) return m;
    const { dem } = this, t = dem.tiles[k]!, n = t.n, H = t.half, st = (2 * H) / (n - 1), pos = new Float32Array(n * n * 3), hi = new Float32Array(n * n), inn = new Float32Array(n * n), nor = new Float32Array(n * n * 3);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const i = r * n + c, lx = -H + c * st, lz = -H + r * st, x = t.cx + lx, z = t.cz + lz, b = dem.baseElev(x, z), f = dem.tileBlend(t, x, z);
      pos.set([lx, b, lz], i * 3); hi[i] = b + (t.z[i] - b) * f; inn[i] = f;
      const q = (rr: number, cc: number) => t.z[Math.min(n - 1, Math.max(0, rr)) * n + Math.min(n - 1, Math.max(0, cc))], gx = (q(r, c + 1) - q(r, c - 1)) / (2 * st), gz = (q(r + 1, c) - q(r - 1, c)) / (2 * st), l = 1 / Math.hypot(gx, 1, gz);
      nor.set([-gx * l, l, -gz * l], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aHi', new THREE.BufferAttribute(hi, 1)); g.setAttribute('aIn', new THREE.BufferAttribute(inn, 1)); g.setIndex(indexGrid(n, n));
    m = new THREE.Mesh(g, this.tileMat); m.position.set(t.cx, 0, t.cz); m.frustumCulled = false; m.visible = false; this.tiles.set(k, m); this.group.add(m); return m;
  }
  makePatch(k: number, cx: number, cz: number, out: [number, number], pad: Pad | null) {
    let p = this.patches.get(k); if (p) return p; p = new Patch(this.dem, k, cx, cz, out, this.patchMat, pad); this.patches.set(k, p); this.group.add(p.mesh); return p;
  }
  /** Build a tile mesh ahead of its first use. */
  prebuild(k: number) { if (this.dem.tiles[k]) this.tile(k); }
  /** Show detail for stop tile k (or none). morph eases the tile in; the near patch then grows out of it. */
  setTile(k: number, morph: number) {
    if (k >= 0 && !this.dem.tiles[k]) k = -1;
    this.morph.value = morph;
    if (k !== this.active) {
      if (this.active >= 0) this.tile(this.active).visible = false;
      this.active = k;
      if (k >= 0) { const t = this.dem.tiles[k]!, H = t.half * 0.981; /* the tile is flush with the regional mesh beyond 0.98, so the two overlap there and no crack can open */ this.tile(k).visible = true; this.rect.value.set(t.cx - H, t.cz - H, t.cx + H, t.cz + H); } else this.rect.value.set(0, 0, -1, -1);
    }
    this.grow.value = smooth(0.55, 0.99, morph);
    const p = k >= 0 && this.grow.value > 0 ? this.patches.get(k) ?? null : null;
    if (p !== this.patch) {
      if (this.patch) this.patch.mesh.visible = false; this.patch = p;
      if (p) { p.mesh.visible = true; this.org.value.set(p.cx % 665.6, p.cz % 665.6); /* a whole number of texture repeats from the world origin */ const q = p.half * 0.965; /* likewise, the patch is flush beyond 0.96 */ this.hole.value.set(p.cx - q, p.cz - q, p.cx + q, p.cz + q); } else this.hole.value.set(0, 0, -1, -1);
    }
  }
  /** Ground height in world units, including procedural detail where a near patch exists. */
  ground(x: number, z: number, k = this.active) { const p = k >= 0 ? this.patches.get(k) : undefined; return p?.contains(x, z) ? p.heightAt(x, z) : this.dem.groundY(x, z, k); }
  resetPatches() { this.setTile(-1, 0); this.patches.forEach((p) => p.dispose()); this.patches.clear(); this.updateAxis(); this.setShade(); }
}
