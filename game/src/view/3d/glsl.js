import { terrainStyle } from './themes.js'
import { unitLighting } from './unit-lighting.js'
// OpenGL clips at -w..w in Z. The shared camera and depth bias use WebGPU's 0..w.
export const header = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp sampler2DShadow;
precision highp sampler2D;
uniform vec4 screen, angle, center, selected;
`

const projection = `
vec4 project(vec3 p){
  vec2 xy=p.xy-center.xy;
  float r=dot(xy,vec2(angle.x,-angle.y));
  float d=dot(xy,angle.yx);
  float y=p.z*angle.w-d*angle.z;
#ifdef PERSPECTIVE
  float depth=d*angle.w+p.z*angle.z;
  float w=1.-depth*selected.x;
  return vec4(screen.zw*w+vec2(r,y)*screen.xy,-depth*.00032,w);
#else
  return vec4(screen.zw+vec2(r,y)*screen.xy,-(d*angle.w+p.z*angle.z)*.00062,1.);
#endif
}
`
const lightSpace = `
vec3 lightSpace(vec3 p){
  return vec3((p.xy+vec2(.52,.44)*p.z)/920.,.8-p.z*.0034);
}
`
const lighting =
  lightSpace +
  `
uniform sampler2DArray colors,details;
uniform sampler2DShadow shadows;
float shadow(vec3 p){
  vec3 ls=lightSpace(p);
  vec2 uv=ls.xy*.5+.5;
  float d=ls.z-.0035;
  const float h=.00033;
  return .25*(texture(shadows,vec3(uv+vec2(h,h),d))+texture(shadows,vec3(uv+vec2(h,-h),d))
    +texture(shadows,vec3(uv+vec2(-h,h),d))+texture(shadows,vec3(uv-vec2(h,h),d)));
}
float nearLight(vec3 p,vec3 at,float r){
  vec3 d=(p-at)/r;
  return 1./(1.+dot(d,d)*4.);
}
vec3 magic(vec3 p){
  float k=nearLight(p,vec3(0,0,46),88.);
  float f=nearLight(abs(p),vec3(496,204,23),85.);
  return vec3(.04,1.1,1.85)*k*k+vec3(2.8,.38,.06)*f*f;
}
`
export const meshVertex =
  projection +
  lightSpace +
  `
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
layout(location=3) in vec4 tangent;
layout(location=4) in vec4 bone;
layout(location=5) in vec4 weight;
layout(location=6) in float layer;
layout(location=7) in vec4 place;
layout(location=8) in vec4 orient;
layout(location=9) in vec4 tone;
layout(location=10) in vec4 props;
uniform sampler2D poses;
out vec2 texCoord;
flat out float material;
out vec3 world, surfaceNormal;
out vec4 surfaceTangent;
flat out vec4 tintColor, instancePlace, instanceProps;

// Four adjacent RGBA32F texels hold one column-major matrix. 256 matrices per row.
mat4 joint(int id){
  ivec2 p=ivec2((id&255)*4,id>>8);
  return mat4(texelFetch(poses,p,0),texelFetch(poses,p+ivec2(1,0),0),
              texelFetch(poses,p+ivec2(2,0),0),texelFetch(poses,p+ivec2(3,0),0));
}
mat4 skin(int start){
  ivec4 j=ivec4(bone)+start;
  if(weight.x>.999)return joint(j.x);
  mat4 m=joint(j.x)*weight.x+joint(j.y)*weight.y;
  if(weight.z>0.)m+=joint(j.z)*weight.z;
  if(weight.w>0.)m+=joint(j.w)*weight.w;
  return m;
}
vec3 turn(vec3 p){
  return vec3(p.x*orient.x+p.y*orient.y,p.x*orient.y-p.y*orient.x,p.z);
}
void main(){
  mat4 m=skin(int(orient.z));
  if(tone.w>0.)m=m*(1.-tone.w)+skin(int(orient.w))*tone.w;
  vec3 p=turn((m*vec4(position,1.)).xyz)*place.w;
  p.z*=props.z;
  if(props.x==2.||props.x==7.)p.x+=max(p.z,0.)*.023*sin(1.47*center.z+place.x*.06+place.y*.03);
  p+=place.xyz;
  texCoord=uv;
  material=layer;
#ifdef LIGHT_PASS
  vec3 light=lightSpace(p);
  gl_Position=vec4(light.xy,light.z*2.-1.,1.);
#else
  world=p;
  surfaceNormal=turn(mat3(m)*normal);
  surfaceTangent=vec4(turn(mat3(m)*tangent.xyz),-tangent.w);
  instancePlace=place;
  tintColor=tone;
  instanceProps=props;
  gl_Position=project(p);
#endif
}
`
export const shadowFragment = `
in vec2 texCoord;
flat in float material;
uniform sampler2DArray colors;
void main(){
  if(texture(colors,vec3(texCoord,material)).a<.54)discard;
}
`
export const meshFragment =
  lighting +
  `
