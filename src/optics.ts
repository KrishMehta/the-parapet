import * as T from 'three';

import type { wetView } from './reflection';

export type Exposure = {
  time: number;
  distance: number;
  rain: number;
  wind: number;
  exposure: number;
  reduced: boolean;
};

const screen = /* glsl */ `
  varying vec2 uv0;
  void main() {
    uv0 = position.xy * .5 + .5;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

// A stable spiral of view-space samples picks out contact shadows without
// darkening distant silhouettes, the sky or the gap beneath the parapet.
const contactShade = /* glsl */ `
  varying vec2 uv0;
  uniform sampler2D depthMap, cloudColor;
  uniform vec3 solar;
  uniform vec2 texel;
  uniform vec4 lens;
  uniform vec2 range;
  vec3 viewPoint(vec2 coord) {
    float d = texture2D(depthMap,coord).r;
    float z = range.x / (1. - d * range.y);
    return z * vec3((coord * 2. - 1. + lens.zw) * lens.xy, -1.);
  }
  // Approximate single scattering in the rain. Trace back to the opening
  // in the cloud deck, using resolved depth to cut the shafts at turrets
  // and treelines. The marching and bilateral resolve share the AO buffer.
  float shaft(vec2 uv,float z){
    if(solar.z<.001 || z<6.) return 0.;
    vec2 toLight=solar.xy-uv;
    float span=length(toLight*lens.xy);
    if(span>.72)return 0.;
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    float sum=0.;
    for(int i=0;i<16;i++){
      float t=(float(i)+jitter)*(.882/16.);
      vec2 p=uv+toLight*t;
      float visible=step(.999998,texture2D(depthMap,p).r);
      float strength=dot(texture2D(cloudColor,p).rgb,vec3(.6,.35,.05));
      sum+=visible*smoothstep(.13,1.21,strength)*(1.-t*.81);
    }
    float rangeFade=smoothstep(6.,85.,z);
    return solar.z*rangeFade*sum*(.136/16.)*(1.-smoothstep(.16,.72,span));
  }
  void main() {
    vec2 uv = (floor(uv0/texel)+.5)*texel;
    vec3 p = viewPoint(uv);
    float z = -p.z;
    float ray=shaft(uv,z);
    if (z > 106.) {
      gl_FragColor = vec4(1., z, ray, 1.);
      return;
    }
    vec3 left = p-viewPoint(uv-vec2(texel.x,0.));
    vec3 right = viewPoint(uv+vec2(texel.x,0.))-p;
    vec3 down = p-viewPoint(uv-vec2(0.,texel.y));
    vec3 up = viewPoint(uv+vec2(0.,texel.y))-p;
    vec3 axis = cross(abs(left.z)<abs(right.z)?left:right,abs(down.z)<abs(up.z)?down:up);
    vec3 n = axis/max(length(axis),1.e-11);
    // Radius is in metres, then projected through the active camera.
    float r = clamp(.055+.063*z,.043,1.95);
    float phase = 6.28318*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    vec2 dir = vec2(cos(phase),sin(phase));
    vec2 footprint = min(vec2(.08),r * .50 / (z*lens.xy));
    float sum = 0.;
    for (int j=0;j<12;j++) {
      float f = (float(j)+.95)/12.;
      vec3 v = viewPoint(uv+dir*footprint*(.075+.925*f*f))-p;
      float len2=dot(v,v)+1.e-9;
      float alignment=dot(n,v)*inversesqrt(len2);
      float fade=max(0.,1.-len2/(r*r));
      sum+=max(0.,alignment-.085)*fade;
      dir = mat2(-.73737,.67549,-.67549,-.73737)*dir;
    }
    float obscurance = min(.57,sum*.192) * (1.-smoothstep(53.,106.,z));
    gl_FragColor = vec4(1.-obscurance,z,ray,1.);
  }
`;

// Keep the glints of lamps and the edge of the cloud break. Downsampling
// successive levels gives a wide, soft shoulder around small light sources.
const diffusion = /* glsl */ `
  varying vec2 uv0;
  uniform sampler2D source;
  uniform vec2 stepUV;
  vec3 gatherLight(vec2 uv){
    vec3 c = max(vec3(0.),texture2D(source,uv).rgb);
    #ifdef EXTRACT
      float peak = max(c.r,max(c.g,c.b));
      c *= smoothstep(.33,1.17,peak);
      c *= 1./(1.+peak*.18);
    #endif
    return c;
  }
  void main() {
    vec3 sum = gatherLight(uv0)*.25;
    sum += (gatherLight(uv0+stepUV)+gatherLight(uv0-stepUV)
      +gatherLight(uv0+vec2(stepUV.x,-stepUV.y))+gatherLight(uv0+vec2(-stepUV.x,stepUV.y)))*.1875;
    gl_FragColor = vec4(sum,1.);
  }
