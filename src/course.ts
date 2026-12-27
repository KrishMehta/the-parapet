import * as T from 'three';

import { DROP, GRADE, HALF_WIDTH, LENGTH, RISE, height } from './crossing';
import { A, Batch, V, materials, random, type XYZ } from './stone';

type Palette = Awaited<ReturnType<typeof materials>>;
const angle = Math.atan(GRADE);
const run = Math.hypot(1, GRADE);

function crossing(scene: T.Scene, kit: Palette) {
  const b = new Batch();
  const r = random(3426);
  // The top face and the support plane are coincident, including at both abutments.
  const block = (d: number, w: number, depth: number, length: number, top: number, name: 'lip' | 'slate' | 'granite', tint: number) => {
    const h = top + depth / 2;
    b.box(name, [0, height(d) - h / run, -d - h * GRADE / run], [w, depth, length * run],
      name === 'lip' ? .007 : .003, tint, [angle, 0, 0], name === 'lip' ? [.35, .6, r(), r()] : [length * .46, depth * .46]);
  };
  block(35, HALF_WIDTH * 2 - .002, .32, LENGTH, .0035, 'slate', 0x757778);
  block(35, .422, 1.18, LENGTH, .3, 'granite', 0xa0b0c9);
  for (let d = 0; d < LENGTH;) {
    const step = LENGTH - d < 1.05 ? LENGTH - d : .54 + r() * .31;
    const tint = new T.Color(0xe2edf7).multiplyScalar(.65 + .35 * r()).getHex();
    block(d + step / 2, HALF_WIDTH * 2, .317, step - .002, 0, 'lip', tint);
    d += step;
  }
  b.bake(kit, scene);

  // Thin masonry ribs beneath the cap. No structure rises above the walking surface.
  for (const d of [16, 54]) {
    const top = height(d) - 1.25;
    b.rod('granite', [0, -DROP - 3, -d], [0, top - 5, -d], 1.32, 8, 0x909db4, .57);
    b.rod('slate', [0, top - 6.8, -d], [0, top - 6.42, -d], .94, 8);
    b.box('granite', [0, top - 2.95, -d], [.74, 6, 1.12], .03, 0xa0abb8, [angle, 0, 0], [1, 3]);
    for (const sign of [-1, 1]) {
      b.beam('granite', [0, top - 6, -d], [0, top - .18 + .22 * sign, -d - sign * 4.5], .58, 1);
      for (let i = 0; i < 7; i++) {
        const offset = sign * (.5 + .7 * i);
        const h = 5.5 - i * .76;
        b.box('slate', [0, top - h / 2 + offset * GRADE, -d - offset], [.42, h, .68], .009);
      }
    }
  }
  b.bake(kit, scene, false);
}

function lamp(b: Batch, x: number, y: number, z: number, s = 1) {
  b.rod('iron', [x, y - .12 * s, z], [x, y + .08 * s, z], .16 * s, 8, 0xbbafa4, 1.23);
  b.rod('light', [x, y, z], [x, y + .39 * s, z], .115 * s, 8, 0xffffff, 1.16);
  b.rod('brass', [x, y + .39 * s, z], [x, y + .42 * s, z], .22 * s, 8);
  b.rod('iron', [x, y + .42 * s, z], [x, y + .67 * s, z], .21 * s, 8, 0xffffff, .11);
  for (let i = 0; i < 6; i++) {
    const a = x + .14 * s * Math.sin(i * Math.PI / 3), c = z + .14 * s * Math.cos(i * Math.PI / 3);
    b.rod('iron', [a, y, c], [a, y + .42 * s, c], .017 * s, 6);
  }
}

