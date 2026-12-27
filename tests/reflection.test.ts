import assert from 'node:assert/strict';
import test from 'node:test';

import { PerspectiveCamera, Plane, Vector3, Vector4 } from 'three';

import { GRADE, height } from '../src/crossing';
import { reflectedEye } from '../src/reflection';

function reflect(eye: PerspectiveCamera, plane: Plane) {
  const other = new PerspectiveCamera();
  const visible = reflectedEye(eye, other, plane.clone(), new Vector3(), new Vector4(), new Vector4());
  return { other, visible };
}

for (const distance of [0, 32, 70]) {
  test('wet reflections register with the masonry at ' + distance + ' m', () => {
    const up = new Vector3(0, 1, distance === 32 ? GRADE : 0).normalize();
    const point = new Vector3(0, height(distance), -distance);
    const plane = new Plane().setFromNormalAndCoplanarPoint(up, point);
    for (const side of [1, -1]) {
      const eye = new PerspectiveCamera(72, 1.6, 0.021, 5200);
      eye.position.copy(point).add(new Vector3(0.7, 1.62, 5 * side));
      eye.lookAt(point);
      if (side < 0) eye.setViewOffset(1600, 1000, 193, -42, 1600, 1000);
      const { other, visible } = reflect(eye, plane);
      assert.ok(visible);
      assert.ok(Math.abs(plane.distanceToPoint(eye.position) + plane.distanceToPoint(other.position)) < 1e-7);
      for (const x of [-0.23, 0.19]) {
        const onFace = point.clone().add(new Vector3(x, 0, 0));
        const a = onFace.clone().project(eye);
        const b = onFace.clone().project(other);
        assert.ok(Math.abs(a.x + b.x) < 1e-6);
        assert.ok(Math.abs(a.y - b.y) < 1e-6);
        assert.ok(Math.abs(b.z + 1) < 1e-6);
        assert.ok(onFace.clone().addScaledVector(up, 0.02).project(other).z > -1);
        assert.ok(onFace.clone().addScaledVector(up, -0.02).project(other).z < -1);
      }
    }
  });
}

test('the reflected view disappears beneath the parapet', () => {
  const eye = new PerspectiveCamera();
  eye.position.set(0.65, -0.2, 0);
  assert.equal(reflect(eye, new Plane(new Vector3(0, 1, 0), 0)).visible, false);
});
