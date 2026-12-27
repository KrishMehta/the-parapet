import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  ShaderMaterial,
  type Texture
} from 'three';

import { atmosphere, finish, type Weather } from './atmosphere';
import { across, lips, riverWidth, riverY, riverZ, smooth } from './water';

// Rocks nearest the channel force water around them. The same center
// and width set the whitewater wake and displacement of the current.
function boulders() {
  let seed = 7317;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const rocks = [];
  for (let i = 0; i < 80; i++) {
    const x = (random() - 0.5) * 250;
    const side = (i % 2 ? 1 : -1);
    const z = riverZ(x) + side * riverWidth(x) * (0.52 + 0.66 * random());
    const radius = 0.29 + 1.33 * random();
    rocks.push({ x, z, radius });
    for (let j = 0; j < 4; j++) {
      const a = 2 * Math.PI * random();
      const r = radius * (1.1 + random());
      rocks.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, radius: radius * (0.18 + 0.38 * random()) });
    }
  }
  rocks.push(
    { x: 7.1, z: -34, radius: 1.15 },
    { x: 9.2, z: -34.95, radius: 0.46 },
    { x: -17, z: -39, radius: 0.7 },
    { x: -21, z: -37, radius: 1.38 }
  );
  const positions = [];
  const indices = [];
  const light = [];
  const sides = 7;
  for (const { x, z, radius } of rocks) {
    const first = positions.length / 3;
    const top = radius * (0.32 + 0.68 * random());
    const angle = random();
    const tilt = 0.67 * random();
    const tint = 0.79 + 0.49 * random();
    for (let level = 0; level < 3; level++) {
      for (let j = 0; j < sides; j++) {
        const a = angle + 2 * Math.PI * (j + 0.34 * random()) / sides;
        const r = radius * (1.54 - 0.43 * level) * (0.76 + 0.42 * random());
        const x1 = Math.cos(a) * r;
        const z1 = Math.sin(a) * r;
        const y = level === 0 ? -3 : top * ((level === 1 ? 0.21 : 0.72) + 0.28 * random());
        positions.push(x + x1 - 0.35 * tilt * level * top, riverY + y + x1 * tilt, z + z1);
        light.push(tint * (0.41 + 0.29 * level));
        if (level > 0) {
          const k = first + (level - 1) * sides + j;
          const next = first + (level - 1) * sides + (j + 1) % sides;
          indices.push(k, k + sides, next, next, k + sides, next + sides);
        }
      }
    }
    const cap = positions.length / 3;
    positions.push(x, riverY + top, z);
    light.push(tint);
    for (let j = 0; j < sides; j++) indices.push(cap, cap - sides + (j + 1) % sides, cap - sides + j);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('exposure', new Float32BufferAttribute(light, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return {
    geometry,
    obstructions: rocks.filter(rock => rock.radius > 0.5)
  };
}

export function river(weather: Weather, low: boolean, flow: Texture, stone: ShaderMaterial) {
  const group = new Group();
  const { geometry, obstructions } = boulders();
  const rocks = new Mesh(geometry, stone);
  rocks.name = 'Erratics in the current';
  rocks.renderOrder = 119;
  group.add(rocks);

  const points = [];
  const samples = [];
  const triangles = [];
  const length = low ? 142 : 230;
  const breadth = low ? 28 : 56;
  for (let i = -length; i <= length; i++) {
    const x = across(i / length);
    const width = riverWidth(x);
    const center = riverZ(x);
    for (let j = 0; j <= breadth; j++) {
      const u = 3.3 * (j / breadth - 0.5);
      const z = center + width * u;
      const k = points.length / 3;
      const shallow = smooth(0.46, 1.1, Math.abs(u));
      let turbulence = 0;
      let eddy = 0;
      if (Math.abs(x) < 149) {
        for (const rock of obstructions) {
          const dx = (x - rock.x) / rock.radius;
          if (dx < -2 || dx > 9.6) continue;
          const offset = (z - rock.z) / rock.radius;
          const r = Math.abs(offset) / (1 + 0.11 * dx);
          if (r > 2.3) continue;
          const curl = smooth(-2, 0, dx) * smooth(9.6, 0, dx) * smooth(2.3, 0.61, r);
          turbulence = Math.max(turbulence, curl);
          eddy += Math.sign(offset) * curl * Math.cos(dx * 0.49);
        }
      }
      for (const [xx, , zz, radius, distance] of lips) {
        const dx = (x - xx - 1) / (radius + 1.9);
        const dz = (z - zz - distance) / (radius + 0.65);
        const foam = smooth(1.46, 0.35, dx * dx + dz * dz);
        turbulence = Math.max(turbulence, foam);
        eddy += dz * foam;
      }
      points.push(x, riverY, z);
      samples.push((z - center) * 0.071, shallow, turbulence, Math.max(-1, Math.min(1, eddy)));
      if (i > -length && j) {
        const a = k - breadth - 2;
        triangles.push(a, a + 1, k, a, k, k - 1);
      }
    }
  }
  const water = new BufferGeometry();
  water.setAttribute('position', new Float32BufferAttribute(points, 3));
  water.setAttribute('current', new Float32BufferAttribute(samples, 4));
  water.setIndex(triangles);
  const surface = new ShaderMaterial({
    uniforms: { ...weather, flow: { value: flow } },
    vertexShader: /* glsl */ `
      attribute vec4 current;
      varying vec4 vCurrent;
      varying vec3 vWorld;
      uniform float weatherTime;
      void main() {
        vWorld = position;
        vCurrent = current;
        vWorld.y += (.049+.12*current.z)*sin(.93*position.x+1.23*position.z-2.76*weatherTime);
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec3 vWorld;
      varying vec4 vCurrent;
      uniform sampler2D flow;
      void main() {
        vec3 view = normalize(cameraPosition-vWorld);
        vec2 water = vec2(vWorld.x*.029,vCurrent.x*.63);
        float shoal = vCurrent.y;
        float wake = vCurrent.z;
        // Cross-faded advection cycles keep the rapid moving at a steady
        // speed through bends and around stationary rocks.
        vec2 phase = fract(vec2(0.,.5)+weatherTime*.421);
        vec2 displacement = vec2(.196-.083*shoal-.049*wake,.094*vCurrent.w);
        vec2 a = water-displacement*phase.x;
        vec2 b = water-displacement*phase.y;
        float blend = abs(phase.x*2.-1.);
        vec3 driftA = texture2D(flow,a).rgb;
        vec3 driftB = texture2D(flow,b).rgb;
        vec3 eddy = mix(driftA,driftB,blend);
        vec3 swell = mix(texture2D(flow,a*2.71-.14*driftA.rb).rgb,
                         texture2D(flow,b*2.71-.14*driftB.rb).rgb,blend);
        vec3 ripple = mix(texture2D(flow,a*7.4+.14*driftA.gb).rgb,
                          texture2D(flow,b*7.4+.14*driftB.gb).rgb,blend);
        vec2 n = (eddy.rg+swell.gb+.65*ripple.gr-1.325)*vec2(.47,.32);
        vec3 normal = normalize(vec3(n.x,1.,n.y));
        vec3 ray = reflect(-view,normal);
        float specular = pow(max(dot(ray,sun),0.),65.);
        vec3 bed = mix(vec3(.008,.046,.061),vec3(.024,.111,.097),shoal);
        bed *= .4+.87*eddy.g+.51*swell.b;
        float fresnel = .13+.74*pow(max(0.,1.-abs(dot(normal,view))),3.);
        vec3 color = mix(bed,airLight(ray)*(.49+.57*ripple.b),fresnel);
        color += beam*.48*specular;
        float chop = smoothstep(.39,.91,texture2D(flow,water*.89).r+.24*eddy.g);
        float surf = .47*eddy.r+.39*swell.b+.14*ripple.g+.43*wake+.18*shoal+.13*chop;
        float froth = smoothstep(.746,1.,surf);
        float streak = smoothstep(.76,.94,swell.g*.61+eddy.b*.39+.12*shoal+.28*wake);
        vec3 white = vec3(.41,.51,.52)*(.63+.62*ripple.r);
        color = mix(color,white,max(froth,.49*streak));
        gl_FragColor = vec4(aerialPerspective(color,vWorld),1.);
        ${finish}
      }
    `
  });
  const watercourse = new Mesh(water, surface);
  watercourse.name = 'River beneath the parapet';
  watercourse.renderOrder = 130;
  group.add(watercourse);
  return group;
}