`;

const print = /* glsl */ `
  varying vec2 uv0;
  uniform sampler2D image, glow, halo, scatter;
  uniform vec2 texel;
  #ifdef SHADE
    uniform vec2 range;
    uniform sampler2D depthMap, contactMap;
    vec2 contact(vec2 uv) {
      float z=range.x/(1.-texture2D(depthMap,uv).r*range.y);
      vec2 light=vec2(0.);
      float weight=0.;
      for (int i=0;i<4;i++){
        vec2 delta=vec2((i==0||i==2)?-1.:1.,i<2?-1.:1.);
        vec3 data=texture2D(contactMap,uv+texel*delta*1.07).rgb;
        float difference=(data.y-z)/max(.0001,z*.035);
        float w=1./(1.+difference*difference);
        light+=data.xz*w;
        weight+=w;
      }
      return (light+vec2(.012,0.))/(weight+.012);
    }
  #endif
  vec3 colorAt(vec2 uv) {return max(texture2D(image,uv).rgb,vec3(0.));}
  vec3 resolveImage(vec2 uv) {
    vec3 c=colorAt(uv);
    #ifdef EDGE_AA
      vec2 d=texel*.65;
      float a=luminance(colorAt(uv-d)), b=luminance(colorAt(uv+vec2(d.x,-d.y)));
      float h=luminance(colorAt(uv+vec2(-d.x,d.y))), j=luminance(colorAt(uv+d));
      float peak=max(max(a,b),max(h,j)),base=min(min(a,b),min(h,j));
      if(peak-base>max(.026,.24*peak)){
        vec2 direction=vec2((j+h)-(a+b), (a+h)-(j+b));
        direction=direction*inversesqrt(dot(direction,direction)+.00001);
        vec3 edge=.5*(colorAt(uv-direction*texel*.64)+colorAt(uv+direction*texel*.64));
        c=mix(c,edge,.72);
      }
    #endif
    return c;
  }
  vec3 positivePrint(vec3 c) {
    // A luminance curve protects warm lamps from turning lemon yellow.
    float y=max(.000001,luminance(c));
    float response=y*(2.24*y+.152)/(y*(2.04*y+.60)+.193);
    vec3 graded=c*(response/y);
    vec3 neutral=vec3(response);
    graded=mix(neutral,graded,1.095-.34*smoothstep(.52,1.94,y));
    vec3 shadow=vec3(.84,.977,1.124);
    vec3 middle=vec3(1.008,1.015,1.03);
    vec3 tint=mix(shadow,middle,smoothstep(.012,.21,y));
    tint=mix(tint,vec3(1.045,1.018,.964),smoothstep(.34,1.28,y));
    graded=graded*tint+vec3(.0019,.0033,.0051);
    float hi=max(graded.r,max(graded.g,graded.b));
    return mix(graded,neutral,smoothstep(.99,2.1,hi)*.62);
  }
  void main() {
    vec2 uv=uv0;
    vec3 c=resolveImage(uv);
    #ifdef SHADE
      vec2 visibility=contact(uv);
      c=c*visibility.x+vec3(.972,.727,.464)*visibility.y;
    #endif
    vec3 bloom=texture2D(glow,uv).rgb*.087+texture2D(halo,uv).rgb*.116+texture2D(scatter,uv).rgb*.141;
    c+=bloom;
    vec2 p=(uv-.5)*vec2(1.58,1.29);
    c*=1.-.23*smoothstep(.15,1.,dot(p,p));
    gl_FragColor=vec4(positivePrint(c),1.);
    #include <colorspace_fragment>
    float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    gl_FragColor.rgb+=(dither-.5)*.00392;
  }
