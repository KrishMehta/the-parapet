import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { InstancedMesh, Matrix4, PerspectiveCamera, Scene, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

import { follow, poseRider, straight } from '../src/camera';
import { contacts } from '../src/contact';
import { Crossing, Feet, GRADE, HALF_WIDTH, STEP, hand, height, resting } from '../src/crossing';
import { fitGear } from '../src/rider/gear';
import { Motion } from '../src/rider/motion';
import { createTailoring } from '../src/rider/proportions';
import { pullPose } from '../src/rider/recovery';
import { presets } from '../src/rider/pose';
import { silhouette, silhouetteLayer } from '../src/rider/silhouette';

const sides = [-1, 1];
const v = new Vector3();

async function geometryOnly(name: string) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(parser => ({
    name: 'GeometryOnly',
    async beforeRoot() {
      parser.json.materials = parser.json.materials.map(({ name }: { name: string }) => ({ name }));
    }
  }));
  const file = readFileSync('public/rider/' + name + '.glb');
  const { scene } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
  return scene;
}

async function mannequin(cut: string) {
  const index = cut === 'm' ? 2 : 0;
  const scene = await geometryOnly('uniform-' + cut);
  const skin = scene.getObjectByName('Uniform') as SkinnedMesh;
  skin.geometry = createTailoring(index).fit(skin);
  const motion = new Motion(scene, skin.skeleton, [skin], index);
  const { position, skinIndex, skinWeight } = skin.geometry.attributes;
  const soles: number[][] = [[], []];
  const palms: number[][] = [[], []];
  const knees: number[] = [];
  for (let i = 0; i < position.count; i++) {
    let main = 0;
    for (let j = 1; j < 4; j++) {
      if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, main)) main = j;
    }
    const bone = skin.skeleton.bones[skinIndex.getComponent(i, main)].name;
    const side = Number(bone.endsWith('R'));
    if (/^(Palm|Thumb|Fingers|Tips)/.test(bone)) palms[side].push(i);
    if (/^(Calf|Thigh)/.test(bone)) knees.push(i);
    if (position.getY(i) < .09) soles[side].push(i);
  }

  // Sample the fitted, fully skinned mesh. Checking only the bone transforms
  // would miss a shifted cuff or a toe going through the coping on the turn.
  function gap(vertices: number[]) {
    let nearest = Infinity;
    for (const i of vertices) {
      skin.getVertexPosition(i, v).applyMatrix4(skin.matrixWorld);
      const a = Math.abs(v.x) - HALF_WIDTH + .007;
      const b = (v.y - height(-v.z)) / Math.hypot(1, GRADE) + .007;
      const distance = Math.min(0, Math.max(a, b)) + Math.hypot(Math.max(0, a), Math.max(0, b)) - .007;
      nearest = Math.min(nearest, distance);
    }
    return nearest;
  }
  const rider = {
    group: scene, eye: motion.eye,
    update: (dt: number, pose = {}) => motion.update(dt, pose),
    setFirstPerson() {},
    dispose() {}
  };
  return { rider, scene, motion, soles, knees, palms, gap };
}

test('The twin sword hilts do not protrude through the pack in Practice', async () => {
  const { scene } = await mannequin('m');
  const skin = scene.getObjectByName('Uniform') as SkinnedMesh;
  const kit = scene.getObjectByName('Kit9') as SkinnedMesh;
  const gear = fitGear(scene, skin, kit, false, false);
  const { index, attributes: { position } } = kit.geometry;
  for (const i of index!.array) {
    if (position.getY(i) > 1.54) assert.ok(position.getZ(i) < .09);
  }
  gear.dispose();
});

for (const cut of ['f', 'f-low']) {
  test('Exchanging the left boot keeps the knee guard and metal fittings intact (' + cut + ')', async () => {
    const { scene } = await mannequin(cut);
    const skin = scene.getObjectByName('Uniform') as SkinnedMesh;
    const kit = scene.getObjectByName('Kit0') as SkinnedMesh;
    const gear = fitGear(scene, skin, kit, false, false);
    const { index, drawRange, attributes: { position, uv, color } } = skin.geometry;
    gear.exchange(0);
    const original = Array.from({ length: color.count }, (_, i) => color.getX(i));
    gear.exchange(.5);
    const removed = new Set(index!.array.slice(0, drawRange.start));
    assert.ok(removed.size > 0);
    for (let i = drawRange.start; i < index!.count; i++) {
      assert.ok(!removed.has(index!.getX(i)), 'the handoff split a panel across triangles');
    }
    gear.view(true);
    assert.deepEqual(new Set(index!.array.slice(0, drawRange.start)), removed);
    gear.exchange(1);
    assert.equal(drawRange.start, 0);
    let changed = 0;
    for (let i = 0; i < position.count; i++) {
      if (removed.has(i)) assert.ok(position.getX(i) < 0 && position.getY(i) < .455);
      if (position.getX(i) < 0 && position.getY(i) < .085) assert.ok(removed.has(i));
      if (original[i] === color.getX(i)) continue;
      assert.ok(removed.has(i), 'dye changed outside the exchanged boot');
      assert.ok(uv.getX(i) <= .75 || uv.getY(i) >= .25, 'hardware recolored with the leather');
      changed++;
    }
    assert.ok(changed > 0);
    gear.exchange(0);
    for (let i = 0; i < color.count; i++) assert.equal(color.getX(i), original[i]);
    gear.dispose();
  });
}

