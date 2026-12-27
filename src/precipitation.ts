import * as T from 'three';

import { GRADE, HALF_WIDTH, LENGTH, type Contact } from './crossing';
import { random } from './stone';

export function footSpray() {
  const left = { value: new T.Vector4(0, 0, -10, 0) };
  const right = { value: new T.Vector4(0, 0, -10, 0) };
  // Each foot keeps its own wake until that boot lands again. These
  // points belong to the stone. Neither camera nor rig can move them.
  function land(which: 'left' | 'right', point: Contact, speed: number, t: number) {
    if (point.z < 0 && point.z > -LENGTH && Math.abs(point.x) > HALF_WIDTH) return;
    (which === 'left' ? left : right).value.set(point.x, point.z, t, Math.min(1, Math.abs(speed) / 2.86));
  }
  return { left, right, land };
}
export type FootSpray = ReturnType<typeof footSpray>;

const streak = /* glsl */ `
  uniform float time, drift, wind, amount, pixelHeight;
  attribute vec4 seed;
  varying vec2 strip;
  varying vec4 shade;
  void drawStreak(vec3 origin,vec3 delta,vec3 color,float opacity,float size){
    vec3 eye=(viewMatrix*vec4(origin,1.)).xyz;
    if(eye.z>-.11 || opacity<=.002){
      gl_Position=vec4(-2.,0.,0.,1.);
      strip=vec2(0.);
      shade=vec4(0.);
      return;
    }
    vec3 tail=mat3(viewMatrix)*delta;
    vec2 screen=tail.xy+eye.xy*tail.z/max(.01,-eye.z);
    vec2 along=screen*inversesqrt(dot(screen,screen)+1.e-11);
    vec2 across=vec2(along.y,-along.x);
    strip=position.xy;
    float pixel=-2.*eye.z/(pixelHeight*projectionMatrix[1][1]);
    eye+=tail*strip.y;
    eye.xy+=(strip.x*across+(2.*strip.y-1.)*along*.42)*size*pixel;
    shade=vec4(color,opacity);
    gl_Position=projectionMatrix*vec4(eye,1.);
  }
`;
const sheets = /* glsl */ `
  void main(){
    vec3 size=vec3(30.,24.,30.);
    float speed=9.7+seed.w*5.8;
    float side=.72+seed.z*.53;
    vec3 here=(seed.xyz-.5)*size+vec3(drift*side,-time*speed,time*(1.08+seed.y));
    vec3 p=mod(here-cameraPosition+.5*size,size)-.5*size;
    vec3 world=cameraPosition+p;
    float reach=length(p);
    float inside=step(4.3,world.z)*step(abs(world.x),1.78)*step(world.y,3.98);
    float hide=step(abs(world.x),.24)*step(world.y,-world.z*.05)*step(-70.,world.z)*step(world.z,0.);
    float focus=1.-smoothstep(.65,2.55,reach);
    float alpha=(1.-hide)*(1.-inside)*smoothstep(.53,.96,reach)*(1.-smoothstep(7.8,14.7,reach));
    float spray=sin(.73*world.y+.56*world.x+seed.y*61.);
    vec3 fall=vec3(side*(1.36+wind*8.9)+.63*spray,-speed,1.08+seed.y);
    vec3 tail=-fall*(.0072+.0093*seed.x+.003*focus);
    float blur=1.+focus*focus*(2.9+2.*seed.z);
    float width=blur*(.72+.77*seed.w);
    alpha*=amount*(.134+.245*seed.x+.137*seed.w)/blur;
    vec3 color=vec3(.55,.72,.893);
    float glint=pow(max(0.,dot(p/max(.1,reach),normalize(vec3(.55,.26,-.81)))),19.);
    color+=vec3(.39,.27,.18)*(.65*glint+.69*step(.97,seed.w));
    drawStreak(world,tail,color,alpha,width);
  }
`;
const crowns = /* glsl */ `
  attribute vec4 splash;
  uniform vec4 leftBoot, rightBoot;
  uniform vec3 span;
  void main(){
    bool boot=splash.z!=0.;
    vec4 stepData=splash.z<0.?leftBoot:rightBoot;
    vec2 base=stepData.xy;
    float elapsed=time-stepData.z;
    float strength=stepData.w;
    float direction=6.283185*seed.z;
    vec2 away=vec2(sin(direction),cos(direction));
    float apex=.34+.71*seed.w;
    float width=.62+.46*seed.y;
    vec2 horizon=away*(.063+.39*seed.x);
    float alpha=.56+.34*seed.y;
    if(boot){
      base+=away*vec2(.057,.133);
      elapsed-=seed.x*.045;
      horizon*=1.12+strength*2.14;
      horizon.y+=.16*strength;
      apex*=.96+.59*strength;
      width*=1.48;
    }else{
      // Spatial cells repeat only outside the visible radius. The drops
      // in a crown share the same origin and impact time.
      vec2 center=vec2(cameraPosition.x,cameraPosition.z);
      base=mod(splash.xy*12.-center+6.,12.)-6.+center;
      bool cap=splash.w<.5;
      if(cap) base.x=(splash.x-.5)*span.x*1.92;
      bool crossing=base.y<0. && base.y>-span.y;
      float radius=length(base-center);
      float period=.36+.58*fract(7.4*splash.x);
      elapsed=fract(time/period+13.6*splash.y)*period;
      if(cap!=crossing || base.y>4.3 || base.y<-93. || abs(base.x)>10.6) alpha=0.;
      if(base.y>=0. && length(base-vec2(0.,5.))>4.91) alpha=0.;
      alpha*=(1.-smoothstep(3.15,5.7,radius))*smoothstep(.0,.47,amount);
    }
    float h=elapsed*(apex-4.905*elapsed);
    if (elapsed<0.||h<.0) alpha=0.;
    vec2 location=base+horizon*elapsed+vec2(wind*.7,.12)*elapsed*elapsed;
    vec3 world=vec3(location.x,span.z*clamp(-base.y,0.,span.y)+h+.004,location.y);
    vec3 delta=vec3(horizon.x,apex-9.81*elapsed,horizon.y)*(.004+.008*seed.w);
    vec3 color=mix(vec3(.41,.54,.75),vec3(.995,1.14,1.22),seed.x);
    drawStreak(world,delta,color,alpha*amount*smoothstep(.0,.014,h),width);
  }
`;

