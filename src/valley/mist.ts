import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, ShaderMaterial, type Texture } from 'three';

import { atmosphere, finish, type Weather } from './atmosphere';
import { lips, riverY } from './water';

function falls(low: boolean) {
  const points = [];
  const currents = [];
  const index = [];
  const columns = low ? 5 : 9;
  const count = low ? 18 : 31;
  for (const [i, [x, y, z, width, range]] of lips.entries()) {
    for (let strand = 0; strand < (low ? 2 : 3); strand++) {
      // Equal travel-time intervals lengthen the streaks as the water accelerates.
      for (let j = -8; j <= count; j++) {
        const t = Math.max(0, j / count);
        for (let k = 0; k <= columns; k++) {
          const u = k / columns - 0.5;
          const across = width * u * (1 + t * (0.83 + 0.41 * strand));
          const along = Math.min(0, j) * 1.12 * Math.sign(range) + range * t * (1 - 0.1 * u * u - strand * 0.051);
          const height = y - (y - riverY + 0.95) * t * t - Math.min(0, j) * 0.05936;
          const n = points.length / 3;
          points.push(x + across + 0.84 * t * t, height, z + along);
          currents.push(u, j / count, strand, i);
          if (j > -8 && k) index.push(n - columns - 2, n - 1, n, n - columns - 2, n, n - columns - 1);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('current', new Float32BufferAttribute(currents, 4));
  geometry.setIndex(index);
  return geometry;
}

function clouds() {
  const position: number[] = [];
  const mist: number[] = [];
  const advection: number[] = [];
  const index: number[] = [];
  let phase = 0;
  function curtain(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    opacity: number,
    tilt = 0,
    wet = false
  ) {
    const start = position.length / 3;
    const distance = Math.hypot(x, z + 35);
    const dx = (-35 - z) / distance;
    const dz = x / distance;
    phase++;
    // Project wind onto a fixed sheet. A camera-relative speed would shear
    // the cloud field when the rider moved after a long wait in the turret.
    const speed = ((dx - 0.18 * dz) * (wet ? 0.56 : 1.74)) / width;
    for (const u of [-0.5, 0.5])
      for (const v of [-0.5, 0.5]) {
        position.push(x + dx * width * u, y + height * v + width * u * tilt, z + dz * width * u);
        mist.push(2 * u, 2 * v, opacity, wet ? -phase : phase);
        advection.push(speed);
      }
    index.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
  }

  // Broken shelves crossing the high cols. Different distances and drift
  // speeds create parallax when the rider turns towards the far bank.
  for (let i = 0; i < 9; i++) {
    const a = ((i - 0.31) * Math.PI * 2) / 9;
    const x = Math.sin(a);
    const z = -Math.cos(a);
    curtain(1000 * x, 124 + 52 * Math.sin(i), -35 + 1000 * z, 1400, 220, 0.88, 0.078 * x);
    curtain(410 * x, 53 + 17 * Math.cos(i * 3), -35 + 410 * z, 737, 121, 0.71, -0.035 * x);
  }
  curtain(-112, 14.4, -143, 204, 32, 0.47, 0.104);
  curtain(39, 4.7, -113, 161, 24, 0.51, -0.036);
  curtain(-49, 9, 61, 143, 22, 0.65, -0.026);
  curtain(62, 7, 70, 157, 29, 0.64, 0.088);
  for (const s of [-1, 1]) {
    curtain(188 * s, -2, -35, 217, 45, 0.74, -0.06 * s);
    curtain(84 * s, -29, -30, 137, 37, 0.66, 0.14 * s);
    curtain(36 * s, -35, -64, 67, 18, 0.32, 0.11 * s);
    curtain(31 * s, -18, -9, 66, 22, 0.38, -0.091 * s);
    curtain(18 * s, -50, -39, 52, 17, 0.31, -0.06 * s);
  }
  for (const [i, [x, y, z, width, range]] of lips.entries()) {
    if (i === 1) continue;
    // Two low sheets remain visible when viewed directly from above.
    for (const level of [1.27, 3.8]) {
      const first = position.length / 3;
      phase++;
      for (const u of [-1, 1])
        for (const v of [-1, 1]) {
          position.push(
            x + u * (width * 2.76 + level) + 1,
            riverY + level + 1.6 * u,
            z + 0.94 * range + v * (width * 1.91 + level)
          );
          mist.push(u, v, 0.63, -phase);
          advection.push(0.28 / (width * 2.76 + level));
        }
      index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
    }
    curtain(x, y + 0.43, z, width * 3.9, 3.03, 0.39, -0.036, true);
    curtain(x, riverY + 3.2, z + range, width * 7.2, 11.7, 0.84, 0.18, true);
    curtain(x, riverY + 6.7, z + range * 0.84, width * 8.1, 17, 0.53, -0.11, true);
    curtain(x, (riverY + y) * 0.5, z + range * 0.74, width * 3.13, 46, 0.37, 0, true);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('mist', new Float32BufferAttribute(mist, 4));
  geometry.setAttribute('advection', new Float32BufferAttribute(advection, 1));
  geometry.setIndex(index);
  return geometry;
}

export function mist(weather: Weather, low: boolean, flow: Texture) {
  const group = new Group();
  const settings = {
    uniforms: { ...weather, flow: { value: flow } },
    side: DoubleSide,
    forceSinglePass: true,
    transparent: true,
    depthWrite: false
  };
  const cascade = new Mesh(
    falls(low),
    new ShaderMaterial({
      ...settings,
      vertexShader: /* glsl */ `
      uniform float weatherTime, wind;
      attribute vec4 current;
      varying vec4 vCurrent;
      varying vec3 vWorld;
      void main() {
        vCurrent = current;
        float s = max(0.,current.y);
        float u = current.x;
        float t = weatherTime+3.57*current.w;
        vWorld = position;
        vWorld.x += s*(.85*sin(1.38*t-11.*s+2.4*u)+.57*cos(21.*s-t)+1.45*wind*s);
        vWorld.z += .72*s*sin(.91*t-13.*s+4.*u+current.z);
        float travel = s-.296*t;
        float billow = smoothstep(.01,.42,s);
        vWorld.x += billow*(.29*sin(travel*21.+u*6.+current.z)+.14*cos(travel*39.+u*3.2));
        vWorld.z += billow*.33*cos(travel*23.+u*4.8-current.z);
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
      fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec4 vCurrent;
      varying vec3 vWorld;
      uniform sampler2D flow;
      void main() {
        float s = max(0.,vCurrent.y);
        float u = vCurrent.x;
        float layer = vCurrent.z;
        float t = vCurrent.y-(weatherTime+vCurrent.w*3.57)*.296;
        vec3 breakup = texture2D(flow,vec2(.052*u,.043*t)+layer*.68).rgb;
        vec3 a = texture2D(flow,vec2(u*.28,t*.32)+layer*.68+.068*breakup.gb).rgb;
        vec3 b = texture2D(flow,vec2(u*1.03+a.r*.035,t*.96)).rgb;
        vec3 d = texture2D(flow,vec2(u*2.67+a.g*.069,t*1.47)).rgb;
        vec3 drops = texture2D(flow,vec2(6.1*u+.23*a.r,4.8*t+.14*b.r+layer*.33)).rgb;
        float veil = .47*a.r+.39*b.r+.14*d.r+.26*(b.g-.5)+.31*(drops.g-.5);
        float lip = 1.-smoothstep(.102,.49,abs(u)+(.18+.33*s)*(breakup.r-.47)+.17*(a.r-.5));
        float body = smoothstep(.29,.82,veil+.17-s*.19+.42*(d.r-.5)+.56*(breakup.g-.5));
        float opacity = lip*body*(1.-.36*layer)*(1.-smoothstep(.96,1.,s));
        if (layer>.5) opacity *= smoothstep(.0,.24,s);
        vec3 color = vec3(.255,.348,.421)*(.29+.79*veil+.41*d.g+.29*breakup.r+.55*(drops.b-.34));
        color += vec3(.16,.20,.23)*(1.-smoothstep(.014,.15,abs(vCurrent.y)))*(.31+b.g);
        gl_FragColor = vec4(aerialPerspective(color,vWorld),opacity);
        ${finish}
      }
    `
    })
  );
  cascade.name = 'Meltwater and runoff';
  cascade.renderOrder = -90;
  const haze = new Mesh(
    clouds(),
    new ShaderMaterial({
      ...settings,
      vertexShader: /* glsl */ `
      attribute vec4 mist;
      attribute float advection;
      varying vec4 vMist;
      varying float speed;
      varying vec3 vWorld;
      void main() {
        vMist = mist;
        speed = advection;
        vWorld = position;
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
      fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec4 vMist;
      varying float speed;
      varying vec3 vWorld;
      uniform sampler2D flow;
      void main() {
        vec2 p = vMist.xy;
        float radius = dot(p,p);
        if (radius>1.) discard;
        float seed = vMist.w;
        float wet = 1.-step(0.,seed);
        vec2 travel = vec2(-drift*speed,-weatherTime*(.063*wet+.00094));
        vec2 uv = p*mix(vec2(.87,.226),vec2(.28,.34),wet)+vec2(.423,.197)*seed;
        vec3 a = texture2D(flow,uv+travel).rgb;
        vec3 b = texture2D(flow,uv*2.17+1.47*travel+.07*a.rb).rgb;
        float fluff = .66*a.r+.34*b.r+.12*(b.g-.5);
        float opacity = smoothstep(.27,.84,fluff+.26-radius*.55);
        opacity *= (1.-smoothstep(.36,1.,radius))*vMist.z*(.69+.22*wet);
        vec3 ray = normalize(vWorld-cameraPosition);
        float glow = pow(max(dot(ray,sun),0.),12.);
        vec3 shade = mix(vec3(.152,.229,.29),vec3(.332,.421,.504),smoothstep(-50.,190.,vWorld.y));
        shade += vec3(.11,.14,.15)*wet+vec3(.22,.25,.25)*glow;
        gl_FragColor = vec4(shade*(.46+.82*fluff+.11*p.y),opacity);
        ${finish}
      }
    `
    })
  );
  haze.name = 'Storm mist';
  haze.renderOrder = -80;
  group.add(cascade, haze);
  return group;
}