for (const cut of ['f', 'm']) {
  test('Grip shadows follow the hands up the slope and clear on release (' + cut + ')', async () => {
    const { rider, scene, motion } = await mannequin(cut);
    const world = new Scene();
    const shade = contacts(world);
    const batch = world.children[0] as InstancedMesh;
    const matrix = new Matrix4();
    for (const side of sides) for (const progress of [0, .42, .72]) {
      const root = pullPose(side, 7, progress);
      scene.position.copy(root);
      scene.rotation.y = root.yaw;
      const leftHand = hand(side, 7, true), rightHand = hand(side, 7, false);
      motion.update(.03, { state: progress ? 'pull' : 'hang', progress, leftHand, rightHand });
      shade([rider]);
      if (progress === .72) {
        assert.equal(batch.count, 0);
        continue;
      }
      const points = Array.from({ length: batch.count }, (_, i) => {
        batch.getMatrixAt(i, matrix);
        return new Vector3().setFromMatrixPosition(matrix);
      });
      for (const target of [leftHand, rightHand]) {
        assert.ok(points.some(p => Math.abs(p.z - target.z) < .02 && Math.abs(p.x - target.x) < .07));
      }
      for (const point of points) {
        assert.ok(Math.abs(point.x) <= HALF_WIDTH && Math.abs(point.y - height(-point.z)) < .001);
      }
    }
  });

  test('The hands and rolling toe keep purchase during a haul from either edge (' + cut + ')', async () => {
    const { scene, motion, soles, palms, gap } = await mannequin(cut);
    for (const side of sides) {
      const leftHand = hand(side, 15, true), rightHand = hand(side, 15, false);
      for (let i = 0; i <= 50; i++) {
        const progress = i / 50;
        const root = pullPose(side, 15, progress);
        scene.position.copy(root);
        scene.rotation.y = root.yaw;
        motion.update(.03, { state: i ? 'pull' : 'hang', progress, wind: side, pack: side, grip: .26, leftHand, rightHand });
        scene.updateMatrixWorld(true);
        const fingers = palms.map(gap);
        const boots = soles.map(gap);
        const contact = Math.min(...fingers, ...boots);
        assert.ok(Math.abs(contact) < .001, 'surface distance ' + contact + ' at ' + progress);
        if (progress <= .64) assert.ok(Math.max(...fingers) < .001);
        if (i === 50) assert.ok(Math.max(...boots) < .001);
      }
    }
  });

  test('Early and late catches clear the masonry before both hands take the load (' + cut + ')', async () => {
    const { rider, scene, soles, knees, palms, gap } = await mannequin(cut);
    for (const side of sides) for (const delay of [0, .46]) {
      const sim = new Crossing('practice');
      sim.state = 'walk';
      sim.distance = 8;
      sim.x = (HALF_WIDTH - .002) * side;
      sim.vx = .51 * side;
      sim.feet = new Feet(sim.distance, sim.x);
      sim.tick({ ...resting(), steer: side });
      assert.equal(sim.state, 'slip');
      for (let i = 0; i < 140; i++) {
        const before = rider.eye.clone();
        sim.tick({ ...resting(), brace: delay > 0, grab: sim.age >= delay });
        poseRider(rider, sim, STEP);
        if (i > 0) assert.ok(before.distanceTo(rider.eye) < .12, 'the camera jumped during the catch');
        scene.updateMatrixWorld(true);
        const contact = Math.min(...soles.map(gap), ...palms.map(gap), gap(knees));
        assert.ok(contact > -.001, 'wall penetration ' + contact + ' at ' + sim.state + ' ' + i);
        if (sim.state === 'hang') break;
      }
      assert.equal(sim.state, 'hang');
      assert.ok(Math.max(...palms.map(gap)) < .001);
    }
  });

  test('A failed pull releases from the lip without a camera cut (' + cut + ')', async () => {
    const { rider } = await mannequin(cut);
    const camera = new PerspectiveCamera();
    const sim = new Crossing('practice');
    sim.state = 'walk';
    sim.distance = 8;
    sim.x = HALF_WIDTH - .022;
    sim.vx = .66;
    sim.feet = new Feet(sim.distance, sim.x);
    let highest = 0;
    let previous = camera.position.clone();
    for (let i = 0; i < 1140; i++) {
      sim.tick({ ...resting(), steer: 1, grab: true, pull: sim.grip < .205 });
      poseRider(rider, sim, STEP);
      follow(camera, rider, sim, 'first', straight(), false);
      if (i > 0) {
        const step = camera.position.distanceTo(previous);
        assert.ok(step < .13, 'jump of ' + step + ' m at ' + sim.state + ' ' + i);
      }
      previous.copy(camera.position);
      highest = Math.max(highest, sim.pull);
      if (String(sim.state) === 'fall' && sim.age > .3) break;
    }
    assert.ok(highest > .65 && highest < 1);
    assert.equal(sim.state, 'fall');
    assert.equal(sim.grip, 0);
    assert.equal(sim.pull, 0);
  });

  test('The planted sole stays fixed through a dash, a brace and a counterstep (' + cut + ')', async () => {
    const { scene, motion, soles, gap } = await mannequin(cut);
    const sim = new Crossing('practice');
    const previous = new Vector3();
    let count = -1;
    for (let i = 0; i < 300; i++) {
      const steer = i > 100 && i < 126 ? -.4 : i > 130 && i < 160 ? .4 : 0;
      sim.tick({ ...resting(), forward: 1, dash: i < 90, brace: i >= 90 && i < 190, steer });
      const { distance, feet, speed, crouch, balance } = sim;
      assert.equal(sim.state, 'walk');
      scene.position.set(sim.x, height(distance), -distance);
      motion.update(STEP, {
        state: 'balance', speed, crouch, balance, phase: feet.phase, slope: Math.atan(GRADE),
        leftFoot: feet.left, rightFoot: feet.right
      });
      scene.updateMatrixWorld(true);
      const boot = scene.getObjectByName(feet.leftPlanted ? 'BootL' : 'BootR')!;
      boot.getWorldPosition(v);
      if (feet.count === count) assert.ok(previous.distanceTo(v) < .0001);
      assert.ok(Math.hypot(v.x - feet.planted.x, v.z - feet.planted.z) < .0001);
      previous.copy(v);
      count = feet.count;
      const contact = gap(soles[Number(!feet.leftPlanted)]);
      assert.ok(Math.abs(contact) < .0001, 'stance sole height ' + contact + ' at ' + distance);
    }
  });
}

