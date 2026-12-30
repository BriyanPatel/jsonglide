// The stage: one pale map with thick cards on it, under one lamp, seen by one camera. Plain WebGL 2.
// Shadows are not a shadow map: each card casts the exact soft shadow of a rounded slab under a large lamp,
// so they are smooth at every size. World units are CSS pixels in the first view. y points up, z towards you.

export type V3 = [number, number, number];
export type Pose = { x: number; y: number; z: number; p: number; yaw: number; roll: number; f: number; sx: number; sy: number; fog0: number; fog1: number; fd: number; fa: number };
export type Card = {
  x: number; y: number; z: number; w: number; h: number; t: number; rx?: number; ry?: number; rz?: number;
  uv: number[]; tex: number; r: number; seam?: number; soft?: number; keen?: number; long?: number; on?: { z: number; clip: number[] };
};
export type Line = { points: number[][]; width: number; tone: number };

const RAD = Math.PI / 180;

export class Camera {
  pos: V3 = [0, 0, 0]; right: V3 = [1, 0, 0]; up: V3 = [0, 1, 0]; back: V3 = [0, 0, 1];
  F = 1; W = 1; H = 1; cx = 0; cy = 0;
  set(o: Pose, W: number, H: number) {
    const p = o.p * RAD, a = o.yaw * RAD, r = o.roll * RAD, sp = Math.sin(p), cp = Math.cos(p), sa = Math.sin(a), ca = Math.cos(a);
    const right: V3 = [ca, -sa, 0], up: V3 = [sa * cp, ca * cp, sp], cr = Math.cos(r), sr = Math.sin(r);
    this.back = [-sa * sp, -ca * sp, cp];
    this.right = right.map((v, i) => v * cr + up[i] * sr) as V3;
    this.up = up.map((v, i) => v * cr - right[i] * sr) as V3;
    this.pos = [o.x, o.y, o.z];
    this.F = o.f * H; this.W = W; this.H = H; this.cx = W / 2 + o.sx * W; this.cy = H / 2 + o.sy * H;
    return this;
  }
  see(p: number[]): V3 {
    const v = [p[0] - this.pos[0], p[1] - this.pos[1], p[2] - this.pos[2]];
    const dot = (a: V3) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2], z = -dot(this.back);
    return [this.cx + (this.F * dot(this.right)) / z, this.cy - (this.F * dot(this.up)) / z, z];
  }
  ray(x: number, y: number): V3 {
    const a = (x - this.cx) / this.F, b = (this.cy - y) / this.F;
    return [0, 1, 2].map((i) => this.right[i] * a + this.up[i] * b - this.back[i]) as V3;
  }
  // The place on the plane at height z that is seen at a pixel.
  hit(x: number, y: number, z = 0): V3 {
    const d = this.ray(x, y), t = (z - this.pos[2]) / d[2];
    return [this.pos[0] + d[0] * t, this.pos[1] + d[1] * t, z];
  }
  far(x: number, y: number, depth: number): V3 {
    const d = this.ray(x, y);
    return [0, 1, 2].map((i) => this.pos[i] + d[i] * depth) as V3;
  }
}

const HEAD = `#version 300 es
precision highp float; precision highp int;
uniform vec3 uPos,uRight,uUp,uBack; uniform vec4 uLens; // F, cx, cy, pixel ratio
uniform vec2 uSize; uniform vec4 uFog; uniform float uDark,uTime; // uFog: from, to, distance in focus, opening of the lens
vec3 view(vec3 w){vec3 v=w-uPos;return vec3(dot(v,uRight),dot(v,uUp),-dot(v,uBack));}
vec4 clip(vec3 w){vec3 v=view(w);const float n=20.,f=60000.;
 return vec4((v.x*uLens.x+(uLens.y-uSize.x*.5)*v.z)/(uSize.x*.5),(v.y*uLens.x-(uLens.z-uSize.y*.5)*v.z)/(uSize.y*.5),((f+n)*v.z-2.*f*n)/(f-n),v.z);}
`;
const COLOUR = `
vec3 hex(float r,float g,float b){return vec3(r,g,b)/255.;}
vec3 mist(){return mix(hex(240.,246.,249.),hex(25.,52.,67.),uDark);}
float fogged(float d){float f=clamp((d-uFog.x)/(uFog.y-uFog.x),0.,1.);return 1.-(1.-f)*(1.-f);}
// How far out of focus: the radius in pixels, near is negative. The alpha of the picture carries it to the lens.
float soft(float d){float c=(d-uFog.z)/max(d,1.)*uFog.w;c=c>0.?c*.5:c;return clamp(c*.5/16.+.5,0.,1.);}
float grain(){return (fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;}
vec3 sky(float v){ // v runs from 0 at the bottom of the window to 1 at the top
 vec3 day=mix(mix(hex(205.,223.,233.),hex(226.,237.,243.),smoothstep(0.,.55,v)),hex(243.,247.,249.),smoothstep(.45,1.,v));
 vec3 night=mix(mix(hex(5.,14.,21.),hex(8.,22.,31.),smoothstep(0.,.55,v)),hex(13.,30.,41.),smoothstep(.45,1.,v));
 return mix(day,night,uDark);}
`;

