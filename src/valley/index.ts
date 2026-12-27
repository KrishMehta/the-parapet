import {
  Box3,
  Color,
  FogExp2,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  RepeatWrapping,
  type PerspectiveCamera,
  type Scene
} from 'three';

import { loadTexture } from '../texture';
import { academy } from './academy';
import { alpineRange, asset, sky } from './atmosphere';
import { course, escarpment } from './course';
import { groundQuery } from './ground';
import { mist } from './mist';
import { relief } from './relief';
import { river } from './river';

export async function createValley(scene: Scene, low: boolean) {
  const group = new Group();
  group.name = 'Southern ridge and ravine';
  const weather = { weatherTime: { value: 0 }, wind: { value: 0 }, drift: { value: 0 } };
  const repeat = async (name: string) => {
    const texture = await loadTexture(asset(name));
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = 2;
    return texture;
  };
  const stone = repeat('cliff.webp');
  const [clouds, flow, cliff, strata, firs, peaks, { wards, stonework }] = await Promise.all([
    loadTexture(asset(low ? 'cirrus-low.webp' : 'cirrus.webp')),
    repeat('flow.webp'),
    stone,
    repeat('strata.webp'),
    loadTexture(asset('firs.webp')),
    alpineRange(weather, low, stone),
    academy(weather, low)
  ]);
  const { land, rock } = relief(weather, low, flow, cliff, strata, firs);
  const training = course(weather, cliff, stonework);
  group.add(
    sky(weather, clouds, flow),
    ...peaks,
    wards,
    land,
    river(weather, low, flow, rock),
    escarpment(rock, low),
    training.group,
    mist(weather, low, flow)
  );
  scene.background = new Color(0x75899a);
  scene.fog = new FogExp2(0x8ca3b3, 0.0046);
  scene.add(group);
  // Spheres around the distant sectors overlap the entire sky. Cull their
  // tighter boxes, especially when looking down at the river.
  const frustum = new Frustum();
  const view = new Matrix4();
  const chunks: { node: Mesh; box: Box3 }[] = [];
  group.updateMatrixWorld(true);
  group.traverse(node => {
    if (!(node instanceof Mesh) || !node.frustumCulled || node === training.drum) return;
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    const box = node.geometry.boundingBox!.clone().applyMatrix4(node.matrixWorld);
    chunks.push({ node, box: box.expandByScalar(1) });
  });
  return {
    ground: groundQuery(group, rock),
    update(time: number, camera: PerspectiveCamera, wind: number) {
      const dt = Math.max(0, Math.min(0.25, time - weather.weatherTime.value));
      weather.weatherTime.value = time;
      weather.wind.value = wind;
      weather.drift.value += dt * (0.24 + 1.07 * wind);
      training.drum.rotation.z = 2.2 - 1.28 * time;
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const { node, box } of chunks) node.visible = frustum.intersectsBox(box);
    }
  };
}
