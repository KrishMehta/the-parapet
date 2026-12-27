import * as T from 'three';

import { flagTexture } from './emblem';
import { V, random, type StoneMaps } from './stone';
import { clamp, RISE } from './crossing';

import { wetReflection, type WetView } from './reflection';

const raindrops = /* glsl */ `
  float salt(vec2 p) {
    vec3 x=fract(p.xyx*vec3(.1031,.11369,.13787));
    x+=dot(x,x.yzx+19.19);
    return fract((x.x+x.y)*x.z);
  }
  // Sample concentric waves in metres. The outer front dies out before
  // it reaches a cell edge, without a grid of synchronised white circles.
  vec2 ring(vec2 point,float t) {
    vec2 cell=floor(point);
    float h=salt(cell);
    float life=fract(t*(1.13+h*.73)+19.3*h);
    vec2 v=fract(point)-.5-.37*(vec2(h,fract(h*68.))-.5);
    float r=length(v)+.0001;
    float band=r-sqrt(life)*(.29+.24*fract(h*43.));
    float damp=exp(-abs(band)*52.)*(1.-life)*smoothstep(.0,.041,life)*(1.-smoothstep(.15,.31,r));
    return (v/r)*sin(121.*band)*damp;
  }
`;

/** The stone is porous, with reflecting pools on the cap and water
 * flowing down its vertical face. Work in metres so the seams line up. */