const GROUND = [`${HEAD}layout(location=0) in vec2 a;out vec2 v;void main(){v=a;gl_Position=vec4(v*2.-1.,1.,1.);}`,
`${HEAD}${COLOUR}in vec2 v;out vec4 o;uniform sampler2D uSigns;uniform vec4 uClear[4];uniform float uSignsOn;
float rnd(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float sign1(vec2 i,vec2 q,float n){float z=rnd(i+n*3.17),crowd=.5+.5*sin(i.x*.31+1.7*sin(i.y*.23))*sin(i.y*.37+1.3*sin(i.x*.19));return step(z,.03+.24*crowd*crowd)*texture(uSigns,vec2((q.x+floor(rnd(i+n)*7.))/7.,1.-q.y)).r;}
void main(){
 vec2 px=vec2(v.x*uSize.x,(1.-v.y)*uSize.y);
 vec3 c=sky(v.y);
 vec3 d=uRight*(px.x-uLens.y)/uLens.x+uUp*(uLens.z-px.y)/uLens.x-uBack;
 float t=d.z<0.?uPos.z/-d.z:1e9;
 float f=fogged(t);
 float haze=d.z<0.?1.:exp(-d.z*mix(9.,7.,uDark));
 c=mix(c,mist(),f*haze);
 // A lamp from the upper left. It lifts the ground a little.
 vec2 l=(v-vec2(.3,.72))*vec2(1.,.8);c+=mix(vec3(.018,.014,.012),vec3(.02,.03,.034),uDark)*exp(-dot(l,l)*5.);
 // The signs of JSON, very faint. They belong to the window and not to the map.
 if(uSignsOn>0.){vec2 g=px/14.,i=floor(g),q=fract(g);float k=uTime+rnd(i)*9.,n=floor(k);
  float a=mix(sign1(i,q,n),sign1(i,q,n+1.),smoothstep(.8,1.,fract(k)));
  float room=1.;for(int j=0;j<4;j++){vec4 r=uClear[j];vec2 e=abs(px-r.xy)-r.zw;room*=smoothstep(0.,150.,length(max(e,0.)));}
  c+=mix(vec3(-.066,-.054,-.046),vec3(.055,.075,.085),uDark)*a*room*uSignsOn*(1.-.55*f*step(d.z,0.));}
 o=vec4(c+grain(),soft(d.z<0.?min(t,uFog.y):uFog.y));}`];

// A soft shadow: what a slab at some height takes from a large lamp, and what it takes from the light of the room.
const SHADOW = [`${HEAD}
layout(location=0) in vec2 a;layout(location=1) in vec4 iBox;layout(location=2) in vec4 iUp;layout(location=3) in vec4 iMore;layout(location=4) in vec4 iClip;
out vec2 p;flat out vec4 box;flat out vec4 up;flat out vec4 more;flat out vec4 clipr;out float dist;
uniform vec4 uWave;
void main(){box=iBox;up=iUp;more=iMore;clipr=iClip;float h=max(iUp.x,0.)+abs(iUp.y)*iBox.z+abs(iUp.z)*iBox.w+iMore.x;
 vec2 pad=vec2(26.+h*(iMore.w>0.?1.05*(1.+iMore.w):1.75));p=a*(iBox.zw+pad);vec3 w=vec3(iBox.xy+p,iMore.z);dist=view(w).z;gl_Position=clip(w);}`,
`${HEAD}${COLOUR}in vec2 p;flat in vec4 box,up,more,clipr;in float dist;out vec4 o;
float er(float x){float a=.147*x*x,s=sign(x);x=1.-exp(-x*x*(1.2732+a)/(1.+a));return s*sqrt(x);}
float slab(vec2 q,vec2 b,float r,float s){ // rounded rectangle blurred by s
 if(s<r*.7){vec2 e=abs(q)-b+r;float d=length(max(e,0.))+min(max(e.x,e.y),0.)-r;return .5-.5*er(d/(s*1.4142));}
 float k=1./(s*1.4142);vec2 bb=b-r*.12;
 return .25*(er((q.x+bb.x)*k)-er((q.x-bb.x)*k))*(er((q.y+bb.y)*k)-er((q.y-bb.y)*k));}
void main(){
 vec2 w=box.xy+p;vec2 e=abs(w-clipr.xy)-clipr.zw;if(max(e.x,e.y)>0.)discard;
 float h=max(0.,up.x+dot(up.yz,p)),t=more.x,r=more.y;
 vec2 dir=vec2(.44,-.62)*(1.+more.w);
 // the lamp: two slices of the slab
 float s1=2.2+h*.34,s2=3.+(h+t)*.36*(1.+more.w*.5);
 float key=.5*slab(p-dir*h-dir*t*.25,box.zw,r,s1)+.5*slab(p-dir*(h+t*.95),box.zw,r,s2);
 // the room: darkest where the slab touches the ground
 float amb=slab(p-vec2(0.,-1.5),box.zw,r,2.4+h*.5+t*.12)*exp(-h/46.)+.55*slab(p-vec2(0.,-h*.22),box.zw+t*.3,r+t,9.+h*.62+t*.8)*exp(-h/300.);
 float a=(key*mix(.4,.25,clamp(h/260.,0.,1.))+amb*.3)*up.w;
 a*=1.-fogged(dist);
 a+=.2*slab(p-dir*h*.5-vec2(0.,-t*.1),box.zw-1.,r,1.6+h*.16+t*.05)*exp(-h/60.)*up.w*(1.-fogged(dist));
 vec3 take=mix(vec3(.74,.545,.44),vec3(.95,.9,.86),uDark);
 o=vec4(1.-min(a*mix(1.,1.75,uDark),.92)*take,1.);}`];

