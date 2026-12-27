import * as T from 'three';

import { RISE } from './crossing';
import { flagTexture } from './emblem';
import type { Batch } from './stone';

// Coordinates describe the top seam. The hem and fork move with the wind,
// leaving the top edge sewn to the same crossbar at every wind strength.
const standards = [-1, 1].flatMap(side => [
  [side * 2.754, 4.22, 1.143, 0.69, 2.05, 1],
  [side * 2.9, RISE + 6.56, -70.12, 1.23, 3.58, 1],
  [side * 6.82, RISE + 1.43, -69.23, 2.45, 10.5, 0.058],
  [side * 6.8, RISE + 8.66, -70.31, 1.08, 4.12, 0.069]
]);

export function crossbars(b: Batch, turret: boolean) {
  for (const [x, y, z, w] of standards) {
    if (z > 0 !== turret || w > 2) continue;
    const reach = 0.61 * w;
    const thick = 0.032 * w;
    b.rod('iron', [x - reach, y, z], [x + reach, y, z], thick, 8);
    for (const side of [-1, 1]) {
      const tip = x + reach * side;
      b.rod('brass', [tip - thick, y, z], [tip + thick, y, z], thick * 1.69, 8);
      for (const offset of [0.21, 0.45]) {
        b.hoop('brass', [x + side * w * offset, y, z], thick * 1.18, 0.009, [0, Math.PI / 2, 0], 8, 4);
      }
      if (z < -70.2) b.beam('iron', [tip, y, z], [tip, y - 0.26, z - 0.64], 0.049, 0.049, 0);
    }
  }
}

export function banners(scene: T.Scene, low: boolean) {
  const cloth = new T.CanvasTexture(flagTexture(0));
  cloth.colorSpace = T.SRGBColorSpace;
  cloth.anisotropy = 4;
  const clock = { value: 0 };
  const strength = { value: 0 };
  const plane = new T.PlaneGeometry(1, 1, low ? 12 : 22, low ? 18 : 32);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setAttribute(
    'anchor',
    new T.InstancedBufferAttribute(new Float32Array(standards.flatMap(s => s.slice(0, 3))), 3)
  );
  geometry.setAttribute(
    'fabric',
    new T.InstancedBufferAttribute(new Float32Array(standards.flatMap(s => s.slice(3))), 3)
  );
  geometry.instanceCount = standards.length;
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { cloth: { value: cloth }, clock, strength },
    vertexShader: `
      attribute vec3 anchor, fabric;
      uniform float clock, strength;
      varying vec2 coord;
      varying vec3 world,face;
      varying float folds;
      vec3 wave(float u,float v) {
        float w=fabric.x, h=fabric.y, fly=fabric.z;
        float swing=fly*strength;
        float delay=6.8*v+2.18*u+anchor.x*.97-clock*5.47;
        float whip=sin(delay)+.32*sin(delay*2.47-1.33*u);
        float gather=sin(15.*u+sin(5.36*v+anchor.x-clock*2.31))+.36*sin(35.*u+delay*.85);
        float free=smoothstep(.0,.32,v);
        float fork=(1.-abs(u)*2.)*pow(max(.0,v),12.)*w*(.36+.18*fly);
        float x=w*u*(1.-.062*free)+h*v*(.81*swing*(.64+.36*v)+.029*whip*fly*v);
        float y=-h*v*sqrt(1.-.504*swing*swing)+fork+.19*w*swing*u*free+.033*w*whip*v;
        float z=w*free*(.115+.048*gather)+v*(.084*h+.233*w*whip*mix(.14,1.,fly));
        return vec3(x,y,z);
      }
      void main(){
        float u=position.x,v=.5-position.y;
        vec3 p=wave(u,v);
        vec3 across=wave(u+.002,v)-p;
        vec3 down=wave(u,v+.002)-p;
        face=normalize(cross(down,across));
        world=anchor+p;
        coord=position.xy+.5;
        folds=clamp(.63+1.82*(p.z-.084*v*fabric.y)/fabric.x,.45,1.11);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D cloth;
      varying vec2 coord;
      varying vec3 world,face;
      varying float folds;
      void main(){
        vec3 n=normalize(face)*(gl_FrontFacing?1.:-1.);
        vec3 eye=normalize(cameraPosition-world);
        vec3 light=normalize(vec3(.49,.52,-.76));
        vec3 albedo=texture2D(cloth,coord).rgb;
        float edge=pow(1.-clamp(dot(n,eye),0.,1.),3.);
        float gold=smoothstep(.034,.49,albedo.r);
        float rim=pow(max(0.,dot(n,normalize(eye+light))),26.);
        vec3 col=albedo*vec3(.66,.71,.77)*(.81+.32*n.y+.61*abs(dot(n,light)))*folds;
        col+=vec3(.35,.493,.76)*(.006+.032*edge+.033*rim)*folds;
        col+=gold*vec3(1.,.76,.386)*(.067+.19*edge+rim*.83);
        float haze=1.-exp(-.000021*dot(cameraPosition-world,cameraPosition-world));
        gl_FragColor=vec4(mix(col,vec3(.22,.316,.412),haze),1.);
        #include <colorspace_fragment>
      }
    `
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'Wing standards';
  mesh.frustumCulled = false;
  mesh.userData.reflect = true;
  scene.add(mesh);
  return (time: number, wind: number) => {
    clock.value = time;
    strength.value = wind;
  };
}
