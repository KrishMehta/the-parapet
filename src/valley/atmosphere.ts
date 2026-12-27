import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
  TextureLoader,
  Uint16BufferAttribute,
  type Texture
} from 'three';

export const asset = (name: string) => import.meta.env.BASE_URL + 'valley/' + name;
export const sampler = new TextureLoader();

export async function binary(name: string) {
  const response = await fetch(asset(name));
  if (!response.ok) throw new Error('Could not load ' + name);
  return response.arrayBuffer();
}

export type Weather = {
  weatherTime: { value: number };
  drift: { value: number };
  wind: { value: number };
};

// Linear radiance throughout. Pale breaks over the pass light the cloud
// edges, while denser blown spray settles near the river.
export const atmosphere = /* glsl */ `
  uniform float weatherTime, drift, wind;
  const vec3 sun = normalize(vec3(.55,.26,-.81));
  const vec3 beam = vec3(1.,.793,.555);
  const vec3 silver = vec3(.174,.234,.288);
  const float tau = 6.2831853;
  vec3 airLight(vec3 dir) {
    float facing = max(0., dot(dir, sun));
    return silver * (.76+.26*facing) + beam*(.065*pow(facing,7.)+.15*pow(facing,55.));
  }
  vec3 aerialPerspective(vec3 color, vec3 world) {
    vec3 view = world - cameraPosition;
    float reach = max(length(view), 1.);
    vec3 direction = view/reach;
    float floorMist = 1.-smoothstep(-65.,-3.,world.y);
    float veil = min(reach, 215.)*.00092 + reach*.00068;
    veil *= (.94+.48*floorMist)*exp(-.00124*max(world.y,0.));
    vec3 tint = airLight(direction) * mix(vec3(1.), vec3(.47,.62,.67), floorMist);
    return mix(tint, color, exp(-veil));
  }
`;

export const finish = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5)/255.;
`;

export const distantVertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vWorld = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.);
  }
`;

export function sky(weather: Weather, clouds: Texture, flow: Texture) {
  clouds.wrapS = RepeatWrapping;
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { ...weather, clouds: { value: clouds }, flow: { value: flow } },
    vertexShader: /* glsl */ `
      varying vec3 vRay;
      void main() {
        vRay = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      uniform sampler2D clouds, flow;
      varying vec3 vRay;
      void main() {
        vec3 ray = normalize(vRay);
        float elevation = max(ray.y,0.);
        float facing = max(dot(ray,sun),0.);
        float horizon = exp(-4.2*elevation);
        float shaft = exp(-5.4*length(sun-ray));

        // Reproject the volume bake into a low overcast sky. A second,
        // lower layer of scud moves markedly faster with the crosswind.
        vec3 shift = vec3(.35*sin(drift*.012),0.,-.16*sin(.0046*weatherTime));
        vec3 s = normalize(ray-shift*(.09+elevation));
        vec2 uv = vec2(.5 + atan(s.x,-s.z)/tau,asin(clamp(s.y,0.,1.))*4./tau);
        vec2 dx = dFdx(uv), dy = dFdy(uv);
        dx.x -= floor(dx.x+.5);
        dy.x -= floor(dy.x+.5);
        vec3 volume = textureGrad(clouds,uv,dx,dy).rgb;
        vec2 p = ray.xz*(.68/(.21+elevation))+vec2(-.0035*drift,.0017*weatherTime);
        vec3 n = texture2D(flow,p).rgb;
        vec3 scud = texture2D(flow,p*1.89+.015*n.gb).rgb;
        float swell = smoothstep(.18,.87,n.r+.4*(scud.b-.5));
        vec3 clear = mix(vec3(.11,.20,.29),vec3(.44,.53,.60),horizon);
        clear += beam*(.22*pow(facing,12.)+.46*shaft);
        vec3 lit = vec3(.115,.181,.263)*volume.g
          + vec3(.49,.479,.454)*volume.r*(.51+1.31*pow(facing,15.));
        lit *= .87+.22*n.g+.11*scud.b;
        vec3 light = mix(clear,clear*(1.-volume.b)+lit,smoothstep(.0,.20,elevation));
        light = mix(light,vec3(.065,.105,.154)*(.47+n.r+scud.b),swell*.2);
        light += (.39+.49*shaft)*beam*shaft*(1.-.64*volume.b);
        gl_FragColor=vec4(light,1.);
        ${finish}
      }
    `
  });
  const vault = new Mesh(new BoxGeometry(2, 2, 2), material);
  vault.name = 'Storm front';
  vault.frustumCulled = false;
  vault.renderOrder = 900;
  return vault;
}

