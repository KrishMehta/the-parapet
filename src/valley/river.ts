import { BufferGeometry, Float32BufferAttribute, Group, Mesh, ShaderMaterial, Vector3, type Texture } from 'three';

import { atmosphere, finish, type Weather } from './atmosphere';
import { bank } from './relief';
import { across, lips, riverWidth, riverY, riverZ, smooth } from './water';

// Rocks nearest the channel force water around them. The same center
// and width set the whitewater wake and displacement of the current.
function boulders() {
  let seed = 7317;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const rocks = [];
  for (let i = 0; i < 80; i++) {
    const x = (random() - 0.5) * 250;
    const side = i % 2 ? 1 : -1;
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
        const a = angle + (2 * Math.PI * (j + 0.34 * random())) / sides;
        const r = radius * (1.54 - 0.43 * level) * (0.76 + 0.42 * random());
        const x1 = Math.cos(a) * r;
        const z1 = Math.sin(a) * r;
        const y = level === 0 ? -3 : top * ((level === 1 ? 0.21 : 0.72) + 0.28 * random());
        positions.push(x + x1 - 0.35 * tilt * level * top, riverY + y + x1 * tilt, z + z1);
        light.push(tint * (0.41 + 0.29 * level));
        if (level > 0) {
          const k = first + (level - 1) * sides + j;
          const next = first + (level - 1) * sides + ((j + 1) % sides);
          indices.push(k, k + sides, next, next, k + sides, next + sides);
        }
      }
    }
    const cap = positions.length / 3;
    positions.push(x, riverY + top, z);
    light.push(tint);
    for (let j = 0; j < sides; j++) indices.push(cap, cap - sides + ((j + 1) % sides), cap - sides + j);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('exposure', new Float32BufferAttribute(light, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return {
    geometry,
    obstructions: rocks.filter(rock => rock.radius > 0.5).map(rock => ({ ...rock, center: riverZ(rock.x) }))
  };
}

// The river grid extends under the irregular banks. Sample where each
// profile meets the surface to place contact shadow and foam on that edge.
function shore(x: number, side: number, point: Vector3) {
  bank(x, side * 5, point);
  let z = point.z;
  let height = point.y;
  for (let d = 6; d <= 16; d++) {
    bank(x, side * d, point);
    if (point.y > riverY) return z + ((riverY - height) * (point.z - z)) / (point.y - height);
    z = point.z;
    height = point.y;
  }
  return z;
}

export function river(weather: Weather, low: boolean, flow: Texture, stone: ShaderMaterial) {
  const group = new Group();
  const { geometry, obstructions } = boulders();
  const rocks = new Mesh(geometry, stone);
  rocks.name = 'Erratics in the current';
  rocks.renderOrder = 119;
  group.add(rocks);

  const point = new Vector3();
  const points = [];
  const samples = [];
  const breakers = [];
  const triangles = [];
  const length = low ? 142 : 230;
  const breadth = low ? 28 : 56;
  for (let i = -length; i <= length; i++) {
    const x = across(i / length);
    const width = riverWidth(x);
    const center = riverZ(x);
    const chute = smooth(13, 7.9, width);
    const near = shore(x, 1, point);
    const far = shore(x, -1, point);
    for (let j = 0; j <= breadth; j++) {
      const u = 3.3 * (j / breadth - 0.5);
      const z = center + width * u;
      const k = points.length / 3;
      const depth = Math.min(near - z, z - far);
      const shallow = smooth(width * 0.66, 0, depth);
      let shadow = smooth(2.46, -0.12, depth);
      let crest = 0;
      let turbulence = 0;
      let eddy = 0;
      if (Math.abs(x) < 149) {
        for (const rock of obstructions) {
          const dx = (x - rock.x) / rock.radius;
          if (dx < -2.4 || dx > 13) continue;
          // Keep the bow against the stone, then turn both arms of the
          // wake along the channel. Water keeps moving through the wave.
          const offset = (z - rock.z + smooth(0, 4, dx) * (rock.center - center)) / rock.radius;
          const radius = Math.abs(offset) / (1 + 0.155 * dx);
          if (radius > 2.65) continue;
          const curl = smooth(-2.4, -0.7, dx) * smooth(13, 0, dx) * smooth(2.65, 0.52, radius);
          turbulence = Math.max(turbulence, curl);
          const wave = Math.abs(1.15 - Math.hypot(radius, Math.min(dx, 0)));
          shadow = Math.max(shadow, smooth(1.96, 0.92, dx * dx + offset * offset));
          crest = Math.max(crest, smooth(0.83, 0.09, wave) * smooth(9.4, 0, dx));
          eddy += Math.sign(offset) * curl * Math.cos(dx * 0.54);
        }
      }
      for (const [xx, , zz, radius, distance] of lips) {
        const dx = (x - xx - 1) / (radius + 1.9);
        const dz = (z - zz - distance) / (radius + 0.65);
        const foam = smooth(1.46, 0.35, dx * dx + dz * dz);
        turbulence = Math.max(turbulence, foam);
        crest = Math.max(crest, foam);
        eddy += dz * foam;
      }
      points.push(x, riverY, z);
      samples.push((z - center) * 0.071, shallow, turbulence, Math.max(-1, Math.min(1, eddy)));
      breakers.push(crest, chute, shadow);
      if (i > -length && j) {
        const a = k - breadth - 2;
        triangles.push(a, a + 1, k, a, k, k - 1);
      }
    }
  }
  const water = new BufferGeometry();
  water.setAttribute('position', new Float32BufferAttribute(points, 3));
  water.setAttribute('current', new Float32BufferAttribute(samples, 4));
  water.setAttribute('breakers', new Float32BufferAttribute(breakers, 3));
  water.setIndex(triangles);
  const surface = new ShaderMaterial({
    uniforms: { ...weather, flow: { value: flow } },
    vertexShader: /* glsl */ `
      attribute vec4 current;
      attribute vec3 breakers;
      varying vec4 vCurrent;
      varying vec3 vBreakers;
      varying vec3 vWorld;
      uniform float weatherTime;
      void main() {
        vWorld = position;
        vCurrent = current;
        vBreakers = breakers;
        float wave = sin(1.17*position.x+1.09*position.z-3.31*weatherTime);
        vWorld.y += .145*breakers.x+(.044+.088*current.z)*wave;
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec3 vWorld;
      varying vec4 vCurrent;
      varying vec3 vBreakers;
      uniform sampler2D flow;
      void main() {
        vec3 view = normalize(cameraPosition-vWorld);
        vec2 water = vec2(vWorld.x*.021,vCurrent.x*.81);
        float shoal = vCurrent.y;
        float wake = vCurrent.z;
        float bow = vBreakers.x;
        float chute = vBreakers.y;
        vec3 bedrock = texture2D(flow,water*.71).rgb;
        // Cross-faded advection cycles keep the rapid moving at a steady
        // speed through bends and around stationary rocks.
        vec2 phase = fract(vec2(0.,.5)+weatherTime*.391+.32*bedrock.r);
        vec2 displacement = vec2(.172+.047*chute-.068*shoal-.035*wake,.119*vCurrent.w);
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
        // Riffles break over shallow ledges, spilling thinner threads
        // of air and foam downstream even between the large boulders.
        float ledge = smoothstep(.39,.79,bedrock.g*.43+bedrock.r*.57+.095*chute);
        float crest = .5+.5*sin(2.83*vWorld.x+7.7*bedrock.r+5.4*eddy.b+.11*weatherTime);
        float rapid = ledge*(.41+.59*crest)+.57*bow+.47*wake;
        vec2 n = (eddy.rg+swell.gb+.65*ripple.gr-1.325)*vec2(.55,.39);
        vec3 normal = normalize(vec3(n.x+.21*rapid,.92-.23*rapid,n.y));
        vec3 ray = reflect(-view,normal);
        float specular = pow(max(dot(ray,sun),0.),72.);
        vec3 bed = mix(vec3(.004,.031,.049),vec3(.024,.151,.133),.61*shoal+.39*bedrock.r);
        bed *= .05+.98*eddy.g+.71*swell.b+.63*ledge;
        float fresnel = .069+.67*pow(max(0.,1.-abs(dot(normal,view))),3.);
        vec3 color = mix(bed,airLight(ray)*(.49+.57*ripple.b),fresnel);
        color += beam*.68*specular;

        float lace = .38*eddy.r+.38*swell.b+.24*ripple.g;
        float wash = smoothstep(.635,.899,lace+.26*rapid+.079*shoal+.074*wake);
        float scum = smoothstep(.621,.806,.49*eddy.b+.32*swell.r+.19*ripple.b+.075*chute+.129*wake);
        float edge = smoothstep(.69,.98,shoal+.12*eddy.r)*smoothstep(.42,.78,lace+.16*bedrock.b);
        float foam = max(wash,.34*scum)+.48*edge+.15*bow;
        vec3 white = vec3(.42,.55,.61)*(.21+.59*ripple.r+.51*swell.g+.25*bow);
        color = mix(color,white,min(foam,1.))*(1.-.54*vBreakers.z);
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
