// The computer as a hologram: its real parts, where they are in a machine of its kind, lit by their real temperature.
import * as T from './vendor/three.module.min.js';
import { EffectComposer } from './vendor/EffectComposer.js';
import { RenderPass } from './vendor/RenderPass.js';
import { UnrealBloomPass } from './vendor/UnrealBloomPass.js';
import { OutputPass } from './vendor/OutputPass.js';
import { all, color, heatOf, melt } from './palette.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const shared = { uTime: { value: 0 }, uReveal: { value: -4 }, uPulse: { value: 99 }, uPulseFrom: { value: V(0, 0, 0) }, uPalette: { value: Array.from({ length: 6 }, () => V(0, 0, 0)) } };
const PAINT = `uniform vec3 uPalette[6]; vec3 paint(float h){h=clamp(h,0.,.999)*5.;int i=int(h);float f=fract(h);
  vec3 a=uPalette[0],b=uPalette[1];if(i==1){a=uPalette[1];b=uPalette[2];}else if(i==2){a=uPalette[2];b=uPalette[3];}else if(i==3){a=uPalette[3];b=uPalette[4];}else if(i==4){a=uPalette[4];b=uPalette[5];}return mix(a,b,f);}`;
const WORLD = `varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vLocal;`;
const SWEEP = `uniform float uReveal,uPulse,uTime; uniform vec3 uPulseFrom; varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vLocal;
  float edge(){float p=vWorld.x*.8+vWorld.y*.5+sin(vWorld.z*9.+uTime*2.)*.05;return uReveal-p;}
  float ring(){float d=distance(vWorld,uPulseFrom);return exp(-pow((d-uPulse)*3.2,2.))*smoothstep(7.,1.,uPulse);}`;
const VERTEX = `${WORLD} void main(){vLocal=position;vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormalW=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}`;

/** The case of the machine: almost nothing from the front, a rim of light where it turns away. */
const CASE = { value: 1 };     // how much of the case is seen: less when the eye is inside
function shell(heat = .5, strength = 1) {
  return new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { ...shared, uCase: CASE, uHeat: { value: heat * .5 }, uStrength: { value: strength } }, vertexShader: VERTEX,
    fragmentShader: `${PAINT}${SWEEP} uniform float uHeat,uStrength,uCase; void main(){float e=edge();if(e<0.)discard;vec3 v=normalize(cameraPosition-vWorld);float f=pow(1.-abs(dot(normalize(vNormalW),v)),2.6);
      float scan=.75+.25*sin(vWorld.y*60.-uTime*1.5);vec3 c=paint(uHeat+f*.12)*(.05+f*1.1)*scan*uStrength*uCase;c+=paint(.8)*exp(-e*9.)*.9+paint(.86)*ring()*.5;gl_FragColor=vec4(c,1.);}` });
}
/** A chip: dark body, lit from inside by how warm it is. */
function chip(heat = .4) {
  return new T.ShaderMaterial({ polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2, uniforms: { ...shared, uHeat: { value: heat }, uGlow: { value: .5 } }, vertexShader: VERTEX, // a little behind its own outline: at the same depth the two fight, and the line flickers
    fragmentShader: `${PAINT}${SWEEP} uniform float uHeat,uGlow; void main(){float e=edge();if(e<0.)discard;vec3 n=normalize(vNormalW),v=normalize(cameraPosition-vWorld);float f=pow(1.-max(dot(n,v),0.),3.);float lit=.5+.5*dot(n,normalize(vec3(.3,1.,.5)));
      vec3 c=mix(vec3(.018,.017,.03),paint(uHeat)*.5,.12+uGlow*.3)*(.5+lit)+paint(min(1.,uHeat+.12))*f*(.35+uGlow*.7);c+=paint(.8)*exp(-e*9.)+paint(.86)*ring()*.7;gl_FragColor=vec4(c,1.);}` });
}
function rim(heat = .55, strength = .8) {
  return new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { ...shared, uHeat: { value: heat }, uStrength: { value: strength } }, vertexShader: VERTEX.replaceAll('normal)', 'vec3(0.,1.,0.))'),
    fragmentShader: `${PAINT}${SWEEP} uniform float uHeat,uStrength; void main(){float e=edge();if(e<0.)discard;vec3 c=paint(uHeat)*uStrength+paint(.95)*exp(-e*7.)+paint(.9)*ring()*1.4;gl_FragColor=vec4(c,1.);}` });
}

/** The body of a machine drawn in ink: dark, so that the lines over it are what is read. */
function ink(strength = 1, halo = .12) {
  return new T.ShaderMaterial({ polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2, side: T.DoubleSide, uniforms: { ...shared, uStrength: { value: strength }, uHalo: { value: halo } }, vertexShader: VERTEX,
    fragmentShader: `${PAINT}${SWEEP} uniform float uStrength,uHalo; void main(){float e=edge();if(e<0.)discard;vec3 n=normalize(vNormalW),v=normalize(cameraPosition-vWorld);float f=pow(1.-abs(dot(n,v)),3.);
      vec3 c=(vec3(.010,.013,.024)+paint(.2)*(.035+.05*max(n.y,0.)))*uStrength+paint(.4)*f*uHalo;c+=paint(.8)*exp(-e*9.)*.8+paint(.86)*ring()*.35;gl_FragColor=vec4(c,1.);}` });
}
/** A line with a width, lying flat: what a pen would leave. `points` are [x, z]. */
function pen(points, width = .009, closed = false) {
  const n = points.length, at = [], index = [], count = closed ? n : n - 1;
  for (let i = 0; i < n; i++) {
    const a = closed || i ? points[(i - 1 + n) % n] : points[i], b = points[i], c = closed || i < n - 1 ? points[(i + 1) % n] : points[i];
    const way = (p, q) => { const x = q[0] - p[0], z = q[1] - p[1], l = Math.hypot(x, z); return l ? [x / l, z / l] : null; }, u = way(a, b) || way(b, c), v = way(b, c) || u;
    let x = u[0] + v[0], z = u[1] + v[1]; const l = Math.hypot(x, z) || 1; x /= l; z /= l;
    const reach = width / 2 / Math.max(.5, x * u[0] + z * u[1]);
    at.push(b[0] - z * reach, 0, b[1] + x * reach, b[0] + z * reach, 0, b[1] - x * reach);
  }
  for (let i = 0; i < count; i++) { const a = i * 2, b = (i + 1) % n * 2; index.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.setIndex(index); return g;
}

function plate(w, h, d, radius = .1) {
  const s = new T.Shape(), x = w / 2, y = d / 2, r = Math.min(radius, x, y);
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 });
  g.rotateX(-Math.PI / 2); g.translate(0, -h / 2, 0);
  return g;
}
function solid(geometry, material, line) {
  const group = new T.Group();
  group.add(new T.Mesh(geometry, material));
  if (line) group.add(new T.LineSegments(new T.EdgesGeometry(geometry, 28), line));
  return group;
}
const at = (object, x, y, z) => { object.position.set(x, y, z); return object; };

