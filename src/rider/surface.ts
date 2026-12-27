import { ShaderChunk, type MeshStandardMaterial } from 'three';

/** The grazing part of the diffuse lobe is broader on skin, especially
 * in the red wavelengths. Keep the specular lobe and visibility tests
 * from the original GGX material. Works in the sun and in the viewer. */
export function skin(material: MeshStandardMaterial) {
  material.roughness = 0.493;
  material.normalScale.multiplyScalar(1.43);
  material.normalMap?.repeat.set(3.24, 2.55);
  material.customProgramCacheKey = () => 'rider-skin';
  material.onBeforeCompile = shader => {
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
      'varying vec3 cranium;\n' +
      shader.vertexShader.replace(
        '#include <skinnormal_vertex>',
        `
        #include <skinnormal_vertex>
        vec3 radial=(position-vec3(0.,1.622,-.043))*vec3(1.36,.82,1.);
        cranium=normalMatrix*mat3(skinMatrix)*radial;
      `
      );
    shader.fragmentShader =
      'varying vec3 cranium;\n' +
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
        vec3 pigment=diffuseColor.rgb;
        float blush=dot(pigment,vec3(.24,.65,.11));
        // Retain the darker vermilion edge in each individual albedo.
        diffuseColor.rgb=mix(pigment,vec3(blush),.092*lips);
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
        #include <opaque_fragment>
      `
        );
  };
}

const rain = { value: 1 };

export function setRiderRain(amount: number) {
  rain.value = Math.min(1, Math.max(0, amount));
}

/** Sample droplets in the bind pose so they travel with the skin.
 * Only a few millimetres of each cell intersect the surface. */
const droplets = /* glsl */ `
  uniform float rainfall;
  varying vec3 woven;
  vec3 bead(vec3 p) {
    vec3 cell = fract(floor(p)*vec3(.1031,.103,.0973));
    cell += dot(cell,cell.yxz+19.19);
    vec3 seed = fract((cell.xxy+cell.yzz)*cell.zyx);
    vec3 delta = fract(p)-.5-.47*(seed-.5);
    float radial = length(delta) / (.132+.115*seed.x);
    vec2 d = vec2(dFdx(radial), dFdy(radial));
    float blur = max(.04,length(d));
    float cover = 1.-smoothstep(1.-blur,1.+blur,radial);
    vec2 q = d * min(1.,radial) / blur;
    vec2 glint = (q-vec2(-.32,.37))*vec2(1.05,1.38);
    float spec = exp2(-9.2*dot(glint,glint));
    float rim = smoothstep(.46,.88,radial) * (.36-.32*q.y);
    return vec3(cover,rim,spec)*(1.-smoothstep(.25,1.38,blur));
  }
`;

/** Clothes, hands and forearms use one atlas and one draw per garment.
 * Separate their response to the environment in the same material. */
export function trainingKit(material: MeshStandardMaterial, firstPerson = { value: 0 }) {
  material.customProgramCacheKey = () => 'rider-kit';
  material.onBeforeCompile = shader => {
    shader.uniforms.firstPerson = firstPerson;
    shader.uniforms.rainfall = rain;
    // Project near cloth away from the lens as the rider looks around.
    // Taper along each sleeve and shin in bind space so the fingers and
    // entire footprint keep their world position in either view.
    shader.vertexShader = 'uniform float firstPerson;\nvarying vec3 woven;\n' + shader.vertexShader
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
            vec2 knee = vec2(.79 * aspect * lateral, -.82 * abs(forward) - .12);
            float down = smoothstep(.14, .91, modelViewMatrix[1].z);
            float rear = min(0., forward);
            vec2 elbow = vec2(.59 * aspect * lateral, -.67 * forward + 1.49 * rear * (1. - down));
            elbow.x -= .57 * aspect * sign(position.x) * rear * abs(lateral);
            vec2 extend = normalize(elbow + vec2(.0001));
            elbow += extend * max(0., .85 - length(elbow)) * smoothstep(.07, .55, -rear);
            mvPosition.xy += fabric * mix(knee, elbow, sleeve);
          }
        #endif
        gl_Position =`
      ));
    shader.fragmentShader = droplets + shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor *= 1. - .196*rainfall;
      `
    ).replace(
      '#include <opaque_fragment>',
      `
        vec2 st = vMapUv;
        float matte = step(.5,st.x)*step(st.x,.75)*step(.25,st.y)*step(st.y,.5);
        float uncovered = matte*smoothstep(.065,.16,vColor.r);
        float leather = step(st.x,.5)*step(st.y,.5)
                      + step(.75,st.x)*step(.25,st.y)*step(st.y,.5);
        float wool = step(.5,st.x)*step(st.x,.75)*step(st.y,.25);
        // Soft skylight through the outer layers of exposed skin.
        // Ink sits below that surface, so the sheen crosses it intact.
        float elevation = inverseTransformDirection(normal,viewMatrix).y;
        vec3 wrap = vec3(.224,.207,.184)*diffuseColor.rgb*(.88+.49*elevation);
        vec3 flesh = 1.13*totalDiffuse + .53*totalSpecular + wrap;
        // The oiled grain and knit pick up the cool overcast sky. The
        // grain is stronger on high, wet points of the shoulder panels.
        float grazing = pow(1.-abs(clamp(dot(normal,geometryViewDir),-1.,1.)),2.);
        float wet = 1.-smoothstep(.21,.63,roughnessFactor);
        vec3 overcast = vec3(.9,.95,1.)*(.002+.009*grazing);
        vec3 cloth = totalDiffuse*(1.+.24*leather+.21*wool)
                     + totalSpecular*(1.+.91*leather*(.4+wet))
                     + overcast*(.46*wool+leather*(.61+wet));
        outgoingLight = mix(cloth,flesh,uncovered)+totalEmissiveRadiance;
        float near = 1.-smoothstep(.65,1.96,length(vViewPosition));
        if (rainfall > .045 && near > 0.) {
          vec3 water = bead(woven*vec3(132.,106.,132.));
          float amount = water.x * rainfall * near * (.66+.34*elevation);
          vec3 highlight = vec3(.73,.84,1.) * (.18*water.y+.51*water.z);
          outgoingLight = mix(outgoingLight, .62*outgoingLight + highlight, amount);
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
        float spot = .91*exp(-dot(a,a)/(.0052+footprint))/(1.+footprint/.0052)
                   + .18*exp(-dot(b,b)/(.011+footprint))/(1.+footprint/.011);
        float opening=smoothstep(.27,.73,skylight.z);
        float dawn=exp(-pow(abs(skylight.y+.017)*5.,2.))*opening;
        float wet=mix(.21,1.,iris);
        float broad=mix(.74,.43,iris);
        vec3 reflection=(vec3(.022,.025,.031)*sky + vec3(.014,.013,.012)*dawn)*broad
                      + vec3(1.04,1.,.94)*spot*opening;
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
