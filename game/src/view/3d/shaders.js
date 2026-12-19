import { terrainStyle } from './themes.js'
import { unitLighting } from './unit-lighting.js'
export const shaders = `
// All stages project from map coordinates. +Z is elevation.
struct Params {
  screen: vec4f,
  angle: vec4f,
  center: vec4f,
  selected: vec4f,
}
struct Object {
  place:vec4f,
  orient:vec4f,
  tone:vec4f,
  props:vec4f,
}
@group(0) @binding(0) var<uniform> u: Params;
@group(0) @binding(1) var<storage, read> pose:array<mat4x4f>;
@group(0) @binding(2) var<storage, read> objects:array<Object>;
@group(0) @binding(3) var colors:texture_2d_array<f32>;
@group(0) @binding(4) var sampler1:sampler;
@group(0) @binding(5) var details:texture_2d_array<f32>;
@group(0) @binding(6) var field:texture_2d<f32>;
@group(1) @binding(0) var shadows:texture_depth_2d;
@group(1) @binding(1) var cmp:sampler_comparison;

fn project(p:vec3f)->vec4f{
  let xy=p.xy-u.center.xy;
  let r=dot(xy,vec2f(u.angle.x,-u.angle.y));
  let d=dot(xy,u.angle.yx);
  let y=p.z*u.angle.w-d*u.angle.z;
  return vec4f(u.screen.zw+vec2f(r,y)*u.screen.xy,0.5-(d*u.angle.w+p.z*u.angle.z)*0.00031,1.);
}
fn lightSpace(p:vec3f)->vec4f{
  return vec4f((p.xy+vec2f(.52,.44)*p.z)/920.,.8-p.z*.0034,1.);
}
fn shadow(p:vec3f)->f32{
  let ls=lightSpace(p);
  let uv=ls.xy*vec2f(.5,-.5)+.5;
  let d=ls.z-.0035;
  let h=.00033;
  return .25*(textureSampleCompareLevel(shadows,cmp,uv+vec2f(h,h),d)+textureSampleCompareLevel(shadows,cmp,uv+vec2f(h,-h),d)+textureSampleCompareLevel(shadows,cmp,uv+vec2f(-h,h),d)+textureSampleCompareLevel(shadows,cmp,uv-vec2f(h,h),d));
}
struct Vert {
  @location(0) pos: vec3f,
  @location(1) normal:vec3f,
  @location(2) uv:vec2f,
  @location(3) tangent:vec4f,
  @location(4) bone:vec4f,
  @location(5) weight:vec4f,
  @location(6) layer:f32,
}
struct Varying {
  @builtin(position) pos:vec4f,
  @location(0) world:vec3f,
  @location(1) normal:vec3f,
  @location(2) uv:vec2f,
  @location(3) tangent:vec4f,
  @location(4) @interpolate(flat) layer:i32,
  @location(5) @interpolate(flat) index:u32,
}
fn skin(v:Vert,base:u32)->mat4x4f{
  let joint=vec4u(v.bone)+vec4u(base);
  if(v.weight.x>.999){return pose[joint.x];}
  return pose[joint.x]*v.weight.x+pose[joint.y]*v.weight.y+pose[joint.z]*v.weight.z+pose[joint.w]*v.weight.w;
}
fn turn(p:vec3f,cs:vec2f)->vec3f{
  return vec3f(p.x*cs.x+p.y*cs.y,p.x*cs.y-p.y*cs.x,p.z);
}
fn transform(v:Vert,id:u32)->Varying{
  let o=objects[id];
  var m=skin(v,u32(o.orient.z));
  if(o.tone.w>0.){m=m*(1.-o.tone.w)+skin(v,u32(o.orient.w))*o.tone.w;}
  var p=turn((m*vec4f(v.pos,1.)).xyz,o.orient.xy)*o.place.w;
  let n=turn((m*vec4f(v.normal,0.)).xyz,o.orient.xy);
  let t=turn((m*vec4f(v.tangent.xyz,0.)).xyz,o.orient.xy);
  p.z*=o.props.z;
  if(o.props.x==2.||o.props.x==7.){
    p.x+=max(p.z,0.)*.023*sin(1.47*u.center.z+o.place.x*.06+o.place.y*.03);
  }
  p+=o.place.xyz;
  return Varying(project(p),p,n,v.uv,vec4f(t,-v.tangent.w),i32(v.layer),id);
}
@vertex fn vs(v:Vert,@builtin(instance_index) id:u32)->Varying{return transform(v,id);}
@vertex fn depthVS(v:Vert,@builtin(instance_index) id:u32)->Varying{
  var a=transform(v,id);
  a.pos=lightSpace(a.world);
  return a;
}
@fragment fn depthFS(v:Varying){
  if(textureSample(colors,sampler1,v.uv,v.layer).a<.54){discard;}
}
fn nearLight(p:vec3f,at:vec3f,r:f32)->f32{
  let d=(p-at)/r;
  return 1./(1.+dot(d,d)*4.);
}
fn magic(p:vec3f)->vec3f{
  let k=nearLight(p,vec3f(0,0,46),88.);
  let f=nearLight(abs(p),vec3f(496,204,23),85.);
  return vec3f(.04,1.1,1.85)*k*k+vec3f(2.8,.38,.06)*f*f;
}
@fragment fn fs(v:Varying,@builtin(front_facing) front:bool)->@location(0) vec4f{
  let o=objects[v.index];
  let kind=o.props.x;
  let diffuse=textureSample(colors,sampler1,v.uv,v.layer);
  let detail=textureSample(details,sampler1,v.uv,v.layer);
  if(diffuse.a<.44){discard;}
  let tc=detail.b;
  let p=v.world;
  let tint=mix(vec3f(1.),o.tone.rgb,tc*.77);
  let c=diffuse.rgb*tint;
  let normal=normalize(v.normal);
  let t=normalize(v.tangent.xyz);
  let b=cross(normal,t)*v.tangent.w;
  let xy=(detail.xy-.5)*1.68;
  var n=normalize(t*xy.x+b*xy.y+normal*sqrt(max(.05,1.-dot(xy,xy))));
  let l=normalize(vec3f(-.52,-.44,1.));
  let view=vec3f(u.angle.yx*u.angle.w,u.angle.z);
  let nl=dot(n,l);
  let lit=shadow(p);
  var light=vec3f(.34,.43,.63)*(.76+.32*n.z)+vec3f(1.48,1.35,1.11)*max(nl,0.)*(lit*.68+.32);
  let fall=clamp((p.z-o.place.z)*.05+.53,.45,1.);
  let facing=abs(clamp(dot(view,n),-1.,1.));
  let rim=pow(1.-facing,3.);
  let spec=pow(max(dot(n,normalize(l+view)),0.),mix(64.,9.,detail.a));
  var rgb:vec3f;
  if(kind==0.||kind==5.){
    ${unitLighting(true)}
  }else if(kind==2.||kind==7.){
    let leaf=smoothstep(.02,.12,c.g-c.r*.87);
    let green=vec3f(.76,1.14,1.13);
    rgb=(c*c*light*(.78+.43*lit)+c*vec3f(.077,.125,.141))*o.tone.rgb*mix(vec3f(1.),green,leaf);
    rgb+=vec3f(.003,.011,.02)+c*leaf*.16*lit;
  }else if(kind==8.){
    let h=(p.z-o.place.z)/o.place.w;
    let metal=select(0.,1.,(h>7.4&&h<9.1)||(h>1.&&h<2.5));
    let trim=mix(vec3f(.09,.121,.175),vec3f(.62,.38,.122),metal);
    rgb=trim*(.32+.96*max(nl,0.)+.43*lit)*(.55+c);
    if(h>9.9){rgb=c*vec3f(.19,.23,.29)*(.5+.3*lit);}
  }else{
    rgb=c*c*light*fall+vec3f(1.,.86,.6)*spec*(1.-detail.a)*.34*lit+magic(p)*(vec3f(.12)+c)*.105;
    if(kind==3.){
      rgb+=o.tone.rgb*(.008+tc*.19+rim*.081)+c*.085;
    }else if(kind==4.){
      rgb+=o.tone.rgb*(.007+tc*.24+rim*.08);
    }else if(kind==6.){
      rgb+=o.tone.rgb*(vec3f(.13+rim*.4)+c*.34);
    }else{
      rgb+=vec3f(.018,.024,.028)+c*.075;
    }
  }
  let edge=smoothstep(310.,630.,abs(p.y));
  return vec4f(mix(rgb,vec3f(.045,.12,.155),edge*.36),1.);
}
struct TerrainOut{
  @builtin(position) pos:vec4f,
  @location(0) world:vec3f,
};
@vertex fn floorVS(@location(0) p:vec3f)->TerrainOut{
  return TerrainOut(project(p),p);
}
fn tex(uv:vec2f,layer:i32)->vec3f{
  return textureSampleLevel(colors,sampler1,uv,layer,clamp(1.4-log2(u.center.w),0.,3.)).rgb;
}
fn noise(p:vec2f)->f32{
  let i=floor(p);
  let f=fract(p);
  let w=f*f*(3.-2.*f);
  let q=vec4f(0.,1.,57.,58.)+dot(i,vec2f(1.,57.));
  let v=fract(sin(q)*43758.5453);
  return mix(mix(v.x,v.y,w.x),mix(v.z,v.w,w.x),w.y);
}
@fragment fn floorFS(v:TerrainOut)->@location(0) vec4f{
  let p=v.world;
  let f=p.xy;
  let time=u.center.z;
  let n=noise(f*.027);
  let large=noise(f*.008);
  let fieldUV=clamp((f+vec2f(n*3.))/1800.+.5,vec2f(.002),vec2f(.998));
  let masks=textureSampleLevel(field,sampler1,fieldUV,0.);
  let grass=tex(vec2f(.50,0)+fract(f/vec2f(235.,451.))*vec2f(.49,.995),0);
  let earth=tex(vec2f(.50,0)+fract(f/vec2f(165.,324.))*vec2f(.49,.995),2);
  let stoneUV=fract((f+vec2f(large*4.+n*2.))/vec2f(55.,55.))*.243+.003;
  let stone=tex(stoneUV,1);
  let dotn=textureSampleLevel(details,sampler1,stoneUV,1,1.).xy-.5;
  let rock=tex(stoneUV,3);
  let road=smoothstep(.31,.84,masks.r+.10*n);
  let verge=smoothstep(.05,.39,masks.r+.05*n);
  let lit=shadow(p);
  let shade=.42+large*.55+.52*noise(f*.011+vec2f(time*.026,0.));
  let wild=vec3f(.025,.083,.115)+grass.g*vec3f(.18,.54,.39)+grass.r*vec3f(.33,.35,.16)+vec3f(.062,.091,.017)*n;
  let dirt=earth*vec3f(.51,.60,.58);
  let cobble=mix(stone*vec3f(.81,1.01,1.24)*(.73+dot(dotn,vec2f(-.52,.54)))+vec3f(.067),earth*vec3f(.57,.73,.96),.13+n*.34);
  var c=mix(wild,dirt,verge);
  c=mix(c,cobble,road);
  c=mix(c,rock*.61,smoothstep(8.,55.,p.z));
  let near=length(f);
  let core=1.-smoothstep(67.,88.,near);
  c=mix(c,stone*vec3f(.36,.55,.84),core);
  let water=1.-smoothstep(-11.,-4.,p.z);
  let eddy=noise(f*.04+time*vec2f(.2,.1));
  let shift=f.y*.48+eddy*9.+time*1.47+2.*noise(f*.16+vec2f(.12,time*.14));
  let waves=.48+.29*sin(shift+sin(f.x*.22+time))*cos(f.x*.13-time+eddy*3.)+.22*noise(f*vec2f(.045,.22)+time*.16);
  let sheen=pow(waves,7.)*smoothstep(.16,.82,eddy);
  let pool=vec3f(.01,.135,.21)+vec3f(.019,.23,.23)*(waves+large)*.53;
  c=mix(c,pool+vec3f(sheen*.43),water);
  let ambient=vec3f(.18,.27,.45)+vec3f(.97,.91,.74)*lit;
  var rgb=c*c*ambient*shade*(1.-masks.b*.65)+magic(p)*.265;
  rgb+=vec3f(.028,.11,.13)*water*waves*.52;
  let fire=vec3f(1.4,.49,.055);
  ${terrainStyle(true)}
  if(u.selected.w==1.){rgb=mix(rgb.bgr*vec3f(.96,.60,.45),vec3f(.64,.082,.012)*(waves+.25),water)+vec3f(.055,.009,.003);}
  if(u.selected.w==2.){rgb=mix(rgb*vec3f(.63,.89,1.32)+vec3f(.09,.15,.21)*shade*(1.-road),vec3f(.054,.29,.59)*waves,water);}
  let d=length(f-u.selected.xy);
  rgb+=vec3f(.1,.9,.82)*step(d,u.selected.z)*(.064+.67*smoothstep(u.selected.z-2.,u.selected.z,d));
  return vec4f(rgb,1.);
}
`
export const effects = `
struct Params {screen:vec4f,angle:vec4f,center:vec4f,selected:vec4f}
@group(0) @binding(0) var<uniform> u:Params;
@group(0) @binding(1) var atlas:texture_2d_array<f32>;
@group(0) @binding(2) var samp:sampler;
struct Out {
  @builtin(position) position:vec4f,
  @location(0) uv:vec2f,
  @location(1) color:vec4f,
  @location(2) kind:vec2f,
}
@vertex fn vs(@builtin(vertex_index) idx:u32,@location(0) rect:vec4f,@location(1) color:vec4f,@location(2) info:vec4f)->Out{
  let uv=vec2f(f32(idx&1u),f32(idx>>1u));
  var p=(uv-.5)*vec2f(rect.w,info.x);
  let cs=cos(info.y);
  let sn=sin(info.y);
  p=vec2f(p.x*cs-p.y*sn,p.x*sn+p.y*cs);
  var d=rect.xyz-u.center.xyx*vec3f(1,1,0);
  if(info.z==8.){
    // A vertical plane tangent to the orbit. The unit depth buffer hides its far side.
    let q=(uv-.5)*vec2f(rect.w,info.x);
    d+=vec3f(-sn*q.x,cs*q.x,-q.y);
    p=vec2f(0.);
  }else if(info.z<1.||info.z==7.||info.z>=10.){d+=vec3f(p,0.);p=vec2f(0.);}
  let r=dot(d.xy,vec2f(u.angle.x,-u.angle.y));
  let dep=dot(d.xy,u.angle.yx);
  let y=d.z*u.angle.w-dep*u.angle.z;
  let xy=u.screen.zw+(vec2f(r,y)+p*vec2f(1,-1))*u.screen.xy;
  let depth=.5-(dep*u.angle.w+d.z*u.angle.z)*.00031;
  let lift=select(.00015,.008,info.z==1.||info.z==2.);
  return Out(vec4f(xy,depth-lift,1.),uv,color,info.zw);
}
@fragment fn fs(v:Out)->@location(0) vec4f{
  let p=v.uv*2.-1.;
  let r=length(p);
  let x=abs(p.x);
  let y=abs(p.y);
  let a=v.color.a;
  if(v.kind.x==0.){
    let sample=textureSampleLevel(atlas,samp,v.uv,i32(v.kind.y),0.);
    return vec4f(sample.rgb*sample.rgb*v.color.rgb*sample.a*a,sample.a*a);
  }
  if(v.kind.x==1.){
    return vec4f(v.color.rgb*a*pow(max(0.,1.-r),3.),0.);
  }
  if(v.kind.x==2.){
    let ray=pow(max(0.,1.-min(x,y)*12.-max(x,y)),2.);
    return vec4f(v.color.rgb*a*(pow(max(0.,1.-r),3.)+ray),0.);
  }
  if(v.kind.x==3.){
    let pulse=pow(max(0.,1.-abs(r-.8)*6.),2.)+pow(max(0.,1.-r),3.);
    return vec4f(v.color.rgb*a*pulse,0.);
  }
  if(v.kind.x==4.){
    let b=(1.-x*x)*pow(1.-y,4.);
    return vec4f(v.color.rgb*a*b,0.);
  }
  if(v.kind.x==5.){
    let w=sin(atan2(p.y,p.x)*5.+r*15.-u.center.z*4.)*.5+.5;
    let q=max(0.,1.-abs(r-.74+w*.045)*4.);
    let b=pow(q,3.)*1.2+q*.28+max(0.,.83-r)*w*.54;
    return vec4f(v.color.rgb*a*b,.89*(1.-smoothstep(.68,.83,r)));
  }
  if(v.kind.x>=7.&&v.kind.x<=9.){
    let mask=textureSampleLevel(atlas,samp,v.uv,i32(v.kind.y),0.).r;
    if(v.kind.x==9.){
      let core=mask*mask;
      return vec4f((v.color.rgb*core+vec3f(.64)*core*core)*a,0.);
    }
    return vec4f(v.color.rgb*mask*a,0.);
  }
  if(v.kind.x==10.){
    let border=1.-smoothstep(.016,.064,abs(r-.87));
    let narrow=1.-smoothstep(.018,.05,abs(r-.72));
    let arc=smoothstep(.14,.38,abs(p.x*p.y)*2.);
    return vec4f(v.color.rgb*a*(border+.44*narrow*arc),a*border*.38);
  }
  if(v.kind.x>=11.){
    let dist=select(r,y,v.kind.x==12.);
    let border=1.-smoothstep(.01,.046,abs(dist-.96));
    let wave=1.-smoothstep(.0,.09,abs(dist-v.kind.y));
    let inner=1.-smoothstep(.95,1.,dist);
    let strength=border*.82+inner*(.08+.2*wave+.09*v.kind.y);
    return vec4f(v.color.rgb*a*strength,a*strength*.79);
  }
  let col=select(vec3f(.018,.016,.018),v.color.rgb,v.uv.x<v.kind.y&&y<.6&&x<.96);
  return vec4f(col*a,a);
}
`
export const grading = `
@group(0) @binding(0) var base:texture_2d<f32>;
@group(0) @binding(1) var blur:texture_2d<f32>;
@group(0) @binding(2) var samp:sampler;
struct V{@builtin(position) pos:vec4f,@location(0) uv:vec2f}
@vertex fn vs(@builtin(vertex_index) i:u32)->V{
  let uv=vec2f(f32((i<<1u)&2u),f32(i&2u));
  return V(vec4f(uv*vec2f(2.,-2.)+vec2f(-1,1),0,1),uv);
}
@fragment fn pre(v:V)->@location(0) vec4f{
  let d=1./vec2f(textureDimensions(base));
  var c=vec3f(0.);
  for(var i=-1;i<=1;i++){
    for(var j=-1;j<=1;j++){
      c+=max(textureSampleLevel(base,samp,v.uv+d*vec2f(f32(i),f32(j))*2.,0.).rgb-vec3f(.58),vec3f(0));
    }
  }
  return vec4f(c/9.,1.);
}
@fragment fn post(v:V)->@location(0) vec4f{
  let uv=v.uv;
  let d=1./vec2f(textureDimensions(blur));
  let pixel=1./vec2f(textureDimensions(base));
  let center=textureSampleLevel(base,samp,uv,0.).rgb;
  let nw=textureSampleLevel(base,samp,uv-pixel*.58,0.).rgb;
  let ne=textureSampleLevel(base,samp,uv+pixel*vec2f(.58,-.58),0.).rgb;
  let sw=textureSampleLevel(base,samp,uv+pixel*vec2f(-.58,.58),0.).rgb;
  let se=textureSampleLevel(base,samp,uv+pixel*.58,0.).rgb;
  let delta=abs(nw-se)+abs(ne-sw);
  let amount=smoothstep(.13,.64,dot(delta,vec3f(.23,.61,.16)));
  let c=mix(center,(nw+ne+sw+se)*.25,amount*.42);
  var b=vec3f(0.);
  for(var i=0;i<8;i++){
    let theta=f32(i)*2.3999632;
    let q=vec2f(cos(theta),sin(theta))*d*sqrt(f32(i)+.25);
    b+=textureSampleLevel(blur,samp,uv+q*1.2,0.).rgb*.066;
    b+=textureSampleLevel(blur,samp,uv+q*3.,0.).rgb*.055;
  }
  let radial=length((uv-.5)*1.43);
  let vignette=1.-smoothstep(.46,1.11,radial)*.62;
  let x=(c+b*.57)*vignette*1.18;
  let film=x*(2.51*x+vec3f(.03))/(x*(2.43*x+vec3f(.59))+vec3f(.14));
  let result=pow(max(film,vec3f(0.)),vec3f(.49));
  let atmospheric=vec3f(.05,.082,.135)*smoothstep(.7,1.,1.-uv.y)*.62;
  return vec4f(result+atmospheric,1.);
}
`
