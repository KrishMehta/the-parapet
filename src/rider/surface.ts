import { ShaderChunk, Vector3, type MeshStandardMaterial } from 'three';

/** The grazing part of the diffuse lobe is broader on skin, especially
 * in the red wavelengths. Keep the specular lobe and visibility tests
 * from the original GGX material. Works in the sun and in the viewer. */
export function skin(material: MeshStandardMaterial) {
  material.roughness = 0.493;
  material.normalScale.multiplyScalar(1.43);
  material.normalMap?.repeat.set(3.24, 2.55);
  material.customProgramCacheKey = () => 'rider-skin';
  material.onBeforeCompile = shader => {
    shader.uniforms.rainfall = riderRain;
    shader.uniforms.wetTime = elapsed;
    const lights = ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * diffuseBRDF',
      `float incidence = dot(geometryNormal,directLight.direction);
      vec3 spread = vec3(.29,.17,.11);
      vec3 transmitted = max(vec3(0.),incidence+spread)/(1.+spread);
      vec3 skinLight = mix(irradiance,transmitted*directLight.color,.56);
      reflectedLight.directDiffuse += skinLight * diffuseBRDF`
    );
    // Use the overall outline of the head for transmission. A tiny
    // concavity at the lips or between the teeth is not a silhouette.
    shader.vertexShader =
      'varying vec3 cranium;\nvarying vec3 woven;\n' +
      shader.vertexShader.replace(
        '#include <skinnormal_vertex>',
        `
        #include <skinnormal_vertex>
        woven=position;
        vec3 radial=(position-vec3(0.,1.622,-.043))*vec3(1.36,.82,1.);
        cranium=normalMatrix*mat3(skinMatrix)*radial;
      `
      );
    shader.fragmentShader =
      droplets + 'varying vec3 cranium;\n' +
      shader.fragmentShader
        .replace('#include <lights_physical_pars_fragment>', lights)
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        // The face UVs run from temple to temple along v, hairline to
        // jaw along u. Slightly glossier lips, T-zone and lower lids.
        vec2 p = (vMapUv-vec2(.428,.419))*vec2(1.,1.5);
        vec2 eye = vec2(p.x-.017,abs(p.y)-.125);
        float lid = 1.-smoothstep(.005,.040,length(eye*vec2(1.,.48)));
        float lips = 1.-smoothstep(.027,.061,length((p-vec2(.28,0.))*vec2(1.,.43)));
        float face = 1.-smoothstep(.23,.47,length(p-vec2(.08,0.)));
        float t = 1.-smoothstep(.015,.12,length(vec2(.43*(p.x-.08),p.y)));
        roughnessFactor += .058*(1.-face)-.045*t-.039*lips-.057*lid;
        roughnessFactor -= rainfall * (.058*face+.039*t);
        vec3 pigment=diffuseColor.rgb;
        float blush=dot(pigment,vec3(.24,.65,.11));
        // Retain the darker vermilion edge in each individual albedo.
        diffuseColor.rgb=mix(pigment,vec3(blush),.092*lips+.032*rainfall);
        diffuseColor.rgb*=1.-.11*lid;
        roughnessFactor += .03*(1.-smoothstep(.08,.32,dot(diffuseColor.rgb,vec3(.25,.6,.15))));
      `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        #include <normal_fragment_maps>
        // Use the fine relief of expression lines beneath the PBR pores.
        // Derivatives are bounded at seams and fade out in the distance.
        float detail = dot(sampledDiffuseColor.rgb,vec3(.26,.54,.20));
        vec2 slope = clamp(vec2(dFdx(detail),dFdy(detail)),vec2(-.11),vec2(.11));
        float proximity = 1.-smoothstep(1.75,3.35,length(vViewPosition));
        // Keep pore relief on the surface under grazing light, even
        // where two adjacent fragments have nearly identical albedo.
        normal=normalize(normal-vec3(slope,0.)*.84*proximity*face);
      `
        )
        .replace(
          '#include <opaque_fragment>',
          `
        // A soft sheen on vellus hairs as the silhouette approaches grazing.
        float grazing = pow(1.-saturate(dot(geometryViewDir,normal)),2.65);
        vec3 headNormal=normalize(cranium);
        float edge=1.-smoothstep(.12,.68,dot(headNormal,geometryViewDir));
        grazing*=edge;
        vec3 fuzz = sqrt(max(vec3(0.),totalDiffuse))*vec3(.19,.16,.14)*grazing;
        // Thin skin and peach fuzz admit a narrow band of backlight.
        #if NUM_DIR_LIGHTS > 0
          vec3 sun = directionalLights[0].direction;
          float toward = smoothstep(-.20,.49,dot(normal,sun));
          float spect = smoothstep(.44,.92,-dot(geometryViewDir,sun));
          fuzz += vec3(.151,.083,.032)*directionalLights[0].color*grazing*toward*spect;
        #endif
        outgoingLight = totalDiffuse + totalSpecular * .683 + totalEmissiveRadiance + fuzz;
        if (rainfall>.045 && proximity>0.) {
          outgoingLight = glass(outgoingLight, .55*face, proximity, 1.34);
        }
        #include <opaque_fragment>
      `
        );
  };
}

