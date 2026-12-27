import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
  Uint16BufferAttribute,
  type Texture
} from 'three';

import { loadTexture } from '../texture';
import { filaments } from './squall';

export const asset = (name: string) => import.meta.env.BASE_URL + 'valley/' + name;

export async function binary(name: string) {
  const response = await fetch(asset(name));
  if (!response.ok) throw new Error('Could not load ' + name);
  return response.arrayBuffer();
}

export type Weather = {
  weatherTime: { value: number };
  drift: { value: number };
  wind: { value: number };
  cloudLight?: { value: number };
};

// Linear radiance throughout. Pale breaks over the pass light the cloud
// edges, while denser blown spray settles near the river.
export const atmosphere = /* glsl */ `
  uniform float weatherTime, drift, wind, cloudLight;
  const vec3 sun = normalize(vec3(.55,.26,-.81));
  const vec3 beam = vec3(1.,.793,.555);
  const vec3 silver = vec3(.153,.211,.273);
  const float tau = 6.2831853;
  const vec3 ion = vec3(.474,.659,1.);
  const vec3 thunderhead = normalize(vec3(-.436,.362,-.88));
  vec3 airLight(vec3 dir) {
    float facing = max(0., dot(dir, sun));
    float field = max(0.,dot(dir,thunderhead));
    return silver * (.77+.24*facing) + beam*(.049*pow(facing,7.)+.226*pow(facing,52.))
      + ion * cloudLight*(.044+.336*pow(field,13.));
  }
  vec3 aerialPerspective(vec3 color, vec3 world) {
    vec3 view = world - cameraPosition;
    float reach = max(length(view), 1.);
    vec3 direction = view/reach;
    float floorMist = 1.-smoothstep(-65.,-3.,world.y);
    float veil = min(reach, 215.)*.00086 + reach*.00061;
    veil *= (.94+.48*floorMist)*exp(-.00124*max(world.y,0.));
    vec3 tint = airLight(direction) * mix(vec3(1.), vec3(.47,.62,.67), floorMist);
    float exposure=smoothstep(-40.,18.,world.y);
    color*=1.+.46*cloudLight*exposure;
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

export function sky(weather: Weather, clouds: Texture, flow: Texture, low: boolean) {
  clouds.wrapS = RepeatWrapping;
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { ...weather, clouds: { value: clouds }, flow: { value: flow }, fork: { value: filaments(low) } },
    vertexShader: /* glsl */ `
      varying vec3 vRay;
      void main() {
        vRay = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      uniform sampler2D clouds, flow, fork;
      uniform float cell;
      varying vec3 vRay;
      void main() {
        vec3 ray = normalize(vRay);
        float elevation = max(ray.y,0.);
        float facing = max(dot(ray,sun),0.);
        float horizon = exp(-4.2*elevation);
        float separation=length(sun-ray);
        float shaft = exp(-5.4*separation);

        // Reproject the volume bake into a low overcast sky. A second,
        // lower layer of scud moves markedly faster with the crosswind.
        vec3 shift = vec3(.35*sin(drift*.012),0.,-.16*sin(.0046*weatherTime));
        vec3 s = normalize(ray-shift*(.09+elevation));
        vec2 uv = vec2(.5 + atan(s.x,-s.z)/tau,asin(clamp(s.y,0.,1.))*4./tau);
        vec2 dx = dFdx(uv), dy = dFdy(uv);
        dx.x -= floor(dx.x+.5);
        dy.x -= floor(dy.x+.5);
        vec3 volume = textureGrad(clouds,uv,dx,dy).rgb;
        vec2 p = ray.xz*(.41/(.24+elevation))+vec2(-.0035*drift,.0017*weatherTime);
        vec3 n = texture2D(flow,p,1.46).rgb;
        vec3 scud = texture2D(flow,p*1.69+.041*n.gb,1.72).rgb;
        vec3 tendril=texture2D(flow,p*3.15+.078*scud.br-vec2(.0051*drift,0.),1.4).rgb;
        // A ragged, fast foreground layer crosses the brighter gap in the
        // high deck. Its shape comes from the valley's packed flow map.
        float cloud=n.r+.425*(scud.b-.5)+.127*(tendril.g-.5);
        float swell = smoothstep(.27,.79,cloud);
        float eddy = smoothstep(.33,.93,scud.g+.53*(tendril.r-.5));
        vec3 clear = mix(vec3(.077,.143,.221),vec3(.416,.493,.566),horizon);
        clear += beam*(.22*pow(facing,12.)+.34*shaft);
        float back=pow(facing,14.);
        vec3 lit = vec3(.075,.118,.171)*volume.g
          + mix(vec3(.27,.29,.302),vec3(.65,.541,.412),back)*volume.r*(.62+1.17*back);
        lit *= (.73+.34*n.g+.18*scud.b)*(.896+.189*tendril.g);
        vec3 light = mix(clear,clear*(1.-volume.b)+lit,smoothstep(.0,.19,elevation));
        vec3 underside=vec3(.031,.051,.082)*(.3+n.r+scud.b);
        underside+=vec3(.088,.103,.124)*eddy*smoothstep(.45,.98,n.g);
        float layer=smoothstep(.04,.34,elevation);
        float thickness=(.48+.52*volume.b)*layer*swell;
        light = mix(light,underside,thickness*.53);
        // Forward scattering through the upper cloud bank. Leave small
        // slivers of warm light between the two moving cloud layers.
        float window=max(.0,1.-.71*volume.b-.49*swell*layer);
        float edge=1.-smoothstep(.0,.37,abs(cloud-.39));
        vec3 honey=vec3(1.,.677,.364);
        light+=honey*(.41+.91*shaft)*shaft*window;
        light+=honey*(.57*back+.61*shaft)*edge*layer*(.29+.69*eddy)*(1.-.83*volume.b);
        light+=vec3(1.,.811,.59)*exp(-26.*separation)*window*4.1;
        float field=pow(max(0.,dot(ray,thunderhead)),9.);
        light+=ion*cloudLight*(.043+field*(.352+1.93*field))*(.63+eddy+.57*scud.b-.41*volume.b);
        if(cloudLight>.001) {
          vec2 coord=vec2(.5+(ray.x+.553+.044*sin(cell*15.))/.441,(ray.y-.063)/.523);
          vec2 tile=vec2(mod(cell,2.),1.-floor(cell*.5));
          float glow=texture2D(fork,(clamp(coord,.002,.998)+tile)*.5).r;
          float clearAir=smoothstep(.11,.31,ray.y)*(1.-smoothstep(.33,.576,ray.y));
          clearAir*=step(.0,-ray.z)*smoothstep(.0,.056,min(coord.x,1.-coord.x));
          light+=vec3(.87,.924,1.)*glow*(cloudLight*5.85)*clearAir*(1.23-.74*volume.b);
        }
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
    ...Array.from({ length: sectors }, (_, i) => loadTexture(asset((low ? 'ridge' : 'peak') + i + '.webp')))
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
          vec3 norm=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
          float slope=abs(norm.y);
          float ridge=max(0.,dot(norm,sun));
          float ice=smoothstep(.15,.83,snow+.41*(slope-.5)+.31*(detail.b-.5));
          world*=.89+.24*ice;
          world+=vec3(.99,.87,.73)*ice*(.035+ridge*.27);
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