`;

function pass(fragmentShader: string, uniforms: Record<string, T.IUniform>, defines: Record<string, number> = {}) {
  return new T.ShaderMaterial({
    uniforms,
    defines,
    vertexShader: screen,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: T.NoBlending
  });
}

export function photography(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  low: boolean,
  wet?: ReturnType<typeof wetView>
) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const hdr =
    renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType;
  const formats = gl.getInternalformatParameter(gl.RENDERBUFFER, hdr ? gl.RGBA16F : gl.RGBA8, gl.SAMPLES) as Int32Array;
  const samples = low ? 0 : (Array.from(formats ?? []).find(n => n <= 4 && n > 1) ?? 0);
  const shade = hdr && !low;
  const target = new T.WebGLRenderTarget(2, 2, {
    type,
    samples,
    depthTexture: shade ? new T.DepthTexture(2, 2, T.UnsignedIntType) : null
  });
  const soft = () => new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const levels = [soft(), soft(), soft()];
  const ao = shade ? soft() : undefined;
  const texel = new T.Vector2();
  const size = new T.Vector2();
  const lens = new T.Vector4();
  const range = new T.Vector2(camera.near, 1 - camera.near / camera.far);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const softFilters = levels.map((_, i) =>
    pass(
      diffusion,
      {
        stepUV: { value: new T.Vector2() },
        source: { value: i === 0 ? target.texture : levels[i - 1].texture }
      },
      i === 0 ? { EXTRACT: 1 } : {}
    )
  );
  const depth = {
    depthMap: { value: target.depthTexture },
    texel: { value: texel },
    range: { value: range }
  };
  const solar = new T.Vector3();
  const shadow = pass(contactShade, {
    ...depth,
    lens: { value: lens },
    solar: { value: solar },
    cloudColor: { value: target.texture }
  });
  const defines: Record<string, number> = {};
  if (shade) defines.SHADE = 1;
  if (!samples) defines.EDGE_AA = 1;
  const final = pass(
    print,
    {
      ...depth,
      image: { value: target.texture },
      glow: { value: levels[0].texture },
      halo: { value: levels[1].texture },
      scatter: { value: levels[2].texture },
      contactMap: { value: ao?.texture }
    },
    defines
  );
  const triangle = new T.Mesh(geometry, final);
  triangle.frustumCulled = false;
  const ortho = new T.OrthographicCamera();
  const filter = (material: T.ShaderMaterial, dest: T.WebGLRenderTarget | null) => {
    renderer.setRenderTarget(dest);
    triangle.material = material;
    renderer.render(triangle, ortho);
  };

  let available = true;
  function resize() {
    renderer.getDrawingBufferSize(size);
    const { x: w, y: h } = size;
    if (w === target.width && h === target.height) return;
    texel.set(1 / w, 1 / h);
    target.setSize(w, h);
    ao?.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    let x = w,
      y = h;
    for (let i = 0; i < levels.length; i++) {
      const stride = i === 0 ? 3 : 2;
      const spread = i === 0 ? 0.85 : 1.65;
      softFilters[i].uniforms.stepUV.value.set(spread / x, spread / y);
      x = Math.max(1, Math.round(x / stride));
      y = Math.max(1, Math.round(y / stride));
      levels[i].setSize(x, y);
    }
    renderer.setRenderTarget(target);
    available = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    renderer.setRenderTarget(null);
  }
  let last: Exposure = { time: 0, distance: 0, rain: 0.68, wind: 0.31, exposure: 0.42, reduced: false };
  async function prepare() {
    resize();
    renderer.setRenderTarget(available ? target : null);
    await renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
  }

  function render(frame: Exposure = last) {
    last = frame;
    resize();
    if (!available) {
      renderer.render(scene, camera);
      return;
    }
    wet?.draw(renderer, camera, frame.distance);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    if (ao) {
      const p = camera.projectionMatrix.elements;
      lens.set(1 / p[0], 1 / p[5], p[8], p[9]);
      solar.set(0.55, 0.26, -0.81).transformDirection(camera.matrixWorldInverse);
      if (solar.z < -0.04) {
        const x = (solar.x / (-solar.z * lens.x) - lens.z + 1) * 0.5;
        const y = (solar.y / (-solar.z * lens.y) - lens.w + 1) * 0.5;
        const inside = T.MathUtils.smoothstep(Math.min(x, 1 - x, y, 1 - y), 0.0, 0.132);
        solar.set(x, y, inside * frame.exposure);
      } else solar.z = 0;
      filter(shadow, ao);
    }
    for (let i = 0; i < levels.length; i++) filter(softFilters[i], levels[i]);
    filter(final, null);
  }
  return { render, prepare };
}