in vec2 texCoord;
flat in float material;
in vec3 world,surfaceNormal;
in vec4 surfaceTangent;
flat in vec4 instancePlace,tintColor,instanceProps;
out vec4 pixelColor;
void main(){
  float kind=instanceProps.x;
  vec4 diffuse=texture(colors,vec3(texCoord,material));
  vec4 detail=texture(details,vec3(texCoord,material));
  if(diffuse.a<.44){discard;}
  float tc=detail.b;
  vec3 p=world;
  vec3 tint=mix(vec3(1.),tintColor.rgb,tc*.77);
  vec3 c=diffuse.rgb*tint;
  vec3 normal=normalize(surfaceNormal);
  vec3 t=normalize(surfaceTangent.xyz);
  vec3 b=cross(normal,t)*surfaceTangent.w;
  vec2 xy=(detail.xy-.5)*1.68;
  vec3 n=normalize(t*xy.x+b*xy.y+normal*sqrt(max(.05,1.-dot(xy,xy))));
  vec3 l=normalize(vec3(-.52,-.44,1.));
  vec3 view=vec3(angle.yx*angle.w,angle.z);
  float nl=dot(n,l);
  float lit=shadow(p);
  vec3 light=vec3(.34,.43,.63)*(.76+.32*n.z)+vec3(1.48,1.35,1.11)*max(nl,0.)*(lit*.68+.32);
  float fall=clamp((p.z-instancePlace.z)*.05+.53,.45,1.);
  float facing=abs(clamp(dot(view,n),-1.,1.));
  float rim=pow(1.-facing,3.);
  float spec=pow(max(dot(n,normalize(l+view)),0.),mix(64.,9.,detail.a));
  vec3 rgb;
  if(kind==0.||kind==5.){
    ${unitLighting(false)}
  }else if(kind==2.||kind==7.){
    float leaf=smoothstep(.02,.12,c.g-c.r*.87);
    vec3 green=vec3(.76,1.14,1.13);
    rgb=(c*c*light*(.78+.43*lit)+c*vec3(.077,.125,.141))*tintColor.rgb*mix(vec3(1.),green,leaf);
    rgb+=vec3(.003,.011,.02)+c*leaf*.16*lit;
  }else if(kind==8.){
    float h=(p.z-instancePlace.z)/instancePlace.w;
    float metal=((h>7.4&&h<9.1)||(h>1.&&h<2.5))?1.:0.;
    vec3 trim=mix(vec3(.09,.121,.175),vec3(.62,.38,.122),metal);
    rgb=trim*(.32+.96*max(nl,0.)+.43*lit)*(.55+c);
    if(h>9.9){rgb=c*vec3(.19,.23,.29)*(.5+.3*lit);}
  }else{
    rgb=c*c*light*fall+vec3(1.,.86,.6)*spec*(1.-detail.a)*.34*lit+magic(p)*(vec3(.12)+c)*.105;
    if(kind==3.){
      rgb+=tintColor.rgb*(.008+tc*.19+rim*.081)+c*.085;
    }else if(kind==4.){
      rgb+=tintColor.rgb*(.007+tc*.24+rim*.08);
    }else if(kind==6.){
      rgb+=tintColor.rgb*(vec3(.13+rim*.4)+c*.34);
    }else{
      rgb+=vec3(.018,.024,.028)+c*.075;
    }
  }
  float edge=smoothstep(310.,630.,abs(p.y));
  pixelColor=vec4(mix(rgb,vec3(.045,.12,.155),edge*.36),1.);
}
`
export const groundVertex =
  projection +
  `
