import {
  Box3,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Sphere,
  Vector3,
  type Texture
} from 'three';

import { random as generator } from '../stone';
import { atmosphere, finish, type Weather } from './atmosphere';
import { lips, riverY } from './water';

const gravity = 9.81;
const fallTime = (y: number) => Math.sqrt((2 * (y - riverY)) / gravity);

function falls(low: boolean) {
  const points = [];
  const currents = [];
  const index = [];
  const columns = low ? 7 : 13;
  const count = low ? 18 : 31;
  for (const [i, [x, y, z, width, range]] of lips.entries()) {
    const speed = 1 / fallTime(y);
    for (let strand = 0; strand < (low ? 2 : 3); strand++) {
      // Equal travel-time intervals lengthen the streaks as the water accelerates.
      for (let j = -8; j <= count; j++) {
        const t = Math.max(0, j / count);
        for (let k = 0; k <= columns; k++) {
          const u = k / columns - 0.5;
          const fan = Math.sin(17 * u + 2 * strand + 3 * i);
          const across = width * u * (1 + t * (0.56 + 0.45 * strand)) + fan * 0.61 * t;
          const jump = 1 - 0.13 * u * u - strand * 0.044 + 0.025 * fan;
          const along = Math.min(0, j) * 1.12 * Math.sign(range) + range * t * jump;
          const height = y - (y - riverY + 0.95) * t * t - Math.min(0, j) * 0.05936;
          const n = points.length / 3;
          points.push(x + across + 0.84 * t * t, height, z + along);
          currents.push(u, j / count, strand, speed);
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

// A single batch for beads shed by the upper sheets and jets thrown back
// from the plunge pools. Store launch conditions once and integrate each
// arc in the vertex shader, including its projected shutter streak.
function spray(low: boolean) {
  const random = generator(5316);
  const origin = [];
  const velocity = [];
  const bounds = new Box3();
  for (const [x, y, z, width, range] of lips) {
    const duration = fallTime(y);
    bounds.expandByPoint(new Vector3(x, y, z));
    bounds.expandByPoint(new Vector3(x, riverY, z + range));
    for (let i = 0; i < width * (low ? 63 : 238); i++) {
      const u = random() - 0.5;
      const size = 0.026 + 0.082 * random() ** 3;
      if (random() < 0.62) {
        const vx = (0.84 + width * u + 7.8 * (random() - 0.5)) / duration;
        const vz = (range * (0.84 + 0.24 * random())) / duration;
        origin.push(x + width * u, y, z, random());
        velocity.push(vx, duration, vz, size);
      } else {
        const angle = random() * Math.PI * 2;
        const speed = 1.8 + 4.9 * random();
        origin.push(x + 0.84 + 1.4 * width * u, riverY, z + range * (0.89 + 0.14 * random()), random());
        velocity.push(Math.cos(angle) * speed, 0.51 + 1.36 * random(), Math.sin(angle) * speed, -1.35 * size);
      }
    }
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  geometry.setAttribute('origin', new InstancedBufferAttribute(new Float32Array(origin), 4));
  geometry.setAttribute('flight', new InstancedBufferAttribute(new Float32Array(velocity), 4));
  geometry.instanceCount = origin.length / 4;
  geometry.boundingBox = bounds.expandByScalar(20);
  geometry.boundingSphere = bounds.getBoundingSphere(new Sphere());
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
        advection.push(speed, wet ? 1 : 0);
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
          mist.push(u, v, 0.37, -phase);
          advection.push(0.28 / (width * 2.76 + level), 0);
        }
      index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
    }
    curtain(x, y + 0.43, z, width * 3.9, 3.03, 0.39, -0.036, true);
    curtain(x, riverY + 3.2, z + range, width * 5.7, 9.6, 0.53, 0.18, true);
    curtain(x, riverY + 6.7, z + range * 0.84, width * 6.7, 15.1, 0.48, -0.11, true);
    curtain(x, (riverY + y) * 0.5, z + range * 0.74, width * 3.13, 46, 0.29, 0, true);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('mist', new Float32BufferAttribute(mist, 4));
  geometry.setAttribute('advection', new Float32BufferAttribute(advection, 2));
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
        float t = weatherTime+.39*position.x;
        vWorld = position;
        float travel = s-current.w*weatherTime;
        float billow = smoothstep(.035,.59,s);
        vWorld.x += s*(.33*sin(1.38*t-11.*s+2.4*u)+.34*cos(21.*s-t)+.99*wind*s);
        vWorld.x += billow*(.37*sin(travel*21.+u*6.+current.z)+.24*cos(travel*39.+u*3.2));
        vWorld.z += billow*(.42*cos(travel*23.+u*4.8-current.z)+.33*sin(.91*t-13.*s+4.*u+current.z));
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
        float t = vCurrent.y-weatherTime*vCurrent.w;
        // Stretch the falling sheets along the accelerating current. A
        // finer cross-grain breaks the sheets into sunlit spindrift.
        vec3 swirl = texture2D(flow,vec2(.27*u,.89*t)+layer*.57).rgb;
        vec3 filaments = texture2D(flow,vec2(1.24*u,1.42*t)+.09*swirl.rb).rgb;
        vec3 spray = texture2D(flow,vec2(.63*u,3.52*t)+.17*swirl.rg).rgb;
        vec3 grain = texture2D(flow,vec2(2.66*u,8.31*t)+.31*spray.rb).rgb;
        float broken = smoothstep(.06,.74,s);
        float rip = .64*swirl.r+.36*filaments.r-.5;
        float edge = abs(u+.22*rip)+(.15+.27*broken)*(swirl.b-.47)+.15*(filaments.r-.5);
        float lip = 1.-smoothstep(.17,.51,edge);
        float froth = .41*filaments.r+.33*spray.b+.26*grain.g;
        float threads = .67*filaments.r+.33*filaments.b;
        float bulk = mix(threads,froth+.52*(swirl.r-.41),broken)+.38*(grain.b-.5);
        float body = smoothstep(.25,.78,bulk+.23-.3*broken+.37*rip);
        float opacity = lip*body*(1.-.24*layer)*(1.-smoothstep(.94,1.,s));
        if (layer>.5) opacity *= smoothstep(.0,.19,s);
        float highlight = .63*froth+.37*grain.b;
        vec3 color = mix(vec3(.05,.13,.154),vec3(.56,.68,.74),smoothstep(.19,.77,highlight+.12*rip));
        color *= 1.04-.17*layer+.26*(swirl.g-.5)+.13*broken;
        gl_FragColor = vec4(aerialPerspective(color,vWorld),opacity);
        ${finish}
      }
    `
    })
  );
  cascade.name = 'Meltwater and runoff';
  cascade.renderOrder = -90;
  const beads = new Mesh(
    spray(low),
    new ShaderMaterial({
      ...settings,
      vertexShader: /* glsl */ `
      uniform float weatherTime, wind;
      attribute vec4 origin, flight;
      varying vec3 vDrop;
      void main() {
        float phase = fract(origin.w+weatherTime/flight.y);
        float t = phase*flight.y;
        float leap = 1.-step(0.,flight.w);
        const float gravity = ${gravity};
        float vy = leap*.5*gravity*flight.y;
        vec3 point = origin.xyz+t*vec3(flight.x+.09*wind*t,vy-.5*gravity*t,flight.z);
        vec3 velocity = vec3(flight.x+.18*wind*t,vy-gravity*t,flight.z);
        vec2 motion = (mat3(viewMatrix)*velocity).xy;
        float speed = max(length(motion),.01);
        vec2 along = motion/speed;
        vec4 center = viewMatrix*vec4(point,1.);
        float radius = abs(flight.w);
        center.xy += position.x*vec2(-along.y,along.x)*radius+position.y*along*(radius+.009*speed);
        float fade = smoothstep(.0,.23,phase)*(1.-smoothstep(.87,1.,phase));
        vDrop = vec3(position.xy,fade*(.39+.34*leap));
        gl_Position = projectionMatrix*center;
      }
    `,
      fragmentShader: /* glsl */ `
      varying vec3 vDrop;
      void main() {
        float alpha = 1.-smoothstep(.0,1.,dot(vDrop.xy,vDrop.xy));
        gl_FragColor = vec4(.53,.64,.73,alpha*vDrop.z);
        ${finish}
      }
    `
    })
  );
  beads.name = 'Spindrift and splash';
  beads.renderOrder = -89;
  const haze = new Mesh(
    clouds(),
    new ShaderMaterial({
      ...settings,
      vertexShader: /* glsl */ `
      attribute vec4 mist;
      attribute vec2 advection;
      varying vec4 vMist;
      varying vec2 movement;
      varying vec3 vWorld;
      void main() {
        vMist = mist;
        movement = advection;
        vWorld = position;
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
      fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec4 vMist;
      varying vec2 movement;
      varying vec3 vWorld;
      uniform sampler2D flow;
      void main() {
        vec2 p = vMist.xy;
        float radius = dot(p,p);
        if (radius>1.) discard;
        float seed = vMist.w;
        float wet = 1.-step(0.,seed);
        vec2 travel = vec2(-drift*movement.x,-weatherTime*(.063*wet+.00094));
        vec2 uv = p*mix(vec2(.87,.226),vec2(.28,.34),wet)+vec2(.423,.197)*seed;
        vec3 a = texture2D(flow,uv+travel).rgb;
        vec3 b = texture2D(flow,uv*2.17+1.47*travel+.07*a.rb).rgb;
        float fluff = .66*a.r+.34*b.r+.12*(b.g-.5);
        float opacity = smoothstep(.27,.84,fluff+.26-radius*.55);
        opacity *= (1.-smoothstep(.36,1.,radius))*vMist.z*(.69+.22*wet);
        vec3 ray = normalize(vWorld-cameraPosition);
        // Fade vertical spray sheets edge-on. The low plumes take over
        // from above, without a narrow white spike across the channel.
        opacity *= 1.-movement.y*smoothstep(.65,.94,abs(ray.y));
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
  group.add(cascade, beads, haze);
  return group;
}