/** A grid of little towers, each as tall as what it stands for. */
class Towers {
  constructor(count, columns, w, d, tall, gap = .72, slim = () => 1, from = .28, to = .96) {
    const g = new T.BoxGeometry(1, 1, 1); g.translate(0, .5, 0);
    this.values = new Float32Array(count); this.goals = new Float32Array(count); this.tall = tall; this.count = count;
    this.heat = new T.InstancedBufferAttribute(new Float32Array(count), 1);
    g.setAttribute('aHeat', this.heat);
    this.mesh = new T.InstancedMesh(g, new T.ShaderMaterial({ uniforms: { ...shared, uFrom: { value: from }, uTo: { value: to } }, vertexShader: `attribute float aHeat; varying float vHeat; varying float vUp; ${WORLD} void main(){vHeat=aHeat;vUp=position.y;vLocal=position;vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vWorld=w.xyz;vNormalW=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `${PAINT}${SWEEP} uniform float uFrom,uTo; varying float vHeat; varying float vUp; void main(){if(edge()<0.)discard;float lit=.55+.45*dot(normalize(vNormalW),normalize(vec3(.4,1.,.3)));vec3 base=paint(mix(uFrom,uTo,min(1.,vHeat)));vec3 c=base*(.10+vHeat*.75)*(.25+.75*vUp*vUp)*lit;c+=base*step(.97,vUp)*(.06+vHeat*.55)+paint(.9)*ring();gl_FragColor=vec4(c,1.);}` }), count);
    this.mesh.frustumCulled = false;
    const rows = Math.ceil(count / columns), m = new T.Matrix4();
    this.place = Array.from({ length: count }, (_, n) => ({ x: ((n % columns) + .5) / columns * w - w / 2, z: (Math.floor(n / columns) + .5) / rows * d - d / 2, w: w / columns * gap * slim(n), d: d / rows * gap * slim(n) }));
    this.matrix = m;
    this.move(1);
  }
  set(values) { for (let n = 0; n < this.count; n++) this.goals[n] = values[n] || 0; }
  move(share) {
    for (let n = 0; n < this.count; n++) {
      const v = this.values[n] += (this.goals[n] - this.values[n]) * share, p = this.place[n];
      this.matrix.makeScale(p.w, .012 + v * this.tall, p.d); this.matrix.setPosition(p.x, 0, p.z);
      this.mesh.setMatrixAt(n, this.matrix); this.heat.array[n] = v;
    }
    this.mesh.instanceMatrix.needsUpdate = this.heat.needsUpdate = true;
  }
}

class Fan {
  constructor(radius) {
    this.group = new T.Group(); this.speed = 0; this.radius = radius;
    this.blades = new T.Group();
    const s = new T.Shape(); s.moveTo(radius * .26, -.01); s.quadraticCurveTo(radius * .6, radius * .34, radius * .94, radius * .2); s.quadraticCurveTo(radius * .66, radius * .02, radius * .26, -.05);
    const g = new T.ExtrudeGeometry(s, { depth: .012, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
    this.material = chip(.3); this.material.side = T.DoubleSide;
    for (let n = 0; n < 11; n++) { const b = new T.Mesh(g, this.material); b.rotation.set(.32, n * Math.PI * 2 / 11, 0, 'YXZ'); this.blades.add(b); }
    this.blades.add(new T.Mesh(new T.CylinderGeometry(radius * .27, radius * .3, .07, 28), this.material));
    this.ring = new T.Mesh(new T.TorusGeometry(radius, .012, 8, 64), rim(.34, 1)); this.ring.rotation.x = Math.PI / 2;
    this.group.add(this.blades, this.ring);
  }
  move(dt) { this.blades.rotation.y -= dt * Math.min(7.5, this.speed / 400); }
}

/** Light that runs along a curve, as fast as what it stands for: current, data, air. */
class Stream {
  constructor(scene, count, size, spread = 0) {
    const g = new T.BufferGeometry(), a = new Float32Array(count), s = new Float32Array(count * 3);
    for (let n = 0; n < count; n++) { a[n] = (n + Math.random() * .6) / count; for (let i = 0; i < 3; i++) s[n * 3 + i] = (Math.random() - .5) * 2; }
    g.setAttribute('position', new T.BufferAttribute(s, 3)); g.setAttribute('aAt', new T.BufferAttribute(a, 1));
    this.u = { ...shared, uA: { value: V(0, 0, 0) }, uB: { value: V(0, 0, 0) }, uC: { value: V(0, 0, 0) }, uFlow: { value: 0 }, uHeat: { value: .6 }, uPower: { value: .4 }, uSize: { value: size }, uSpread: { value: spread }, uScale: { value: 1 }, uTint: { value: V(0, 0, 0) }, uOwn: { value: 0 } };
    this.points = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: this.u,
      vertexShader: `attribute float aAt; uniform vec3 uA,uB,uC; uniform float uFlow,uSize,uSpread,uScale; varying float vT; void main(){float t=fract(aAt+uFlow);vT=t;vec3 p=mix(mix(uA,uC,t),mix(uC,uB,t),t)+position*uSpread*(.25+t);vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=uSize*uScale*(.7+.6*fract(aAt*37.))/-v.z;}`,
      fragmentShader: `${PAINT} uniform float uHeat,uPower,uSpread,uReveal,uOwn; uniform vec3 uTint; varying float vT; void main(){float d=length(gl_PointCoord-.5);float f=smoothstep(.5,.0,d);f*=f;float ends=smoothstep(0.,.08,vT)*smoothstep(1.,uSpread>0.?.2:.9,vT);gl_FragColor=vec4(mix(paint(uHeat),uTint,uOwn)*f*ends*uPower*smoothstep(.5,2.5,uReveal),1.);}` }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.load = 0; this.goal = 0;
  }
  move(dt) { this.load += (this.goal - this.load) * Math.min(1, dt * 3); this.u.uFlow.value = (this.u.uFlow.value + dt * (.05 + .75 * this.load)) % 1; this.u.uPower.value = .28 + 1.1 * this.load; }
}

// ---- the kinds of machines -------------------------------------------------

/** Parts lie on a flat board, x to the right, z to the front; each kind of machine says where, and what is around them. */
const KINDS = {
  laptop: { size: [3.4, 2.3], cpu: [-.42, -.42, .62], gpu: [.5, -.42, .5], memory: [-.1, .18, .9, .2], disk: [1.02, .14, .62, .18], battery: [0, .74, 2.7, .5], net: [-1.15, .16, .3, .24], fans: [[-1.25, -.5, .37], [1.28, -.5, .37]] },
  desktop: { size: [2.5, 2.5], cpu: [0, -.55, .66], gpu: [0, .42, 1.9, .42], memory: [.72, -.55, .34, .8], disk: [-.2, .02, .72, .18], battery: null, net: [-.95, -.2, .24, .4], fans: [[-.98, -.85, .3], [1.45, -.62, .46], [1.45, .5, .46]] },
  handheld: { size: [3.7, 1.45], cpu: [-.2, -.2, .56], gpu: [.45, -.2, .34], memory: [-.2, .24, .6, .16], disk: [.5, .3, .42, .16], battery: [0, .5, 1.5, .26], net: [-.72, -.3, .22, .2], fans: [[.98, -.22, .3]] },
};
KINDS.tablet = { ...KINDS.laptop, size: [3.3, 2.2] };
KINDS.desktop.stand = true; // the board is upright, and the parts look at who sits in front
KINDS.tower = { ...KINDS.desktop, size: [2.5, 2.9], tall: 1, disk: [-.2, .05, .72, .18], fans: [[-.98, -.95, .34], [1.5, -1.12, .44], [1.5, -.1, .44], [1.5, .92, .44], [-.3, -1.62, .36], [.62, -1.62, .36]] };
KINDS.mini = { size: [2.1, 2.1], cpu: [-.2, -.3, .62], gpu: [.55, -.38, .34], memory: [-.1, .34, .9, .2], disk: [-.1, .68, .62, .18], battery: null, net: [.72, .28, .26, .24], fans: [[.42, -.02, .46]] };
KINDS.allinone = { ...KINDS.laptop, size: [3.9, 2.4], battery: null, stand: true, cpu: [-.5, -.3, .6], gpu: [.45, -.3, .48], fans: [[-1.45, -.35, .4], [1.4, -.35, .4]] };

/**
 * Real machines, drawn from the maker's own measures and photos (Lenovo PSREF, ASUS spec sheet); 1 unit = 100 mm. No logos.
 * A machine that is not here keeps the plain shape of its kind: nothing is made up for it.
 */
const PRODUCTS = {
  // Legion Go 8APU1: gamepad 210 × 131 × 20.1 mm, 298.83 × 131 × 40.7 mm with the controllers; 8.8" 16:10 screen
  // ROG Flow Z13 2022 (GZ301): tablet 302 × 204 × 12–15.9 mm, 13.4" 16:10; keyboard cover 302 × 220 × 5.6 mm
  'flow-z13-2022': { kind: 'tablet', size: [2.8, 1.86], cpu: [-.42, -.34, .52], gpu: [.42, -.34, .44], memory: [-.42, .12, .7, .16], disk: [.5, .1, .5, .16], battery: [0, .56, 2.4, .42], net: [-1.15, -.2, .24, .22], fans: [[-1.12, -.62, .3], [1.12, -.62, .3]], build: 'flowZ13', far: 9.6, tilt: .86, rise: .2 },
  'legion-go': { kind: 'handheld', size: [2.0, 1.22], cpu: [-.22, -.12, .46], gpu: [.397, .02, .28], memory: [-.22, .26, .5, .12], disk: [.397, .26, .42, .12], battery: [0, .44, 1.7, .26], net: [-.78, -.3, .2, .18], fans: [[.495, -.33, .19]], build: 'legionGo', quiet: true, far: 6.5, tilt: 1.14, rise: .03, shift: -.075, back: true },
};

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
    this.ground = new T.Color(0); this.gl.setClearColor(this.ground, 1);
    this.world = new T.Scene();
    this.camera = new T.PerspectiveCamera(34, 1, .1, 60);
    this.look = V(0, 0, 0); this.eye = { turn: -.55, tilt: .62, far: 8.4 }; this.goal = { look: V(0, 0, 0), turn: -.55, tilt: .62, far: 7.2, shift: 0, rise: 0 }; this.shift = 0; this.rise = 0;
    this.spin = new T.Quaternion(); this.upright = true; // how the machine was turned by a hand: to any side, with no end
    this.hand = { x: 0, y: 0 };
    this.open = 0; this.openGoal = .5; this.parts = {}; this.links = []; this.layers = []; this.fans = []; this.motion = true; this.started = 0; this.revealed = 0; this.calm = 0;
    const context = this.gl.getContext(), about = context.getExtension('WEBGL_debug_renderer_info'), soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(about ? context.getParameter(about.UNMASKED_RENDERER_WEBGL) : ''); // no graphics card: the processor draws
    this.composer = new EffectComposer(this.gl, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: soft ? 0 : 4 }));
    this.composer.addPass(new RenderPass(this.world, this.camera));
    this.bloom = new UnrealBloomPass(new T.Vector2(256, 256), .5, .5, .2);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.quality = soft ? .75 : 1; this.fixed = false;
    this._floor();
    this._hand();
  }

  // ---- around the machine

  _floor() {
    this.warm = Array.from({ length: 6 }, () => new T.Vector4(0, 0, 0, 0));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { ...shared, uWarm: { value: this.warm } }, vertexShader: `varying vec2 vAt; void main(){vAt=(modelMatrix*vec4(position,1.)).xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `${PAINT} uniform vec4 uWarm[6]; uniform float uTime,uReveal,uPulse; varying vec2 vAt; float field(vec2 p){float s=0.;for(int i=0;i<6;i++){vec2 d=p-uWarm[i].xy;s+=uWarm[i].z*exp(-dot(d,d)/uWarm[i].w);}return s+.035*sin(p.x*1.3+uTime*.22)+.035*cos(p.y*1.1-uTime*.17);}
        void main(){float r=length(vAt);float h=field(vAt);float k=h*11.-uTime*.16;float w=fwidth(k)+.0001;float l=1.-smoothstep(0.,1.6,abs(fract(k)-.5)/w*1.);float major=1.-smoothstep(0.,1.8,abs(fract(k/4.)-.5)/(w/4.));
        float fade=smoothstep(7.5,1.2,r)*smoothstep(-1.,3.,uReveal*2.-r*.5);vec3 c=paint(.16+h*.85)*(l*.16+major*.3+h*.07);c+=paint(.85)*exp(-pow((r-uPulse)*2.4,2.))*smoothstep(7.,.5,uPulse)*(.10+l*.6);gl_FragColor=vec4(c*fade,1.);}` });
    const p = new T.Mesh(new T.PlaneGeometry(18, 18, 1, 1), m); p.rotation.x = -Math.PI / 2; p.position.y = -1.25;
    this.world.add(p);
    const n = 260, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = (Math.random() - .5) * 13; a[i * 3 + 1] = Math.random() * 5 - 1.2; a[i * 3 + 2] = (Math.random() - .5) * 11; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3));
    this.dust = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { ...shared, uScale: { value: 1 } }, vertexShader: `uniform float uTime,uScale; varying float vA; void main(){vec3 p=position;p.y=mod(p.y+uTime*(.03+.05*fract(p.x*9.))+1.2,5.)-1.2;p.x+=sin(uTime*.2+p.z)*.15;vec4 v=modelViewMatrix*vec4(p,1.);vA=smoothstep(-1.2,.2,p.y)*smoothstep(3.8,1.5,p.y)*(.3+.7*fract(p.z*7.));gl_Position=projectionMatrix*v;gl_PointSize=uScale*14./-v.z;}`,
      fragmentShader: `${PAINT} uniform float uReveal; varying float vA; void main(){float f=smoothstep(.5,.1,length(gl_PointCoord-.5));gl_FragColor=vec4(paint(.55)*f*vA*.4*smoothstep(0.,3.,uReveal),1.);}` }));
    this.world.add(this.dust);
  }

  _hand() {
    // one finger turns it; two bring it near or far, twist it, and turn it too when they go together
    const c = this.canvas, fingers = new Map(); let moved = 0, many = false, pinch = null, last = 0, at = 0;
    const near = k => { this.zoom = Math.min(1.8, Math.max(.4, (this.zoom || 1) * k)); };
    const pair = () => { const [a, b] = [...fingers.values()]; return { d: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])), way: Math.atan2(b[1] - a[1], b[0] - a[0]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
    c.addEventListener('pointerdown', e => {
      if (!fingers.size) { moved = 0; many = false; }
      fingers.set(e.pointerId, [e.clientX, e.clientY]); this.held = true; this.hand.x = this.hand.y = 0; last = e.timeStamp;
      try { c.setPointerCapture(e.pointerId); } catch { /* it is already gone */ }
      if (fingers.size === 2) { many = true; pinch = { ...pair(), from: pair().d }; }
    });
    c.addEventListener('pointermove', e => {
      const before = fingers.get(e.pointerId); if (!before) { if (!fingers.size) this.over?.(this.hit(e.clientX, e.clientY)); return; }
      const dx = e.clientX - before[0], dy = e.clientY - before[1]; if (!dx && !dy) return;
      fingers.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (fingers.size === 2 && pinch) {
        const now = pair(), twist = Math.atan2(Math.sin(now.way - pinch.way), Math.cos(now.way - pinch.way));
        near(pinch.d / now.d); this.roll((now.x - pinch.x) * this.grasp(), (now.y - pinch.y) * this.grasp(), -twist);
        const from = pinch.from; pinch = { ...now, from }; if (this.aim && this.zoom >= 1.8 && now.d < from * .5) { pinch = null; this.back?.(); } return;
      }
      if (fingers.size !== 1 || many && moved < 24) return;
      if (moved < 6) return; // a finger that only touches trembles a little
      this.roll(dx * this.grasp(), dy * this.grasp()); const dt = Math.max(4, e.timeStamp - last) / 1000; last = e.timeStamp; at = e.timeStamp;
      this.hand.x = this.hand.x * .6 + dx * this.grasp() / dt * .4; this.hand.y = this.hand.y * .6 + dy * this.grasp() / dt * .4; // radians a second, for when it is let go
    });
    const lift = e => {
      if (!fingers.delete(e.pointerId)) return;
      pinch = null; if (fingers.size) return;
      this.held = false; const speed = Math.hypot(this.hand.x, this.hand.y);
      if (many || e.timeStamp - at > 70 || e.type !== 'pointerup') this.hand.x = this.hand.y = 0; else if (speed > 5) { this.hand.x *= 5 / speed; this.hand.y *= 5 / speed; }
      if (e.type === 'pointerup' && !many && moved < 10) { if (e.timeStamp - (this.tapped || -999) < 320) { this.zoom = 1; this.settle(); this.tapped = 0; return; } this.tapped = e.timeStamp; this.touched?.(this.hit(e.clientX, e.clientY)); }
    };
    c.addEventListener('pointerup', lift); c.addEventListener('pointercancel', lift);
    c.addEventListener('wheel', e => { e.preventDefault(); near(Math.exp(e.deltaY * (e.ctrlKey ? .01 : .0012))); }, { passive: false });  // ctrl: the pinch of a touchpad
  }

  /** Radians for each point a finger goes: what is under it goes along, near or far. */
  grasp() { return 4.2 * Math.min(1.2, this.zoom || 1) / Math.max(320, this.canvas.clientWidth); }
  /** Turns the machine as if a hand held it: about the up and the right of whoever looks, so it never gets to an end. */
  roll(x, y, twist = 0) {
    const m = this.camera.matrixWorld, up = V(0, 0, 0).setFromMatrixColumn(m, 1), right = V(0, 0, 0).setFromMatrixColumn(m, 0), q = new T.Quaternion();
    this.spin.premultiply(q.setFromAxisAngle(up, x)).premultiply(q.setFromAxisAngle(right, y)).premultiply(q.setFromAxisAngle(V(0, 0, 0).setFromMatrixColumn(m, 2), twist)).normalize(); this.upright = false; this.calm = 0;
  }
  settle() { this.upright = true; this.hand.x = this.hand.y = 0; }
  /** By itself, after a while with nobody touching: a whole turn, slow, nodding so that the top and the bottom are seen too. */
  _show(dt) {
    const m = this.camera.matrixWorld, up = V(0, 0, 0).setFromMatrixColumn(m, 1), right = V(0, 0, 0).setFromMatrixColumn(m, 0), q = new T.Quaternion();
    const pose = a => new T.Quaternion().setFromAxisAngle(right, Math.sin(a * .5) * .75).multiply(q.setFromAxisAngle(up, a));
    if (this.turning == null) { this.turning = 0; let best = 9; for (let i = 0; i < 48; i++) { const a = i / 48 * 4 * Math.PI, d = this.spin.angleTo(pose(a)); if (d < best) { best = d; this.turning = a; } } } // goes on from where it is
    this.turning += dt * .24; this.spin.slerp(pose(this.turning), 1 - Math.exp(-dt * 1.6));
  }

  hit(x, y) {
    const r = this.canvas.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), this.camera);
    let best = null, near = 1e9;
    for (const [name, part] of Object.entries(this.parts)) for (const t of part.touch) { const h = ray.intersectObject(t, true)[0]; if (h && h.distance < near) { near = h.distance; best = name; } }
    return best;
  }

  // ---- the machine

  build(kind, info) {
    if (this.body) this.world.remove(this.body);
    this.links.forEach(l => this.world.remove(l.stream.points));
    this.parts = {}; this.links = []; this.layers = []; this.fans = []; this.air = []; this.breath = [];
    const P = PRODUCTS[info.product], K = P || KINDS[kind] || KINDS.laptop, body = this.body = new T.Group(), _ = this.stance = null, board = this.board = new T.Group(), line = rim(.3, .8), hot = rim(.62, .8);
    if (P) kind = P.kind;
    this.kind = KINDS[kind] ? kind : 'laptop'; this.product = P || null; this.stand = !!K.stand; const box = kind === 'desktop' || kind === 'tower';
    this.world.add(body); body.add(board);
    const [W, D] = K.size;
    const layer = (object, y, gap) => { object.userData = { y, gap }; body.add(object); this.layers.push(object); return object; };
    // the board itself, with its traces
    const pcb = new T.Mesh(new T.PlaneGeometry(W * .93, D * .62), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { ...shared, uMap: { value: this._traces(W * .93, D * .62, K) } }, vertexShader: VERTEX.replace('varying vec3 vLocal;', 'varying vec3 vLocal; varying vec2 vUv;').replace('{vLocal', '{vUv=uv;vLocal'),
      fragmentShader: `${PAINT}${SWEEP} varying vec2 vUv; uniform sampler2D uMap; void main(){if(edge()<0.)discard;vec4 m=texture2D(uMap,vUv);float run=pow(.5+.5*sin(vUv.x*14.+vUv.y*9.-uTime*2.2),8.);gl_FragColor=vec4(paint(.22+run*.42)*(m.r*(.5+run*1.)+.02)+paint(.9)*ring()*(.12+m.r),1.);}` }));
    pcb.rotation.x = -Math.PI / 2; pcb.position.set(0, -.03, box || kind === 'mini' ? 0 : -D * .16); board.add(pcb);
    if (box) pcb.scale.set(.82, 1.5, 1); else if (kind === 'mini') pcb.scale.set(1, 1.45, 1);

    const put = (name, group, x, z, touch) => { board.add(at(group, x, 0, z)); this.parts[name] = { group, touch: touch || [group], heat: .4, anchor: new T.Object3D() }; group.add(this.parts[name].anchor); this.parts[name].anchor.position.y = .12; return this.parts[name]; };
    // processor: the threads are a skyline on it
    const c = K.cpu, cpu = new T.Group(), threads = Math.max(1, info.threads), columns = Math.max(1, Math.round(Math.sqrt(threads * 1.25))), small = new Set(info.efficient);
    cpu.add(at(solid(plate(c[2], .05, c[2], .03), chip(), hot), 0, 0, 0), at(solid(plate(c[2] * .8, .03, c[2] * .8, .02), chip(), null), 0, .04, 0));
    const towers = new Towers(threads, columns, c[2] * .72, c[2] * .72, .52, .74, n => small.has(n) ? .66 : 1); towers.mesh.position.y = .055; cpu.add(towers.mesh);
    Object.assign(put('cpu', cpu, c[0], c[1]), { towers });
    // graphics
    info.graphics.slice(0, 2).forEach((id, n) => {
      const g = new T.Group(), p = K.gpu;
      if (n === 0) {
        const w = p[2], d = p[3] || p[2];
        g.add(solid(plate(w, .05, d, .03), chip(), hot));
        const grid = new Towers(96, box ? 24 : 12, w * (box ? .9 : .66), d * .66, .22, .8); grid.mesh.position.y = .03; g.add(grid.mesh);
        if (!box) for (let i = 0; i < 4; i++) g.add(at(solid(plate(.1, .035, .16, .01), chip(.35), null), (i % 2 ? 1 : -1) * (w / 2 + .09), 0, (i < 2 ? -1 : 1) * w * .24));
        Object.assign(put('gpu.' + id, g, p[0], p[1]), { grid, wave: 0 });
      } else {
        g.add(solid(plate(.2, .05, .2, .02), chip(), hot));
        put('gpu.' + id, g, c[0] - c[2] * .5 - .16, c[1] + .22);
      }
    });
    // memory
    const m = K.memory, mem = new T.Group(), tall = m[3] > m[2];
    mem.add(solid(plate(m[2], .02, m[3], .02), chip(.3), line));
    const cells = new Towers(8, tall ? 2 : 8, m[2] * .92, m[3] * .86, .1, .78, () => 1, .3, .6); cells.mesh.position.y = .01; mem.add(cells.mesh);
    Object.assign(put('memory', mem, m[0], m[1]), { cells });
    // disks
    info.disks.slice(0, box ? 4 : 2).forEach((id, n) => {
      const bay = box && n > 0, d = bay ? [1.02, .98 + (n - 1) * (K.tall ? .34 : .28), .5, .22] : K.disk, g = new T.Group(); // the first on the board, the others in the bays
      g.add(solid(plate(d[2], .03, d[3], .02), chip(.3), line));
      const blocks = new Towers(5, 5, d[2] * .9, d[3] * .7, .07, .82, () => 1, .26, .56); blocks.mesh.position.y = .015; g.add(blocks.mesh);
      Object.assign(put('disk.' + id, g, d[0], d[1] + (bay ? 0 : n * (d[3] + .09))), { blocks });
    });
    // battery
    if (K.battery && info.battery) {
      const b = K.battery, g = new T.Group(), n = 6;
      g.add(solid(plate(b[2], .07, b[3], .05), shell(.45, .8), line));
      const charge = new Towers(n, n, b[2] * .95, b[3] * .82, .05, .92, () => 1, .16, .3); charge.mesh.position.y = -.03; g.add(charge.mesh);
      Object.assign(put('battery', g, b[0], b[1]), { charge });
    }
    // network
    if (info.net) { const d = K.net, g = new T.Group(); g.add(solid(plate(d[2], .03, d[3], .02), chip(.4), line)); Object.assign(put('net.' + info.net, g, d[0], d[1]), {}); }
    // fans, and the air they push out
    const turning = [];
    K.fans.slice(0, Math.max(info.fans ? 1 : 0, Math.min(K.fans.length, info.fans))).forEach(([x, z, r], n) => {
      const fan = new Fan(r); board.add(at(fan.group, x, .02, z)); this.fans.push(fan); turning.push(fan.group);
      if (P?.quiet) return; // this one keeps its air to itself
      const air = new Stream(this.world, 110, 34, .16); air.from = fan.group; air.fan = n; this.air.push(air); this.links.push({ stream: air });
    });
    if (turning.length) { const anchor = new T.Object3D(); anchor.position.y = .1; turning[Math.min(1, turning.length - 1)].add(anchor); this.parts.fans = { group: turning[0], touch: turning, anchor, heat: .5 }; }
    // what runs between the parts
    const link = (a, b, size, count, arc) => { if (this.parts[a] && this.parts[b]) { const stream = new Stream(this.world, count, size); this.links.push({ a, b, arc, stream }); } };
    const gpu = info.graphics[0] && 'gpu.' + info.graphics[0];
    link('memory', 'cpu', 30, 34, .3); info.disks.slice(0, 2).forEach(id => link('disk.' + id, 'cpu', 26, 30, .38));
    if (gpu) link('cpu', gpu, 30, 34, .42);
    if (info.net) link('net.' + info.net, 'cpu', 26, 26, .3);
    link('battery', 'cpu', 40, 46, .26); if (gpu) link('battery', gpu, 40, 40, .26);

    if (P) this['_' + P.build](layer, line); else this._case(this.kind, W, D, layer, line, K);
    shared.uReveal.value = -3.2; this.revealed = 0;
    this.focus(null);
  }

  _case(kind, W, D, layer, line, K) {
    const body = this.body;
    if (kind === 'desktop' || kind === 'tower') {
      const high = K.tall ? 4.1 : 3.2, long = K.tall ? 3.9 : 3.5, low = high / 2;
      body.rotation.set(Math.PI / 2 - .0, 0, 0); // the board stands up, parts to the viewer
      const back = layer(solid(plate(long, .05, high, .06), shell(.4), line), -.2, -.35); back.position.x = .22;
      const glass = layer(solid(plate(long, .02, high, .06), shell(.5, .9), line), .95, 1.1); glass.position.x = .22;
      [-low, low].forEach(z => layer(at(solid(plate(long, 1.1, .04, .02), shell(.42, .7), line), .22, 0, z), .38, .2));
      layer(at(solid(plate(.9, .5, .55, .03), shell(.5, .9), line), -.9, 0, low - .4), .1, .1);
      [-1, 1].forEach(side => layer(at(solid(plate(.5, .9, .1, .02), shell(.5, .8), line), .22 + side * long * .38, 0, low + .08), .38, .2));
      return;
    }
    if (kind === 'allinone') {
      body.rotation.set(Math.PI / 2, 0, 0);
      layer(solid(plate(W, .05, D, .1), shell(.42), line), -.14, -.3);
      const screen = layer(solid(plate(W * 1.04, .03, D * 1.12, .08), shell(.5, .8), line), .16, 1.0); screen.add(at(this._screen(W * .99, D * 1.02), 0, .03, 0));
      layer(at(solid(plate(.5, .06, .95, .04), shell(.5, .8), line), 0, 0, D * .72), -.14, -.3); layer(at(solid(plate(1.7, .95, .06, .03), shell(.5, .9), line), 0, 0, D * .95), .1, 0);
      return;
    }
    if (kind === 'mini') {
      body.rotation.set(0, 0, 0);
      layer(solid(plate(W, .06, D, .22), shell(.42), line), -.2, -.34);
      const lid = layer(solid(plate(W, .05, D, .22), shell(.5, .9), line), .42, .62); lid.add(at(solid(new T.TorusGeometry(W * .3, .012, 8, 72).rotateX(Math.PI / 2), rim(.4, .7), null), 0, .04, 0));
      const ring = layer(solid(plate(W, .26, D, .22), shell(.4, .55), line), .1, .06);
      [-.5, -.2, .1, .4].forEach((x, n) => ring.add(at(solid(plate(n > 1 ? .16 : .22, .09, .04, .01), chip(.5), null), x * W * .8, 0, D / 2)));
      return;
    }
    body.rotation.set(0, 0, 0); body.position.y = 0;
    layer(solid(plate(W, .06, D, .16), shell(.42), line), -.16, -.42);
    if (kind === 'laptop') {
      const deck = layer(solid(plate(W, .03, D, .16), shell(.5, .7), line), .16, .5);
      deck.add(this._keys(W * .84, D * .42, -.24), at(solid(plate(W * .34, .01, D * .28, .04), shell(.55, .6), line), 0, .02, D * .29));
      const lid = new T.Group(); lid.add(at(solid(plate(W, .03, D * .96, .14), shell(.5, .8), line), 0, 0, -D * .48), at(this._screen(W * .94, D * .86), 0, .02, -D * .48));
      lid.position.z = -D / 2; lid.rotation.x = Math.PI * .40; layer(lid, .18, .52); lid.position.z = -D / 2;
    } else if (kind === 'tablet') {
      const glass = layer(solid(plate(W, .03, D, .14), shell(.5, .8), line), .16, .78); glass.add(at(this._screen(W * .93, D * .9), 0, .025, 0));
      const cover = layer(solid(plate(W, .03, D * .74, .12), shell(.45, .8), line), -.34, -.34); cover.position.z = D * .86; cover.add(this._keys(W * .88, D * .46, -.12)); cover.add(at(solid(plate(W * .3, .01, D * .17, .04), shell(.55, .6), line), 0, .02, D * .25));
      const stand = layer(solid(plate(W * .86, .02, D * .42, .05), shell(.4, .7), line), -.24, -.56); stand.position.z = D * .18; stand.rotation.x = .35;
    } else {
      const face = layer(solid(plate(W, .04, D, .5), shell(.5, .9), line), .18, .62);
      face.add(at(this._screen(W * .56, D * .84), 0, .03, 0));
      [[-1, -.28], [1, .2]].forEach(([s, z]) => { face.add(at(solid(new T.CylinderGeometry(.16, .19, .12, 32), chip(.5), line), s * W * .385, .08, z * D)); });
      [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(([x, z]) => { face.add(at(solid(new T.CylinderGeometry(.055, .055, .05, 20), chip(.65), null), W * .385 + x * .12, .05, -.26 * D + z * .12)); face.add(at(solid(plate(.09, .04, .09, .015), chip(.55), null), -W * .385 + x * .1, .04, .22 * D + z * .1)); });
    }
  }

  /**
   * Lenovo Legion Go (8APU1, Z1 Extreme), drawn in ink over its own parts. The measures come from the front drawing of the whole
   * machine, 1000 x 448 points for 298.8 x 131 mm: every number below is a place in that drawing.
   */
  _legionGo(layer) {
    const body = this.body, S = .0032, X = x => (x - 499.5) * S, Z = y => (y - 224) * S, P = list => list.map(([x, y]) => [X(x), Z(y)]);
    const strong = rim(.6, 1.15), fine = rim(.5, .8), glow = rim(.72, 1.7), dark = ink(), darker = ink(.6), round3 = ink(1, 1.1);
    for (const m of [strong, fine, glow]) m.side = T.DoubleSide;
    body.rotation.set(0, 0, 0); body.position.y = 0;
    const draw = (to, list, y, width = .008, closed = true, material = fine) => { const m = new T.Mesh(pen(P(list), width, closed), material); m.position.y = y; to.add(m); return m; };
    const circle = (x, y, r, n = 48) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * 2 * Math.PI), y + r * Math.sin(i / n * 2 * Math.PI)]);
    const round = (x, y, w, h, r) => [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]].flatMap(([cx, cy, from]) => Array.from({ length: 6 }, (_, i) => { const a = (from + i * 18) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }));
    const turned = (list, cx, cy, degrees) => { const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return list.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]); };
    const block = (list, low, high) => { const s = new T.Shape(P(list).map(([x, z]) => new T.Vector2(x, -z))), g = new T.ExtrudeGeometry(s, { depth: high - low, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, low, 0); return g; };
    const around = (list, by) => { const n = list.length, cx = list.reduce((t, p) => t + p[0], 0) / n, cy = list.reduce((t, p) => t + p[1], 0) / n; return list.map(([x, y]) => [cx + (x - cx) * by, cy + (y - cy) * by]); };

    // the back: the shell, the grille of the fan across the top, the kickstand over most of the rest
    const frame = round(176, 21, 648, 406, 5);
    const back = layer(new T.Group(), -.12, -.5); back.add(new T.Mesh(block(frame, -.03, .03), darker)); draw(back, frame, -.032, .009, true, fine); draw(back, frame, .032, .009, true, fine);
    for (let i = 0; i < 11; i++) for (const y of [-.034, .034]) draw(back, [[216, 68 + i * 10.5], [742, 68 + i * 10.5]], y, .006, false, fine);
    draw(back, round(751, 67, 26, 106, 3), -.034, .007, true, fine);
    const kick = round(225, 208, 550, 217, 5), stand = layer(new T.Group(), -.2, -.75); stand.add(new T.Mesh(block(kick, -.006, .006), darker)); for (const y of [-.008, .008]) draw(stand, kick, y, .009, true, strong);
    // the front: only its lines, so that everything inside is seen through it. The screen is 189.5 x 118.4 mm
    const glass = layer(new T.Group(), .1, .7); draw(glass, frame, 0, .013, true, strong); draw(glass, round(203, 39, 593, 370, 4), 0, .007, true, fine);
    const trace = this._screen(1.895, 1.184); trace.position.y = -.002; glass.add(trace);
    // what holds front and back together at the corners
    const side = new T.Mesh(block(frame, -.15, .1), shell(.5, .7)); layer(side, 0, 0);

    /** A face of the machine to draw on, in the same points as the rest: `right` is the right of whoever reads it, `out` is where it looks. */
    const face = (to, x, height, y, right, out) => { const u = V(...right).normalize(), n = V(...out).normalize(), g = new T.Group(); g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(u, n, V(0, 0, 0).crossVectors(u, n))); g.position.set(X(x), height, Z(y)); to.add(g); return g; };
    const mark = (to, list, width = .007, closed = true, material = strong) => to.add(new T.Mesh(pen(list.map(([x, y]) => [x * S, y * S]), width, closed), material));
    const ABC = { A: [[[-4.5, 6], [0, -6], [4.5, 6]], [[-2.8, 2], [2.8, 2]]], B: [[[-3.5, 6], [-3.5, -6], [1.5, -6], [3.5, -4.4], [3.5, -1.6], [1.5, 0], [-3.5, 0]], [[1.5, 0], [4, 1.6], [4, 4.4], [1.5, 6], [-3.5, 6]]], E: [[[4, -6], [-3.5, -6], [-3.5, 6], [4, 6]], [[-3.5, 0], [2.6, 0]]], F: [[[4, -6], [-3.5, -6], [-3.5, 6]], [[-3.5, 0], [2.6, 0]]],
      G: [[[4, -4], [2, -6], [-2, -6], [-4, -4], [-4, 4], [-2, 6], [2, 6], [4, 4], [4, .5], [.8, .5]]], I: [[[0, -6], [0, 6]]], L: [[[-3.5, -6], [-3.5, 6], [4, 6]]], M: [[[-5, 6], [-5, -6], [0, 2], [5, -6], [5, 6]]], N: [[[-4, 6], [-4, -6], [4, 6], [4, -6]]], O: [[[-2, -6], [2, -6], [4, -4], [4, 4], [2, 6], [-2, 6], [-4, 4], [-4, -4], [-2, -6]]],
      P: [[[-3.5, 6], [-3.5, -6], [2, -6], [4, -4], [4, -1.6], [2, .4], [-3.5, .4]]], R: [[[-3.5, 6], [-3.5, -6], [2, -6], [4, -4], [4, -1.6], [2, .4], [-3.5, .4]], [[.6, .4], [4, 6]]], S: [[[4, -4.4], [2, -6], [-2, -6], [-4, -4.2], [-4, -1.8], [-2, 0], [2, 0], [4, 1.8], [4, 4.2], [2, 6], [-2, 6], [-4, 4.4]]], T: [[[-4.5, -6], [4.5, -6]], [[0, -6], [0, 6]]], X: [[[-4.5, -6], [4.5, 6]], [[4.5, -6], [-4.5, 6]]], Y: [[[-4.5, -6], [0, 0], [4.5, -6]], [[0, 0], [0, 6]]],
      1: [[[-2.5, -3.5], [.5, -6], [.5, 6]]], 2: [[[-3.5, -3.5], [-1.5, -6], [1.5, -6], [3.5, -3.8], [3.5, -1.5], [-3.5, 6], [3.8, 6]]], 3: [[[-3.5, -6], [3.5, -6], [0, -1], [2.2, -.8], [3.6, 1], [3.6, 3.6], [1.8, 6], [-1.6, 6], [-3.6, 4.4]]] };
    const write = (to, words, size = 1, cx = 0, cy = 0, width = .007) => [...words].forEach((one, n) => { for (const stroke of ABC[one]) mark(to, stroke.map(([x, y]) => [cx + (x + (n - (words.length - 1) / 2) * 13) * size, cy + y * size]), width, false); });
    const wire = (to, points, width = .004, closed = false, material = strong) => { const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points, closed, 'catmullrom', 0), Math.max(8, points.length * 8), width, 5, closed), material); to.add(m); return m; };
    const at3 = (mesh, x) => { mesh.position.x = x; return mesh; };
    const swell = (list, by) => { const n = list.length, turn = Math.sign(list.reduce((t, [x, y], i) => { const [a, b] = list[(i + 1) % n]; return t + x * b - a * y; }, 0)); return list.map(([x, y], i) => { const a = list[(i - 1 + n) % n], b = list[(i + 1) % n], u = b[0] - a[0], v = b[1] - a[1], l = Math.hypot(u, v) || 1; return [x + v / l * by * turn, y - u / l * by * turn]; }); };
    /** A button that stands out: its border where the finger is, its border at the foot, and the edges between them. */
    const knob = (to, list, high, width = .008, grow = 2.6, sunk = 0) => {
      const foot = swell(list, grow), n = list.length, spots = [], faces = [];
      for (let i = 0; i <= n; i++) { const a = foot[i % n], b = list[i % n]; spots.push(a[0] * S, -sunk, a[1] * S, a[0] * S, 0, a[1] * S, b[0] * S, high, b[1] * S); if (i) for (const k of [0, 1]) { const c = (i - 1) * 3 + k, d = i * 3 + k; faces.push(c, c + 1, d, d, c + 1, d + 1); } }
      const skin = new T.BufferGeometry(); skin.setAttribute('position', new T.Float32BufferAttribute(spots, 3)); skin.setIndex(faces); skin.computeVertexNormals(); to.add(new T.Mesh(skin, round3));
      const lid = new T.ShapeGeometry(new T.Shape(list.map(([x, y]) => new T.Vector2(x * S, -y * S)))); lid.rotateX(-Math.PI / 2); lid.translate(0, high, 0); to.add(new T.Mesh(lid, dark));
      for (const [line, y, w] of [[list, high + .003, width], [foot, .004, width * .8]]) { const m = new T.Mesh(pen(line.map(([x, y]) => [x * S, y * S]), w, true), strong); m.position.y = y; to.add(m); }
      list.forEach((p, i) => { const a = list[(i - 1 + n) % n], b = list[(i + 1) % n], bend = Math.abs(Math.atan2((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]), (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]))); if (bend > .4) wire(to, [V(foot[i][0] * S, .003, foot[i][1] * S), V(p[0] * S, high + .002, p[1] * S)], .0028); });
    };
    const low = (to, x, height, y) => face(to, x, height, y, [-1, 0, 0], [0, -1, 0]);  // what is read from behind
    write(low(stand, 500, -.012, 321), 'LEGION', 2.7, 0, 0, .010);

    // the top edge, from the maker's own view of it: volume, USB-C, the card; the air, the headphones and the power button
    // where the maintenance manual of the 83E1 has it (figures 18 to 20): the blower in its housing, the fins of the cooler, the outlet of the top edge
    if (this.fans[0]) { const fins = new T.Group(); for (let i = 0; i < 18; i++) fins.add(at(solid(plate(.006, .07, .075, .002), chip(.4), null), -.319 + i * .026, 0, -.27)); for (const z of [-.23, -.31]) fins.add(at(solid(plate(.46, .012, .008, .003), chip(.5), null), -.098, .035, z));
      const housing = new T.Mesh(pen([[.135, -.225], ...Array.from({ length: 20 }, (_, i) => { const a = (-40 + i * 160 / 19) * Math.PI / 180; return [.215 * Math.cos(a), .215 * Math.sin(a)]; }), [-.327, .06], [-.327, -.225]], .008, true), fine); housing.position.y = .04; fins.add(housing); this.fans[0].group.add(fins);
      // only while the fan is being looked at: cold air in through the grille of the back, blue, and hot air out of the four holes of the top edge, red
      const breath = (hot, ...way) => { const stream = new Stream(this.world, hot ? 190 : 170, hot ? 46 : 50, hot ? .06 : .13); stream.u.uOwn.value = 1; stream.u.uTint.value.set(...(hot ? [2.2, .16, .04] : [.06, .55, 2.6])); stream.points.visible = false; this.breath.push({ hot, stream, way: way.map(([x, y, z]) => V(x, y, z)) }); };
      for (const x of [.28, .514]) for (const y of [-.003, -.089]) breath(true, [x, y, -.56], [x, y, -.75], [x * 1.12 - .04, y * 2 + .42, -1.5]);
      for (const x of [.37, .62]) for (const z of [-.42, -.24]) breath(false, [.495 + (x - .495) * .5, -.02, -.33 + (z + .33) * .5], [x, -.45, z], [x * 1.3 - .15, -1.45, z * 1.5 + .15]); // written from the fan outwards, and run backwards
    }
    const top = face(side, 499.5, -.025, 19.8, [-1, 0, 0], [0, 0, -1]), along = x => 499.5 - x;
    for (const x of [209, 253]) { { const f = new T.Group(); f.position.set(along(x) * S, 0, -14 * S); top.add(f); knob(f, circle(0, 0, 10.5, 32), .018, .007, 2); } const sign3 = new T.Group(); sign3.position.y = .022; top.add(sign3); mark(sign3, [[along(x) - 5, -14], [along(x) + 5, -14]], .006, false); if (x === 253) mark(sign3, [[along(x), -19], [along(x), -9]], .006, false); }
    mark(top, round(along(305) - 14, -19, 28, 10, 5), .008); mark(top, round(along(384) - 19, -14, 38, 4, 2), .006);
    for (const x of [587, 660]) for (const y of [-7, 20]) { const w = 34, h = 9, c = along(x); mark(top, [[c - w, y], [c - w + 6, y - h], [c + w - 6, y - h], [c + w, y], [c + w - 6, y + h], [c - w + 6, y + h]], .008); }
    mark(top, circle(along(745), -14, 6, 24), .008);
    mark(top, circle(along(792), -12, 14, 36), .012, true, glow); mark(top, [[along(792), -18], [along(792), -12]], .006, false); mark(top, Array.from({ length: 13 }, (_, i) => { const a = (-50 + i * 280 / 12) * Math.PI / 180; return [along(792) + 6 * Math.cos(a), -12 + 6 * Math.sin(a)]; }), .006, false);
    for (const from of [204, 725]) for (let i = 0; i < 9; i++) mark(top, [[along(from + i * 9) - 3, 18 + i % 2 * 7], [along(from + i * 9) + 3, 18 + i % 2 * 7]], .005, false, fine);
    // the bottom edge: the other USB-C, and where a nail opens the stand
    const foot = face(side, 499.5, -.025, 428.2, [1, 0, 0], [0, 0, 1]); mark(foot, round(240 - 499.5 - 14, -20, 28, 10, 5), .008); mark(foot, [[-33, 37], [-27, 31], [27, 31], [33, 37]], .007, false);

    const LEFT = [[176, 21], [164, 22], [130, 32], [89, 47], [61, 60], [50, 68], [42, 78], [36, 90], [31, 102], [31, 346], [36, 358], [42, 370], [50, 380], [61, 388], [89, 401], [130, 416], [164, 426], [176, 427]];
    const RIGHT = [[824, 21], [836, 21], [846, 24], [905, 44], [940, 59], [950, 66], [957, 74], [962, 82], [966, 95], [968, 110], [968, 338], [966, 353], [962, 366], [957, 374], [950, 382], [940, 389], [905, 404], [846, 424], [836, 427], [824, 427]];
    const TOP = .1, up = TOP + .004;
    // behind each one, the grip the palm closes around: half a round bar that goes on from the trigger down to the bottom edge
    const RIM = -.045, DEEP = .285, HALF = 72.5, bulge = u => (1 - Math.min(1, Math.abs(u)) ** 2.3) ** (1 / 2.3);
    const MEET = 87, waist = y => { const d = y - MEET, ease = (a, b) => { const t = Math.min(1, Math.max(0, (d - a) / (b - a))); return t * t * (3 - 2 * t); }; return 1 - .20 * ease(13, 36) + .11 * ease(36, 95) - .10 * ease(215, 340); }; // a collar, the waist for the finger, the swell for the palm
    const pad = (shape, middle) => {
      const g = new T.Group(), curve = (x, y = MEET) => RIM - DEEP * bulge((x - middle) / HALF) * waist(y); g.add(new T.Mesh(block(shape, RIM, TOP), dark)); draw(g, shape, up, .013, true, strong); draw(g, shape, RIM, .008, true, fine);
      const end = x => { const d = middle < 500 ? 176 - x : x - 824; return 427 - .335 * d - 45 * Math.max(0, (d - 95) / 49) ** 2.5; }, turn = d => .72 + .28 * (1 - (1 - Math.min(1, d / 36)) ** 2.4) ** (1 / 2.4); // the heel: round on every side, no corner
      const N = 48, M = 56, spots = [], faces = [], rim3 = [], collar = [], foot3 = [], row = M + 5;
      for (let i = 0; i <= N; i++) {
        const x = middle - HALF * Math.cos(i / N * Math.PI), y1 = end(x), put = (y, h) => spots.push(X(x), h, Z(y));
        put(MEET, RIM); put(MEET, curve(x));                                                       // the top of the collar
        for (let k = 0; k <= M; k++) { const y = MEET + (y1 - MEET) * (1 - (1 - k / M) ** 1.6); put(y, RIM + (curve(x, y) - RIM) * turn(y1 - y)); }  // the bar itself
        const heel = RIM + (curve(x, y1) - RIM) * turn(0); put(y1, heel); put(y1, RIM);                                                       // the bottom edge
        rim3.push(V(X(x), curve(x) - .003, Z(MEET))); collar.push(V(X(x), curve(x, MEET + 14) - .002, Z(MEET + 14))); foot3.push(V(X(x), heel - .002, Z(y1) + .002));
        if (i) for (let k = 0; k < row - 1; k++) if (k !== 1 && k !== M + 2) { const a = (i - 1) * row + k, b = i * row + k; faces.push(a, a + 1, b, b, a + 1, b + 1); }
      }
      const skin = new T.BufferGeometry(); skin.setAttribute('position', new T.Float32BufferAttribute(spots, 3)); skin.setIndex(faces); skin.computeVertexNormals(); g.add(new T.Mesh(skin, round3));
      for (const [points, width, material] of [[rim3, .0048, strong], [collar, .0026, fine], [foot3, .003, fine]]) g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points), 96, width, 6), material));
      /** What sits on the curve of the grip, turned as the curve is there. */
      g.on = (list, height = .03, name = '', size = 1, width = .008) => {
        const xs = list.map(p => p[0]), ys = list.map(p => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, lean = (curve(cx + 2, cy) - curve(cx - 2, cy)) / (4 * S), wide = Math.min(1.35, Math.hypot(1, lean));
        const f = face(g, cx, curve(cx, cy), cy, [-1, -lean, 0], [lean, -1, 0]), flat = list.map(([x, y]) => [(cx - x) * wide, y - cy]);
        // low, with two borders of the same size, and bent as the palm rest is bent there
        if (height > .01) {
          const rimmed = list.flatMap(([x, y], i) => { const [p, q] = list[(i + 1) % list.length], n = Math.max(1, Math.ceil(Math.hypot(p - x, q - y) / 4)); return Array.from({ length: n }, (_, k) => [x + (p - x) * k / n, y + (q - y) * k / n]); });
          const lift = (x, y, by) => { const l = (curve(x + 1, y) - curve(x - 1, y)) / (2 * S), d = Math.hypot(1, l); return V(X(x) + l / d * by, curve(x, y) - by / d, Z(y)); }, spots = [], faces = [];
          for (let i = 0; i <= rimmed.length; i++) { const [x, y] = rimmed[i % rimmed.length]; spots.push(...lift(x, y, -.004).toArray(), ...lift(x, y, height).toArray()); if (i) faces.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
          const skin = new T.BufferGeometry(); skin.setAttribute('position', new T.Float32BufferAttribute(spots, 3)); skin.setIndex(faces); skin.computeVertexNormals(); g.add(new T.Mesh(skin, round3));
          for (const [by, thick] of [[height, width * .38], [.001, width * .26]]) { // the border of the top and, the same size, the one at the foot
            const edge = new T.CurvePath(); rimmed.forEach(([x, y], i) => edge.add(new T.LineCurve3(lift(x, y, by), lift(...rimmed[(i + 1) % rimmed.length], by))));
            g.add(new T.Mesh(new T.TubeGeometry(edge, rimmed.length * 2, thick, 6, true), strong));
          }
        }
        const over = new T.Group(); over.position.y = height + .003; f.add(over); if (height <= .01) mark(over, flat, width); if (name) write(over, name, size); return over;
      };
      return layer(g, 0, .3);
    };
    /** LB / RB: the band along the slope of the top. Behind it LT / RT, one large piece that goes down to the back, round as a finger wants it. */
    const shoulder = (g, edge, sign, name) => {
      const over = (by, list = edge) => list.map(([x, y], i) => { const a = list[Math.max(0, i - 1)], b = list[Math.min(list.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [x + sign * (b[1] - a[1]) / l * -by, y - Math.abs(b[0] - a[0]) / l * by]; });
      const shape = [...edge, ...over(11.5).reverse()], HIGH = TOP - .008, LOW = RIM + .004; g.add(new T.Mesh(block(shape, LOW, HIGH), dark));
      for (const y of [LOW - .002, HIGH + .002]) draw(g, shape, y, .009, true, strong);
      // around the face that is pressed, and once more inside it
      const belt = (list, a, b, width) => wire(g, [...list.map(([x, y]) => V(X(x), a, Z(y))), ...list.map(([x, y]) => V(X(x), b, Z(y))).reverse()], width, true);
      belt(over(11.8), HIGH, LOW, .0042);
      const whole = sign > 0 ? edge : edge.slice(0, -1), cutoff = ([a, b], by) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + (b[0] - a[0]) / l * by, a[1] + (b[1] - a[1]) / l * by]; }, inner = [cutoff(whole, Math.min(6, Math.hypot(whole[1][0] - whole[0][0], whole[1][1] - whole[0][1]) * .9)), ...whole.slice(1, -1), cutoff([...whole].reverse(), 6)];
      belt(over(12.2, inner), HIGH - .020, LOW + .020, .0026);
      for (const end of [0, edge.length - 1]) for (const y of [LOW, HIGH]) wire(g, [edge, over(11.5)].map(l => V(X(l[end][0]), y, Z(l[end][1]))), .0036);
      write(face(g, sign > 0 ? 121.5 : 877.5, .022, 20, [-75, 0, 24.2 * sign], [-24.2 * sign, 0, -75]), name + 'B', 1.8, 0, 0, .009);
      // a hollow for the finger: it leaves from the top of the band, sinks, and comes out again along the whole rim of the grip
      const middle = sign > 0 ? 103.5 : 896, BACK = DEEP - .004, N = 48, M = 18, spots = [], faces = [], tip = [], mouth = [];
      const top = x => { let y = 102; for (let i = 1; i < edge.length; i++) { const [a, b] = [edge[i - 1], edge[i]]; if ((x - a[0]) * (x - b[0]) <= 0 && a[0] !== b[0]) { y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); break; } } if (y === 102 && Math.abs(x - 499.5) < 340) y = 21; const d = sign > 0 ? x - 31 : 968 - x; return Math.min(y, 102 - Math.min(24, d * 2.2)) - 7 * Math.min(1, d / 40); };
      const spot = (u, t) => { const x = middle + u * HALF * .985, b = bulge(u), to = MEET - 9 - 19 * b ** 2, from = Math.min(top(x), to - 2); return [X(x), RIM - .006 - BACK * b * t, Z(from + (to - from) * t + 88 * t * (1 - t) * b)]; };
      for (let i = 0; i <= N; i++) {
        const u = -Math.cos(i / N * Math.PI), last = spot(u, 1);
        for (let k = 0; k <= M; k++) spots.push(...spot(u, k / M));
        spots.push(...last, X(middle + u * HALF * .9), RIM - BACK * bulge(u) * .86, Z(MEET)); // under its lip, what it turns on, set back from the edge
        tip.push(V(...last)); mouth.push(V(...spot(u, 0)));
        if (i) for (let k = 0; k <= M + 1; k++) if (k !== M) { const a = (i - 1) * (M + 3) + k, b = i * (M + 3) + k; faces.push(a, a + 1, b, b, a + 1, b + 1); }
      }
      const skin = new T.BufferGeometry(); skin.setAttribute('position', new T.Float32BufferAttribute(spots, 3)); skin.setIndex(faces); skin.computeVertexNormals(); g.add(new T.Mesh(skin, round3));
      for (const line of [tip, mouth]) g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(line), 96, .0052, 6), strong));
      const at = .3 * sign, o = V(...spot(at, .5)), along = V(...spot(at + .1, .5)).sub(V(...spot(at - .1, .5))).normalize().negate(), down = V(...spot(at, .65)).sub(V(...spot(at, .35))).normalize(), out = V(0, 0, 0).crossVectors(down, along).normalize();
      const words = face(g, 0, 0, 0, along.toArray(), out.toArray()); words.position.copy(o).addScaledVector(out, .012); write(words, name + 'T', 1.6, 0, 0, .009);
    };
    const stick = (g, x, y) => {
      draw(g, circle(x, y, 33), up, .016, true, glow);  // the ring of light
      draw(g, circle(x, y, 28), up, .006, true, fine);
      g.add(at(new T.Mesh(new T.CylinderGeometry(13 * S, 15 * S, .07, 32), dark), X(x), TOP + .035, Z(y)), at(new T.Mesh(new T.CylinderGeometry(21 * S, 20 * S, .03, 40), dark), X(x), TOP + .085, Z(y)));
      draw(g, circle(x, y, 21), TOP + .104, .010, true, strong); draw(g, circle(x, y, 20), TOP + .068, .006, true, strong); draw(g, circle(x, y, 15.5), up + .002, .006, true, strong); draw(g, circle(x, y, 14), TOP + .104, .006, true, fine);
    };
    const key = (g, list, high = .020, width = .007) => { const xs = list.map(p => p[0]), ys = list.map(p => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2; knob(face(g, cx, TOP, cy, [1, 0, 0], [0, 1, 0]), list.map(([x, y]) => [x - cx, y - cy]), high, width); };

    // left: the stick, the Legion button, the cross, Menu and View below it
    const left = pad(LEFT, 103.5); shoulder(left, [[164, 22.4], [130, 32], [89, 46.6], [61, 59.6], [50, 68], [42, 78], [36, 90], [31, 104]], 1, 'L');
    stick(left, 78, 113);
    key(left, turned([[116, 69.5], [121.5, 64], [142.5, 64], [148, 69.5], [142.5, 75], [121.5, 75]], 132, 69.5, 45));
    draw(left, circle(149, 54, 4.2, 20), up, .006);
    const W = 12, L = 38, bend = (cx, cy, r, from, to) => Array.from({ length: 5 }, (_, i) => { const a = (from + (to - from) * i / 4) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
    const arm = [...bend(-W - 3, -W - 3, 3, 90, 0), ...bend(-W + 4, -L + 4, 4, 180, 270), ...bend(W - 4, -L + 4, 4, 270, 360)], cross = [0, 90, 180, 270].flatMap(turn => turned(arm, 0, 0, turn)).map(([x, y]) => [x + 118, y + 193]);
    key(left, cross, .026); draw(left, circle(118, 193, 8, 28), TOP + .029, .005, true, fine);
    for (const y of [285, 330]) key(left, [[108, y - 6], [132, y - 6], [138, y], [132, y + 6], [108, y + 6], [102, y]], .018);
    for (const y of [281.5, 285, 288.5]) draw(left, [[147.5, y], [155.5, y]], up, .005, false);
    draw(left, [[146.5, 328], [153, 328], [153, 333.5], [146.5, 333.5]], up, .005); draw(left, [[149.5, 328], [149.5, 325], [156, 325], [156, 330.5], [153, 330.5]], up, .005, false);

    // right: the quick access button, A B X Y with their letters, the stick, the touchpad
    const right = pad(RIGHT, 896); shoulder(right, [[836, 21.2], [846, 24], [905, 43.9], [940, 59.3], [950, 66.4], [957, 74], [962, 82], [966, 95], [968, 110], [968, 166]], -1, 'R');
    key(right, turned([[847, 66.5], [852.5, 61], [873.5, 61], [879, 66.5], [873.5, 72], [852.5, 72]], 863, 66.5, -45));
    draw(right, [[842, 49], [856, 49]], up, .005, false); draw(right, [[842, 56], [856, 56]], up, .005, false); draw(right, circle(852, 49, 2, 12), up, .005); draw(right, circle(846, 56, 2, 12), up, .005);
    for (const [name, x, y] of [['Y', 914, 87], ['X', 886, 114], ['B', 941, 114], ['A', 914, 142]]) { key(right, circle(x, y, 13, 32), .018); for (const stroke of ABC[name]) draw(right, stroke.map(([a, b]) => [x + a, y + b]), TOP + .024, .007, false, strong); }
    stick(right, 873, 193);
    draw(right, round(834, 245, 91, 90, 4), up, .010, true, strong); draw(right, round(837.5, 248.5, 84, 83, 3), up, .005, true, fine);

    // under the right one: the switch between OFF and FPS, and the eye of the laser below it
    const under = face(right, 908.6, .014, 404.2, [56, 0, -21], [21, 0, 56]);
    mark(under, round(-31, -11, 62, 22, 11), .009); mark(under, circle(0, 0, 9, 28), .009, true, glow); mark(under, round(-8, 26, 16, 16, 2), .009); mark(under, circle(0, 34, 4, 16), .008, true, glow);
    mark(under, [[0, -6], [0, 6]], .012, false); write(under, 'FPS', .42, -19, 0, .005); write(under, 'OFF', .42, 19, 0, .005);

    // behind: Y1 and Y2 on the left; the wheel, Y3 and M3 on the right; the latches that let the controllers go
    left.on(round(132, 175, 35, 73, 9), .02, 'Y1', .85); left.on(round(132, 260, 35, 70, 9), .02, 'Y2', .85);
    right.on(round(832, 178, 35, 70, 10), .02, 'Y3', .85); right.on(round(879, 178, 52, 70, 9), .02, 'M3', 1.1);
    // the wheel: round, ribbed, half out of its slot
    const slot = right.on(turned(round(833, 101, 20, 42, 7), 843, 122, -28), .004, '', 1, .007), tilt = new T.Group(), roller = new T.Group(), R = 17 * S, HW = 6.5 * S;
    tilt.rotation.y = -28 * Math.PI / 180; tilt.position.y = -.012; slot.add(tilt); tilt.add(roller);
    const tyre = new T.CylinderGeometry(R, R, HW * 2, 40); tyre.rotateZ(Math.PI / 2); roller.add(new T.Mesh(tyre, round3));
    for (const x of [-HW, HW]) { const hoop = new T.TorusGeometry(R, .0034, 6, 48); hoop.rotateY(Math.PI / 2); roller.add(at3(new T.Mesh(hoop, strong), x)); }
    for (let i = 0; i < 22; i++) { const a = i / 22 * 2 * Math.PI; wire(roller, [V(-HW, R * Math.cos(a), R * Math.sin(a)), V(HW, R * Math.cos(a), R * Math.sin(a))], .0024, false, fine); }
    left.on(round(149, 350, 13, 28, 5), .004, '', 1, .006); right.on(round(838, 350, 13, 28, 5), .004, '', 1, .006);
    // on the outer side: M1, where RB comes down around the corner, all one piece; and M2 below it
    const WIDE = -.088, side3 = (list, name, y) => { // seen from the side: [depth, place]
      const base = face(right, 968.3, 0, 224, [0, 0, -1], [1, 0, 0]), f = new T.Group(), flat = list.map(([h, at]) => [-Z(at) / S, -h / S]); f.position.y = 11.6 * S; base.add(f);
      knob(base, flat, 11.2 * S, .009, 1.6, .02); mark(f, swell(flat, -4), .005); write(f, name, 1.7, -Z(y) / S, 0, .009);
    };
    side3([[TOP - .01, 112], [TOP - .01, 168], [WIDE, 168], [WIDE, 120], [RIM, 112]], 'M1', 140);
    side3([[TOP - .01, 173], [TOP - .01, 240], [.02, 252], [WIDE, 240], [WIDE, 173]], 'M2', 206);
  }

  /** ASUS ROG Flow Z13 (2022): the tablet with its kickstand, and the keyboard cover lying in front of it (ASUS spec sheet). */
  _flowZ13(layer, line) {
    const body = this.body, TW = 3.02, TD = 2.04, KD = 2.2;
    body.rotation.set(0, 0, 0); body.position.y = 0;
    layer(solid(plate(TW, .08, TD, .08), chip(.16), line), -.16, -.46);
    const stand = layer(solid(plate(TW * .94, .016, TD * .6, .04), chip(.14), line), -.28, -.7); stand.position.z = TD * .18; stand.rotation.x = .2; // opens to 170 degrees
    const glass = layer(solid(plate(TW, .03, TD, .08), shell(.5, .8), line), .18, .62);
    glass.add(at(this._screen(2.885, 1.803), 0, .025, 0)); // 13.4" at 16:10: 288.5 × 180.3 mm
    glass.add(at(solid(new T.CylinderGeometry(.018, .018, .02, 16), chip(.6), null), 0, .03, -TD / 2 + .06)); // the front camera
    const cover = layer(solid(plate(TW, .056, KD, .08), chip(.16), line), -.1, -.3); cover.position.z = TD / 2 + KD / 2 + .12;
    cover.add(this._keys(TW * .88, KD * .5, -KD * .12)); cover.add(at(solid(plate(TW * .36, .012, KD * .28, .04), shell(.55, .6), line), 0, .035, KD * .3)); // keys, and the touchpad below them
  }

  _keys(w, d, z) {
    const rows = 5, columns = 14, g = new T.BoxGeometry(w / columns * .84, .02, d / rows * .82), mesh = new T.InstancedMesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: shared, vertexShader: `${WORLD} varying vec2 vKey; void main(){vLocal=position;vKey=instanceMatrix[3].xz;vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vWorld=w.xyz;vNormalW=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `${PAINT}${SWEEP} varying vec2 vKey; void main(){if(edge()<0.)discard;float wave=pow(.5+.5*sin(vKey.x*2.2+vKey.y*3.-uTime*1.4),5.);gl_FragColor=vec4(paint(.18+wave*.42)*(.10+wave*.34)+paint(.9)*ring()*.5,1.);}` }), rows * columns), m = new T.Matrix4();
    for (let n = 0; n < rows * columns; n++) { m.makeTranslation(((n % columns) + .5) / columns * w - w / 2, .03, z + (Math.floor(n / columns) + .5) / rows * d - d / 2); mesh.setMatrixAt(n, m); }
    return mesh;
  }

  _screen(w, d) {
    this.trace = this.trace || new T.DataTexture(new Uint8Array(64 * 4), 64, 1);
    this.trace.needsUpdate = true;
    const p = new T.Mesh(new T.PlaneGeometry(w, d), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { ...shared, uMap: { value: this.trace } }, vertexShader: VERTEX.replace('varying vec3 vLocal;', 'varying vec3 vLocal; varying vec2 vUv;').replace('{vLocal', '{vUv=uv;vLocal'),
      fragmentShader: `${PAINT}${SWEEP} varying vec2 vUv; uniform sampler2D uMap; void main(){if(edge()<0.)discard;float v=texture2D(uMap,vec2(vUv.x,.5)).r;float y=(vUv.y-.14)/.6;float under=step(y,v)*step(0.,y);float l=exp(-abs(y-v)*60.);vec2 g=abs(fract(vUv*vec2(12.,8.))-.5);float grid=step(.485,max(g.x,g.y));gl_FragColor=vec4(paint(.35+v*.5)*(under*.10*(.4+y)+l*.6)+paint(.35)*grid*.06+paint(.3)*.012+paint(.9)*ring()*.3,1.);}` }));
    p.rotation.x = -Math.PI / 2;
    return p;
  }

  /** Copper lines between the places of the parts, with their corners at 45 degrees. */
  _traces(w, d, K) {
    const c = document.createElement('canvas'), s = 360; c.width = w * s; c.height = d * s;
    const g = c.getContext('2d'), rnd = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(77);
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#fff'; g.lineWidth = 2.2; g.lineJoin = 'round';
    const X = x => (x / w + .5) * c.width, Y = z => ((z + d * .26) / d + .5) * c.height;
    for (let n = 0; n < 90; n++) {
      let x = X(K.cpu[0]) + (rnd() - .5) * K.cpu[2] * s, y = Y(K.cpu[1]) + (rnd() - .5) * K.cpu[2] * s, a = Math.floor(rnd() * 8);
      g.globalAlpha = .25 + rnd() * .6; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { const far = (40 + rnd() * 240) * (k % 2 ? .4 : 1); x += Math.cos(a * Math.PI / 4) * far; y += Math.sin(a * Math.PI / 4) * far; g.lineTo(x, y); a += rnd() > .5 ? 1 : -1; }
      g.stroke(); g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.stroke();
    }
    const t = new T.CanvasTexture(c); t.anisotropy = 4;
    return t;
  }

  // ---- what the readings do to it

  feed(now) {
    this.now = now;
    const P = this.parts, cpu = heatOf(now.cpu.temperature);
    if (P.cpu) { P.cpu.goal = now.cpu.temperature == null ? .3 + now.cpu.load / 180 : cpu; P.cpu.load = now.cpu.load / 100; P.cpu.towers.set(now.cpu.threads.map(v => v / 100)); }
    for (const one of now.graphics) { const p = P['gpu.' + one.card]; if (p) { p.goal = one.state !== 'awake' ? .12 : one.temperature == null ? .3 + (one.load || 0) / 180 : heatOf(one.temperature); p.load = (one.load || 0) / 100; } }
    if (P.memory) { P.memory.goal = .3 + now.memory.load / 300; P.memory.load = now.memory.load / 100; P.memory.cells.set(Array.from({ length: 8 }, (_, n) => Math.min(1, Math.max(0, now.memory.load / 100 * 8 - n)))); }
    for (const one of now.disks) { const p = P['disk.' + one.name]; if (p) { p.goal = one.temperature == null ? .35 : heatOf(one.temperature); p.load = one.load / 100; p.busy = Math.min(1, Math.log10(1 + (one.read + one.write) / 1e5) / 4); const full = one.room ? one.used / one.room : .2; p.blocks.set(Array.from({ length: 5 }, (_, n) => .15 + .85 * Math.min(1, Math.max(0, full * 5 - n)))); } }
    if (P.battery && now.battery) { P.battery.goal = .5; P.battery.load = Math.min(1, (now.battery.watts || 0) / 60); P.battery.charge.set(Array.from({ length: 6 }, (_, n) => Math.min(1, Math.max(0, now.battery.level / 100 * 6 - n)))); }
    for (const one of now.network) { const p = P['net.' + one.name]; if (p) { p.goal = .4; p.load = Math.min(1, Math.log10(1 + (one.received + one.sent) / 1e4) / 4); } }
    this.fans.forEach((f, n) => { f.speed = now.fans[n]?.[1] ?? 0; });
  }
  history(values) { if (this.trace) { const d = this.trace.image.data; for (let n = 0; n < 64; n++) d[n * 4] = (values[values.length - 64 + n] || 0) * 2.55; this.trace.needsUpdate = true; } }

  /** Flies to a part, or back to the whole machine. `view` is one of the pages that are not a part. */
  focus(name, view) {
    const p = name && this.parts[name], wide = this.gl.domElement.clientWidth / Math.max(1, this.gl.domElement.clientHeight), narrow = wide < 1 ? 1.5 : wide < 1.3 ? 1.18 : 1, stand = this.stand;
    this.aim = p ? name : null; this.settle(); this.calm = 0; this.whole = !p && !view; this.zoom = 1;
    if (p) { this.openGoal = 1; this.goal = { turn: stand ? -.3 : -.7, tilt: stand ? .12 : .5, far: (name === 'battery' || name === 'fans' ? 3.8 : 2.7) * narrow, shift: wide < 1 ? 0 : .2, rise: wide < 1 ? .2 : 0 }; if (name === 'fans' && this.product?.quiet) { this.openGoal = .4; Object.assign(this.goal, { turn: 2.78, tilt: .34, far: 4.5 * narrow }); } }
    else if (view) { this.openGoal = view === 'computer' ? 1 : this.product ? .12 : .35; this.goal = { turn: view === 'processes' ? .6 : .5, tilt: stand ? .18 : view === 'sensors' ? 1.2 : .7, far: (view === 'computer' ? 10 : 9) * narrow, shift: wide < 1 ? 0 : .24, rise: wide < 1 ? .26 : 0 }; }
    else if (this.product) { this.openGoal = .03; this.goal = { turn: 0, tilt: this.product.tilt, far: this.product.far * narrow, shift: wide < 1 ? 0 : this.product.shift || 0, rise: this.product.rise }; } // a real machine: whole, from the front, as in the maker's photo
    else { this.openGoal = .55; this.goal = { turn: this.kind === 'laptop' ? -.42 : -.5, tilt: stand ? .16 : .56, far: ({ desktop: 9.6, tower: 11.6, allinone: 9.6, mini: 7.2 }[this.kind] || (this.kind === 'laptop' ? 10.2 : this.kind === 'tablet' ? 9.4 : 8.8)) * narrow, shift: 0, rise: .085 }; }
  }
  /** Energy goes through the whole machine: a change of mode. */
  pulse(name = 'cpu') { const p = this.parts[name] || this.parts.cpu; p.anchor.getWorldPosition(shared.uPulseFrom.value); shared.uPulse.value = 0; }
  where(name) { const p = this.parts[name]; if (!p) return null; const v = p.anchor.getWorldPosition(V(0, 0, 0)).project(this.camera), w = this.canvas.clientWidth, h = this.canvas.clientHeight; return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt((this.budget || 1e9) / Math.max(1, w * h))) * this.quality;
    if (!w || !h || this.sized === [w, h, ratio].join()) return;
    this.sized = [w, h, ratio].join();
    this.gl.setPixelRatio(ratio); this.gl.setSize(w, h, false); this.composer.setPixelRatio(ratio); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.dust.material.uniforms.uScale.value = h * ratio / 800; this.links.forEach(l => { l.stream.u.uScale.value = h * ratio / 800; }); this.breath?.forEach(one => { one.stream.u.uScale.value = h * ratio / 800; });
  }

  /** For a modest card: fewer points, then no glow and no smoothing. */
  lighter() {
    this.quality -= .25; this.bloom.enabled = this.quality > .5;
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) if (target.samples) { target.samples = 0; target.dispose(); }
  }

  frame(dt) {
    const t = shared.uTime.value += this.motion ? dt : 0, soft = k => 1 - Math.exp(-dt * k);
    melt(soft(3)); const stops = all(); shared.uPalette.value.forEach((v, n) => v.set(...stops.slice(n * 3, n * 3 + 3).map(c => c * c))); // to linear light
    const back = color(.02); this.ground.setRGB(back[0] * .006, back[1] * .006, back[2] * .010); this.gl.setClearColor(this.ground, 1);
    this.revealed += dt; shared.uReveal.value = this.motion ? -3.2 + Math.min(1, this.revealed / 2.4) ** 1.3 * 9 : 9;
    if (shared.uPulse.value < 20) shared.uPulse.value += dt * 5.5;
    CASE.value += ((this.aim ? .16 : 1) - CASE.value) * soft(3);
    this.open += (this.openGoal - this.open) * soft(2.6);
    for (const l of this.layers) l.position.y = l.userData.y + l.userData.gap * this.open;
    const breathe = this.motion ? Math.sin(t * .7) * .035 : 0; this.body.position.y = ({ desktop: .35, tower: .62, allinone: .55 }[this.kind] ?? -.05) + breathe;
    const body = this.body, pivot = V(0, 0, 0); this.calm = this.held ? 0 : this.calm + dt;
    this.stance ||= body.quaternion.clone(); body.quaternion.copy(this.stance); body.position.x = body.position.z = 0;
    if (this.aim && this.parts[this.aim]) this.parts[this.aim].anchor.getWorldPosition(pivot); else pivot.set(0, { laptop: .62, tower: .5, desktop: .25, allinone: .35 }[this.kind] ?? (this.product?.back ? body.position.y : .08), this.kind === 'tablet' ? .4 : 0);
    const shows = this.motion && this.whole && this.product?.back && this.calm > 10; if (!shows) this.turning = null;
    if (shows) this._show(dt);
    else if (this.upright || this.calm > 16) this.spin.slerp(new T.Quaternion(), soft(3));
    else if (!this.held && Math.abs(this.hand.x) + Math.abs(this.hand.y) > .02) { const quiet = this.calm, slow = Math.exp(-dt * 4); this.roll(this.hand.x * dt, this.hand.y * dt); this.hand.x *= slow; this.hand.y *= slow; this.calm = quiet; } // it goes on a little after the finger
    body.quaternion.premultiply(this.spin); body.position.sub(pivot).applyQuaternion(this.spin).add(pivot); body.updateMatrixWorld(true);
    for (const p of Object.values(this.parts)) {
      if (p.goal == null) continue;
      p.heat += (p.goal - p.heat) * soft(2); p.shown = (p.shown || 0) + ((p.load || 0) - (p.shown || 0)) * soft(3);
      p.group.children.forEach(one => one.traverse?.(o => { const u = o.material?.uniforms; if (u?.uGlow) { u.uHeat.value = p.heat; u.uGlow.value = .25 + p.shown; } }));
      p.towers?.move(soft(5)); p.cells?.move(soft(3)); p.charge?.move(soft(3));
      if (p.blocks) { if (this.motion && Math.random() < p.busy * .5) p.blocks.values[Math.floor(Math.random() * 5)] = 1.6; p.blocks.move(soft(6)); }
      if (p.grid) { p.wave += dt * (1 + 7 * p.shown); p.grid.set(Array.from({ length: p.grid.count }, (_, n) => { const x = n % 12, y = Math.floor(n / 12); return .04 + p.shown * (.5 + .5 * Math.sin(x * .9 + p.wave) * Math.cos(y * .8 - p.wave * .7)); })); p.grid.move(soft(9)); }
    }
    this.fans.forEach(f => { if (this.motion) f.move(dt); const s = Math.min(1, f.speed / 6000); f.material.uniforms.uHeat.value = .22 + s * .4; f.material.uniforms.uGlow.value = .25 + s; f.ring.material.uniforms.uHeat.value = .26 + s * .45; });
    const a = V(0, 0, 0), b = V(0, 0, 0);
    for (const l of this.links) {
      const s = l.stream;
      if (s.from) { // the air: it leaves as warm as the chips are
        s.from.getWorldPosition(a); s.u.uA.value.copy(a); const up = this.stand; b.copy(a).add((up ? V(0, 1.4, .5) : V(0, .9, -2.4)).applyQuaternion(this.spin)); s.u.uB.value.copy(b); s.u.uC.value.copy(a).lerp(b, .45).add(up ? V(0, 0, .3) : V(0, -.1, 0)); s.goal = Math.min(1, (this.fans[s.fan]?.speed || 0) / 5200); s.u.uHeat.value = this.parts.cpu.heat;
      } else {
        const from = this.parts[l.a], to = this.parts[l.b]; from.anchor.getWorldPosition(a); to.anchor.getWorldPosition(b); s.u.uA.value.copy(a); s.u.uB.value.copy(b);
        s.u.uC.value.copy(a).add(b).multiplyScalar(.5).add((this.stand ? V(0, 0, l.arc) : V(0, l.arc, 0)).applyQuaternion(this.spin)); s.goal = Math.max(from.shown || 0, from.busy || 0) * .5 + (to.shown || 0) * .5; s.u.uHeat.value = .35 + .6 * Math.max(from.heat, to.heat) * .8;
      }
      if (this.motion) s.move(dt);
    }
    for (const { hot, stream, way } of this.breath) {
      const s = stream, turning = this.aim === 'fans' && this.fans[0]?.speed > 0; s.load += ((turning ? 1 : 0) - s.load) * soft(2.2); s.points.visible = s.load > .01; if (!s.points.visible) continue;
      [s.u.uA, s.u.uC, s.u.uB].forEach((u, n) => body.localToWorld(u.value.copy(way[n]))); s.u.uPower.value = (hot ? 1.5 : 1.7) * s.load;
      if (this.motion) s.u.uFlow.value = (s.u.uFlow.value + (hot ? 1 : -1) * dt * Math.min(.75, .12 + this.fans[0].speed / 18000) + 1) % 1;
    }
    let n = 0;
    for (const [name, p] of Object.entries(this.parts)) if (n < 6 && name !== 'fans') { p.anchor.getWorldPosition(a); this.warm[n++].set(a.x, a.z, .10 + p.heat * .42 * (name === 'cpu' || name.startsWith('gpu') ? 1 : .4), name === 'battery' ? 1.6 : .9); }
    // the camera flies, and a hand can turn the machine while it does
    const e = this.eye, g = this.goal, k = soft(2.4);
    const drift = this.motion && this.calm > 4 && !shows ? Math.sin(t * .16) * .16 : 0;
    e.turn += (g.turn + drift - e.turn) * k * 1.4; e.tilt += (g.tilt - e.tilt) * k * 1.4; e.far += (g.far * (this.zoom || 1) - e.far) * k; this.shift += (g.shift - this.shift) * k; this.rise += (g.rise - this.rise) * k;
    this.look.lerp(pivot, k);
    this.camera.position.set(this.look.x + Math.sin(e.turn) * Math.cos(e.tilt) * e.far, this.look.y + Math.sin(e.tilt) * e.far, this.look.z + Math.cos(e.turn) * Math.cos(e.tilt) * e.far);
    this.camera.lookAt(this.look);
    const away = !!this.product?.back && !!this.whole && V(0, 1, 0).applyQuaternion(body.quaternion).dot(V(0, 0, 0).subVectors(this.camera.position, this.look).normalize()) < .25;
    const near = !!this.whole && (this.zoom || 1) < .78; if (near !== this.close) { this.close = near; this.approached?.(near); }
    if (away !== this.away) { this.away = away; this.turned?.(away); } // its front is not seen: nothing to point at
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; this.camera.setViewOffset(w, h, this.shift * w, this.rise * h, w, h);
    this.composer.render(dt);
  }
}
