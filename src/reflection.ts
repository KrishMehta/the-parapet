import * as T from 'three';

import { GRADE, LENGTH, height, smooth } from './crossing';

const WET = 1;
const LANDING = 2;

// Only the nearest walker is legible in the thin film. Exclude the rest
// of the cast, the first-person head cutaway and all submerged objects.
export function reflectRider(group: T.Group) {
  group.traverse(node => {
    if (node instanceof T.Mesh && node.layers.isEnabled(0)) node.layers.enable(LANDING);
  });
}

/** Reflect the eye and the two camera axes in the actual masonry plane.
 * The reflected camera sees the sky and architecture above the walking
 * surface. Move the near clipping plane to that surface to exclude the
 * underside of the tower and bridge. */
export function reflectedEye(
  eye: T.PerspectiveCamera,
  reflected: T.PerspectiveCamera,
  plane: T.Plane,
  aim: T.Vector3,
  clip: T.Vector4,
  corner: T.Vector4
) {
  eye.updateMatrixWorld();
  const distance = plane.distanceToPoint(eye.position);
  if (distance <= 0.02) return false;

  reflected.position.copy(eye.position).addScaledVector(plane.normal, -2 * distance);
  reflected.up.set(0, 1, 0).applyQuaternion(eye.quaternion).reflect(plane.normal);
  eye.getWorldDirection(aim).reflect(plane.normal).add(reflected.position);
  reflected.lookAt(aim);
  reflected.updateMatrixWorld();
  const projection = reflected.projectionMatrix.copy(eye.projectionMatrix);
  const e = projection.elements;
  e[8] *= -1; // Mirror the off-axis title framing as well.
  plane.applyMatrix4(reflected.matrixWorldInverse);
  clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  corner
    .set(Math.sign(clip.x), Math.sign(clip.y), 1, 1)
    .applyMatrix4(reflected.projectionMatrixInverse.copy(projection).invert());
  const reach = clip.dot(corner);
  if (reach < 0.0001) return false;
  clip.multiplyScalar(2 / reach);
  e[2] = clip.x;
  e[6] = clip.y;
  e[10] = clip.z + 1;
  e[14] = clip.w;
  reflected.projectionMatrixInverse.copy(projection).invert();
  return true;
}

export type WetView = {
  mirrorMap: { value: T.Texture | null };
  reflected: { value: T.Matrix4 };
  specularView: { value: number };
};

export function wetView(scene: T.Scene, low: boolean) {
  const uniforms: WetView = {
    mirrorMap: { value: null },
    reflected: { value: new T.Matrix4() },
    specularView: { value: 0 }
  };
  const mirror = new T.PerspectiveCamera();
  mirror.layers.set(WET);
  const plane = new T.Plane();
  const point = new T.Vector3();
  const aim = new T.Vector3();
  const clip = new T.Vector4();
  const corner = new T.Vector4();
  const size = new T.Vector2();
  let surface: T.WebGLRenderTarget | undefined;
  let ready = false;
  function setup(renderer: T.WebGLRenderer) {
    // Keep the view small and free of recursive surfaces, particles and
    // submerged terrain. The stone normal and water film blur this image.
    scene.traverse(node => {
      if (node instanceof T.Light || (node.userData.reflect && node.name !== 'lip' && node.name !== 'cobble')) {
        node.layers.enable(WET);
      }
    });
    surface = new T.WebGLRenderTarget(2, 2, {
      type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType
    });
    uniforms.mirrorMap.value = surface.texture;
    ready = true;
  }
  function draw(renderer: T.WebGLRenderer, camera: T.PerspectiveCamera, distance: number) {
    uniforms.specularView.value = 0;
    if (low) return;
    const grade = GRADE * smooth((distance + 2.2) / 3.4) * smooth((LENGTH + 0.8 - distance) / 4.2);
    plane.normal.set(0, 1, grade).normalize();
    plane.setFromNormalAndCoplanarPoint(plane.normal, point.set(0, height(distance), -distance));
    const above = plane.distanceToPoint(camera.position);
    const elevation = camera.getWorldDirection(aim).dot(plane.normal);
    const strength =
      smooth((above - 0.08) / 0.39) * smooth((0.95 + elevation) / 0.24) * smooth((0.47 - elevation) / 0.2);
    if (strength < 0.002 || !reflectedEye(camera, mirror, plane, aim, clip, corner)) return;
    if (!ready) setup(renderer);
    if (!surface) return;
    if (distance > LENGTH - 8 || distance < 2) mirror.layers.enable(LANDING);
    else mirror.layers.disable(LANDING);
    renderer.getDrawingBufferSize(size);
    const factor = Math.min(0.42, 592 / size.x);
    surface.setSize(Math.max(2, Math.round(size.x * factor)), Math.max(2, Math.round(size.y * factor)));
    uniforms.reflected.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
    uniforms.specularView.value = strength;
    const update = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(surface);
    renderer.render(scene, mirror);
    renderer.shadowMap.autoUpdate = update;
    renderer.setRenderTarget(null);
  }
  return { uniforms, draw };
}

export const wetReflection = /* glsl */ `
  uniform sampler2D mirrorMap;
  uniform mat4 reflected;
  uniform float specularView;
  vec3 reflectedColor(vec3 world, vec2 disturbance, vec3 environment) {
    if(specularView < .001) return environment;
    vec4 coord = reflected * vec4(world,1.);
    vec2 uv = coord.xy / max(.001,coord.w) * .5 + .5;
    vec2 border = smoothstep(vec2(.002),vec2(.067),min(uv,1.-uv));
    vec3 view = texture2D(mirrorMap,clamp(uv+disturbance,.002,.998)).rgb;
    return mix(environment,view,border.x*border.y*specularView);
  }
`;