export function wetStone(material: T.MeshStandardMaterial, mirror: WetView, maps: StoneMaps) {
  const clock = { value: 0 };
  const rain = { value: 1 };
  material.customProgramCacheKey = () => 'slate-runoff';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, mirror, maps, { wetTime: clock, downpour: rain });
    shader.vertexShader =
      'varying vec3 cap; varying vec2 ends; attribute vec2 slab;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncap=position;ends=slab;');
    shader.fragmentShader =
      wetReflection +
      raindrops +
      `
      varying vec3 cap;
      varying vec2 ends;
      uniform sampler2D erosion, fissures;
      uniform float wetTime,downpour;
    ` +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        float up=1.-smoothstep(.0,.007,-cap.y-.05*cap.z);
        vec2 p=cap.xz;
        float eyeDistance=length(vViewPosition);
        float nearby=1.-smoothstep(2.,10.,eyeDistance);
        vec2 grain=texture2D(normalMap,vNormalMapUv*.65).rg-.5;
        float mineral=texture2D(map,vMapUv*1.67).g;
        float mass=texture2D(map,p*vec2(1.36,.69)).g;
        float loss=texture2D(normalMap,p*vec2(.51,.44)).g-.5;
        vec2 uvWeather=mix(vec2(cap.z,cap.y),p,up);
        vec3 scale=texture2D(erosion,uvWeather*vec2(.74,.59)+vMapUv*.1).rgb;
        float vein=texture2D(fissures,uvWeather*vec2(.496,.69)+scale.gb*.029).g;
        float seam=ends.y-abs(ends.x);
        float scrape=texture2D(map,vec2(cap.x+cap.z*.23,cap.z)*3.8).g;
        float corner=smoothstep(-.005,.033,seam+.043*(scale.g-.53)+grain.x*.045);
        float cut=1.-smoothstep(.088,.15,vein);
        float edge=1.-smoothstep(.194,.241,abs(cap.x)+(.148-scrape)*.096+grain.y*.05);
        float film=smoothstep(-.085,.122,.211-mass*.65-mineral*.26+grain.x*.26+.123*loss-vein*.373+(scale.r-.51)*.446);
        film*=.11+.89*edge*corner;
        float rainway=texture2D(normalMap,vec2(cap.z*1.19,cap.y*.18+wetTime*.11)).g-.5;
        float narrowFlow=texture2D(map,vec2(cap.z*1.84+rainway*.061,cap.y*.22+wetTime*.081)).g;
        float side=texture2D(erosion,vec2(cap.z*2.21+.019*scale.x,cap.y*.41+wetTime*.32)).g;
        float bead=smoothstep(.227,.324,narrowFlow+.26*grain.x+(side-.5)*.44)*(1.-up);
        float pool=mix(bead,film,up)*(.47+.53*downpour);
        vec2 surface=p+grain*.014;
        vec2 ripple=(ring(surface*7.38,wetTime)+ring(surface.yx*6.04+.38,wetTime+.27).yx)*.28*up*nearby*downpour;
        ripple*=.14+.86*pool;
        float grainLight=clamp((mineral-.21)*1.3,-.18,.17);
        diffuseColor.rgb*=vec3(.65,.724,.832)*(1.16+grainLight-.43*pool)*(.96+.04*edge);
        diffuseColor.rgb*=clamp(1.+(vein-.161)*2.8+(scale.b-.5)*.31-.34*cut,.39,1.36);
        diffuseColor.rgb*=.85+.15*corner;
        roughnessFactor=mix(.62,.147,pool);
      `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        vec3 smoothCap=normal;
        #include <normal_fragment_maps>
        normal=normalize(mix(normal,smoothCap,pool*up*.69)+mat3(viewMatrix)*vec3(ripple.x,bead*rainway*2.,ripple.y+bead*.06));
      `
        )
        .replace(
          '#include <opaque_fragment>',
          `
        vec3 dir=normalize(vViewPosition);
        float fres=pow(1.-clamp(dot(dir,normal),0.,1.),3.);
        vec2 bend=grain*vec2(.071,.163)+vec2(loss*.049,loss*.073)+ripple*.15;
        vec3 light=reflectedColor(cap,bend,vec3(.38,.49,.593)*(.28+.72*fres));
        float strength=(.039+.425*fres)*(.12+.88*pool)*up;
        outgoingLight=mix(outgoingLight,light,strength);
        outgoingLight+=vec3(.55,.73,.84)*(.016+pool*.052)*fres;
        outgoingLight+=vec3(.61,.76,.95)*(.045+.068*pool)*(1.-edge)*up*(.75+2.*grainLight);
        outgoingLight+=vec3(.67,.79,.92)*max(0.,dot(ripple,vec2(-.515,.82)))*(.38+fres);
        outgoingLight+=vec3(.72,.79,.92)*max(0.,rainway+.16*side)*bead*.19;
        outgoingLight+=vec3(.77,.85,.98)*(.031+.125*pool)*up*(1.-corner)*smoothstep(.003,.011,seam);
        #include <opaque_fragment>
      `
        );
  };
  return (time: number, amount: number) => {
    clock.value = time;
    rain.value = amount;
  };
}

/** Broken reflections collect in the lower parts of the cobbled landings. */
export function wetPaving(material: T.MeshStandardMaterial, mirror: WetView) {
  const elapsed = { value: 0 };
  const water = { value: 1 };
  material.customProgramCacheKey = () => 'wet-paving';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, mirror, { elapsed, water });
    shader.vertexShader =
      'varying vec3 court;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncourt=position;');
    shader.fragmentShader =
      wetReflection +
      raindrops +
      `
      uniform float elapsed, water;
      varying vec3 court;
    ` +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          float seams=1.-smoothstep(.071,.285,dot(diffuseColor.rgb,vec3(.3,.54,.16)));
          float land=texture2D(map,court.xz*vec2(.086,.162)).g;
          vec2 grout=texture2D(normalMap,vNormalMapUv).rg-.5;
          vec2 swell=texture2D(normalMap,court.xz*.105+grout*.014).rg-.5;
          float level=.285-land+.127*seams-.12*length(grout);
          float puddle=smoothstep(.018,.174,level);
          float wetness=water*(.28+.57*puddle+.12*seams);
          diffuseColor.rgb*=vec3(.75,.804,.844)*(.98-.53*wetness);
          roughnessFactor=mix(.71,.246,wetness);
        `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
          vec3 planeN=normal;
          #include <normal_fragment_maps>
          vec2 front=ring(court.xz*4.4+grout*.03,elapsed)*water*(1.-smoothstep(2.,12.,length(vViewPosition)));
          normal=normalize(mix(normal,planeN,.79*wetness)+mat3(viewMatrix)*vec3(front.x,0.,front.y)*.105);
        `
        )
        .replace(
          '#include <opaque_fragment>',
          `
          vec3 dir=normalize(vViewPosition);
          float fres=pow(1.-clamp(dot(dir,planeN),0.,1.),2.64);
          vec2 bend = (swell*vec2(.034,.075)+grout*vec2(.076,.14))*(1.3-.77*wetness) + .018*front;
          vec3 sky=vec3(.31,.41,.52)*(.28+.72*fres);
          vec3 light=reflectedColor(court,bend,sky);
          float spec=(.033+.556*fres)*wetness*wetness;
          outgoingLight=mix(outgoingLight,light,spec);
          outgoingLight+=vec3(.64,.77,.92)*max(0.,dot(front,vec2(-.58,.69)))*.139*wetness;
          #include <opaque_fragment>
        `
        );
  };
  return (t: number, rain: number) => {
    elapsed.value = t;
    water.value = 0.34 + 0.66 * rain;
  };
}