export const riderRain = { value: 1 };
const elapsed = { value: 0 };

export function setRiderRain(amount: number, time = 0) {
  riderRain.value = Math.min(1, Math.max(0, amount));
  elapsed.value = time;
}

/** Work in the bind pose. Droplets stay attached to the same skin, grain
 * and stitching as the rider bends. One in five grows heavy enough to run. */
const droplets = /* glsl */ `
  uniform float rainfall;
  uniform float wetTime;
  varying vec3 woven;

  vec3 glass(vec3 color, float exposure, float proximity, float scale) {
    vec3 p = woven * vec3(99., 63., 98.) * scale;
    vec3 cell = fract(floor(p)*vec3(.1031,.103,.0973));
    cell += dot(cell,cell.yxz+19.19);
    vec3 seed = fract((cell.xxy+cell.yzz)*cell.zyx);
    float age = fract(seed.x + wetTime * (.26 + .34 * seed.z));
    float loosen = smoothstep(.76,.92,age) * step(.81,seed.y);
    float fresh = smoothstep(.0,.14,age)*(1.-smoothstep(.85,1.,age));
    vec3 local = fract(p)-.5;
    local.xz -= .42*(seed.yz-.50);
    local.y += (.32*loosen-.14) + .18*seed.x;
    float lengthen = 1.+.35*seed.y+1.24*loosen;
    float radius = (.084+.169*seed.z*seed.z)*mix(.42,1.,fresh);
    float h = length(local*vec3(1.,1.54/lengthen,1.)) / radius;
    vec2 slope = vec2(dFdx(h),dFdy(h));
    float blur = max(.035,length(slope));
    float mask = (1.-smoothstep(1.-blur,1.+blur,h))*(1.-smoothstep(.48,1.72,blur));
    // A bead reflects the bright sky at its crown, with a narrower
    // refracted caustic on the far side. Retain the pigment underneath.
    vec2 n = slope * min(h,1.) / blur;
    vec2 spot = (n-vec2(.25,.42))*vec2(1.,1.34);
    vec2 ring = (n+vec2(.18,.68))*vec2(.79,1.36);
    float highlight = exp2(-11.*dot(spot,spot));
    float crescent = exp2(-6.*dot(ring,ring));
    vec3 shimmer = vec3(.78,.9,1.)*(.77*highlight+.22*crescent+.021);
    vec3 meniscus = color*(.62+.29*smoothstep(.36,.81,h)) + shimmer;
    return mix(color,meniscus,exposure*proximity*rainfall*mask*fresh);
  }
`;

/** The two hand meshes share the same topology in slightly different
 * proportions. Convert both to millimetres on the small pattern before
 * modelling translucent nails, flexion lines and pressure at the knuckles. */
