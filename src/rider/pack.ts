import {
  BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, Float32BufferAttribute, Group, Mesh, SphereGeometry,
  TubeGeometry, Vector3, type MeshStandardMaterial
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { clamp } from './recovery';
import { silhouetteLayer } from './silhouette';

// The two reusable meshes each use one draw and the same leather atlas as
// the fitted uniform. Measurements below are relative to the chest bone.
const cuts = new Map<boolean, ReturnType<typeof pattern>>();
const canvas = [0.505, 0.006, 0.237, 0.235];
const stripe = new Color(0xafa181);
const hide = [0.012, 0.015, 0.47, 0.47];
const brass = [0.006, 0.585, 0.32, 0.048];
const welt = [0.007, 0.552, 0.485, 0.019];
const belt = [0.007, 0.504, 0.485, 0.039];
type Point = [number, number, number];

function pattern(low: boolean) {
  const pieces: BufferGeometry[] = [];
  function add(source: BufferGeometry, pigment: number, tile = hide) {
    const shape = source.index ? source.toNonIndexed() : source;
    const { position, uv } = shape.attributes;
    const dye = new Color(pigment);
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const shade = 0.87 + y * 0.51 - 0.16 * Math.abs(x) / 0.19 + 0.06 * Math.cos(43 * z + 12 * y);
      const thread = tile === canvas && Math.abs(Math.abs(x) - .158) < .006 ? stripe : dye;
      colors[3 * i] = thread.r * shade;
      colors[3 * i + 1] = thread.g * shade;
      colors[3 * i + 2] = thread.b * shade;
      uv.setXY(i, tile[0] + tile[2] * uv.getX(i), tile[1] + tile[3] * uv.getY(i));
    }
    shape.setAttribute('color', new Float32BufferAttribute(colors, 3));
    pieces.push(shape);
  }

  function panel(size: Point, centre: Point, radius: number, dye: number) {
    const geometry = new RoundedBoxGeometry(...size, low ? 1 : 2, radius).translate(...centre);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const crease = 0.0031 * Math.sin(32 * y + 4.2 * Math.sin(x * 8.5)) + 0.0012 * Math.cos(88 * y + 13 * x);
      p.setXYZ(i, x * (1 - 0.068 * Math.sin(11 * y)), y - 0.009 * Math.cos(x * 12.6), z + crease - 0.42 * x * x);
    }
    add(geometry, dye);
  }

  function binding(points: Point[], radius: number, pigment: number, tile = welt, flat = 1, steps = low ? 2 : 4) {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
    const n = (points.length - 1) * steps;
    const tube = new TubeGeometry(curve, n, radius, low ? 4 : 7, false);
    if (flat !== 1) {
      const p = tube.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = curve.getPointAt(tube.attributes.uv.getX(i)).x;
        p.setX(i, x + (p.getX(i) - x) * flat);
      }
      tube.computeVertexNormals();
    }
    add(tube, pigment, tile);
  }

  // Transport a narrow, bevelled strip over the shoulders, then fold it
  // beneath each arm. Use an outward guide to keep the leather flat as the
  // strap turns from the front of the jacket around to the back.
  function strap(sign: number) {
    const path = [
      [.089, .143, .128, 0, .3, 1], [.098, .213, .092, .12, .67, .7],
      [.116, .25, .039, .23, .9, .39], [.12, .255, -.016, .24, 1, -.06],
      [.115, .231, -.077, .3, .7, -.67], [.105, .172, -.111, .44, .05, -.83],
      [.102, .116, -.121, .55, 0, -.81], [.103, .063, -.093, .68, 0, -.74],
      [.114, .009, -.067, .8, 0, -.54], [.129, -.029, -.018, 1, 0, -.12],
      [.127, -.055, .048, .91, 0, .32], [.113, -.067, .127, .78, .19, .48],
      [.088, -.066, .174, .47, .2, .62]
    ];
    const centre = new CatmullRomCurve3(path.map(([x,y,z]) => new Vector3(sign * x, y, z)));
    const facing = new CatmullRomCurve3(path.map(([,,,x,y,z]) => new Vector3(sign * x, y, z)));
    const section = [[1,.48], [.88,1], [-.88,1], [-1,.48], [-1,-.48], [-.88,-1], [.88,-1], [1,-.48]];
    const steps = (path.length - 1) * (low ? 1 : 3);
    const position: number[] = [], uv: number[] = [], triangles: number[] = [];
    const welts: Point[][] = [[], []];
    const vertices = section.length;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = centre.getPoint(t), tangent = centre.getTangent(t);
      const width = tangent.clone().cross(facing.getPoint(t)).normalize();
      const surface = width.clone().cross(tangent).normalize();
      const end = clamp((t - .56) / .21);
      width.multiplyScalar(.0195 - .005 * end);
      surface.multiplyScalar(.0057 - .0014 * end);
      for (let j = 0; j < vertices; j++) {
        const [x, h] = section[j];
        const point = p.clone().addScaledVector(width, x).addScaledVector(surface, h);
        position.push(point.x, point.y, point.z);
        uv.push(t, .5 + .5 * x);
        if (j === 1 || j === 2) welts[j - 1].push([point.x, point.y, point.z]);
        if (i === steps) continue;
        const a = i * vertices + j, b = i * vertices + (j + 1) % vertices;
        triangles.push(a, a + vertices, b, b, a + vertices, b + vertices);
      }
    }
    const strip = new BufferGeometry();
    strip.setIndex(triangles);
    strip.setAttribute('position', new Float32BufferAttribute(position, 3));
    strip.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    strip.computeVertexNormals();
    add(strip, 0x443531, belt);
    if (!low) for (const seam of welts) {
      binding(seam.filter((_, i) => i % 3 === 0), .00135, 0x775c47);
    }
  }

  function rivet(x: number, y: number, z: number) {
    const stud = new SphereGeometry(0.0044, low ? 5 : 8, low ? 3 : 5).scale(1, 1, 0.6);
    add(stud.translate(x, y, z), 0xcda56f, brass);
  }

  // The bedroll sinks under the lashings and unfolds at the loose ends.
  // Its folded lip and spirals are retained only on close riders.
  function bedroll() {
    const width = .408, radius = .049;
    const roll = new CylinderGeometry(radius, radius, width, low ? 13 : 23, low ? 10 : 36);
    roll.rotateZ(Math.PI / 2);
    const { position } = roll.attributes;
    const lip: Point[] = [];
    function hem(x: number, y: number, z: number): Point {
      const angle = Math.atan2(y, z);
      const buckle = Math.exp(-(((Math.abs(x) - .083) / .023) ** 2));
      const pleat = .034 * Math.sin(7 * angle + x * 11) + .021 * Math.sin(11 * angle - x * 24);
      const fold = 1.04 + pleat - .148 * buckle + .04 * Math.sin(47 * x);
      return [x, .251 + y * fold - .13 * x * x, .225 + z * fold + .003 * Math.cos(28 * x)];
    }
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const edge = Math.max(0, Math.abs(x) - .178);
      const ripple = Math.sin(236 * y + 43 * z) * .112;
      position.setXYZ(i, ...hem(x + edge * ripple, y, z));
    }
    roll.computeVertexNormals();
    add(roll, 0x545d5c, canvas);
    if (low) return;
    for (let i = -9; i <= 9; i++) {
      const x = .0225 * i, a = .22 + x + .027 * Math.sin(23 * x);
      lip.push(hem(x, radius * Math.sin(a), radius * Math.cos(a)));
    }
    binding(lip, .0026, 0x7a7968, welt, 1, 1);
    for (const sign of [-1, 1]) {
      const spiral: Point[] = [];
      for (let i = 0; i <= 28; i++) {
        const a = i * .55, r = .005 + .00149 * i;
        const x = sign * (.203 + .002 * Math.cos(a) + .0018 * Math.sin(3 * a));
        spiral.push(hem(x, r * Math.sin(a), r * Math.cos(a)));
      }
      binding(spiral, .0041, 0x464f4c, canvas, 1, 1);
    }
  }

  bedroll();
  panel([0.308, 0.341, 0.154], [0, 0.024, 0.199], 0.054, 0x383134);
  panel([0.319, 0.16, 0.179], [0, 0.137, 0.202], 0.038, 0x463832);
  panel([0.216, 0.113, 0.057], [0, -0.062, 0.277], 0.023, 0x453732);
  panel([0.226, 0.052, 0.065], [0, -0.026, 0.278], 0.017, 0x53433b);
  binding([[-0.148, 0.115, 0.267], [-0.116, 0.071, 0.278], [0, 0.058, 0.288],
    [0.116, 0.071, 0.278], [0.148, 0.115, 0.267]], 0.0036, 0x82604a);

  for (const sign of [-1, 1]) {
    const x = sign * 0.083;
    binding([[x, .124, .157], [x, .201, .156], [x, .262, .174], [x, .298, .209],
      [x, .296, .243], [x, .265, .271], [x, .198, .286], [x, .085, .294],
      [x, .036, .283], [x, -.013, .311], [x, -.085, .306]], .0058, 0x362621, belt, 2.8);
    binding([[x - 0.019, 0.018, 0.303], [x - 0.02, 0.049, 0.293], [x + 0.02, 0.049, 0.293],
      [x + 0.019, 0.018, 0.303], [x - 0.019, 0.018, 0.303]], 0.0037, 0xb49363, brass);
    rivet(x, -0.072, 0.313);
    if (!low) {
      binding([[x, 0.057, 0.301], [x, 0.037, 0.308], [x, 0.021, 0.309]], 0.0023, 0xb59765, brass);
      rivet(x, 0.087, 0.301);
      binding([[x - .02, .184, .291], [x - .02, .159, .297], [x + .02, .159, .297],
        [x + .02, .184, .291], [x - .02, .184, .291]], .0032, 0x977653, brass);
      rivet(x, .174, .299);
      binding([[sign * 0.141, -0.093, 0.246], [sign * 0.151, 0.006, 0.239],
        [sign * 0.155, 0.13, 0.249]], 0.003, 0x8c7057);
    }
  }
  rivet(0, -0.047, 0.312);
  const bag = mergeGeometries(pieces);
  pieces.length = 0;
  strap(-1);
  strap(1);
  for (const sign of [-1, 1]) {
    const x = sign * .106;
    binding([[x - .019 * sign, .112, -.14], [x - .019 * sign, .138, -.139],
      [x + .019 * sign, .138, -.116], [x + .019 * sign, .112, -.117],
      [x - .019 * sign, .112, -.14]], .0031, 0xad8860, brass);
    if (!low) {
      rivet(x, .157, -.126);
      binding([[x, .139, -.132], [x, .112, -.133]], .0025, 0xb79668, brass);
    }
  }
  return { bag, harness: mergeGeometries(pieces) };
}

export function rucksack(material: MeshStandardMaterial, low: boolean, broad: boolean) {
  if (!cuts.has(low)) cuts.set(low, pattern(low));
  const cut = cuts.get(low)!;
  const mesh = new Group();
  const bag = new Mesh(cut.bag, material);
  const harness = new Mesh(cut.harness, material);
  mesh.add(bag, harness);
  mesh.name = 'Rucksack';
  bag.castShadow = !low;
  bag.receiveShadow = harness.receiveShadow = true;
  bag.position.z = broad ? -.008 : -.017;
  if (broad) {
    bag.scale.set(1.084, 1, 1.087);
    harness.scale.set(1.14, 1.007, 1.195);
  } else harness.scale.y = .978;
  return {
    mesh,
    view(first: boolean) {
      bag.layers.set(first ? silhouetteLayer : 0);
      harness.visible = !first;
    },
    update(sway: number) {
      const load = clamp(sway, -1, 1);
      bag.position.x = .018 * load;
      bag.rotation.set(.026, .035 * load, .091 * load);
    }
  };
}
