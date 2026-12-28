// The only painted surface is the top of the inlaid stone table. Everything
// beyond the brass rim uses the local terrain materials and real MDX props.
export const groundFragment = `
in vec3 world;
out vec4 pixelColor;
uniform sampler2D field;
uniform sampler2DArray colors;
uniform sampler2DShadow shadows;
void main(){
  vec2 f=world.xy, a=abs(f);
  float t=center.z;
  float r=max(a.x,a.y);
  vec2 sun=(f+vec2(.52,.44)*world.z)/1840.+.5;
  float shade=texture(shadows,vec3(sun,.797-world.z*.0034));
  vec3 c;
  if(r<=320.){
    // Calibrate the slab corners to 8x8 in world space, before projection.
    vec2 uv=vec2(768.+f.x*(1.102+.00006*f.y),476.+f.y*(1.074+.000062*f.y));
    vec3 tile=texture(field,uv/vec2(1536.,1024.)).rgb;
    c=tile*vec3(.94,.98,1.03);
    vec2 edge=abs(fract(f/80.)-.5)*80.;
    float bevel=max(edge.x,edge.y);
    c*=1.-.34*smoothstep(38.8,40.,bevel);
    c+=vec3(.14,.13,.09)*(1.-smoothstep(0.,.8,abs(fract(f.y/80.)*80.-2.)));
    c=mix(c,vec3(.93,.74,.38),.68*(1.-smoothstep(.3,1.6,a.y)));
    c+=vec3(.015,.071,.12)*smoothstep(210.,320.,f.y);
    if(selected.y>0.)c+=smoothstep(0.,8.,f.y)*vec3(.018,.125,.145);
  }else{
    vec2 uv=fract(f/174.)*.243+.003;
    vec3 stone=textureLod(colors,vec3(uv,1.),1.).rgb;
    vec3 rock=textureLod(colors,vec3(uv,3.),1.).rgb;
    vec3 moss=textureLod(colors,vec3(vec2(.50,0.)+fract(f/vec2(202.,395.))*vec2(.49,.995),0.),1.).rgb;
    float noise=moss.g*.6+stone.g*.4;
    c=(.23+stone*.82)*vec3(.92,1.,1.02);
    if(r<344.) {
      float inset=min(r-320.,344.-r);
      float along=a.x>a.y?f.y:f.x;
      float jewel=abs(fract(along/80.+.5)-.5)*80.+abs(r-332.);
      float gold=(inset<4.||abs(inset-7.)<.88||jewel<7.)?1.:0.;
      c=mix(vec3(.14,.235,.26),vec3(.87,.73,.47),gold)*(.63+.71*noise);
      if(jewel<4.)c=vec3(.34,.92,1.);
      if(inset<1.)c*=.54;
    }else if(r<401.) {
      float ledge=fract((r-344.)/14.);
      float grout=abs(fract((a.x>a.y?f.y:f.x)/67.)-.5);
      c=mix(c,vec3(.33,.40,.46),.45)*(.78+.17*ledge);
      if(abs(fract((r-344.)/14.)-.03)<.015)c+=vec3(.22,.17,.072);
      if(ledge<.12||grout>.489)c*=.57;
      if(ledge>.92)c+=vec3(.16,.13,.09);
    }else{
      float path=1.-smoothstep(53.,82.,min(a.x,a.y)+noise*21.);
      vec3 lawn=vec3(.065,.18,.17)+moss.g*vec3(.41,.69,.29)+rock*.11;
      c=mix(lawn,c*.82,max(path,1.-smoothstep(405.,465.,r+noise*40.)));
      if(r>462.&&r<578.&&path<.1){
        float ripple=sin(f.y*.39+t*1.75+sin(f.x*.06)*1.7+noise*6.);
        float wave=sin(f.x*.083+f.y*.1-t*.82+ripple*.3+stone.b);
        vec3 water=vec3(.022,.245,.31)+vec3(.052,.26,.245)*(.34+noise+.22*wave);
        water+=vec3(.21,.26,.24)*smoothstep(1.69,2.,wave+ripple);
        c=mix(c,water,
          smoothstep(462.,479.,r+12.*noise)*(1.-smoothstep(558.,578.,r+19.*noise)));
      }
    }
  }
  vec2 fire=a-vec2(367.,226.);
  float glow=1./(1.+dot(fire,fire)*.00029);
  float sunbeam=.5+.5*sin(.008*(f.x-f.y)+.4*sin(t*.31));
  c*=vec3(1.05,1.,.96)*(.91+.12*sunbeam);
  vec3 rgb=c*c*(.36+.56*c*c)*(.48+.52*shade);
  rgb+=vec3(1.,.31,.048)*(.34+.05*sin(t*8.+a.y*.035))*glow*glow;
  rgb=mix(rgb,vec3(.034,.105,.134),smoothstep(470.,1100.,r)*.68);
  // selected.zw = hovered board index and attack range. Use the same
  // max-axis distance as battle.js, with the perimeter half a cell out.
  if(selected.z>=0. && r<320.){
    vec2 origin=(vec2(mod(selected.z,8.),floor(selected.z/8.))-3.5)*80.;
    vec2 delta=abs(f-origin);
    float d=max(delta.x,delta.y);
    float reach=40.+80.*selected.w;
    if(d<40.){
      vec3 tint=selected.w>0.?vec3(1.,.52,.065):vec3(1.,.055,.021);
      float line=1.-smoothstep(1.,3.8,abs(d-36.));
      rgb+=tint*(.19+.34*smoothstep(20.,40.,d)+line*.95);
    }else if(d<reach){
      vec2 edge=abs(fract(f/80.)-.5)*80.;
      float inset=40.-max(edge.x,edge.y);
      float rim=min(reach-d,320.-r);
      float grid=1.-smoothstep(.5,2.6,abs(inset-3.));
      float line=1.-smoothstep(1.,4.,abs(rim-3.));
      float light=.094+.12*grid+.16*(1.-smoothstep(0.,15.,rim));
      rgb+=vec3(.008,.82,.91)*light*smoothstep(0.,2.,inset)+vec3(.18,.92,.81)*line*.72;
    }
  }
  pixelColor=vec4(rgb,1.);
}`
export const mobilePost = `
in vec2 uv;
out vec4 pixelColor;
uniform sampler2D base;
void main(){
  vec3 x=texture(base,uv).rgb*1.16;
  x*=1.-.5*smoothstep(.36,.74,length(uv-.5));
  pixelColor=vec4(sqrt(clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.)),1.);
}`