const hands = /* glsl */ `
  uniform float broadPalm;
  uniform float bearing;

  float fineLine(float p, float width) {
    float aa = max(.0001, .58*fwidth(p));
    return (1.-smoothstep(width-aa,width+aa,abs(p)))*min(1.,width/aa);
  }

  void fingertip(inout vec3 color, inout float roughness) {
    vec3 p = vec3(abs(woven.x)-.4174-.018*broadPalm, woven.y-.8981, woven.z);
    p = p*mix(1000.,904.,broadPalm)+vec3(417.4,898.1,0.);
    bool thumb = p.z < -37.;
    vec3 bed;
    if (thumb) bed = vec3(402.5,804.6,5.97);
    else if (p.z< -9.) bed=vec3(-18.1,745.7,5.79);
    else if (p.z<10.) bed=vec3(1.2,737.6,6.08);
    else if (p.z<28.) bed=vec3(20.3,749.5,5.73);
    else bed=vec3(35.1,778.9,4.03);
    float along = p.y-bed.y;
    float across = (thumb ? p.x-.215*along : p.z)-bed.x;
    vec2 q = vec2(across/bed.z, along/(1.38*bed.z));
    float outer = thumb ? 1.-smoothstep(-65.,-61.,p.z) : smoothstep(447.,452.,p.x);
    if (!thumb && p.z>28.) outer=smoothstep(438.,442.,p.x);
    // A squarish free edge and the shallower arc of the cuticle.
    float d = length(max(abs(q+vec2(0.,.12*q.x*q.x))-vec2(.45,.49),0.))-.48;
    float aa = max(.04,.45*fwidth(d));
    float nail = outer*(1.-smoothstep(-aa,aa,d));
    float fold = outer*fineLine(d-.075,.078);
    float tip = 1.-smoothstep(3.,15.,along);
    float joint = thumb ? 823. : 818. + 1.6*cos(p.z*.15);
    float distance = p.y-joint + .087*across*across;
    float knuckle = smoothstep(.0,.86,1.-abs(distance)*.056);
    float crease = fineLine(distance,.41) + .59*fineLine(distance-2.35,.25)
                 + .48*fineLine(distance+1.64,.24);
    float folded = fineLine(along-12.4+across*across*.047,.32);
    float centre = 1.-smoothstep(3.,8.6,abs(across));
    float tendon = .5+.5*cos(.331*p.z - .03*p.y + .21*sin(p.y*.24));
    float back = (1.-smoothstep(.0,47.,abs(p.y-842.))) * smoothstep(431.,449.,p.x);
    float blush = .46*tip+.48*knuckle+.18*centre;
    color *= 1.+back*(.106*tendon-.072);
    color *= mix(vec3(1.),vec3(.908,1.05,1.101),bearing*(.68*knuckle+.88*tip));
    color *= mix(vec3(.98,1.,1.),vec3(1.04,.77,.75),clamp(blush,0.,1.));
    color *= 1.-.31*fold-.19*centre*min(1.,crease+folded);
    float rim = 1.-smoothstep(-.91,-.67,q.y-.184*q.x*q.x);
    float moon = smoothstep(.53,.88,q.y-.184*q.x*q.x);
    vec3 plate = mix(color, vec3(.46,.255,.189), .29);
    plate = mix(plate,vec3(.59,.45,.362),.56*rim+.22*moon);
    color = mix(color,plate,nail);
    roughness=mix(roughness,.303,nail);
  }
`;

/** Saddle stitches sit between the burnished edge and a dark pricking
 * groove. Derivatives keep the thread continuous as it recedes. */