const CARD = [`${HEAD}
layout(location=0) in vec4 aCorner;layout(location=1) in vec3 aRing;
layout(location=2) in vec4 iA;layout(location=3) in vec4 iB;layout(location=4) in vec4 iC;layout(location=5) in vec4 iUv;
out vec3 n,wp;out vec2 uv,lp;out float top,dist,lz;flat out vec4 info;flat out vec2 hs;
mat3 turn(vec3 a){vec3 c=cos(a),s=sin(a);
 return mat3(c.z,s.z,0.,-s.z,c.z,0.,0.,0.,1.)*mat3(c.y,0.,-s.y,0.,1.,0.,s.y,0.,c.y)*mat3(1.,0.,0.,0.,c.x,s.x,0.,-s.x,c.x);}
void main(){
 vec2 hh=iB.xy*.5;float t=iB.z,r=iB.w,b=min(t*.2,r*.4);
 vec2 q=aCorner.xy*(hh-r)+aCorner.zw*(r-b*(1.-aRing.x));
 float z=aRing.z>0.?t-b+b*aRing.y:b-b*aRing.y;
 vec3 nn=vec3(aCorner.zw*aRing.x,aRing.z*aRing.y);
 mat3 m=turn(iC.xyz);vec3 local=vec3(q,z-t*.5);
 wp=m*local+vec3(iA.xyz)+vec3(0.,0.,t*.5);n=m*nn;top=aRing.z>0.?aRing.y:0.;lz=z/t;lp=q;hs=hh;
 vec2 f=q/iB.xy+.5;uv=vec2(iUv.x+f.x*iUv.z,iUv.y+(1.-f.y)*iUv.w);info=vec4(iC.w,iA.w,t,r);
 gl_Position=clip(wp);dist=view(wp).z;}`,
`${HEAD}${COLOUR}in vec3 n,wp;in vec2 uv,lp;in float top,dist,lz;flat in vec4 info;flat in vec2 hs;out vec4 o;
uniform sampler2D uFace;uniform float uGloss,uLow;uniform vec2 uLamp;
float box(vec2 q,vec2 b,float s){vec2 e=smoothstep(b+s,b-s,abs(q));return e.x*e.y;}
void main(){
 vec3 N=normalize(n),V=normalize(uPos-wp),R=reflect(-V,N);
 vec3 L=normalize(vec3(-.5+uLamp.x*.5,.62-uLamp.y*.4,.72));
 float l=dot(N,L);
 vec3 tex;if(uLow>0.)tex=texture(uFace,uv,-.35).rgb;else{ // the letters of the large cards get a crisp edge
  vec3 a=texture(uFace,uv,-.7).rgb;tex=clamp(a+(a-texture(uFace,uv,1.1).rgb)*.3,0.,1.);}
 // edge of the slab: satin, a little translucent
 float into=clamp(.5+.5*l,0.,1.);
 vec3 dayside=mix(hex(126.,158.,176.),hex(252.,254.,255.),smoothstep(.12,.98,into));
 dayside*=mix(.86,1.03,smoothstep(0.,.75,lz));
 vec3 nightside=mix(hex(9.,24.,33.),hex(120.,160.,178.),pow(smoothstep(.25,1.02,into),1.7))*mix(.7,1.05,lz);
 vec3 side=mix(dayside,nightside,uDark);
 // the thin layer in the middle of the chosen card
 float seam=smoothstep(.2,.26,lz)*(1.-smoothstep(.46,.52,lz))*info.x*(1.-smoothstep(.1,.5,abs(N.z)))*smoothstep(.02,.2,dot(N,V));
 vec3 rose=mix(hex(176.,28.,102.),hex(255.,120.,180.),uDark)*(.72+.5*into);
 side=mix(side,rose,seam);
 // the face
 vec2 g=lp/hs;
 float fall=dot(g,vec2(.38,-.62));
 vec3 face=tex*mix(1.-.06*vec3(1.3,1.,.8)*(fall+.42)*uGloss,vec3(1.+.16*(-fall))*1.0,uDark);
 float tilt=l-L.z;face*=1.+(tilt<0.?tilt*.05:tilt*.55)*uGloss*(1.+uDark);
 face+=vec3(.012,.026,.034)*uDark*(1.3-fall);
 // a long soft lamp mirrored in the satin
 float lamp=box(vec2(dot(R,normalize(vec3(.8,.6,0.)))+.33,dot(R,normalize(vec3(-.6,.8,0.)))-.33),vec2(.05,.42),.24);
 if(uLow>0.)face+=mix(vec3(.075,.07,.06),vec3(.05,.066,.075),uDark)*lamp*uGloss;
 else{ // a tall window mirrored in the satin: a broad pane and a narrow one. It wanders with the pointer and the scroll.
  float at=dot(g,vec2(.8,-.34))+.52-uLamp.x*1.5+uLamp.y*.5+(wp.y-uPos.y-600.)*.0004;
  float pane=smoothstep(-.34,-.2,at)*(1.-smoothstep(.12,.34,at))+.55*smoothstep(.44,.5,at)*(1.-smoothstep(.54,.64,at));
  pane*=mix(1.,.45,smoothstep(-.9,1.,-g.y));
  face*=mix(vec3(.955,.966,.974),vec3(1.),uDark);face+=mix(vec3(.05,.042,.034),vec3(.034,.048,.056),uDark)*pane;}
 float edge=min(hs.x-abs(lp.x),hs.y-abs(lp.y));
 vec3 c=mix(side,face,smoothstep(.72,.985,top));
 // light caught by the rounded rim
 vec3 H=normalize(L+V);float shine=pow(max(dot(N,H),0.),60.);
 float rim=smoothstep(0.,.5,top)*(1.-smoothstep(.93,1.,top));
 c+=mix(vec3(.24,.23,.22),vec3(.46,.56,.6),uDark)*shine*rim;
 // a hairline of light where the face turns into the rim
 if(uLow==0.){float hair=smoothstep(.8,.93,top)*(1.-smoothstep(.95,.995,top));c+=mix(vec3(.1),vec3(.2,.27,.3),uDark)*hair*clamp(.35+dot(N.xy,L.xy)*1.6,0.,1.);}
 float low=pow(max(dot(N,normalize(vec3(.35,-.8,.55))),0.),9.);
 c+=mix(vec3(.11,.12,.12),vec3(.05,.08,.095),uDark)*low*rim;
 // the ground takes light from the foot of the slab
 c*=1.-mix(vec3(.2,.15,.12),vec3(.4),uDark)*exp(-max(wp.z,0.)/7.)*(1.-smoothstep(.3,.9,top));
 c=mix(c,mist(),fogged(dist)*.985*(1.-info.y*.45*step(info.y,.95)));
 o=vec4(c+grain(),mix(soft(dist),.5,info.y));}`];

