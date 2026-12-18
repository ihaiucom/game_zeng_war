// Shared fragment math for guards and enemies. Keep the lighting in scene
// space, before bloom and filmic grading, on both rendering backends.
export function unitLighting(webgpu) {
  const scalar = webgpu ? 'let' : 'float'
  const vector = webgpu ? 'let' : 'vec3'
  const v = webgpu ? 'vec3f' : 'vec3'
  const tone = webgpu ? 'o.tone.rgb' : 'tintColor.rgb'
  const chill = webgpu ? 'o.props.y' : 'instanceProps.y'
  return `
    // Keep painted shadows and texture variation underneath the team dye.
    ${scalar} value=dot(diffuse.rgb,${v}(.25,.60,.15));
    ${vector} pigment=max(diffuse.rgb*1.28-${v}(value*.28),${v}(0.));
    ${vector} dye=${v}(.14)+${tone}*.39;
    ${vector} paint=mix(pigment,mix(diffuse.rgb,${v}(value),.24)*dye,tc);

    // A warm camera fill follows the orbit, strongest on backlit faces.
    ${scalar} fill=facing*(1.-.65*max(nl,0.));
    ${vector} bounce=light+${v}(.52,.42,.31)*fill;
    rgb=paint*paint*bounce*fall+paint*.082;
    rgb+=${v}(1.,.88,.67)*spec*(1.-detail.a)*.5*lit;
    rgb+=magic(p)*(${v}(.12)+paint)*.105;
    rgb+=dye*dye*(tc*(.026+.16*value)+rim*.31)+${v}(.04,.05,.07)*rim;

    // Roll off all three channels together so bright cloth retains its hue.
    ${scalar} peak=max(max(rgb.r,rgb.g),rgb.b);
    rgb/=1.+.44*max(peak-.55,0.);
    if(kind==5.){
      ${scalar} ice=.31+dot(rgb,${v}(.30,.56,.14))+rim*.32;
      rgb=mix(rgb,${v}(.075,.66,1.28)*ice,${chill});
    }`
}
