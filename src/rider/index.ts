import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

import { fitGear } from './gear';
import { dressHair } from './hair';
import { Motion } from './motion';
import { rucksack } from './pack';
import { presets, type RiderPose } from './pose';
import { createTailoring } from './proportions';
import { silhouette } from './silhouette';
import { cornea, skin, trainingKit } from './surface';

export { presets, type RiderPose, type RiderState, type Contact } from './pose';
export { pullPose } from './recovery';
export { setRiderRain } from './surface';

export interface Rider {
  /** Position at the soles. Rotate about Y, with zero facing along -Z. */
  group: THREE.Group;
  readonly eye: THREE.Vector3;
  update(dt: number, pose?: RiderPose): void;
  setFirstPerson(enabled: boolean): void;
  dispose(): void;
}

const library = new Map<string, Promise<THREE.Group>>();
const textures = new Map<string, THREE.Texture>();
// GLTF geometry can be shared by a player and an onlooker. On the
// last release, let Three free the buffers and its hidden morph data textures.
// Keep the parsed assets for instant re-selection without another download.
type HeadResource = THREE.Texture | THREE.BufferGeometry;
const resident = new Map<HeadResource, number>();

function useHead(head: THREE.Group) {
  const items = new Set<HeadResource>();
  head.traverse(part => {
    if (!(part instanceof THREE.SkinnedMesh)) return;
    items.add(part.geometry);
    if (part.name === 'Face' || part.name === 'Eyes') {
      const { map } = part.material as THREE.MeshStandardMaterial;
      if (map) items.add(map);
    }
  });
  for (const item of items) resident.set(item, (resident.get(item) ?? 0) + 1);
  return () => {
    for (const item of items) {
      const refs = resident.get(item)!;
      if (refs > 1) resident.set(item, refs - 1);
      else {
        resident.delete(item);
        item.dispose();
      }
    }
    items.clear();
  };
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

function asset(name: string): Promise<THREE.Group> {
  let promise = library.get(name);
  if (!promise) {
    const url = import.meta.env.BASE_URL + 'rider/' + name + '.glb';
    promise = loader.loadAsync(url)
      .then(({ scene }) => {
        const costume = name.startsWith('uniform-');
        scene.traverse(node => {
          if (!(node instanceof THREE.SkinnedMesh)) return;
          const material = node.material as THREE.MeshStandardMaterial;
          // GLTFLoader can resolve a scene after a failed image request. Both
          // detail levels need these maps, so reject before caching a bare mesh.
          const needsNormal = costume || node.name === 'Face' || node.name === 'Hair';
          if (
            !material.map ||
            (needsNormal && !material.normalMap) ||
            (costume && (!material.roughnessMap || !material.metalnessMap))
          ) {
            throw new Error('Missing rider texture for ' + name + '/' + node.name);
          }
          // The two cuts use one atlas and all portraits share several
          // charts. GLTFLoader's cache ends at each file, so intern these
          // textures across files before the renderer allocates GPU storage.
          for (const channel of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const) {
            const texture = material[channel];
            if (!texture?.name) continue;
            const key = texture.name + '|' + texture.colorSpace;
            const shared = textures.get(key);
            if (shared) material[channel] = shared;
            else textures.set(key, texture);
          }
          if (node.name === 'Uniform' || node.name.startsWith('Kit')) trainingKit(material);
          if (node.name === 'Hair') dressHair(material);
          if (node.name === 'Face') skin(material);
          if (node.name === 'Eyes') cornea(material);
          if (node.name === 'Brow' || node.name === 'Lashes') {
            material.alphaTest = 0.025;
            material.transparent = true;
            material.depthWrite = false;
            material.forceSinglePass = true;
            material.opacity = node.name === 'Brow' ? 0.93 : 0.82;
          }
          if (material.map) material.map.anisotropy = 4;
          if (material.normalMap) material.normalMap.anisotropy = 2;
          material.shadowSide = THREE.FrontSide;
        });
        return scene;
      })
      .catch(error => {
        library.delete(name);
        throw error;
      })
      .finally(() => {
        // The parsed scene stays in the library. Release the encoded GLB.
        THREE.Cache.remove('file:' + url);
      });
    library.set(name, promise);
  }
  return promise;
}

type Dress = { background?: boolean; inverseBoots?: boolean; officer?: boolean; shadows?: boolean };

export async function createRider(preset = 0, dress: Dress = {}): Promise<Rider> {
  const { background = false, inverseBoots = false, officer = false, shadows = !background } = dress;
  const index = Number.isInteger(preset) && presets[preset] ? preset : 0;
  const lod = background ? '-low' : '';
  const [uniform, head] = await Promise.all([
    asset('uniform-' + presets[index].body + lod),
    asset('head-' + index + lod)
  ]);
  const releaseHead = useHead(head);
  const group = clone(uniform) as THREE.Group;
  group.name = presets[index].name;
  // Both uniform cuts share their leather textures. Keep only the selected
  // rider's equipment, including on lower-detail cadets.
  const unused: THREE.Object3D[] = [];
  group.traverse(part => {
    if (part.name.startsWith('Kit') && part.name !== 'Kit' + index) unused.push(part);
    if (part.name === 'HeldBlade' || part.name === 'Carving') unused.push(part);
  });
  for (const part of unused) part.removeFromParent();
  const primary = group.getObjectByName('Uniform') as THREE.SkinnedMesh;
  const skeleton = primary.skeleton;
  // All costume pieces and the portrait share a single skeleton. Geometry,
  // textures and materials are shared with the other cadets.
  head.traverse(node => {
    if (!(node instanceof THREE.SkinnedMesh)) return;
    const mesh = node.clone();
    mesh.bind(skeleton, node.bindMatrix);
    group.add(mesh);
  });
  const parts: THREE.SkinnedMesh[] = [];
  group.traverse(node => {
    if (!(node instanceof THREE.SkinnedMesh)) return;
    if (node.skeleton !== skeleton) node.bind(skeleton, node.bindMatrix);
    node.castShadow = !background && !['Brow', 'Lashes', 'Eyes'].includes(node.name);
    node.receiveShadow = true;
    node.frustumCulled = true;
    node.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.52);
    parts.push(node);
  });
  const tailoring = createTailoring(index);
  for (const mesh of parts) mesh.geometry = tailoring.fit(mesh);
  const kit = group.getObjectByName('Kit' + index) as THREE.SkinnedMesh;
  const firstPerson = { value: 0 };
  const bearing = { value: 0 };
  const viewMaterial = (primary.material as THREE.MeshStandardMaterial).clone();
  const motion = new Motion(group, skeleton, parts, index);
  trainingKit(viewMaterial, firstPerson, presets[index].body === 'm', bearing, motion.shoulders);
  primary.material = kit.material = viewMaterial;
  const gear = fitGear(group, primary, kit, inverseBoots, officer);
  const shadow = shadows ? silhouette(
    primary, kit, group.getObjectByName('Face') as THREE.SkinnedMesh,
    group.getObjectByName('Hair') as THREE.SkinnedMesh, gear.bootCount
  ) : undefined;
  if (shadow) group.add(shadow);
  const pack = officer ? undefined : rucksack(viewMaterial, background, presets[index].body === 'm');
  if (pack) group.getObjectByName('Chest')!.add(pack.mesh);
  let first = false;
  function update(dt: number, pose: RiderPose = {}) {
    motion.update(Math.max(0, Math.min(0.1, dt)), pose);
    pack?.update(pose.pack ?? 0);
    const progress = pose.progress ?? 0;
    bearing.value = pose.state === 'hang' ? 1 : pose.state === 'pull' ? 1 - progress :
      pose.state === 'reach' ? Math.max(0, progress * 4 - 3) : 0;
    gear.exchange(pose.state === 'exchange' ? (pose.progress ?? 0) : pose.untraded ? 0 : 1);
  }
  update(0);
  return {
    group,
    eye: motion.eye,
    update,
    setFirstPerson(enabled) {
      if (enabled === first) return;
      first = enabled;
      firstPerson.value = Number(enabled);
      for (const part of parts) {
        if (part !== primary && part !== kit) part.visible = !first;
      }
      pack?.view(first);
      gear.view(first);
    },
    dispose() {
      group.removeFromParent();
      skeleton.dispose();
      gear.dispose();
      shadow?.geometry.dispose();
      shadow?.material.dispose();
      viewMaterial.dispose();
      tailoring.dispose();
      releaseHead();
      group.clear();
    }
  };
}