const LINE = [`${HEAD}
layout(location=0) in vec3 a;layout(location=1) in vec4 b;layout(location=2) in vec2 c;
out float d,h,u,dist,tone,thin;
void main(){vec3 v=view(a);float px=v.z/uLens.x,w=c.x*.5,hw=max(w,.55*px),e=hw+px;thin=w/hw;
 vec3 q=a+vec3(b.xy*b.z*e,0.);d=b.z*e/px;h=hw/px;u=b.w;tone=c.y;dist=v.z;gl_Position=clip(q);}`,
`${HEAD}${COLOUR}in float d,h,u,dist,tone,thin;out vec4 o;uniform vec2 uPulse;
void main(){float a=clamp(h+.5-abs(d),0.,1.)*mix(thin,1.,.35);
 vec3 ink=mix(hex(92.,128.,146.),hex(96.,140.,158.),uDark);float k=mix(.62,.6,uDark);
 vec3 rose=mix(hex(176.,28.,102.),hex(255.,120.,180.),uDark);
 if(tone>1.5&&tone<2.5){float p=(u-uPulse.x)/uPulse.y;float on=p<0.?exp(p*2.2):exp(-p*p*60.);ink=mix(ink,rose,on);k=mix(k,1.,on);}
 else if(tone>.5&&tone<1.5){ink=rose;k=.95;}
 else if(tone<.5)k*=.72;
 o=vec4(mix(ink,mist(),fogged(dist)),a*k*(1.-fogged(dist)));}`];