layout(location=0) in vec3 position;
out vec3 world;
void main(){
  world=position;
  gl_Position=project(position);
}
`
export const groundFragment =
  lighting +
  `
in vec3 world;
out vec4 pixelColor;
uniform sampler2D field;
vec3 tex(vec2 uv,int layer){
  return textureLod(colors,vec3(uv,float(layer)),clamp(1.4-log2(center.w),0.,3.)).rgb;
}
float hashNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  vec2 w=f*f*(3.-2.*f);
  vec4 q=vec4(0.,1.,57.,58.)+dot(i,vec2(1.,57.));
  vec4 v=fract(sin(q)*43758.5453);
  return mix(mix(v.x,v.y,w.x),mix(v.z,v.w,w.x),w.y);
}
void main(){
  vec3 p=world;
  vec2 f=p.xy;
  float time=center.z;
  float n=hashNoise(f*.027);
  float large=hashNoise(f*.008);
  vec2 fieldUV=clamp((f+vec2(n*3.))/1800.+.5,vec2(.002),vec2(.998));
  vec4 masks=textureLod(field,fieldUV,0.);
  vec3 grass=tex(vec2(.50,0)+fract(f/vec2(235.,451.))*vec2(.49,.995),0);
  vec3 earth=tex(vec2(.50,0)+fract(f/vec2(165.,324.))*vec2(.49,.995),2);
  vec2 stoneUV=fract((f+vec2(large*4.+n*2.))/vec2(55.,55.))*.243+.003;
  vec3 stone=tex(stoneUV,1);
  vec2 dotn=textureLod(details,vec3(stoneUV,1.),1.).xy-.5;
  vec3 rock=tex(stoneUV,3);
  float road=smoothstep(.31,.84,masks.r+.10*n);
  float verge=smoothstep(.05,.39,masks.r+.05*n);
  float lit=shadow(p);
  float shade=.42+large*.55+.52*hashNoise(f*.011+vec2(time*.026,0.));
  vec3 wild=vec3(.025,.083,.115)+grass.g*vec3(.18,.54,.39)+grass.r*vec3(.33,.35,.16)+vec3(.062,.091,.017)*n;
  vec3 dirt=earth*vec3(.51,.60,.58);
  vec3 cobble=mix(stone*vec3(.81,1.01,1.24)*(.73+dot(dotn,vec2(-.52,.54)))+vec3(.067),earth*vec3(.57,.73,.96),.13+n*.34);
  vec3 c=mix(wild,dirt,verge);
  c=mix(c,cobble,road);
  c=mix(c,rock*.61,smoothstep(8.,55.,p.z));
  float near=length(f);
  float core=1.-smoothstep(67.,88.,near);
  c=mix(c,stone*vec3(.36,.55,.84),core);
  float water=1.-smoothstep(-11.,-4.,p.z);
  float eddy=hashNoise(f*.04+time*vec2(.2,.1));
  float shift=f.y*.48+eddy*9.+time*1.47+2.*hashNoise(f*.16+vec2(.12,time*.14));
  float waves=.48+.29*sin(shift+sin(f.x*.22+time))*cos(f.x*.13-time+eddy*3.)+.22*hashNoise(f*vec2(.045,.22)+time*.16);
  float sheen=pow(waves,7.)*smoothstep(.16,.82,eddy);
  vec3 pool=vec3(.01,.135,.21)+vec3(.019,.23,.23)*(waves+large)*.53;
  c=mix(c,pool+vec3(sheen*.43),water);
  vec3 ambient=vec3(.18,.27,.45)+vec3(.97,.91,.74)*lit;
  vec3 rgb=c*c*ambient*shade*(1.-masks.b*.65)+magic(p)*.265;
  rgb+=vec3(.028,.11,.13)*water*waves*.52;
  vec3 fire=vec3(1.4,.49,.055);
  ${terrainStyle(false)}
  if(selected.w==1.){rgb=mix(rgb.bgr*vec3(.96,.60,.45),vec3(.64,.082,.012)*(waves+.25),water)+vec3(.055,.009,.003);}
  if(selected.w==2.){rgb=mix(rgb*vec3(.63,.89,1.32)+vec3(.09,.15,.21)*shade*(1.-road),vec3(.054,.29,.59)*waves,water);}
  float d=length(f-selected.xy);
  rgb+=vec3(.1,.9,.82)*step(d,selected.z)*(.064+.67*smoothstep(selected.z-2.,selected.z,d));
  pixelColor=vec4(rgb,1.);
}
`
export const fxVertex = `
layout(location=0) in vec4 rect;
layout(location=1) in vec4 color;
layout(location=2) in vec4 info;
out vec2 uv;
flat out vec4 rgba;
flat out vec2 kind;
void main(){
  uv=vec2(float(gl_VertexID&1),float(gl_VertexID>>1));
  vec2 p=(uv-.5)*vec2(rect.w,info.x);
  float cs=cos(info.y),sn=sin(info.y);
  p=vec2(p.x*cs-p.y*sn,p.x*sn+p.y*cs);
  vec3 d=rect.xyz-vec3(center.xy,0.);
  if(info.z==8.){
    // A vertical plane tangent to the orbit. The unit depth buffer hides its far side.
    vec2 q=(uv-.5)*vec2(rect.w,info.x);
    d+=vec3(-sn*q.x,cs*q.x,-q.y);
    p=vec2(0.);
  }else if(info.z<1.||info.z==7.||(info.z>=10.&&info.z!=13.)){d+=vec3(p,0.);p=vec2(0.);}
  float r=dot(d.xy,vec2(angle.x,-angle.y));
  float dep=dot(d.xy,angle.yx);
  float y=d.z*angle.w-dep*angle.z;
  vec2 xy=screen.zw+(vec2(r,y)+p*vec2(1,-1))*screen.xy;
  float depth=-(dep*angle.w+d.z*angle.z)*.00062;
  float lift=info.z==1.||info.z==2.?.016:.0003;
#ifdef PERSPECTIVE
  float distanceToEye=dep*angle.w+d.z*angle.z;
  float w=1.-distanceToEye*selected.x;
  gl_Position=vec4(xy+screen.zw*(w-1.),-distanceToEye*.00032-lift*.5,w);
#else
  gl_Position=vec4(xy,depth-lift,1.);
#endif
  kind=info.zw;
  rgba=color;
}
`
export const fxFragment = `
in vec2 uv;
flat in vec4 rgba;
flat in vec2 kind;
out vec4 pixelColor;
uniform sampler2DArray atlas;
vec4 particle(){
  vec2 p=uv*2.-1.;
  float r=length(p);
  float x=abs(p.x);
  float y=abs(p.y);
  float a=rgba.a;
  if(kind.x==0.){
    vec4 decal=texture(atlas,vec3(uv,kind.y));
    return vec4(decal.rgb*decal.rgb*rgba.rgb*decal.a*a,decal.a*a);
  }
  if(kind.x==1.){
    return vec4(rgba.rgb*a*pow(max(0.,1.-r),3.),0.);
  }
  if(kind.x==2.){
    float ray=pow(max(0.,1.-min(x,y)*12.-max(x,y)),2.);
    return vec4(rgba.rgb*a*(pow(max(0.,1.-r),3.)+ray),0.);
  }
  if(kind.x==3.){
    float pulse=pow(max(0.,1.-abs(r-.8)*6.),2.)+pow(max(0.,1.-r),3.);
    return vec4(rgba.rgb*a*pulse,0.);
  }
  if(kind.x==4.){
    float b=(1.-x*x)*pow(1.-y,4.);
    return vec4(rgba.rgb*a*b,0.);
  }
  if(kind.x==5.){
    float w=sin(atan(p.y,p.x)*5.+r*15.-center.z*4.)*.5+.5;
    float q=max(0.,1.-abs(r-.74+w*.045)*4.);
    float b=pow(q,3.)*1.2+q*.28+max(0.,.83-r)*w*.54;
    return vec4(rgba.rgb*a*b,.89*(1.-smoothstep(.68,.83,r)));
  }
  if(kind.x>=7.&&kind.x<=9.){
    float mask=texture(atlas,vec3(uv,kind.y)).r;
    if(kind.x==9.){
      float core=mask*mask;
      return vec4((rgba.rgb*core+vec3(.64)*core*core)*a,0.);
    }
    return vec4(rgba.rgb*mask*a,0.);
  }
  if(kind.x==10.){
    float border=1.-smoothstep(.016,.064,abs(r-.87));
    float narrow=1.-smoothstep(.018,.05,abs(r-.72));
    float arc=smoothstep(.14,.38,abs(p.x*p.y)*2.);
    return vec4(rgba.rgb*a*(border+.44*narrow*arc),a*border*.38);
  }
#ifdef PERSPECTIVE
  if(kind.x==13.){
    float t=center.z*6.+kind.y;
    float rise=1.-uv.y;
    float bend=.17*sin(t+rise*7.)+.09*sin(t*1.32-rise*11.);
    float edge=abs(p.x+bend*rise+.052*sin(p.x*13.+rise*18.+t));
    float plume=1.-smoothstep(.0,.73,edge+rise*.67);
    float licks=sin((p.x*.7+rise)*19.-t*1.17);
    float heat=clamp(plume*1.9-.11+licks*.11,0.,1.)*smoothstep(0.,.23,rise);
    return vec4(vec3(2.6,.21+heat*.94,.015+.29*heat*heat)*heat*a,.52*heat*a);
  }
#endif
  if(kind.x>=11.){
    float dist=kind.x==12.?y:r;
    float border=1.-smoothstep(.01,.046,abs(dist-.96));
    float wave=1.-smoothstep(.0,.09,abs(dist-kind.y));
    float inner=1.-smoothstep(.95,1.,dist);
    float strength=border*.82+inner*(.08+.2*wave+.09*kind.y);
    return vec4(rgba.rgb*a*strength,a*strength*.79);
  }
  vec3 col=(uv.x<kind.y&&y<.6&&x<.96)?rgba.rgb:vec3(.018,.016,.018);
  return vec4(col*a,a);
}
void main(){pixelColor=particle();}
`
export const fullVertex = `
out vec2 uv;
void main(){
  uv=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  gl_Position=vec4(uv*2.-1.,0.,1.);
}
`
const screenInputs = `
in vec2 uv;
out vec4 pixelColor;
uniform sampler2D base,blur;
`
export const preFragment =
  screenInputs +
  `
