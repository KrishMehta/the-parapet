import * as T from 'three';

import { GRADE, HALF_WIDTH, LENGTH, clamp, height } from './crossing';
import type { Rider } from './rider';

/** Contact occlusion under hands, boots and body in the overcast light, clipped to the cap. */
export function contacts(scene: T.Scene) {
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      polygonOffset: true,
      polygonOffsetUnits: -1,
      polygonOffsetFactor: -1,
      vertexShader: `
      varying vec2 uv0;
      varying vec3 world;
      varying float strength;
      void main() {
        uv0=uv*2.-1.;
        world=(instanceMatrix*vec4(position,1.)).xyz;
        strength=instanceColor.r;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }
    `,
      fragmentShader: `
      varying vec2 uv0;
      varying vec3 world;
      varying float strength;
      void main() {
        if (world.z<0. && world.z>-${LENGTH.toFixed(1)} && abs(world.x)>${HALF_WIDTH.toFixed(3)}) discard;
        gl_FragColor=vec4(.018,.018,.033,strength*(1.-smoothstep(.06,1.,length(uv0))));
      }
    `
    }),
    30
  );
  // Initialise the instance colour attribute before shader precompilation.
  mesh.setColorAt(0, new T.Color());
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);
  const point = new T.Vector3(),
    patch = new T.Object3D(),
    tint = new T.Color();
  const bones = new WeakMap<Rider, { boots: T.Object3D[]; hands: T.Object3D[] }>();
  function stamp(x: number, z: number, yaw: number, width: number, length: number, alpha: number, lift = .003) {
    if (alpha < 0.006 || mesh.count === mesh.instanceMatrix.count) return;
    const onCap = z < 0 && z > -LENGTH;
    const stair = z > 4.44 && z < 9.18 && Math.abs(x) < 1.24;
    const ground = stair ? -0.166 * Math.floor((z - 4.44) / 0.3) : height(-z);
    patch.position.set(x, ground + lift, z);
    patch.rotation.set((onCap ? Math.atan(GRADE) : 0) - Math.PI / 2, 0, yaw, 'XYZ');
    patch.scale.set(width, length, 1);
    patch.updateMatrix();
    mesh.setMatrixAt(mesh.count, patch.matrix);
    mesh.setColorAt(mesh.count++, tint.setRGB(alpha, 0, 0));
  }
  return (actors: Rider[]) => {
    mesh.count = 0;
    for (const r of actors) {
      const { position: p, visible, rotation } = r.group;
      if (!visible) continue;
      let joints = bones.get(r);
      if (!joints) {
        const pair = (part: string) => ['L', 'R'].map(side => r.group.getObjectByName(part + side)!);
        joints = { boots: pair('Boot'), hands: pair('Tips') };
        bones.set(r, joints);
      }
      const yaw = rotation.y;
      const cap = p.z < 0 && p.z > -LENGTH;
      const drop = height(-p.z) - p.y;
      if (drop > .15 && p.z < 4.44) {
        // The finger joints rest 25 mm above the coping in both cuts.
        // Fade at release as the knuckles come up, before the hips turn.
        if (!cap || drop > 2) continue;
        for (const tip of joints.hands) {
          tip.getWorldPosition(point);
          const rise = point.y - height(-point.z);
          const lateral = Math.abs(Math.abs(point.x) - HALF_WIDTH);
          const load = clamp(1 - Math.abs(rise - .025) * 23) * clamp((.077 - lateral) * 34);
          if (!load) continue;
          const side = Math.sign(point.x);
          const centre = point.x - side * .023;
          stamp(centre, point.z, 0, .177, .148, .49 * load, .0006);
          stamp(centre, point.z, 0, .082, .103, .62 * load, .0006);
          stamp(side * (HALF_WIDTH - .006), point.z - Math.sign(point.z - p.z) * .088,
            0, .075, .049, .63 * load, .0006);
        }
        continue;
      }
      if (p.z < 4.4) stamp(p.x, p.z, yaw, cap ? 0.45 : 1.12, 1.07, 0.36);
      for (const bone of joints.boots) {
        bone.getWorldPosition(point);
        const sole = bone.matrixWorld.elements;
        const angle = Math.atan2(sole[8],sole[10]);
        const rise = point.y - height(-point.z) - 0.088;
        stamp(
          point.x - 0.052 * Math.sin(angle),
          point.z - 0.052 * Math.cos(angle),
          angle,
          0.237,
          0.5,
          0.82 * clamp(1 - rise * 8)
        );
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
}