const PLATE = [`${HEAD}
layout(location=0) in vec2 a;layout(location=1) in vec4 iBox;layout(location=2) in vec2 iR;
out vec2 p;flat out vec2 b;flat out vec2 r;out float dist,px;
void main(){b=iBox.zw;r=iR;p=a*(b+4.);vec3 w=vec3(iBox.xy+p,0.);dist=view(w).z;px=dist/uLens.x;gl_Position=clip(w);}`,
`${HEAD}${COLOUR}in vec2 p;flat in vec2 b,r;in float dist,px;out vec4 o;
void main(){vec2 e=abs(p)-b+r.x;float d=length(max(e,0.))+min(max(e.x,e.y),0.)-r.x;
 float a=clamp(.5-d/px,0.,1.)*r.y*(1.-fogged(dist));
 o=vec4(mix(hex(78.,138.,164.),hex(120.,190.,214.),uDark),a*mix(1.,.6,uDark));}`];

// The lens. The scene is drawn once; its alpha says how soft each point is. Then half as many pixels gather their neighbours.
const FULL = `#version 300 es
precision highp float;layout(location=0) in vec2 a;out vec2 v;void main(){v=a;gl_Position=vec4(v*2.-1.,0.,1.);}`;
const SMALL = [FULL, `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uScene;uniform vec2 uStep;
void main(){vec4 a=texture(uScene,v+uStep*vec2(-.5)),b=texture(uScene,v+uStep*vec2(.5,-.5)),c=texture(uScene,v+uStep*vec2(-.5,.5)),d=texture(uScene,v+uStep*vec2(.5));
 o=vec4((a+b+c+d).rgb*.25,min(min(a.a,b.a),min(c.a,d.a)));}`];
const GATHER = [FULL, `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uScene;uniform vec2 uStep;
const float R=10.;
void main(){vec4 m=texture(uScene,v);float c0=(m.a-.5)*32.,own=max(abs(c0),.5),near=0.,w=own*own/10.;vec3 sum=m.rgb*w;
 // what this point spreads over itself
 for(int i=1;i<=10;i++){float f=float(i),r=sqrt((f-.5)/10.)*own,a=f*2.39996323;vec4 s=texture(uScene,v+vec2(cos(a),sin(a))*r*uStep);
  float c=(s.a-.5)*32.,k=abs(c);if(c>c0)k=min(k,own*1.6);float on=smoothstep(r-1.,r+1.,k)*own*own/10.;sum+=s.rgb*on;w+=on;}
 // and what nearer, softer things spread over it
 float ring=max(R*R-own*own,0.)/12.;
 for(int i=1;i<=12;i++){float f=float(i),r=sqrt(own*own+(f-.5)*ring),a=f*2.39996323+1.;vec4 s=texture(uScene,v+vec2(cos(a),sin(a))*r*uStep);
  float c=(s.a-.5)*32.,k=-c;if(c<-1.){float on=smoothstep(r-1.2,r+1.2,k)*ring;sum+=s.rgb*on;w+=on;near+=on/max(k*k,4.);}}
 o=vec4(sum/w,max(smoothstep(.3,1.1,abs(c0)),clamp(near*1.15,0.,1.)));}`];
// The gathered points lie apart. One more look around closes the gaps between them.
const FILL = [FULL, `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uScene,uSoft;uniform vec2 uStep;
void main(){vec4 s=texture(uScene,v);float r=abs(texture(uSoft,v).a-.5)*32.*.3;if(r<.35&&s.a<.02){o=s;return;}r=max(r,s.a*1.2);
 for(int i=0;i<8;i++){float a=float(i)*.7854+.3,k=(i&1)==0?1.:.6;s+=texture(uScene,v+vec2(cos(a),sin(a))*r*k*uStep);}o=s/9.;}`];
const FINISH = [FULL, `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uScene,uSoft;uniform vec2 uStep;uniform float uOn;
void main(){vec3 c=texture(uScene,v).rgb;
 if(uOn>0.){vec4 b=(texture(uSoft,v+uStep*vec2(-.6,-.6))+texture(uSoft,v+uStep*vec2(.6,-.6))+texture(uSoft,v+uStep*vec2(-.6,.6))+texture(uSoft,v+uStep*vec2(.6,.6)))*.25;c=mix(c,b.rgb,b.a);}
 c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;o=vec4(c,1.);}`];

