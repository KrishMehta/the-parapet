import * as T from 'three';

import { flagTexture } from './emblem';
import { V, random } from './stone';
import { clamp, RISE } from './crossing';

/** Wet stone darkens, catches the bright sky and carries trickles over the lip. */
export function wetStone(material: T.MeshStandardMaterial) {
  const clock = { value: 0 };
  const rain = { value: 1 };
  material.customProgramCacheKey = () => 'slate-runoff';
  material.onBeforeCompile = shader => {
    shader.uniforms.wetTime = clock;
    shader.uniforms.downpour = rain;
    shader.vertexShader =
      'varying vec3 cap;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncap=position;');
    shader.fragmentShader =
      `
      varying vec3 cap;
      uniform float wetTime,downpour;
      float seed(vec2 p) {
        vec3 x=fract(p.xyx*vec3(.1031,.11369,.13787));
        x+=dot(x,x.yzx+19.19);
        return fract((x.x+x.y)*x.z);
      }
      vec2 ring(vec2 point,float t) {
        vec2 cell=floor(point);
        float h=seed(cell);
        float life=fract(t*(1.38+h*.61)+19.3*h);
        vec2 v=fract(point)-.5-.43*(vec2(h,fract(h*68.))-.5);
        float r=length(v)+.0001;
        float band=r-life*.35;
        return (v/r)*sin(75.*band)*exp(-abs(band)*26.)*(1.-life)*smoothstep(.0,.11,life)*(1.-smoothstep(.24,.32,r));
      }
      ` +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
      #include <roughnessmap_fragment>
      float up=1.-smoothstep(.0,.008,-cap.y-.05*cap.z);
      vec2 p=cap.xz;
      float depth=length(vViewPosition);
      float close=1.-smoothstep(2.,8.,depth);
      vec2 grain=texture2D(normalMap,vNormalMapUv*.48).rg-.5;
      float film=smoothstep(-.05,.19,.105+grain.x*1.65+grain.y*1.8);
      float edge=1.-smoothstep(.198,.231,abs(cap.x));
      float runoff=texture2D(normalMap,vec2(cap.z*2.4,cap.y*.41+wetTime*.32)).g;
      float bead=smoothstep(.535,.60,runoff+grain.x*.4)*(1.-up);
      float pool=mix(bead,film,up)*(.69+.31*downpour);
      roughnessFactor=mix(.46,.124,pool);
      diffuseColor.rgb*=vec3(.67,.74,.86)*(1.-.19*pool)*(.78+.22*edge);
      vec2 ripple=(ring(p*4.3,wetTime)+ring(p*6.2+.3,wetTime+.27))*.33*up*close*downpour;
      `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      vec3 smoothCap=normal;
      #include <normal_fragment_maps>
      normal=normalize(mix(normal,smoothCap,pool*up*.75)+mat3(viewMatrix)*vec3(ripple.x,bead*.089,ripple.y+bead*.1));
      `
        )
        .replace(
          '#include <opaque_fragment>',
          `
      vec3 dir=normalize(vViewPosition);
      float fres=pow(1.-clamp(dot(dir,normal),0.,1.),4.);
      float gloss=pow(max(dot(reflect(-dir,normal),normalize(mat3(viewMatrix)*vec3(.1,.22,-1.))),0.),28.);
      outgoingLight+=vec3(.51,.65,.83)*(.022+pool*.16)*fres+vec3(.73,.81,.96)*gloss*(.025+.145*pool);
      outgoingLight+=vec3(.5,.71,.92)*(abs(ripple.x)+abs(ripple.y))*.34;
      #include <opaque_fragment>
      `
        );
  };
  return (time: number, amount: number) => {
    clock.value = time;
    rain.value = amount;
  };
}

/** Wet patches stay in the joints of the two landings. */
export function wetPaving(material: T.MeshStandardMaterial) {
  const elapsed = { value: 0 };
  const water = { value: 1 };
  material.customProgramCacheKey = () => 'wet-paving';
  material.onBeforeCompile = shader => {
    shader.uniforms.elapsed = elapsed;
    shader.uniforms.water = water;
    shader.fragmentShader =
      'uniform float elapsed, water;\n' +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        float seams=1.-smoothstep(.065,.34,dot(diffuseColor.rgb,vec3(.3,.54,.16)));
        float puddles=smoothstep(.24,.43,texture2D(map,vMapUv*.32).g+.12*seams);
        float wetness=water*(.34+.49*puddles+.13*seams);
        diffuseColor.rgb*=1.-.47*wetness;
        roughnessFactor=mix(.63,.19,wetness);
      `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        vec3 planeN=normal;
        #include <normal_fragment_maps>
        float rip=texture2D(normalMap,vNormalMapUv*2.8+vec2(.025,-.116)*elapsed).g-.5;
        normal=normalize(mix(normal,planeN,.46*wetness)+vec3(rip*.11*wetness,0.,0.));
      `
        );
  };
  return (t: number, rain: number) => {
    elapsed.value = t;
    water.value = 0.25 + 0.75 * rain;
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