export function landscape({ stone, models }) {
  const verts = [],
    faces = [],
    objects = []
  function quad(a, b, c, d) {
    const i = verts.length / 3
    verts.push(...a, ...b, ...c, ...d)
    faces.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  function rim(r, z) {
    return [
      [-r, -r, z],
      [r, -r, z],
      [r, r, z],
      [-r, r, z],
    ]
  }
  let before = rim(320, 0)
  quad(...before)
  function band(r, z) {
    const next = rim(r, z)
    for (let i = 0; i < 4; i++) quad(before[i], before[(i + 1) % 4], next[(i + 1) % 4], next[i])
    before = next
  }
  band(324, 3)
  band(341, 3)
  band(344, 0)
  for (let i = 0; i < 4; i++) {
    band(344.2 + i * 14, -7 * (i + 1))
    band(358 + i * 14, -7 * (i + 1))
  }
  band(460, -28)
  band(476, -40)
  band(566, -40)
  band(581, -28)
  band(2500, -28)

  const ivory = [1.19, 1.03, 0.83],
    leaf = [0.84, 1, 0.85],
    aqua = [0.13, 0.91, 1.5]
  function place(key, x, y, z, h, angle = 0, color = ivory, tag = 1) {
    const m = models[key]
    const size = h / m.size[2]
    objects.push([key, x, y, z - size * m.min[2], angle, size / (m.scale || 1), color, tag])
  }
  let seed = 2031
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (const s of [-1, 1]) {
    for (const y of [-226, 226]) {
      objects.push(['plinth', s * 367, y, -16, 0, 0.93, ivory, 8])
      place('brazier', s * 367, y, -7, 43)
      place('column', s * 412, y, -30, 100)
      place('crystal', s * 412, y, 66, 47, 0, aqua, 6)
    }
    place('lion', s * 385, -354, -20, 112, 1.57 + s * 0.48)
    place('banner', s * 387, -282, -20, 138, 1.6, aqua, 3)
    place('banner', s * 436, 36, -30, 145, 1.6, aqua, 3)
    place('arch', s * 229, -467, -30, 133, Math.PI / 2)
    place('arch', s * 480, 0, -33, 160)
    for (let i = 0; i < 10; i++) {
      const sign = i % 2 ? 1 : -1
      const y = sign * (88 + i * 32),
        x = s * (398 + rand() * 44)
      place('bush', x, y, -33, 35 + rand() * 17, rand() * 6, leaf, 2)
      place('flowers', x - s * 13, y + 15, -29, 29, rand() * 6, leaf, 2)
      place('rock', x + s * 24, y + 22, -35, 38, rand() * 6)
      place('grass', x - s * 7, y - 16, -32, 26, rand() * 6, leaf, 2)
    }
    for (let i = 0; i < 100; i++) {
      const d = 600 + rand() * 280
      const u = rand() * 1640 - 820
      const x = i % 2 ? s * d : u,
        y = i % 2 ? u : s * d
      place(i % 3 ? 'tree' : 'pine', x, y, -56, 117 + rand() * 165, rand() * 6, leaf, 2)
    }
    for (let i = 0; i < 28; i++) {
      const d = 439 + rand() * 50
      const u = rand() * 710 - 355
      if (i % 3 || Math.abs(u) > 104)
        place(
          i % 5 === 1 ? 'rock' : 'bush',
          i % 3 ? s * d : u,
          i % 3 ? u : s * d,
          -39,
          32 + rand() * 45,
          rand() * 6,
          leaf,
          2
        )
    }
    for (let i = 0; i < 8; i++) {
      const y = (i - 4) * 111
      place('crystal', s * (561 + rand() * 36), y, -36, 37 + rand() * 68, rand() * 6, aqua, 6)
    }
  }
  objects.push(['plinth', 0, -455, -28, 1, 1.95, ivory, 8])
  objects.push(['plinth', 0, -455, -10, 1, 1.42, ivory, 8])
  place('crystal', 0, -455, 5, 104, 0.7, aqua, 6)
  return { canvas: stone, verts: new Float32Array(verts), faces: new Uint32Array(faces), objects }
}