type Program = { p: WebGLProgram; u: Record<string, WebGLUniformLocation> };
type Mesh = { vao: WebGLVertexArrayObject; count: number; buffer: WebGLBuffer; n: number };

export class Stage {
  gl: WebGL2RenderingContext; cam = new Camera(); dark = 0; ratio = 2; time = 0;
  clear: number[][] = []; signs = 1; lamp = [0, 0]; pulse = [-1e6, 1];
  private programs: Record<string, Program> = {};
  private faces: (WebGLTexture | null)[] = [];
  private hero!: Mesh; private near!: Mesh; private far!: Mesh; private shade!: Mesh; private landShade!: Mesh; private upper!: Mesh; private plates!: Mesh;
  private lines!: Mesh; private road!: Mesh; private signTex!: WebGLTexture; private whole!: WebGLVertexArrayObject; private pose!: Pose;

  constructor(public canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: location.search.includes('keep') });
    if (!gl) throw new Error('no WebGL 2');
    this.gl = gl;
    for (const [name, src] of Object.entries({ ground: GROUND, shadow: SHADOW, card: CARD, line: LINE, plate: PLATE, small: SMALL, gather: GATHER, fill: FILL, finish: FINISH })) this.programs[name] = this.link(src);
    // One large triangle over the whole window. Its corners come from a list, because Firefox draws slowly without one.
    this.whole = gl.createVertexArray()!; gl.bindVertexArray(this.whole); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.hero = this.slab(10, 6, true); this.near = this.slab(4, 3, false); this.far = this.slab(1, 1, false);
    this.shade = this.quads([4, 4, 4, 4]); this.landShade = this.quads([4, 4, 4, 4]); this.upper = this.quads([4, 4, 4, 4]); this.plates = this.quads([4, 2]);
    this.lines = this.strips(); this.road = this.strips();
    this.signTex = this.signsTexture();
  }

  private link(src: string[]): Program {
    const { gl } = this, p = gl.createProgram()!;
    src.forEach((text, i) => {
      const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
      gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    });
    gl.linkProgram(p);
    const u: Record<string, WebGLUniformLocation> = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i)!.name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n)!; }
    return { p, u };
  }

  // A slab with rounded corners and a rounded rim. Its size, corner and rim come from the instance.
  private slab(corner: number, ring: number, bottom: boolean): Mesh {
    const { gl } = this, v: number[] = [], ix: number[] = [], side = (corner + 1) * 4, rings: number[][] = [];
    if (bottom) for (let i = ring; i >= 0; i--) { const a = (i / ring) * Math.PI / 2; rings.push([Math.cos(a), Math.sin(a), -1]); } else rings.push([1, 0, -1]);
    for (let i = 0; i <= ring; i++) { const a = (i / ring) * Math.PI / 2; rings.push([Math.cos(a), Math.sin(a), 1]); }
    for (const r of rings) for (let k = 0; k < 4; k++) for (let i = 0; i <= corner; i++) {
      const a = (k + i / corner) * Math.PI / 2;
      v.push(k === 0 || k === 3 ? 1 : -1, k < 2 ? 1 : -1, Math.cos(a), Math.sin(a), ...r);
    }
    for (let j = 1; j < rings.length; j++) for (let i = 0; i < side; i++) { const a = (j - 1) * side + i, b = (j - 1) * side + (i + 1) % side; ix.push(a, b, a + side, b, b + side, a + side); }
    const last = (rings.length - 1) * side; for (let i = 1; i < side - 1; i++) ix.push(last, last + i, last + i + 1);
    const vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    return { vao, count: ix.length, buffer: this.instances(2, [4, 4, 4, 4]), n: 0 };
  }
  private instances(first: number, sizes: number[]) {
    const { gl } = this, b = gl.createBuffer()!, stride = sizes.reduce((a, c) => a + c) * 4; let at = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    sizes.forEach((s, i) => { gl.enableVertexAttribArray(first + i); gl.vertexAttribPointer(first + i, s, gl.FLOAT, false, stride, at); gl.vertexAttribDivisor(first + i, 1); at += s * 4; });
    return b;
  }
  private quads(sizes: number[]): Mesh {
    const { gl } = this, vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return { vao, count: 4, buffer: this.instances(1, sizes), n: 0 };
  }
  private strips(): Mesh {
    const { gl } = this, vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
    const buffer = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    [[0, 3, 0], [1, 4, 12], [2, 2, 28]].forEach(([i, n, at]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, at); });
    return { vao, count: 0, buffer, n: 1 };
  }
  private put(m: Mesh, data: Float32Array, size: number) { const { gl } = this; gl.bindBuffer(gl.ARRAY_BUFFER, m.buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); m.n = data.length / size; }

  private signsTexture() {
    const c = document.createElement('canvas'); c.width = 7 * 40; c.height = 40; const g = c.getContext('2d')!;
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, 40); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '500 34px ui-monospace, Menlo, monospace';
    [...'{}[]:,"'].forEach((s, i) => g.fillText(s, i * 40 + 20, 31));
    return this.texture(c, false);
  }
  texture(image: TexImageSource, fine = true) {
    const { gl } = this, t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const more = fine && gl.getExtension('EXT_texture_filter_anisotropic'); if (more) gl.texParameterf(gl.TEXTURE_2D, more.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }
  setFace(i: number, image: TexImageSource) { if (this.faces[i]) this.gl.deleteTexture(this.faces[i]); this.faces[i] = this.texture(image); }
  hasFace(i: number) { return !!this.faces[i]; }

  private static card(c: Card) { return [c.x, c.y, c.z, c.keen || 0, c.w, c.h, c.t, c.r, (c.rx || 0) * RAD, (c.ry || 0) * RAD, (c.rz || 0) * RAD, c.seam || 0, ...c.uv]; }
  private static shadow(c: Card, z = 0, clip = [0, 0, 1e6, 1e6]) { return [c.x, c.y, c.w / 2, c.h / 2, c.z - z, -Math.sin((c.ry || 0) * RAD), Math.sin((c.rx || 0) * RAD), c.soft ?? 1, c.t, c.r, z, c.long || 0, ...clip]; }

  land(cards: Card[], split: number, plates: number[][], lines: Line[]) {
    const f = (list: Card[]) => new Float32Array(list.flatMap(Stage.card));
    this.put(this.near, f(cards.slice(0, split)), 16); this.put(this.far, f(cards.slice(split)), 16);
    this.put(this.landShade, new Float32Array(cards.flatMap((c) => Stage.shadow(c))), 16);
    this.put(this.plates, new Float32Array(plates.flat()), 6);
    this.ribbon(this.lines, lines);
  }
  way(lines: Line[]) { this.ribbon(this.road, lines); }

  private ribbon(m: Mesh, lines: Line[]) {
    const out: number[] = [];
    for (const { points: p, width, tone } of lines) {
      let along = 0; const row: number[][] = [];
      p.forEach((q, i) => {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        if (i) along += Math.hypot(q[0] - a[0], q[1] - a[1]);
        let n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
        for (const s of [-1, 1]) row.push([q[0], q[1], q[2] ?? 1, n[0], n[1], s, along, width, tone]);
      });
      for (let i = 0; i + 3 < row.length; i += 2) out.push(...row[i], ...row[i + 1], ...row[i + 2], ...row[i + 1], ...row[i + 3], ...row[i + 2]);
    }
    const { gl } = this; gl.bindBuffer(gl.ARRAY_BUFFER, m.buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.DYNAMIC_DRAW); m.count = out.length / 9;
  }

  size(W: number, H: number) {
    const w = Math.round(W * this.ratio), h = Math.round(H * this.ratio);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }

  // What the scene is drawn into: a smooth picture with depth, its plain copy, and three half-size pictures for the lens.
  private film: { w: number; h: number; sw: number; sh: number; ms: WebGLFramebuffer; full: WebGLFramebuffer; half: WebGLFramebuffer[]; tex: WebGLTexture[]; kept: WebGLRenderbuffer[] } | null = null;
  private screens() {
    const { gl } = this, { width: w, height: h } = this.canvas; if (this.film?.w === w && this.film.h === h) return this.film;
    if (this.film) { const f = this.film; [f.ms, f.full, ...f.half].forEach((x) => gl.deleteFramebuffer(x)); f.tex.forEach((x) => gl.deleteTexture(x)); f.kept.forEach((x) => gl.deleteRenderbuffer(x)); }
    const sw = Math.ceil(w / 2), sh = Math.ceil(h / 2), many = this.ratio > 1.7 ? 2 : 4, kept = [gl.createRenderbuffer()!, gl.createRenderbuffer()!], ms = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
    [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(([kind, at], i) => { gl.bindRenderbuffer(gl.RENDERBUFFER, kept[i]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, kind, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, kept[i]); });
    const tex: WebGLTexture[] = [], made = [[w, h], [sw, sh], [sw, sh], [sw, sh]].map(([a, b]) => {
      const t = gl.createTexture()!, f = gl.createFramebuffer()!; tex.push(t); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, a, b);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f;
    });
    return (this.film = { w, h, sw, sh, ms, full: made[0], half: made.slice(1), tex, kept });
  }
  private lens(open: number) {
    const { gl } = this, f = this.film!, on = open > .5;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f.full); gl.blitFramebuffer(0, 0, f.w, f.h, 0, 0, f.w, f.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.whole);
    const pass = (name: string, to: WebGLFramebuffer | null, w: number, h: number, from: WebGLTexture, step: number[], also = f.tex[3]) => {
      const { p, u } = this.programs[name]; gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from); gl.uniform1i(u.uScene, 0); gl.uniform2fv(u.uStep, step);
      if (u.uSoft) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, also); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uSoft, 1); if (u.uOn) gl.uniform1f(u.uOn, Number(on)); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const px = [this.ratio / 2 / f.sw, this.ratio / 2 / f.sh];
    if (on) { pass('small', f.half[0], f.sw, f.sh, f.tex[0], [1 / f.w, 1 / f.h]); pass('gather', f.half[1], f.sw, f.sh, f.tex[1], px); pass('fill', f.half[2], f.sw, f.sh, f.tex[2], px, f.tex[1]); }
    pass('finish', null, f.w, f.h, f.tex[0], [1 / f.sw, 1 / f.sh]);
  }

  private use(name: string) {
    const { gl, cam } = this, { p, u } = this.programs[name]; gl.useProgram(p);
    gl.uniform3fv(u.uPos, cam.pos); gl.uniform3fv(u.uRight, cam.right); gl.uniform3fv(u.uUp, cam.up); gl.uniform3fv(u.uBack, cam.back);
    gl.uniform4f(u.uLens, cam.F, cam.cx, cam.cy, this.ratio); gl.uniform2f(u.uSize, cam.W, cam.H);
    gl.uniform4f(u.uFog, this.pose.fog0, this.pose.fog1, this.pose.fd, this.pose.fa); gl.uniform1f(u.uDark, this.dark); gl.uniform1f(u.uTime, this.time);
    return u;
  }
  private many(m: Mesh) { const { gl } = this; if (!m.n) return; gl.bindVertexArray(m.vao); if (m.count === 4) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m.n); else gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0, m.n); }

  draw(pose: Pose, W: number, H: number, cards: Card[], showLand: boolean) {
    const { gl } = this; this.pose = pose; this.cam.set(pose, W, H); this.size(W, H);
    const film = this.screens(); gl.bindFramebuffer(gl.FRAMEBUFFER, film.ms); gl.viewport(0, 0, film.w, film.h);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.depthMask(false);
    let u = this.use('ground'); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.signTex); gl.uniform1i(u.uSigns, 0); gl.uniform1f(u.uSignsOn, this.signs);
    const room = new Float32Array(16).fill(-1e5); this.clear.slice(0, 4).forEach((r, i) => room.set(r, i * 4)); gl.uniform4fv(u.uClear, room);
    gl.bindVertexArray(this.whole); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    if (showLand) { gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); this.use('plate'); this.many(this.plates); }
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); u = this.use('line'); gl.uniform2fv(u.uPulse, this.pulse);
    for (const m of showLand ? [this.lines, this.road] : [this.road]) if (m.count) { gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count); }
    gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE); this.use('shadow');
    if (showLand) this.many(this.landShade);
    const low = cards.filter((c) => !c.on), high = cards.filter((c) => c.on);
    this.put(this.shade, new Float32Array(cards.flatMap((c) => Stage.shadow(c))), 16); this.many(this.shade);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    // from front to back, so that nothing hidden is painted
    for (const c of [...high].reverse()) this.slabs([c]);
    this.slabs(low); if (showLand && this.faces[1]) { u = this.use('card'); this.dress(u, 1, .8, 1); this.many(this.near); this.many(this.far); }
    if (high.length) {
      gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE); gl.depthFunc(gl.LEQUAL); this.use('shadow');
      this.put(this.upper, new Float32Array(high.flatMap((c) => Stage.shadow(c, c.on!.z, c.on!.clip))), 16); this.many(this.upper);
      gl.disable(gl.BLEND); gl.depthMask(true);
    }
    this.lens(pose.fa);
  }
  private dress(u: Program['u'], tex: number, gloss: number, low: number) { const { gl } = this; gl.bindTexture(gl.TEXTURE_2D, this.faces[tex]); gl.uniform1i(u.uFace, 0); gl.uniform1f(u.uGloss, gloss); gl.uniform1f(u.uLow, low); gl.uniform2fv(u.uLamp, this.lamp); }
  private slabs(cards: Card[]) {
    if (!cards.length) return; const u = this.use('card');
    for (const tex of new Set(cards.map((c) => c.tex))) if (this.faces[tex]) { this.dress(u, tex, 1, 0); this.put(this.hero, new Float32Array(cards.filter((c) => c.tex === tex).flatMap(Stage.card)), 16); this.many(this.hero); }
  }
}