const stitching = /* glsl */ `
  void seam(inout vec3 color, inout float roughness, vec2 uv, vec2 steps, vec3 pigment) {
    float t = uv.x*steps.x;
    float y = uv.y*steps.y;
    float blur = fwidth(t);
    float dim = 1.-smoothstep(.38,1.54,blur);
    float groove = fineLine(y,.28);
    float thread = fineLine(y-.16*(fract(t)-.5),.103);
    float hole = fineLine(y,.17) * (1.-smoothstep(.09,.205,abs(fract(t+.5)-.5)));
    float raised = 1.-smoothstep(.292,.448,abs(fract(t)-.5));
    color *= 1.-dim*(.46*groove+.32*hole);
    color = mix(color,pigment,thread*dim*raised*.74);
    roughness += thread*.13*dim;
  }

  void tooled(inout vec3 color, inout float roughness, vec2 st, bool brown) {
    vec3 thread = vec3(.164,.111,.062);
    bool belt = st.y>.5 && st.y<.547 && st.x<.5;
    if(belt) {
      seam(color,roughness,vec2(st.x,abs(st.y-.523)-.0105),vec2(130.,104.),thread);
    }
    if (st.y>.754 && st.x>.25 && st.x<.5 && woven.y<.452) {
      // Burnished leather guards at the toes and up the shins. Fine
      // perforation beside the piping distinguishes the smooth pair.
      bool toe = woven.z<-.097 || (woven.y<.109 && woven.z<-.02);
      vec2 uv = toe ? st : st.yx;
      float edge = toe ? st.y-.963 : abs(st.x-.375)-.103;
      seam(color,roughness,vec2(uv.x,edge),toe ? vec2(182.,55.) : vec2(233.,101.),thread);
      float inlay = fineLine(edge+(toe ? .028 : .012),toe ? .0026 : .0017);
      color = mix(color,brown ? vec3(.21,.087,.043) : vec3(.055,.056,.058),inlay*.66);
      if (brown && toe) {
        float holes = fineLine(edge+.053,.007)*fineLine(fract(st.x*114.)-.5,.165);
        color *= 1.-.77*holes;
        roughness += .16*holes;
      }
    }
    // Curved plates at the wrists and forearms use full atlas quarters.
    bool panel = st.x<.50 && st.y<.50;
    if(panel && woven.y>.807 && woven.y<1.128 && abs(woven.x)>.317) {
      bool cuff = woven.y>.851 && woven.y<.895 && abs(woven.x)<.446 && st.y>.409;
      if (cuff) {
        float rolled = smoothstep(.435,.477,st.y);
        color = mix(color,vec3(.025,.016,.015),rolled*.51);
        roughness += .073*rolled;
        seam(color,roughness,vec2(st.x,st.y-.462),vec2(76.,18.),thread);
        return;
      }
      bool hand = woven.y<.903 && abs(woven.x)>.427;
      if(hand) {
        seam(color,roughness,vec2(st.y,abs(st.x-.25)-.219),vec2(25.,23.),thread);
      } else if (woven.y>.906) {
        seam(color,roughness,vec2(st.y,abs(st.x-.25)-.232),vec2(63.,47.),thread);
      }
    }
  }
`;

/** Clothes, hands and forearms use one atlas and one draw per garment.
 * Separate their response to the environment in the same material. */