void main(){
  vec2 d=1./vec2(textureSize(base,0));
  vec3 c=vec3(0.);
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    c+=max(textureLod(base,uv+d*vec2(i,j)*2.,0.).rgb-vec3(.58),vec3(0));
  }
  pixelColor=vec4(c/9.,1.);
}
`
export const postFragment =
  screenInputs +
  `
void main(){
  vec2 d=1./vec2(textureSize(blur,0));
  vec2 pixel=1./vec2(textureSize(base,0));
  vec3 colorCenter=textureLod(base,uv,0.).rgb;
  vec3 nw=textureLod(base,uv-pixel*.58,0.).rgb;
  vec3 ne=textureLod(base,uv+pixel*vec2(.58,-.58),0.).rgb;
  vec3 sw=textureLod(base,uv+pixel*vec2(-.58,.58),0.).rgb;
  vec3 se=textureLod(base,uv+pixel*.58,0.).rgb;
  vec3 delta=abs(nw-se)+abs(ne-sw);
  float amount=smoothstep(.13,.64,dot(delta,vec3(.23,.61,.16)));
  vec3 c=mix(colorCenter,(nw+ne+sw+se)*.25,amount*.42);
  vec3 b=vec3(0.);
  for(int i=0;i<8;i++){
    float theta=float(i)*2.3999632;
    vec2 q=vec2(cos(theta),sin(theta))*d*sqrt(float(i)+.25);
    b+=textureLod(blur,uv+q*1.2,0.).rgb*.066;
    b+=textureLod(blur,uv+q*3.,0.).rgb*.055;
  }
  float radial=length((uv-.5)*1.43);
  float vignette=1.-smoothstep(.46,1.11,radial)*.62;
  vec3 x=(c+b*.57)*vignette*1.18;
  vec3 film=x*(2.51*x+vec3(.03))/(x*(2.43*x+vec3(.59))+vec3(.14));
  vec3 result=pow(max(film,vec3(0.)),vec3(.49));
  vec3 atmospheric=vec3(.05,.082,.135)*smoothstep(.7,1.,uv.y)*.62;
  pixelColor=vec4(result+atmospheric,1.);
}
`