// Alpine terrain adapted from swissALTI3D, ©swisstopo. The relief and
// six shared-edge sectors are the same data used by The Gauntlet.
const columns = 257,
  rows = 129,
  sectors = 6;

// Draw sectors in halves so oblique and downward views can skip unseen peaks.
function sector(field: Int16Array, index: number, step: number, half: number) {
  const xyz: number[] = [];
  const uv: number[] = [];
  const triangles: number[] = [];
  const span = (columns - 1) / 2;
  const start = span * half;
  const stride = span / step + 1;
  for (let r = 0; r < rows; r += step) {
    const v = r / (rows - 1);
    const radius = 970 + v * 2130;
    for (let c = start; c <= start + span; c += step) {
      const u = c / (columns - 1);
      const angle = Math.PI * ((u + index) / 3 - 1 / 9);
      const h = field[(index * rows + r) * columns + c] / 16;
      xyz.push(Math.sin(angle) * radius, h, -Math.cos(angle) * radius);
      uv.push(u, 1 - v);
      const i = xyz.length / 3 - 1;
      if (r && c > start) {
        triangles.push(i - stride - 1, i - stride, i - 1, i - 1, i - stride, i);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(new Uint16BufferAttribute(triangles, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

export async function alpineRange(weather: Weather, low: boolean, stone: Promise<Texture>) {
  const [relief, cliff, ...textures] = await Promise.all([
    binary('relief.bin'),
    stone,
    ...Array.from({ length: sectors }, (_, i) => sampler.loadAsync(asset((low ? 'ridge' : 'peak') + i + '.webp')))
  ] as const);
  const field = new Int16Array(relief);
  if (field.length !== rows * columns * sectors) throw new Error('Invalid alpine relief');
  return textures.flatMap((map: Texture, index: number) => {
    map.anisotropy = 2;
    const material = new ShaderMaterial({
      uniforms: { ...weather, radiance: { value: map }, stone: { value: cliff } },
      vertexShader: distantVertex,
      fragmentShader: /* glsl */ `
        ${atmosphere}
        varying vec2 vUv;
        varying vec3 vWorld;
        uniform sampler2D radiance;
        uniform sampler2D stone;
        void main() {
          // Remove the dry afternoon colour cast from the old lighting bake.
          vec3 texel = texture2D(radiance,vUv).rgb;
          float baked = dot(texel*texel,vec3(.27,.53,.20));
          vec3 world = vec3(.87,1.12,1.40)*baked;
          world += vec3(.32,.15,.052)*max(0.,texel.r-texel.b);
          vec2 p = vec2(vUv.x*10.+vWorld.y*.0007,vWorld.y*.0052+dot(vWorld.xz,vec2(.0035,-.0012)));
          vec3 detail = texture2D(stone,p).rgb;
          float snow = smoothstep(.28,.71,texel.b);
          float clefts = (detail.r-.5)*2.32+(detail.b-.5)*.57;
          world *= 1.+(1.-.78*snow)*clamp(clefts,-.58,.57);
          gl_FragColor=vec4(aerialPerspective(world,vWorld),1.);
          ${finish}
        }
      `
    });
    return [0, 1].map(half => {
      const mesh = new Mesh(sector(field, index, low ? 2 : 1, half), material);
      mesh.name = 'High alpine ridgeline ' + index + '.' + half;
      mesh.renderOrder = 200;
      return mesh;
    });
  });
}