export function trainingKit(
  material: MeshStandardMaterial, firstPerson = { value: 0 }, broad = false, bearing = { value: 0 },
  shoulders = [new Vector3(), new Vector3()]
) {
  material.customProgramCacheKey = () => 'rider-kit';
  material.onBeforeCompile = shader => {
    shader.uniforms.firstPerson = firstPerson;
    shader.uniforms.shoulderL = { value: shoulders[0] };
    shader.uniforms.shoulderR = { value: shoulders[1] };
    shader.uniforms.rainfall = riderRain;
    shader.uniforms.wetTime = elapsed;
    shader.uniforms.bearing = bearing;
    shader.uniforms.broadPalm = { value: Number(broad) };
    // Project near cloth away from the lens as the rider looks around.
    // Taper along each sleeve and shin in bind space so the fingers and
    // entire footprint keep their world position in either view.
    shader.vertexShader = 'uniform float firstPerson;\nuniform vec3 shoulderL, shoulderR;\nvarying vec3 woven;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n woven = position;')
      .replace('#include <project_vertex>', ShaderChunk.project_vertex.replace(
        'gl_Position =', `
        #ifdef USE_SKINNING
          if (firstPerson > .5) {
            float lateral = modelViewMatrix[2].x;
            float forward = modelViewMatrix[0].x;
            float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
            float sleeve = max(step(.271, abs(position.x)), step(1.04, position.y));
            float arm = (abs(position.x) - .18) * .411 + (1.424 - position.y) * .911;
            float leg = .33 * smoothstep(.15, .463, position.y) + .67 * smoothstep(.435, .907, position.y);
            float fabric = mix(leg, 1. - smoothstep(.086, .499, arm), sleeve);
            vec2 knee = vec2(.69 * aspect * lateral, -.72 * abs(forward) - .105);
            vec2 lens = vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
            // Let the shoulder determine where the sleeve enters the frame.
            // Side glances otherwise stretch one cuff across the whole image.
            vec3 joint = mix(shoulderL, shoulderR, step(0.,position.x));
            vec3 eye = (modelViewMatrix * vec4(joint,1.)).xyz;
            float tilt = smoothstep(.44,.9,modelViewMatrix[1].z);
            float behind = mix(1.,forward,tilt);
            vec2 dir = (eye.xy + vec2(.183*lateral,-.28*behind)) * lens;
            dir *= inversesqrt(dot(dir,dir) + .004);
            float extent = dot(abs(dir),vec2(max(.15,-eye.z+.084)));
            float reach = max(0.,extent - dot(dir,eye.xy*lens));
            vec2 elbow = dir*.89*reach/lens + .18*vec2(aspect*lateral,-behind);
            float straight = smoothstep(.74,1.,forward);
            elbow = mix(elbow,vec2(.59*aspect*lateral,-.67*forward),straight);
            mvPosition.xy += fabric * mix(knee,elbow,sleeve);
            // Push only the cut ends toward the near plane, past the
            // projected frame. Hands and soles have zero fabric weight.
            float guard = smoothstep(mix(.63,.33,sleeve),mix(.965,.6,sleeve),fabric);
            vec2 extentXY = abs(mvPosition.xy) * lens;
            float boundary = -max(extentXY.x,extentXY.y)*.926;
            mvPosition.z = mix(mvPosition.z,max(mvPosition.z,boundary),guard);
          }
        #endif
        gl_Position =`
      ));
    shader.fragmentShader = droplets + hands + stitching + shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        vec2 st = vMapUv;
        float matte = step(.5,st.x)*step(st.x,.75)*step(.25,st.y)*step(st.y,.5);
        float uncovered = matte*step(.65,woven.y)*smoothstep(.039,.134,vColor.r);
        float leather = step(st.x,.5)*step(st.y,.5)
                      + step(.75,st.x)*step(.25,st.y)*step(st.y,.5);
        float wool = step(.5,st.x)*step(st.x,.75)*step(st.y,.25);
        float near = 1.-smoothstep(.65,2.17,length(vViewPosition));
        if (near>0.) {
          if (uncovered>.54 && abs(woven.x)>.37 && woven.y<.922) fingertip(diffuseColor.rgb,roughnessFactor);
          else tooled(diffuseColor.rgb,roughnessFactor,st,vColor.r>1.89*vColor.b);
        }
        roughnessFactor *= 1. - rainfall*(.145+.219*leather+.126*uncovered);
      `
    ).replace(
      '#include <opaque_fragment>',
      `
        // Soft skylight through the outer layers of exposed skin.
        // Ink sits below that surface, so the sheen crosses it intact.
        float elevation = inverseTransformDirection(normal,viewMatrix).y;
        vec3 wrap = vec3(.146,.151,.173)*diffuseColor.rgb*(.84+.32*elevation);
        vec3 flesh = totalDiffuse*vec3(.661,.741,.832) + .59*totalSpecular + .41*wrap;
        // The oiled grain and knit pick up the cool overcast sky. The
        // grain is stronger on high, wet points of the shoulder panels.
        float grazing = pow(1.-abs(clamp(dot(normal,geometryViewDir),-1.,1.)),2.);
        float wet = 1.-smoothstep(.21,.63,roughnessFactor);
        vec3 overcast = vec3(.9,.95,1.)*(.002+.009*grazing);
        vec3 cloth = totalDiffuse*(1.+.24*leather+.21*wool)
                     + totalSpecular*(1.+.91*leather*(.4+wet))
                     + overcast*(.46*wool+leather*(.61+wet));
        outgoingLight = mix(cloth,flesh,uncovered)+totalEmissiveRadiance;
        if (rainfall > .045 && near > 0.) {
          outgoingLight = glass(outgoingLight, .66+.34*elevation, near, 1.);
        }
        #include <opaque_fragment>
      `
    );
  };
}

/** Each eye is a curved cap fitted to the surrounding lids. The gaze
 * deforms the cap normals so a reflection travels across the iris
 * independently of the pigment below it. */
export function cornea(material: MeshStandardMaterial) {
  material.roughness = 0.203;
  material.customProgramCacheKey = () => 'rider-cornea';
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        vec2 centre = vMapUv.x<vMapUv.y ? vec2(.291,.709) : vec2(.709,.291);
        vec2 disc = (vMapUv-centre)/.127;
        float radial = length(disc);
        float iris = 1.-smoothstep(.94,1.05,radial);
        // The sclera is off-white. An optically deeper iris catches
        // more of the sky through its lower half, beneath the upper lid.
        float shade = .92-.218*smoothstep(1.02,1.66,radial);
        float rim = smoothstep(.77,.98,radial);
        float light = (1.89 + .92*disc.y)*(1.-.39*rim);
        diffuseColor.rgb *= mix(vec3(1.48,1.13,.87)*shade,vec3(1.06,1.,.8)*light,iris);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.24,.65,.11))),.192*iris);
      `
      )
      .replace(
        '#include <opaque_fragment>',
        `
        vec3 glance = reflect(-geometryViewDir,normal);
        // A narrow break in the clouds and a broad cool sky reflection.
        vec3 skylight = inverseTransformDirection(glance,viewMatrix);
        float sky = smoothstep(-.24,.42,skylight.y);
        // A long skylight and two bright openings between peaks. Integrate
        // the reflection over each pixel so a catchlight stays steady on
        // a moving eye rather than popping in and out at full length.
        vec2 pixel = fwidth(skylight.xy);
        float footprint = min(.5,dot(pixel,pixel)*.073);
        vec2 a = (skylight.xy-vec2(-.577,-.118))*vec2(.84,1.48);
        vec2 b = (skylight.xy-vec2(-.21,-.082))*vec2(1.08,1.64);
        float spot = .91*exp(-dot(a,a)/(.0084+footprint))/(1.+footprint/.0084)
                   + .18*exp(-dot(b,b)/(.011+footprint))/(1.+footprint/.011);
        float opening=smoothstep(.27,.73,skylight.z);
        float dawn=exp(-pow(abs(skylight.y+.017)*5.,2.))*opening;
        float wet=mix(.21,1.,iris);
        float broad=mix(.74,.43,iris);
        vec3 reflection=(vec3(.022,.025,.031)*sky + vec3(.014,.013,.012)*dawn)*broad
                      + vec3(1.31,1.27,1.22)*spot*opening;
        // Soft ambient light scattered through the aqueous layer tints
        // the dark pupil, strongest where it reflects the sky above.
        reflection += vec3(.005,.0045,.0041)*iris*(.75+.25*sky);
        // Light diffuses through the sclera. A small fraction also
        // reaches the lower lid when the eye is in shadow.
        vec3 whiteBounce=diffuseColor.rgb*vec3(.156,.126,.098)*(1.-iris);
        outgoingLight = totalDiffuse + whiteBounce + min(totalSpecular,vec3(.083))*.35 + wet*reflection;
        #include <opaque_fragment>
      `
      );
  };
}