function tower(scene: T.Scene, kit: Palette) {
  const b = new Batch();
  const radius = 5, centre = 5;
  const top = new T.Shape();
  top.absarc(0, 0, radius, 0, Math.PI * 2, false);
  const gap = new T.Path();
  gap.moveTo(-1.24, .56);
  gap.lineTo(1.24, .56);
  gap.lineTo(1.24, -4.18);
  gap.lineTo(-1.24, -4.18);
  gap.closePath();
  top.holes.push(gap);
  b.put(new T.ShapeGeometry(top, 32), 'cobble', [0, 0, centre], [1, 1, 1], [-A, 0, 0], 0xb2c0d1, [.34, .34]);
  b.put(new T.CylinderGeometry(radius, 5.5, 44, 48, 1, true), 'granite', [0,-22,centre], [1,1,1], [0,0,0], 0xb4bfd3, [12, 17]);
  // Broad steps underneath the arched stair opening.
  for (let i = 0; i < 16; i++) {
    b.box('stone', [0, -.12 - i * .166, 4.59 + i * .30], [2.5,.239,.32], .013,
      i % 2 ? 0xafb6c1 : 0x9ea8b5, [0,0,0], [1.34,.28,.2,i * .23]);
  }
  for (const side of [-1, 1]) {
    b.box('granite', [1.53 * side, .19, 6.98], [.6, 5.74, 5.21], .014, 0x969caf, [0,0,0], [2.7,2.58]);
    for (let j = 0; j < 8; j++) {
      b.box('stone', [side * 1.51, j * .31 + .155, 4.34], [.66,.305,.48], .017,
        j % 2 ? 0xb5babd : 0x949daa, [0,0,0], [.5,.26,.3,j * .2]);
    }
    b.box('slate', [side * 1.51, 2.46, 4.34], [.81,.15,.72], .01);
    for (const z of [5.8,8.45]) {
      b.beam('iron',[side * 1.28,.34,z],[side * .97,.54,z],.055);
      lamp(b, side * .97,.57,z,.82);
    }
  }
  for (let j = 0; j < 17; j++) {
    const a = (j + .5) * Math.PI / 17;
    b.box('stone', [1.48 * Math.cos(a), 2.5 + 1.48 * Math.sin(a), 4.34],
      [j===8?.8:.58, .282,.55], .012, j===8?0xf7ddaf:0xb4b6ba, [0,0,a], [.49,.23,j * .14, .3]);
  }
  b.box('black', [0, 1.4, 9.39], [3, 9, .3]);
  b.box('slate', [0, 3.77, 6.94], [3.6, .47, 5.18], .04, 0xd2c7bb, [0,0,0], [2,3]);
  for (let i = 1; i < 44; i++) {
    const a = Math.PI * i / 22;
    if (i === 1 || i === 43) continue;
    const p = (h: number, r = 4.78): XYZ => [Math.sin(a) * r, h, centre - Math.cos(a) * r];
    const turn: XYZ = [0, -a, 0];
    b.box('granite', p(.335), [.73,.67,.52], .013, 0xa5aeba, turn, [.56,.34,i*.337,.15]);
    b.box('stone', p(.69), [.693,.11,.645], .012, 0xcdd2d9, turn, [.43,.43,i*.17,.4]);
    if (i % 2 === 0) {
      b.box('stone', p(1.04), [.718,.68,.56], .016, 0xb9c0cb, turn, [.55,.34,i*.287,.22]);
      b.box('slate', p(1.39), [.78,.096,.62], .013, 0xf0eff4, turn, [.42,.42,.3,i*.25]);
    }
  }
  // A slate threshold closes the tangent gap where the flat cap meets the circular floor.
  b.box('stone',[0,-.14,.192],[1.95,.28,.386],.004,0xb5bfcb,[0,0,0],[1.2,.38]);
  for (const side of [-1, 1]) {
    lamp(b, 1.346 * side,1.52,.42,.8);
    b.rod('iron', [side*2.13,.36,.9],[side*2.13,4.29,.9],.047,10);
    b.rod('brass', [side*2.13,4.23,.9],[side*2.13,4.58,.9],.082,6,0xffffff,.05);
  }

  // Roll desk, open ledger, inkpot, quill.
  b.box('timber', [1.72,.96,1.86], [1.03,.085,.64], .015, 0xc7bfa4, [0,0,0],[1.4,.48]);
  for (const x of [1.31,2.13]) for (const z of [1.63,2.09]) b.box('timber', [x,.47,z],[.082,.94,.087],.009);
  for (const s of [-1,1]) {
    b.box('timber',[1.69+s*.122,1.026,1.86],[.235,.041,.395],.007,0xffe8b9,[0,0,s*.04],[.08,.2]);
    for (let i=0;i<15;i++) {
      b.box('iron',[1.69+s*.122,1.05,1.695+i*.023],[.16-Math.sin(i*18)*.018,.001,.003],0,0x563520,[0,0,s*.04]);
    }
  }
  b.rod('iron',[2.04,1,1.96],[2.04,1.08,1.96],.04);
  b.rod('brass',[2.04,1.05,1.96],[2.15,1.33,1.96],.005);
  b.rod('stone',[2.081,1.16,1.96],[2.15,1.35,1.96],.022,6,0xf0e2d1,.04);
  b.bake(kit, scene);
}