export function precipitation(scene: T.Scene, low: boolean, marks: FootSpray) {
  const r = random(8810);
  const height = { value: 900 };
  const shared = {
    time: { value: 0 },
    drift: { value: 0 },
    wind: { value: 0 },
    amount: { value: 0 },
    pixelHeight: height
  };
  const size = new T.Vector2();

  function layer(count: number, impacts: boolean) {
    const geo = new T.InstancedBufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.instanceCount = count;
    const seeds = Float32Array.from({ length: count * 4 }, r);
    geo.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4));
    if (impacts) {
      const hit = new Float32Array(count * 4);
      const fan = low ? 15 : 27;
      for (let i = 0; i < count;) {
        const boot = i < fan ? -1 : i < fan * 2 ? 1 : 0;
        const repeat = boot ? fan : low ? 3 : 5;
        const pile = [r(), r(), boot, i / count > 0.38 ? 1 : 0];
        for (let j = 0; j < repeat && i < count; j++, i++) hit.set(pile, i * 4);
      }
      geo.setAttribute('splash', new T.InstancedBufferAttribute(hit, 4));
    }
    const mat = new T.ShaderMaterial({
      uniforms: {
        ...shared,
        leftBoot: marks.left,
        rightBoot: marks.right,
        span: { value: new T.Vector3(HALF_WIDTH, LENGTH, GRADE) }
      },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader: streak + (impacts ? crowns : sheets),
      fragmentShader: `
        varying vec2 strip;
        varying vec4 shade;
        void main(){
          float feather=1.-smoothstep(.06,1.,abs(strip.x));
          float shutter=smoothstep(.0,.17,strip.y)*(1.-smoothstep(.12,1.,strip.y));
          gl_FragColor=vec4(shade.rgb,shade.a*feather*shutter);
        }
      `
    });
    const drops = new T.Mesh(geo, mat);
    drops.name = impacts ? 'Stone splashes' : 'Wind-driven rain';
    drops.frustumCulled = false;
    drops.renderOrder = impacts ? 7 : 8;
    drops.onBeforeRender = renderer => {
      height.value = renderer.getDrawingBufferSize(size).y;
    };
    scene.add(drops);
    return drops;
  }
  const rain = layer(low ? 9800 : 21600, false);
  const splash = layer(low ? 1230 : 4704, true);
  return { ...shared, rain, splash };
}