function curtains(scene: T.Scene, low: boolean) {
  const r = random(8810);
  const count = low ? 5600 : 14400;
  const data = new Float32Array(count * 6);
  const tips = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const p = [r(), r(), r()];
    data.set(p, i * 6);
    data.set(p, i * 6 + 3);
    tips[i * 2 + 1] = 1;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(data, 3));
  geo.setAttribute('tip', new T.BufferAttribute(tips, 1));
  const uniforms = { time: { value: 0 }, drift: { value: 0 }, wind: { value: 0 }, amount: { value: 0 } };
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float tip;
      uniform float time,drift,wind,amount;
      varying float alpha;
      void main(){
        float speed=10.6+position.x*4.9;
        vec3 size=vec3(29.,22.,29.);
        vec3 here=position*size+vec3(drift*(.8+position.z*.42),-time*speed,time*1.75);
        vec3 p=mod(here-cameraPosition+.5*size,size)-.5*size;
        float len=.091+.18*position.y;
        p+=tip*len*vec3(-wind*.8-.13,1.,-.17);
        vec3 world=cameraPosition+p;
        float dist=length(p);
        float inside=step(4.3,world.z)*step(abs(world.x),1.78)*step(world.y,3.98);
        float nearPlane=smoothstep(.58,1.37,dist);
        float hide=step(abs(world.x),.24)*step(world.y,-world.z*.05)*step(-70.,world.z)*step(world.z,0.);
        alpha=amount*(1.-hide)*(1.-inside)*nearPlane*(1.-smoothstep(7.,14.,dist))*(.25+position.z*.36)*(1.-.84*tip);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }
    `,
    fragmentShader: `
      varying float alpha;
      void main(){gl_FragColor=vec4(.72,.84,.95,alpha);}
    `
  });
  const drops = new T.LineSegments(geo, mat);
  drops.frustumCulled = false;
  drops.renderOrder = 8;
  scene.add(drops);
  return uniforms;
}

function banners(scene: T.Scene) {
  const cloth = new T.CanvasTexture(flagTexture(0));
  cloth.colorSpace = T.SRGBColorSpace;
  cloth.anisotropy = 4;
  const material = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    map: cloth,
    roughness: 0.73,
    color: 0xe4ddc4
  });
  const standards: { g: T.PlaneGeometry; w: number; h: number; seed: number; fixed: boolean }[] = [];
  const add = (x: number, y: number, z: number, w: number, h: number, fixed = false) => {
    const g = new T.PlaneGeometry(w, h, 8, 20);
    const mesh = new T.Mesh(g, material);
    mesh.position.set(x, y, z);
    mesh.frustumCulled = false;
    scene.add(mesh);
    mesh.userData.reflect = true;
    standards.push({ g, w, h, seed: x, fixed });
  };
  for (const side of [-1, 1]) {
    add(side * 2.13, 4.22, 0.91, 0.69, 2.05);
    add(side * 2.9, RISE + 6.56, -70.22, 1.23, 3.58);
    add(side * 6.82, RISE + 1.43, -69.25, 2.45, 10.5, true);
    add(side * 7.84, RISE + 8.73, -70.91, 1.26, 4.26, true);
  }
  return (time: number, wind: number) => {
    for (const { g, w, h, seed, fixed } of standards) {
      const p = g.attributes.position;
      const fold = Math.abs(wind);
      for (let i = 0; i < p.count; i++) {
        const u = (i % 9) / 8 - 0.5,
          v = Math.floor(i / 9) / 20;
        const wave = Math.sin(12 * v - 9.4 * time + seed + 2 * u);
        const twist = Math.cos(v * 6.5 - 6 * time + seed * 0.37);
        const fly = fixed ? 0.055 : 0.82;
        const dx = fly * h * wind * v * (0.68 + 0.32 * v);
        const dip = h * v * (1 - 0.27 * fly * fold - 0.051 * fly * wave);
        p.setXYZ(
          i,
          w * u + dx,
          -dip + 0.22 * w * fly * wind * u - 0.12 * w * Math.abs(u) * Math.pow(v, 16),
          0.025 +
            v * (fixed ? 0.24 : 0.32) * h * 0.44 +
            h * ((fixed ? 0.01 : 0.027) * Math.sin(11 * u + twist) + v * 0.052 * wave + v * 0.018 * twist)
        );
      }
      p.needsUpdate = true;
      g.computeVertexNormals();
    }
  };
}

function lights(scene: T.Scene) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const paint = canvas.getContext('2d')!;
  const halo = paint.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [k, v] of [
    [0, 0.84],
    [0.12, 0.42],
    [0.28, 0.16],
    [0.62, 0.048],
    [1, 0]
  ]) {
    halo.addColorStop(k, 'rgba(255,171,78,' + v + ')');
  }
  paint.fillStyle = halo;
  paint.fillRect(0, 0, 128, 128);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const mat = new T.SpriteMaterial({ map, transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  const add = (x: number, y: number, z: number, s: number) => {
    const glow = new T.Sprite(mat);
    glow.position.set(x, y, z);
    glow.scale.set(s, s, 1);
    scene.add(glow);
  };
  for (const s of [-1, 1]) {
    add(s * 1.34, 1.69, 0.51, 2.16);
    add(s * 1.68, RISE + 1.89, -70.05, 4.4);
    for (const x of [1.17, 3.88, 9.65]) add(s * x, RISE - (x === 1.17 ? 3.5 : 2.84), -69.66, 1.31);
    add(s * 1.84, RISE + 2.17, -92.42, 4.5);
    add(s * 0.94, 0.76, 5.77, 2.49);
    add(s * 0.94, 0.76, 8.4, 2.49);
    for (let i = 0; i < 7; i++) add(s * 9.58, RISE + 2.68, -72.51 - i * 3.39, 3.75);
  }
}

export function storm(scene: T.Scene, low: boolean) {
  const rain = curtains(scene, low);
  const flags = banners(scene);
  lights(scene);
  return (time: number, dt: number, wind: number, warning: number, amount: number, reduced: boolean) => {
    const preview = clamp(wind * 0.51 + warning * 0.81, -1, 1);
    rain.wind.value += (preview - rain.wind.value) * (1 - Math.exp(-dt * 7));
    rain.time.value = time;
    rain.drift.value += dt * (1.36 + 8.9 * rain.wind.value);
    rain.amount.value = amount * (reduced ? 0.5 : 1);
    flags(time, clamp(rain.wind.value + 0.16 * Math.sin(time * 2), -1, 1));
  };
}