function courtyard(scene: T.Scene, kit: Palette) {
  const b = new Batch();
  const y = RISE;
  b.box('granite', [0,y - 22,-82], [22,43.9,24],0,0x8f99af,[0,0,0],[9,17]);
  b.box('cobble', [0,y - .06,-82], [22,.12,24],.006,0xbac9d9,[0,0,0],[7,8]);
  for (const s of [-1, 1]) {
    const x = s * 6.8;
    const z = -73.4;
    b.rod('granite',[x,-24,z],[x,y+8.63,z],2.84,18,0x9aa6bb,.86);
    for (const h of [0, .43, 4.59, 8.34, 8.78]) {
      b.rod('slate',[x,y+h,z],[x,y+h+.24,z],2.62,18,0xe5ebee,1.045);
    }
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      const p = (h: number,r: number): XYZ => [x+Math.sin(a)*r,y+h,z+Math.cos(a)*r];
      b.box('granite', p(9.27,2.33), [.77,.89,.49], .025, 0xc6cace, [0,a,0]);
      b.box('slate', p(9.76,2.33), [.85,.16,.59], .022, 0xe1e5ee, [0,a,0]);
      if (i % 2) {
        b.box('black',p(6.36,2.45),[.48,1.9,.105],0,0xffffff,[0,a,0]);
        b.box('light',p(6.36,2.5),[.24,1.65,.05],0,0xffffff,[0,a,0]);
        b.box('iron',p(6.36,2.54),[.33,.046,.04],0,0xffffff,[0,a,0]);
      }
    }
    b.rod('slate',[x,y+8.95,z],[x,y+15.16,z],2.34,16,0x9b99a9,.02);
    b.rod('brass',[x,y+14.9,z],[x,y+16.21,z],.085,8,0xffffff,.03);
    for (let i = 0; i < 14; i++) {
      const xx = (1.7 + .65*i)*s;
      b.box('granite',[xx,y+.36,-70.32],[.65,.72,.62],.012,0xc2cbd9);
      b.box('stone',[xx,y+.77,-70.32],[.65,.113,.77],.02,0xb7bfc8);
      if (!(i%2)) b.box('stone',[xx,y+1.13,-70.32],[.62,.69,.53],.018,0x939fae);
    }
    for (let i = 0; i < 7; i++) {
      const zz = -72.51-i*3.39;
      b.box('granite',[10.5*s,y+2.65,zz],[.85,5.3,3.4],0,0xaeb9c9,[0,0,0],[1.6,2.5]);
      b.box('slate',[10.08*s,y+2.81,zz],[.58,5.65,.59],.03);
      lamp(b,9.7*s,y+2.25,zz,1.57);
    }
    b.rod('iron',[s*2.9,y,-70.22],[s*2.9,y+6.64,-70.22],.073,12);
    b.rod('brass',[s*2.9,y+6.6,-70.22],[s*2.9,y+7.1,-70.22],.14,6,0xffffff,.04);
    lamp(b,s*1.68,y+1.59,-70.32,1.44);
    b.box('granite',[s*6.67,y+2,-93.76],[9.25,4,.75],0,0x9baac7,[0,0,0],[4,2]);
    for (let j=0;j<10;j++) b.box('slate',[s*(2.45+.91*j),y+4.32,-93.76],[.52,.65,.8],.043);
    b.rod('granite',[s*2.41,y,-93],[s*2.41,y+6,-93],.8,10);
    b.rod('slate',[s*2.41,y+6,-93],[s*2.41,y+9,-93],1.06,10,0xffffff,.012);
  }
  b.bake(kit, scene);
}

export async function createCourse(scene: T.Scene, low: boolean) {
  const kit = await materials(low);
  crossing(scene,kit);
  tower(scene,kit);
  courtyard(scene,kit);
  const ambient = new T.HemisphereLight(0xd8e5ff,0x776559,1.6);
  const sun = new T.DirectionalLight(0xffebd0,2.1);
  sun.position.set(8,11,-6);
  sun.castShadow = !low;
  sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera, { left:-6, right:6, top:6, bottom:-6, near:.5, far:31 });
  sun.shadow.normalBias = .012;
  sun.shadow.bias = -.00015;
  sun.shadow.radius = 2;
  const fill = new T.DirectionalLight(0xc3dbff,.88);
  fill.position.set(-4,4,6);
  const fire = new T.PointLight(0xffaa5a,12,6);
  fire.position.set(-.7,1.37,5.31);
  const lantern = new T.PointLight(0xffad57,6,4.8);
  lantern.position.set(1.15,1.77,.73);
  const end = new T.PointLight(0xffbf76,18,7);
  end.position.set(-1.6,RISE+2.6,-71.2);
  scene.add(ambient, sun, sun.target, fill, fire, lantern, end);

  return {
    update(t: number, distance: number) {
      const d = Math.round(distance * 5) / 5;
      sun.position.set(8, 11 + height(d), -d - 6);
      sun.target.position.set(0, height(d), -d);
      fire.intensity = 11 + .45 * Math.sin(14*t) + .37 * Math.sin(20*t);
    }
  };
}
