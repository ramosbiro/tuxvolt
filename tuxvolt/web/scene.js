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
  move(dt) { this.blades.rotation.y -= dt * Math.min(16, this.speed / 190); }
}

/** Light that runs along a curve, as fast as what it stands for: current, data, air. */
class Stream {
  constructor(scene, count, size, spread = 0) {
    const g = new T.BufferGeometry(), a = new Float32Array(count), s = new Float32Array(count * 3);
    for (let n = 0; n < count; n++) { a[n] = (n + Math.random() * .6) / count; for (let i = 0; i < 3; i++) s[n * 3 + i] = (Math.random() - .5) * 2; }
    g.setAttribute('position', new T.BufferAttribute(s, 3)); g.setAttribute('aAt', new T.BufferAttribute(a, 1));
    this.u = { ...shared, uA: { value: V(0, 0, 0) }, uB: { value: V(0, 0, 0) }, uC: { value: V(0, 0, 0) }, uFlow: { value: 0 }, uHeat: { value: .6 }, uPower: { value: .4 }, uSize: { value: size }, uSpread: { value: spread }, uScale: { value: 1 } };
    this.points = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: this.u,
      vertexShader: `attribute float aAt; uniform vec3 uA,uB,uC; uniform float uFlow,uSize,uSpread,uScale; varying float vT; void main(){float t=fract(aAt+uFlow);vT=t;vec3 p=mix(mix(uA,uC,t),mix(uC,uB,t),t)+position*uSpread*(.25+t);vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=uSize*uScale*(.7+.6*fract(aAt*37.))/-v.z;}`,
      fragmentShader: `${PAINT} uniform float uHeat,uPower,uSpread,uReveal; varying float vT; void main(){float d=length(gl_PointCoord-.5);float f=smoothstep(.5,.0,d);f*=f;float ends=smoothstep(0.,.08,vT)*smoothstep(1.,uSpread>0.?.2:.9,vT);gl_FragColor=vec4(paint(uHeat)*f*ends*uPower*smoothstep(.5,2.5,uReveal),1.);}` }));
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
  'legion-go': { kind: 'handheld', size: [2.0, 1.22], cpu: [-.22, -.12, .46], gpu: [.3, -.12, .3], memory: [-.22, .26, .5, .12], disk: [.42, .26, .42, .14], battery: [0, .44, 1.7, .26], net: [-.78, -.3, .2, .18], fans: [[.72, -.3, .26]], build: 'legionGo', far: 5.4, tilt: 1.02, rise: .05 },
};

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
    this.ground = new T.Color(0); this.gl.setClearColor(this.ground, 1);
    this.world = new T.Scene();
    this.camera = new T.PerspectiveCamera(34, 1, .1, 60);
    this.look = V(0, 0, 0); this.eye = { turn: -.55, tilt: .62, far: 8.4 }; this.goal = { look: V(0, 0, 0), turn: -.55, tilt: .62, far: 7.2, shift: 0, rise: 0 }; this.shift = 0; this.rise = 0;
    this.hand = { turn: 0, tilt: 0, vt: 0, vl: 0 };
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
    let from = null, moved = 0, pinch = null;
    const c = this.canvas, fingers = new Map(), apart = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const near = k => { this.zoom = Math.min(1.6, Math.max(.55, (this.zoom || 1) * k)); };
    c.addEventListener('pointerdown', e => { fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2) { pinch = { d: apart(), zoom: this.zoom || 1 }; from = null; moved = 99; return; } from = [e.clientX, e.clientY]; moved = 0; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', e => {
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch && fingers.size === 2) { const d = apart(); this.zoom = Math.min(1.6, Math.max(.55, pinch.zoom * pinch.d / Math.max(1, d))); if (this.zoom >= 1.6 && d < pinch.d * .55 && this.aim) { pinch = null; this.back?.(); } return; }
      if (!from) { if (!fingers.size) this.over?.(this.hit(e.clientX, e.clientY)); return; }
      const dx = e.clientX - from[0], dy = e.clientY - from[1]; from = [e.clientX, e.clientY]; moved += Math.abs(dx) + Math.abs(dy);
      this.hand.vt = -dx * .006; this.hand.vl = dy * .004; this.hand.turn += this.hand.vt; this.hand.tilt += this.hand.vl; this.calm = 0;
    });
    const end = e => { if (from && moved < 8) this.touched?.(this.hit(e.clientX, e.clientY)); from = null; };
    const lift = e => { fingers.delete(e.pointerId); if (fingers.size < 2) pinch = null; };
    c.addEventListener('pointerup', e => { lift(e); end(e); }); c.addEventListener('pointercancel', e => { lift(e); from = null; });
    c.addEventListener('wheel', e => { e.preventDefault(); near(Math.exp(e.deltaY * (e.ctrlKey ? .01 : .0012))); }, { passive: false });  // ctrl: the pinch of a touchpad
    c.addEventListener('dblclick', () => { this.zoom = 1; this.hand.turn = this.hand.tilt = 0; });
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
    this.parts = {}; this.links = []; this.layers = []; this.fans = []; this.air = [];
    const P = PRODUCTS[info.product], K = P || KINDS[kind] || KINDS.laptop, body = this.body = new T.Group(), board = this.board = new T.Group(), line = rim(.3, .8), hot = rim(.62, .8);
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

  /** Lenovo Legion Go: the tablet with its kickstand and vents, and the two controllers as they really are (PSREF photo). */
  _legionGo(layer, line) {
    const body = this.body, TW = 2.1, TD = 1.31, CW = .444, cx = TW / 2 + CW / 2 + .006, button = (r, h = .03) => solid(new T.CylinderGeometry(r, r, h, 24), chip(.55), null);
    body.rotation.set(0, 0, 0); body.position.y = 0;
    // back: the shell, the grille of the fan across the top, the kickstand over most of the rest
    const back = layer(solid(plate(TW, .06, TD, .12), chip(.16), line), -.18, -.46);
    for (let i = 0; i < 9; i++) back.add(at(solid(plate(TW * .62, .012, .022, .01), chip(.3), null), 0, -.035, -TD * .36 + i * .04));
    const stand = layer(solid(plate(TW * .9, .016, TD * .58, .05), chip(.14), line), -.3, -.7); stand.position.z = TD * .17; stand.rotation.x = .18;
    // front: the glass and the 8.8" screen (189.5 × 118.4 mm)
    const glass = layer(solid(plate(TW, .03, TD, .1), shell(.5, .8), line), .18, .62); glass.add(at(this._screen(1.895, 1.184), 0, .025, 0));
    // the controllers: 44 mm wide, the grip going down to 40.7 mm at the back
    [-1, 1].forEach(side => {
      const pad = new T.Group(), x = side * cx;
      pad.add(solid(plate(CW, .2, TD, .16), chip(.18), line));
      pad.add(at(solid(plate(CW * .8, .2, TD * .64, .14), chip(.15), line), side * .03, -.2, TD * .12)); // the grip
      pad.add(at(solid(plate(CW * .78, .07, .07, .03), chip(.2), line), 0, .06, -TD / 2 - .03)); // LB / RB on the top edge
      pad.add(at(solid(plate(CW * .7, .16, .09, .04), chip(.17), line), side * .02, -.12, -TD / 2 - .02)); // the trigger behind it
      if (side < 0) { // left: stick above, D-pad below, two function buttons by the screen
        pad.add(at(button(.15, .03), 0, .115, -.27), at(button(.115, .07), 0, .15, -.27));
        pad.add(at(solid(plate(.21, .03, .065, .015), chip(.55), null), 0, .115, .2), at(solid(plate(.065, .03, .21, .015), chip(.55), null), 0, .115, .2));
        [-.06, .08].forEach(dx => pad.add(at(solid(plate(.07, .025, .035, .012), chip(.6), null), dx, .11, -.56)));
      } else { // right: A B X Y above, stick below them, the touchpad (28.5 mm) and a function button
        [[0, -.1], [.1, 0], [0, .1], [-.1, 0]].forEach(([dx, dz]) => pad.add(at(button(.042, .04), dx, .12, -.3 + dz)));
        pad.add(at(button(.15, .03), 0, .115, .1), at(button(.115, .07), 0, .15, .1));
        pad.add(at(solid(plate(.285, .012, .285, .03), shell(.55, .9), line), 0, .105, .43));
        pad.add(at(solid(plate(.07, .025, .035, .012), chip(.6), null), .06, .11, -.56));
        pad.add(at(solid(new T.CylinderGeometry(.05, .05, .05, 20).rotateZ(Math.PI / 2), chip(.6), null), .1, -.33, -.2)); // the mouse wheel at the back
      }
      layer(at(pad, x, 0, 0), .08, .3);
    });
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
    this.aim = p ? name : null; this.hand.turn = this.hand.tilt = this.hand.vt = this.hand.vl = 0; this.zoom = 1;
    if (p) { this.openGoal = 1; this.goal = { turn: stand ? -.3 : -.7, tilt: stand ? .12 : .5, far: (name === 'battery' || name === 'fans' ? 3.8 : 2.7) * narrow, shift: wide < 1 ? 0 : .2, rise: wide < 1 ? .2 : 0 }; }
    else if (view) { this.openGoal = view === 'computer' ? 1 : this.product ? .12 : .35; this.goal = { turn: view === 'processes' ? .6 : .5, tilt: stand ? .18 : view === 'sensors' ? 1.2 : .7, far: (view === 'computer' ? 10 : 9) * narrow, shift: wide < 1 ? 0 : .24, rise: wide < 1 ? .26 : 0 }; }
    else if (this.product) { this.openGoal = .03; this.goal = { turn: 0, tilt: this.product.tilt, far: this.product.far * narrow, shift: 0, rise: this.product.rise }; } // a real machine: whole, from the front, as in the maker's photo
    else { this.openGoal = .55; this.goal = { turn: this.kind === 'laptop' ? -.42 : -.5, tilt: stand ? .16 : .56, far: ({ desktop: 9.6, tower: 11.6, allinone: 9.6, mini: 7.2 }[this.kind] || (this.kind === 'laptop' ? 10.2 : this.kind === 'tablet' ? 9.4 : 8.8)) * narrow, shift: 0, rise: .085 }; }
  }
  /** Energy goes through the whole machine: a change of mode. */
  pulse(name = 'cpu') { const p = this.parts[name] || this.parts.cpu; p.anchor.getWorldPosition(shared.uPulseFrom.value); shared.uPulse.value = 0; }
  where(name) { const p = this.parts[name]; if (!p) return null; const v = p.anchor.getWorldPosition(V(0, 0, 0)).project(this.camera), w = this.canvas.clientWidth, h = this.canvas.clientHeight; return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, ratio = Math.min(window.devicePixelRatio || 1, 2) * this.quality;
    if (!w || !h || this.sized === [w, h, ratio].join()) return;
    this.sized = [w, h, ratio].join();
    this.gl.setPixelRatio(ratio); this.gl.setSize(w, h, false); this.composer.setPixelRatio(ratio); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.dust.material.uniforms.uScale.value = h * ratio / 800; this.links.forEach(l => { l.stream.u.uScale.value = h * ratio / 800; });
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
        s.from.getWorldPosition(a); s.u.uA.value.copy(a); const up = this.stand; b.copy(a).add(up ? V(0, 1.4, .5) : V(0, .9, -2.4)); s.u.uB.value.copy(b); s.u.uC.value.copy(a).lerp(b, .45).add(up ? V(0, 0, .3) : V(0, -.1, 0)); s.goal = Math.min(1, (this.fans[s.fan]?.speed || 0) / 5200); s.u.uHeat.value = this.parts.cpu.heat;
      } else {
        const from = this.parts[l.a], to = this.parts[l.b]; from.anchor.getWorldPosition(a); to.anchor.getWorldPosition(b); s.u.uA.value.copy(a); s.u.uB.value.copy(b);
        s.u.uC.value.copy(a).add(b).multiplyScalar(.5).add(this.stand ? V(0, 0, l.arc) : V(0, l.arc, 0)); s.goal = Math.max(from.shown || 0, from.busy || 0) * .5 + (to.shown || 0) * .5; s.u.uHeat.value = .35 + .6 * Math.max(from.heat, to.heat) * .8;
      }
      if (this.motion) s.move(dt);
    }
    let n = 0;
    for (const [name, p] of Object.entries(this.parts)) if (n < 6 && name !== 'fans') { p.anchor.getWorldPosition(a); this.warm[n++].set(a.x, a.z, .10 + p.heat * .42 * (name === 'cpu' || name.startsWith('gpu') ? 1 : .4), name === 'battery' ? 1.6 : .9); }
    // the camera flies, and a hand can turn the machine while it does
    const e = this.eye, g = this.goal, k = soft(2.4); this.calm += dt;
    if (this.calm > .05) { this.hand.vt *= Math.exp(-dt * 3); this.hand.vl *= Math.exp(-dt * 5); this.hand.turn += this.hand.vt; this.hand.tilt += this.hand.vl; }
    this.hand.tilt = Math.min(1.45 - g.tilt, Math.max(-.2 - g.tilt, this.hand.tilt));
    const drift = this.motion && this.calm > 4 ? Math.sin(t * .16) * .16 : 0;
    e.turn += (g.turn + this.hand.turn + drift - e.turn) * k * 1.4; e.tilt += (g.tilt + this.hand.tilt - e.tilt) * k * 1.4; e.far += (g.far * (this.zoom || 1) - e.far) * k; this.shift += (g.shift - this.shift) * k; this.rise += (g.rise - this.rise) * k;
    if (this.aim && this.parts[this.aim]) this.parts[this.aim].anchor.getWorldPosition(a); else a.set(0, { laptop: .62, tower: .5, desktop: .25, allinone: .35 }[this.kind] ?? .08, this.kind === 'tablet' ? .4 : 0);
    this.look.lerp(a, k);
    this.camera.position.set(this.look.x + Math.sin(e.turn) * Math.cos(e.tilt) * e.far, this.look.y + Math.sin(e.tilt) * e.far, this.look.z + Math.cos(e.turn) * Math.cos(e.tilt) * e.far);
    this.camera.lookAt(this.look);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; this.camera.setViewOffset(w, h, this.shift * w, this.rise * h, w, h);
    this.composer.render(dt);
  }
}