test('Every rider casts a complete shadow in either view and releases the traded boot', async () => {
  for (const [index, rider] of presets.entries()) {
    const scene = await geometryOnly('uniform-' + rider.body);
    const head = await geometryOnly('head-' + index);
    const body = scene.getObjectByName('Uniform') as SkinnedMesh;
    const kit = scene.getObjectByName('Kit' + index) as SkinnedMesh;
    const face = head.getObjectByName('Face') as SkinnedMesh;
    const hair = head.getObjectByName('Hair') as SkinnedMesh;
    const cut = createTailoring(index);
    body.geometry = cut.fit(body);
    kit.geometry = cut.fit(kit);
    const gear = fitGear(scene, body, kit, false, false);
    const shadow = silhouette(body, kit, face, hair, gear.bootCount);
    assert.ok(shadow.castShadow && shadow.layers.isEnabled(silhouetteLayer));
    assert.ok(!shadow.layers.isEnabled(0) && !shadow.layers.isEnabled(1) && !shadow.layers.isEnabled(2));
    const { geometry } = shadow;
    assert.equal(shadow.skeleton, body.skeleton);
    geometry.computeBoundingBox();
    assert.ok(geometry.boundingBox!.max.y > 1.69 && geometry.boundingBox!.min.y < .01);
    const detailed = [body, kit, face, hair].reduce((n,m) => n + m.geometry.index!.count, 0);
    assert.ok(geometry.index!.count < detailed * .4);
    const { skinIndex, skinWeight } = geometry.attributes;
    for (let i = 0; i < skinIndex.count; i += 9) {
      let sum = 0;
      for (let j = 0; j < 4; j++) {
        assert.ok(skinIndex.getComponent(i, j) < body.skeleton.bones.length);
        sum += skinWeight.getComponent(i, j);
      }
      assert.ok(Math.abs(sum - 1) < .01);
    }
    for (const first of [true, false]) {
      gear.view(first);
      for (const exchange of [0, .5, 1]) {
        gear.exchange(exchange);
        Reflect.apply(shadow.onBeforeShadow, shadow, []);
        assert.equal(geometry.drawRange.start > 0, exchange === .5);
      }
    }
    gear.dispose();
    cut.dispose();
    shadow.geometry.dispose();
    shadow.material.dispose();
  }
});
