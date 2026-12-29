// The computer as a hologram: its real parts, where they are in a machine of its kind, lit by their real temperature.
import * as T from './vendor/three.module.min.js';
import { EffectComposer } from './vendor/EffectComposer.js';
import { RenderPass } from './vendor/RenderPass.js';
import { UnrealBloomPass } from './vendor/UnrealBloomPass.js';
import { OutputPass } from './vendor/OutputPass.js';
import { all, color, heatOf, melt } from './palette.js';
import { TINT, source } from './backdrops.js';
import { OVER, wide } from './wide.js';
import { buildGear, moveGear, pressGear } from './gear3d.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const shared = { uTime: { value: 0 }, uReveal: { value: -4 }, uPulse: { value: 99 }, uPulseFrom: { value: V(0, 0, 0) }, uPalette: { value: Array.from({ length: 16 }, () => V(0, 0, 0)) } };
const PAINT = `uniform vec3 uPalette[16]; vec3 paint(float h){h=clamp(h,0.,.9999)*15.;int i=int(h);return mix(uPalette[i],uPalette[i+1],fract(h));}`;
const GROUND = `varying vec2 vAt; void main(){vAt=(modelMatrix*vec4(position,1.)).xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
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
/** Half of a chip: straight where it meets the other half, which is to its right (1) or to its left (-1). */
function half(w, h, d, side, radius = .03) {
  const s = new T.Shape(), x = w / 2 * side, y = d / 2, r = radius * side; s.moveTo(x, -y); s.lineTo(x, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - radius); s.lineTo(-x, -y + radius); s.quadraticCurveTo(-x, -y, -x + r, -y); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 }); g.rotateX(-Math.PI / 2); g.translate(0, -h / 2, 0); return g;
}
/** Where the graphics are inside the processor there is one chip: the processor is its left half, the graphics its right one. */
function joined(K, box) {
  const [x, z, w] = K.cpu, side = w * .89, middle = box ? x : (x - w / 2 + K.gpu[0] + K.gpu[2] / 2) / 2;
  return { ...K, cpu: [middle - side / 2, z, side, w], gpu: [middle + side / 2, z, side, w] };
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
    this.values = new Float32Array(count); this.goals = new Float32Array(count); this.tall = tall; this.count = count; this.columns = columns;
    this.heat = new T.InstancedBufferAttribute(new Float32Array(count), 1);
    g.setAttribute('aHeat', this.heat);
    this.mesh = new T.InstancedMesh(g, new T.ShaderMaterial({ uniforms: { ...shared, uFrom: { value: from }, uTo: { value: to } }, vertexShader: `attribute float aHeat; attribute vec4 aTint; varying vec4 vTint; varying float vHeat; varying float vUp; ${WORLD} void main(){vTint=aTint;vHeat=aHeat;vUp=position.y;vLocal=position;vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vWorld=w.xyz;vNormalW=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `${PAINT}${SWEEP} uniform float uFrom,uTo; varying vec4 vTint; varying float vHeat; varying float vUp; void main(){if(edge()<0.)discard;float lit=.55+.45*dot(normalize(vNormalW),normalize(vec3(.4,1.,.3)));vec3 base=mix(paint(mix(uFrom,uTo,min(1.,vHeat))),vTint.rgb,vTint.a);vec3 c=base*(.10+vHeat*.75)*(.25+.75*vUp*vUp)*lit;c+=base*step(.97,vUp)*(.06+vHeat*.55)+paint(.9)*ring();gl_FragColor=vec4(c,1.);}` }), count);
    this.tints = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4); g.setAttribute('aTint', this.tints); this.foot = 0; this.flat = false; // flat: as high lit as dark, like a lamp
    this.mesh.frustumCulled = false;
    const rows = Math.ceil(count / columns), m = new T.Matrix4();
    this.place = Array.from({ length: count }, (_, n) => ({ x: ((n % columns) + .5) / columns * w - w / 2, z: (Math.floor(n / columns) + .5) / rows * d - d / 2, w: w / columns * gap * slim(n), d: d / rows * gap * slim(n) }));
    this.matrix = m;
    this.move(1);
  }
  /** Colors of their own: [r, g, b] for each. */
  dye(colors) { colors.forEach((c, n) => this.tints.array.set([...c, 1], n * 4)); this.tints.needsUpdate = true; }
  set(values) { for (let n = 0; n < this.count; n++) this.goals[n] = values[n] || 0; }
  move(share) {
    for (let n = 0; n < this.count; n++) {
      const v = this.values[n] += (this.goals[n] - this.values[n]) * share, p = this.place[n];
      this.matrix.makeScale(p.w, .012 + this.foot + (this.flat ? 1 : v) * this.tall, p.d); this.matrix.setPosition(p.x, 0, p.z);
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
    this.u = { ...shared, uA: { value: V(0, 0, 0) }, uB: { value: V(0, 0, 0) }, uC: { value: V(0, 0, 0) }, uFlow: { value: 0 }, uHeat: { value: .6 }, uPower: { value: .4 }, uSize: { value: size }, uSpread: { value: spread }, uScale: { value: 1 }, uTint: { value: V(0, 0, 0) }, uOwn: { value: 0 }, uOnce: { value: 0 } };
    this.points = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: this.u,
      vertexShader: `attribute float aAt; uniform vec3 uA,uB,uC; uniform float uFlow,uSize,uSpread,uScale,uOnce; varying float vT; void main(){float t=uOnce>.5?clamp(aAt*.3+uFlow,0.,1.):fract(aAt+uFlow);vT=t;vec3 p=mix(mix(uA,uC,t),mix(uC,uB,t),t)+position*uSpread*(.25+t);vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=uSize*uScale*(.7+.6*fract(aAt*37.))/-v.z;}`,
      fragmentShader: `${PAINT} uniform float uHeat,uPower,uSpread,uReveal,uOwn; uniform vec3 uTint; varying float vT; void main(){float d=length(gl_PointCoord-.5);float f=smoothstep(.5,.0,d);f*=f;float ends=smoothstep(0.,.08,vT)*smoothstep(1.,uSpread>0.?.2:.9,vT);gl_FragColor=vec4(mix(paint(uHeat),uTint,uOwn)*f*ends*uPower*smoothstep(.5,2.5,uReveal),1.);}` }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.load = 0; this.goal = 0;
  }
  move(dt) { this.load += (this.goal - this.load) * Math.min(1, dt * 3); this.u.uFlow.value = (this.u.uFlow.value + dt * (.05 + .75 * this.load)) % 1; this.u.uPower.value = .28 + 1.1 * this.load; }
}

/** Who has the memory: the programs, the graphics card that borrows from it, what is kept just in case, and what is free. */
export function share(now) {
  const m = now.memory, card = Math.min(m.used, now.graphics.reduce((t, g) => t + (g.shared || 0), 0)), kept = Math.min(m.cached || 0, m.total - m.used);
  return [['ram_programs', m.used - card, [.04, .42, 1.1], 1], ['ram_graphics', card, [1.15, .34, .03], 1], ['cached', kept, [.34, .16, .85], .42], ['free', m.total - m.used - kept, [.30, .42, .52], .13]].map(([words, size, color, lit]) => ({ words, size, part: size / m.total, color, lit }));
}

/** What a graphics card does, seen: a picture made block by block, as fast as the card works. */
class Easel {
  constructor(w, h) {
    this.u = { ...shared, uPhase: { value: 0 }, uOn: { value: 0 } };
    this.mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: this.u, vertexShader: `varying vec2 vAt; void main(){vAt=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `${PAINT} uniform float uPhase,uOn,uTime; varying vec2 vAt;
        float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
        vec3 land(vec2 p,float t){float x=(p.x-.5)*1.6,y=p.y-.42;vec3 c;if(y<0.){float z=.16/(-y+.012);float a=abs(fract(z*1.4+t)-.5),b=abs(fract(x*z*1.5)-.5);float w=.04+z*.012;c=paint(.35)*(smoothstep(w,0.,a)+smoothstep(w,0.,b))*smoothstep(9.,1.,z)+paint(.2)*.06;}
          else{float hill=.10+.05*sin(x*7.+1.)+.03*sin(x*17.)+.02*sin(x*31.);float r=length(vec2(x-.12,y-.24));c=paint(.22)*(.10+.25*(1.-y));float sun=smoothstep(.17,.163,r)*step(.35,fract(y*26.)+smoothstep(.1,.3,y));c+=paint(.8)*sun*1.1+paint(.7)*exp(-r*7.)*.35;if(y<hill){c=paint(.28)*(.10+smoothstep(.012,0.,abs(y-hill))*1.2+.35*smoothstep(.03,0.,abs(fract(x*9.+y*7.)-.5)));}}return c;}
        void main(){vec2 grid=vec2(16.,10.),tile=floor(vAt*grid),in1=fract(vAt*grid);float turn=hash(tile)*.28+.72*(1.-tile.y/9.)*.9,at=fract(uPhase)*1.15,frame=floor(uPhase);float done=step(turn,at),fresh=done*smoothstep(.14,0.,at-turn);
          vec3 c=land(vAt,(frame-1.+done)*.22)*(.62+.38*done);vec2 e=min(in1,1.-in1);float rim=smoothstep(.09,0.,min(e.x,e.y));c+=paint(.9)*fresh*(.22+rim*.9);c+=paint(.3)*rim*.035;vec2 b=min(vAt,1.-vAt);c+=paint(.45)*smoothstep(.012,0.,min(b.x*1.6,b.y))*1.3;gl_FragColor=vec4(c*uOn,1.);}` }));
    this.mesh.raycast = () => {}; this.mesh.visible = false;
  }
  move(dt, on, load) { this.u.uOn.value += ((on ? 1 : 0) - this.u.uOn.value) * Math.min(1, dt * 2.5); this.mesh.visible = this.u.uOn.value > .01; this.u.uPhase.value = (this.u.uPhase.value + dt * (.25 + 2.2 * load)) % 4096; }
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
export const PRODUCTS = {
  // Legion Go 8APU1: gamepad 210 × 131 × 20.1 mm, 298.83 × 131 × 40.7 mm with the controllers; 8.8" 16:10 screen
  // ROG Flow Z13 2022 (GZ301): tablet 302 × 204 × 12–15.9 mm, 13.4" 16:10; keyboard cover 302 × 220 × 5.6 mm
  // inside, from the cooling film and the cut-away of the series (front view, 1 = 100 mm): the fans at the upper corners, the processor right of
  // the middle and the graphics left of it with its four GDDR6 below, the two LPDDR5 by the processor, the SSD 2230 under its door below the window, the battery across the bottom
  'flow-z13-2022': { kind: 'tablet', called: 'ROG Flow Z13', size: [3.02, 2.04], cpu: [.42, -.46, .5], gpu: [-.17, -.47, .36], memory: [.42, -.2, .42, .14], disk: [-.86, .68, .3, .22], drive: 'M.2 2230', battery: [.08, .62, 2.36, .74], net: [.02, -.78, .2, .14], ram: 'LPDDR5', fans: [[-1.11, -.44, .27], [1.16, -.44, .27]], build: 'flowZ13', far: 11.5, tilt: 1.12, rise: .02, shift: -.06, pivot: 1.0, alone: { far: 8.4, pivot: .02, tilt: 1.02 }, panel: '13.4"  1920 × 1200' },
  // ThinkCentre M75q Gen 5 (Tiny): 179 x 182.9 x 36.5 mm with its feet (PSREF); the parts where the board of the Hardware Maintenance
  // Manual has them (page 47, 0.56 mm a point): the AM5 socket behind on the right, the two SO-DIMM before it, the M.2 2280 along the left, with their contacts at the back
  'thinkcentre-m75q-gen5': { kind: 'mini', called: 'ThinkCentre M75q Gen 5', size: [1.79, 1.829], cpu: [.155, -.245, .42], gpu: [.52, -.245, .35], memory: [.38, .345, .70, .30], disk: [-.71, .01, .8, .22], drive: 'M.2 2280', battery: null, net: [-.64, -.77, .16, .2], wifi: [-.6, .555, .3, .22], fans: [[.38, .3, .33]], build: 'thinkTiny', far: 5.7, tilt: .5, turn: -.5, rise: .05, shift: -.02 },
  'legion-go': { kind: 'handheld', called: 'Legion Go 1', size: [2.0, 1.22], cpu: [-.38, -.34, .36], gpu: [.0, -.34, .25], memory: [-.14, .0, .6, .17], disk: [-.82, .26, .45, .236], battery: [.22, .33, 1.54, .36], net: [-.84, -.12, .2, .14], drive: 'M.2 2242', slot: [-.37, -.585], flash: [-.77, -.47, .062, .08], panel: '8.8"  2560 × 1600', pads: '2.4 GHz', /* W25R256JW, 8 x 6 mm, measured from the processor on iFixit's photo of the board */ ram: 'LPDDR5X', fans: [[.495, -.33, .19]], build: 'legionGo', quiet: true, far: 6.5, tilt: 1.14, rise: .03, shift: -.075, back: true },
};

/** Any handheld: one piece, the grips lower than the screen, a 7-inch 16:9 screen, the sticks one high and one low. */
const HANDHELD = { ...PRODUCTS['legion-go'], called: null, panel: null, pads: null, any: true, far: 6.7 };

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power', preserveDrawingBuffer: true }); // the page is drawn again more often than the picture: without the last picture kept, it would flash black
    this.ground = new T.Color(0); this.gl.setClearColor(this.ground, 1);
    this.world = new T.Scene();
    this.camera = new T.PerspectiveCamera(34, 1, .1, 60);
    this.look = V(0, 0, 0); this.eye = { turn: -.55, tilt: .62, far: 8.4 }; this.goal = { look: V(0, 0, 0), turn: -.55, tilt: .62, far: 7.2, shift: 0, rise: 0 }; this.shift = 0; this.rise = 0;
    this.spin = new T.Quaternion(); this.upright = true; // how the machine was turned by a hand: to any side, with no end
    this.slide = [0, 0]; this.hand = { x: 0, y: 0 };
    this.open = 0; this.openGoal = .5; this.parts = {}; this.links = []; this.layers = []; this.fans = []; this.motion = true; this.started = 0; this.revealed = 0; this.calm = 0;
    const context = this.gl.getContext(), about = context.getExtension('WEBGL_debug_renderer_info'), soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(about ? context.getParameter(about.UNMASKED_RENDERER_WEBGL) : ''); // no graphics card: the processor draws
    this.composer = new EffectComposer(this.gl, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: soft ? 0 : 4 }));
    this.composer.addPass(new RenderPass(this.world, this.camera));
    this.bloom = new UnrealBloomPass(new T.Vector2(256, 256), .5, .5, .2);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.quality = this.whole = soft ? .75 : 1; this.fixed = false;
    this._floor();
    this._hand();
  }

  // ---- around the machine

  /** What lies under the machine, or fills the window behind it (`full`): which picture, its own color ('' follows the heat) and how strong. */
  backdrop(kind, own = '', light = 1, full = false) {
    const b = this.behind, u = b.u; u.uLight.value = light; if (own) u.uTint.value.set(...[1, 3, 5].map(i => (parseInt(own.slice(i, i + 2), 16) / 255) ** 2.2), 1); else u.uTint.value.w = 0;
    this.own = own; u.uShape.value.set(...{ handheld: [1.5, .98], tablet: [1.3, 1.1], laptop: [1.25, 1.1], allinone: [1.3, .9] }[this.kind] || [1.1, 1]); if (kind === b.kind && full === b.full) return; b.kind = kind; b.full = full; u.uIn.value = 0;
    this.contours.visible = kind === 'contours'; const drawn = !['contours', 'none'].includes(kind), quad = full ? b.wall : b.quad; b.quad.visible = drawn && !full; b.wall.visible = drawn && full; this.dust.visible = kind !== 'none' && !(full && ['stars', 'rain'].includes(kind)); if (drawn) quad.material = this._paper(kind, full);
  }
  _paper(kind, full) { return this.behind.papers[kind + (full ? ' full' : '')] ||= new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: !full, blending: T.AdditiveBlending, uniforms: this.behind.u, vertexShader: full ? OVER : GROUND, fragmentShader: (full ? wide : source)(kind, PAINT) }); }
  /** A small picture of one of them, for who is choosing. */
  sample(kind, canvas, full = false) {
    const w = canvas.width, h = canvas.height, pen2 = canvas.getContext('2d'); if (kind === 'none') { pen2.fillStyle = '#05040c'; pen2.fillRect(0, 0, w, h); return; }
    const b = this.behind, u = b.u, small = b.small ||= { target: new T.WebGLRenderTarget(w, h), world: new T.Scene(), eye: new T.PerspectiveCamera(40, w / h, .1, 40), ground: this.contours.clone(), wall: this.behind.wall.clone() }, bytes = new Uint8Array(w * h * 4), was = [u.uIn.value, u.uLight.value, shared.uReveal.value];
    small.ground.material = kind === 'contours' ? this.contours.material : this._paper(kind); const flat = full && kind !== 'contours'; small.ground.visible = !flat; small.wall.visible = flat; if (flat) small.wall.material = this._paper(kind, true); if (!small.ground.parent) { small.world.add(small.ground, small.wall); small.eye.position.set(0, 3.1, 2.7); small.eye.lookAt(0, -1.25, .1); }
    const under = u.uUnder.value.clone(), size = [u.uWide.value.x, u.uPixel.value]; u.uUnder.value.set(0, 0); u.uWide.value.x = w / h; u.uPixel.value = 1.1 / h;
    u.uIn.value = 1; u.uLight.value = 1.5; shared.uReveal.value = 9; this.gl.setRenderTarget(small.target); this.gl.clear(); this.gl.render(small.world, small.eye); this.gl.readRenderTargetPixels(small.target, 0, 0, w, h, bytes); this.gl.setRenderTarget(null);
    u.uIn.value = was[0]; u.uLight.value = was[1]; shared.uReveal.value = was[2]; u.uUnder.value.copy(under); u.uWide.value.x = size[0]; u.uPixel.value = size[1];
    const out = pen2.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = ((h - 1 - y) * w + x) * 4, c = (y * w + x) * 4; for (let i = 0; i < 3; i++) out.data[c + i] = 255 * Math.min(1, Math.sqrt(Math.max(0, bytes[a + i] - 2) / 253) * 1.1) + 6; out.data[c + 3] = 255; } pen2.putImageData(out, 0, 0);
  }
  _floor() {
    const tint = { value: new T.Vector4(0, 0, 0, 0) }, light = { value: 1 }, enter = { value: 1 };
    const quad = new T.Mesh(new T.PlaneGeometry(18, 18, 1, 1)); quad.rotation.x = -Math.PI / 2; quad.position.y = -1.25; quad.renderOrder = -20; quad.visible = false; this.world.add(quad);
    const wall = new T.Mesh(new T.PlaneGeometry(2, 2)); wall.frustumCulled = false; wall.renderOrder = -20; wall.visible = false; wall.raycast = () => {}; this.world.add(wall);
    this.behind = { kind: 'contours', full: false, quad, wall, papers: {}, u: { ...shared, uTint: tint, uLight: light, uIn: enter, uUnder: { value: new T.Vector2(0, 0) }, uShape: { value: new T.Vector2(1.5, .98) }, uPixel: { value: .001 }, uWide: { value: new T.Vector2(1.6, 1) } } };
    this.warm = Array.from({ length: 6 }, () => new T.Vector4(0, 0, 0, 0));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { ...shared, uTint: tint, uLight: light, uIn: enter, uWarm: { value: this.warm } }, vertexShader: GROUND,
      fragmentShader: `${PAINT}${TINT} uniform float uLight,uIn; uniform vec4 uWarm[6]; uniform float uTime,uReveal,uPulse; varying vec2 vAt; float field(vec2 p){float s=0.;for(int i=0;i<6;i++){vec2 d=p-uWarm[i].xy;s+=uWarm[i].z*exp(-dot(d,d)/uWarm[i].w);}return s+.035*sin(p.x*1.3+uTime*.22)+.035*cos(p.y*1.1-uTime*.17);}
        void main(){float r=length(vAt);float h=field(vAt);float k=h*11.-uTime*.16;float w=fwidth(k)+.0001;float l=1.-smoothstep(0.,1.6,abs(fract(k)-.5)/w*1.);float major=1.-smoothstep(0.,1.8,abs(fract(k/4.)-.5)/(w/4.));
        float fade=smoothstep(7.5,1.2,r)*smoothstep(-1.,3.,uReveal*2.-r*.5);vec3 c=tone(.16+h*.85)*(l*.16+major*.3+h*.07);c+=tone(.85)*exp(-pow((r-uPulse)*2.4,2.))*smoothstep(7.,.5,uPulse)*(.10+l*.6);gl_FragColor=vec4(c*fade*uLight*uIn,1.);}` });
    const p = new T.Mesh(new T.PlaneGeometry(18, 18, 1, 1), m); p.rotation.x = -Math.PI / 2; p.position.y = -1.25;
    this.world.add(p); this.contours = p; p.renderOrder = -20;
    const n = 260, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = (Math.random() - .5) * 13; a[i * 3 + 1] = Math.random() * 5 - 1.2; a[i * 3 + 2] = (Math.random() - .5) * 11; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3));
    this.dust = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { ...shared, uTint: tint, uScale: { value: 1 } }, vertexShader: `uniform float uTime,uScale; varying float vA; void main(){vec3 p=position;p.y=mod(p.y+uTime*(.03+.05*fract(p.x*9.))+1.2,5.)-1.2;p.x+=sin(uTime*.2+p.z)*.15;vec4 v=modelViewMatrix*vec4(p,1.);vA=smoothstep(-1.2,.2,p.y)*smoothstep(3.8,1.5,p.y)*(.3+.7*fract(p.z*7.));gl_Position=projectionMatrix*v;gl_PointSize=uScale*14./-v.z;}`,
      fragmentShader: `${PAINT}${TINT} uniform float uReveal; varying float vA; void main(){float f=smoothstep(.5,.1,length(gl_PointCoord-.5));gl_FragColor=vec4(tone(.55)*f*vA*.4*smoothstep(0.,3.,uReveal),1.);}` }));
    this.world.add(this.dust);
  }

  _hand() {
    // one finger turns it; two bring it near or far, twist it, and take it to another place of the screen, all of it under the fingers.
    // A finger may land on a name or on a button: if it goes on, it is the machine that it wanted; and the second finger may land anywhere
    const c = this.canvas, fingers = new Map(), OVER = '.tag,#modes,#pose'; let moved = 0, many = false, pinch = null, on = null, trail = [], block = -1e9;
    const pair = () => { const [a, b] = [...fingers.values()]; return { d: Math.max(24, Math.hypot(a[0] - b[0], a[1] - b[1])), way: Math.atan2(b[1] - a[1], b[0] - a[0]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
    const keep = id => { try { c.setPointerCapture(id); } catch { /* it is already gone */ } };
    addEventListener('pointerdown', e => {
      const over = e.target === c ? null : e.target.closest?.(OVER); if (e.target !== c && !over && !fingers.size) return;
      if (!fingers.size) { moved = 0; many = false; on = over; }
      fingers.set(e.pointerId, [e.clientX, e.clientY]); this.held = true; this.hand.x = this.hand.y = 0; trail = []; this.stay();
      if (fingers.size > 1) { many = true; for (const id of fingers.keys()) keep(id); } else if (!over) keep(e.pointerId);
      pinch = fingers.size > 1 ? { ...pair(), from: pair().d } : null;
    });
    addEventListener('pointermove', e => {
      const before = fingers.get(e.pointerId); if (!before) { if (!fingers.size && e.target === c) this.over?.(this.hit(e.clientX, e.clientY)); return; }
      const dx = e.clientX - before[0], dy = e.clientY - before[1]; if (!dx && !dy) return;
      fingers.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (pinch) {
        const now = pair(), twist = Math.atan2(Math.sin(now.way - pinch.way), Math.cos(now.way - pinch.way)), w = c.clientWidth, h = c.clientHeight;
        const grown = 1 / this.near(pinch.d / now.d), x = .5 - this.shift + this.slide[0], y = .5 - this.rise + this.slide[1]; // what was between the fingers stays there
        this.roll(0, 0, -twist);
        this.slide = [this.slide[0] + now.x / w + (x - pinch.x / w) * grown - x, this.slide[1] + now.y / h + (y - pinch.y / h) * grown - y].map(v => Math.min(.6, Math.max(-.6, v)));
        const from = pinch.from; pinch = { ...now, from }; if (this.aim && this.zoom >= 1.8 && now.d < from * .5) { pinch = null; this.back?.(); } return;
      }
      if (fingers.size !== 1 || moved < (on ? 10 : 4)) return; // a finger that only touches trembles a little
      if (on) { keep(e.pointerId); on.classList.remove('lit'); on = null; block = 1e9; }
      this.roll(dx * this.grasp(), dy * this.grasp()); trail.push([e.timeStamp, dx * this.grasp(), dy * this.grasp()]); while (trail.length > 1 && e.timeStamp - trail[0][0] > 90) trail.shift();
    });
    const lift = e => {
      if (!fingers.delete(e.pointerId)) return;
      if (block > 1e8 || many) block = e.timeStamp + 350;
      pinch = fingers.size > 1 ? { ...pair(), from: pair().d } : null; trail = fingers.size ? [] : trail; if (fingers.size) return;
      this.held = false; const end = trail.at(-1), took = end ? Math.max(16, end[0] - trail[0][0]) / 1000 : 1; // how fast it went in its last instant, in radians a second
      if (e.type === 'pointerup' && trail.length > 2 && e.timeStamp - end[0] < 60) { const sum = n => trail.slice(1).reduce((all, one) => all + one[n], 0) / took, speed = Math.max(1, Math.hypot(sum(1), sum(2)) / 9); this.hand.x = sum(1) / speed; this.hand.y = sum(2) / speed; }
      if (e.type === 'pointerup' && !many && moved < 10 && !on && e.target === c) { if (e.timeStamp - (this.tapped || -999) < 320) { this.zoom = 1; this.settle(); this.tapped = 0; return; } this.tapped = e.timeStamp; this.touched?.(this.press(e.clientX, e.clientY)); }
    };
    addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
    addEventListener('click', e => { if (e.timeStamp < block && block < 1e8) { e.preventDefault(); e.stopPropagation(); } block = -1e9; }, true); // it was turning, not pressing
    c.addEventListener('wheel', e => { e.preventDefault(); if (this.star === 'pad' && this.hands) return; this.near(Math.exp(e.deltaY * (e.ctrlKey ? .01 : .0012)), e.ctrlKey); }, { passive: false });  // ctrl: the pinch of a touchpad
  }
  /** Nearer or farther by so many times, at once when a hand does it; gives back how much it really went. */
  near(k, at_once = true) { const was = this.zoom || 1; this.zoom = Math.min(1.8, Math.max(.3, was * k)); if (at_once) this.eye.far *= this.zoom / was; this.calm = 0; return this.zoom / was; }

  /** Radians for each point a finger goes: what is under it goes along, near or far. */
  grasp() { return 4.2 * Math.min(1.2, this.zoom || 1) / Math.max(320, this.canvas.clientWidth); }
  /** Turns the machine as if a hand held it: about the up and the right of whoever looks, so it never gets to an end. */
  roll(x, y, twist = 0) {
    const m = this.camera.matrixWorld, up = V(0, 0, 0).setFromMatrixColumn(m, 1), right = V(0, 0, 0).setFromMatrixColumn(m, 0), q = new T.Quaternion();
    this.spin.premultiply(q.setFromAxisAngle(up, x)).premultiply(q.setFromAxisAngle(right, y)).premultiply(q.setFromAxisAngle(V(0, 0, 0).setFromMatrixColumn(m, 2), twist)).normalize(); this.upright = this.home = false; this.calm = 0;
  }
  /** Always straight: its front, or its back, as somebody would hold it to look. */
  get straight() { if (this.facing === 'top' && !this.flipped) return new T.Quaternion().setFromAxisAngle(V(1, 0, 0), 1.5); if (this.facing === 'side' && !this.flipped) return new T.Quaternion().setFromAxisAngle(V(0, Math.cos(this.goal.tilt), -Math.sin(this.goal.tilt)), -1.25); return this.flipped || this.facing ? new T.Quaternion().setFromAxisAngle(V(0, Math.cos(this.goal.tilt), -Math.sin(this.goal.tilt)), Math.PI) : new T.Quaternion(); }
  flip(to = !this.flipped) { this.flipped = to; this.settle(); this.calm = 0; }
  /** The wheel of the controller went one step: up or down. */
  rolled(way) { this.rolling = way * 9; this.rolledAt = this.clock ?? 0; }
  /** Stops where it is, also in the middle of a turn. */
  stay() { this.turning = null; this.hand.x = this.hand.y = 0; if (this.spin.angleTo(this.straight) > .02) this.upright = this.home = false; }
  settle() { this.upright = true; this.home = true; this.hand.x = this.hand.y = 0; }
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
    for (const [name, part] of Object.entries(this.parts)) for (const t of part.touch) { const h = ray.intersectObject(t, true).find(one => one.object.isMesh); if (h && h.distance < near) { near = h.distance; best = name; } }
    return best;
  }
  /** What a finger means: a button or a stick of the controllers, then a part, then what surface of the machine is there. */
  press(x, y) {
    const r = this.canvas.getBoundingClientRect(), v = V(0, 0, 0), eye = this.camera.position, inside = !this.aim && this.places, flat = p => { v.copy(p).project(this.camera); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; };
    this.body.updateMatrixWorld(true); let key = null, best = 1;
    const ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), this.camera);
    const up = V(0, 1, 0).transformDirection(this.body.matrixWorld), front = up.dot(ray.ray.direction) < 0, spot = ray.ray.intersectPlane(new T.Plane().setFromNormalAndCoplanarPoint(up, this.body.getWorldPosition(V(0, 0, 0))), V(0, 0, 0)); if (spot) this.body.worldToLocal(spot);
    if (inside) for (const [name, k] of Object.entries(this.keys)) {
      const box = [1e9, 1e9, -1e9, -1e9], middle = V(0, 0, 0); let n = 0;
      k.copy.traverse(o => { if (!o.isMesh) return; o.geometry.boundingBox || o.geometry.computeBoundingBox(); const { min, max } = o.geometry.boundingBox; for (let i = 0; i < 8; i++) { const at = o.localToWorld(V(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)), [a, b] = flat(at); middle.add(at); n++; box[0] = Math.min(box[0], a); box[1] = Math.min(box[1], b); box[2] = Math.max(box[2], a); box[3] = Math.max(box[3], b); } });
      if (!n) continue; middle.divideScalar(n);
      const out = ['Y1', 'Y2', 'Y3', 'M3', 'WHEEL'].includes(name) ? V(0, -1, 0) : ['M1', 'M2'].includes(name) ? V(1, 0, 0) : /^[LR][BT]$/.test(name) ? null : V(0, 1, 0);
      if (out && out.transformDirection(this.body.matrixWorld).dot(middle.clone().sub(eye)) > 0) continue; // it looks the other way
      if (!out) { if (front && spot && this.places(spot, 'rim') !== 'rim') continue; // LB and the others go around the corner: only over the piece itself, and after what is in front of them
        let close = 15; k.copy.traverse(o => { const p = o.isMesh && o.geometry.attributes.position; for (let i = 0; p && i < p.count; i += 2) { const [a, b] = flat(o.localToWorld(V(0, 0, 0).fromBufferAttribute(p, i))); close = Math.min(close, Math.hypot(a - x, b - y)); } });
        if (close < 15 && .9 + close / 150 < best) { best = .9 + close / 150; key = name; } continue;
      }
      const room = /^[LR]3$/.test(name) ? 1.5 : 1, far = Math.max(Math.abs(x - (box[0] + box[2]) / 2) / ((box[2] - box[0]) / 2 * room + 9), Math.abs(y - (box[1] + box[3]) / 2) / ((box[3] - box[1]) / 2 * room + 9)); // a finger is wider than a button
      if (far < best) { best = far; key = name; }
    }
    if (key) return { key };
    for (const [a, b] of [[0, 0], [0, -14], [14, 0], [0, 14], [-14, 0]]) { const part = this.hit(x + a, y + b); if (part) return { part }; } if (!inside) return {};
    return { place: spot && this.places(spot, front) };
  }

  // ---- the machine

  build(kind, info) {
    if (this.body) this.world.remove(this.body);
    [...this.links, ...this.work || [], ...this.flows || [], ...this.breath || []].forEach(l => this.world.remove(l.stream.points));
    this.parts = {}; this.links = []; this.flows = []; this.layers = []; this.fans = []; this.air = []; this.breath = []; this.work = []; this.easel = null;
    const P = PRODUCTS[info.product] || (kind === 'handheld' ? HANDHELD : null), K0 = P || KINDS[kind] || KINDS.laptop, one = this.one = !!info.joined, K = one ? joined(K0, ['desktop', 'tower'].includes(P?.kind || kind)) : K0, body = this.body = new T.Group(), _ = this.stance = null, board = this.board = new T.Group(), line = rim(.3, .8), hot = rim(.62, .8);
    if (P) kind = P.kind || kind;
    this.kind = KINDS[kind] ? kind : 'laptop'; this.product = P || null; this.stand = !!K.stand; const box = kind === 'desktop' || kind === 'tower';
    this.world.add(body); body.add(board); this.board = board; this.keys = {}; this.rings = []; this.sticks = {}; this.glassSpot = null; this.finger = this.wheel = this.glass = this.print = this.places = null;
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
    // one half of the one chip: its body, what is on it up to the seam, and the light of the seam
    const side = (group, p, to) => { const seam = new T.Mesh(pen([[0, -p[3] * .47], [0, p[3] * .47]], .009), rim(.8, 2)); seam.material.side = T.DoubleSide; seam.raycast = () => {}; group.add(solid(half(p[2], .05, p[3], to), chip(), hot), at(solid(half(p[2] * .91, .03, p[3] * .84, to, .02), chip(), null), p[2] * .045 * to, .04, 0), at(seam, (p[2] / 2 - .004) * to, .058, 0)); };
    if (one) side(cpu, c, 1); else cpu.add(at(solid(plate(c[2], .05, c[2], .03), chip(), hot), 0, 0, 0), at(solid(plate(c[2] * .8, .03, c[2] * .8, .02), chip(), null), 0, .04, 0));
    const towers = new Towers(threads, columns, c[2] * .72, (c[3] || c[2]) * .72, .52, .74, n => small.has(n) ? .66 : 1); towers.mesh.position.y = .055; towers.foot = .05; cpu.add(towers.mesh); // a core at rest is still there
    Object.assign(put('cpu', cpu, c[0], c[1]), { towers });
    // graphics
    info.graphics.slice(0, 2).forEach((id, n) => {
      const g = new T.Group(), p = K.gpu;
      if (n === 0) {
        const w = p[2], d = p[3] || p[2];
        if (one) side(g, p, -1); else g.add(solid(plate(w, .05, d, .03), chip(), hot));
        const grid = new Towers(96, one ? 8 : box ? 24 : 12, w * (one ? .72 : box ? .9 : .66), d * (one ? .72 : .66), .22, .8); grid.mesh.position.y = one ? .055 : .03; g.add(grid.mesh);
        if (!one && !box && !P?.quiet) for (let i = 0; i < 4; i++) g.add(at(solid(plate(.1, .035, .16, .01), chip(.35), null), (i % 2 ? 1 : -1) * (w / 2 + .09), 0, (i < 2 ? -1 : 1) * w * .24));
        Object.assign(put('gpu.' + id, g, p[0], p[1]), { grid, wave: 0 });
      } else {
        g.add(solid(plate(.2, .05, .2, .02), chip(), hot));
        put('gpu.' + id, g, c[0] - c[2] * .5 - .16, c[1] + .22);
      }
    });
    // memory
    const m = K.memory, mem = new T.Group(), tall = m[3] > m[2];
    // a module: its black chips, its golden contacts with the notch; or, where it is soldered, only the chips. On them 32 lamps, lit what is in use
    const long = tall ? m[3] : m[2], deep = tall ? m[2] : m[3], lay = new T.Group(), n8 = P?.ram ? 2 : 8; if (tall) lay.rotation.y = Math.PI / 2; mem.add(lay);
    if (!P?.ram) lay.add(solid(plate(long, .016, deep, .008), chip(.22), line), at(this._teeth(long * .9, deep * .13, 34, 14, hot), 0, .011, deep * .41));
    for (let i = 0; i < n8; i++) { const a = ((i + .5) / n8 - .5) * long * .96, one = at(solid(plate(long * .96 / n8 * .94, .026, deep * (P?.ram ? .96 : .66), .006), ink(1, .7), line), a, .012, P?.ram ? 0 : -deep * .1); lay.add(one); if (P?.ram) one.add(at(this._stamp(P.ram, .2, .038), 0, .015, deep * .36)); }
    const cells = new Towers(32, 8, long * .92, deep * (P?.ram ? .62 : .5), .008, .7); cells.flat = true; cells.mesh.position.set(0, .026, P?.ram ? -deep * .12 : -deep * .1); lay.add(cells.mesh);
    Object.assign(put('memory', mem, m[0], m[1]), { cells });
    // disks
    info.disks.filter((id, n) => !P?.drive || !n || id.startsWith('mmc')).slice(0, box ? 4 : 2).forEach((id, n) => {
      if (P?.slot && id.startsWith('mmc')) { // a microSD card, 11 x 15 mm, in its slot of the top edge, with its contacts inwards
        const w = .118, l = .16, g = new T.Group(), s = new T.Shape([[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l * .16], [w * .36, l * .24], [w * .36, l / 2], [-w / 2, l / 2]].map(p => new T.Vector2(...p))), body3 = new T.ExtrudeGeometry(s, { depth: .014, bevelEnabled: false }); body3.rotateX(Math.PI / 2); body3.translate(0, .007, 0);
        g.add(solid(body3, ink(1, .8), line), at(this._stamp('microSD', w * .86, .026), 0, .010, -l * .30), at(this._teeth(w * .74, l * .13, 8, -1, hot), -w * .05, .010, l * .40));
        const blocks = new Towers(10, 10, w * .84, l * .13, .005, .74, () => 1, .26, .56); blocks.flat = true; blocks.mesh.position.set(0, .009, -l * .04); g.add(blocks.mesh); Object.assign(put('disk.' + id, g, P.slot[0], P.slot[1]), { blocks }); return;
      }
      const bay = box && n > 0, d = bay ? [1.02, .98 + (n - 1) * (K.tall ? .34 : .28), .5, .22] : K.disk, g = new T.Group(); // the first on the board, the others in the bays
      let blocks;
      if (bay) { g.add(solid(plate(d[2], .03, d[3], .02), chip(.3), line)); blocks = new Towers(10, 10, d[2] * .9, d[3] * .7, .03, .82, () => 1, .26, .56); blocks.mesh.position.y = .015; g.add(blocks.mesh); }
      else { // an M.2 card: the contacts and their notch at one end, the controller, two chips of flash under the label, the half hole of the screw at the other
        const card = new T.Group(), L = d[2], D2 = d[3]; if (P?.drive) card.rotation.y = Math.PI / 2; g.add(card);
        card.add(solid(plate(L, .014, D2, .006), chip(.2), line)); const teeth = this._teeth(D2 * .92, L * .07, 20, 14, hot); teeth.rotation.y = Math.PI / 2; card.add(at(teeth, L * .465, .01, 0));
        card.add(at(solid(new T.TorusGeometry(D2 * .1, .006, 6, 28, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2), hot, null), -L / 2, .012, 0));
        card.add(at(solid(plate(L * .17, .026, D2 * .5, .006), ink(1, .7), line), L * .30, .016, 0)); for (const x of [-.31, -.02]) card.add(at(solid(plate(L * .25, .03, D2 * .8, .006), ink(1, .7), line), L * x, .018, 0));
        const label = at(this._stamp('SSD NVMe', L * .5, D2 * .24), -L * .165, .036, -D2 * .2), kind = at(this._stamp((P?.drive || 'M.2') + '  PCIe', L * .46, D2 * .13), -L * .165, .036, D2 * .04); card.add(label, kind);
        blocks = new Towers(10, 10, L * .52, D2 * .16, .008, .74, () => 1, .26, .56); blocks.mesh.position.set(-L * .165, .034, D2 * .25); card.add(blocks.mesh);
      }
      blocks.flat = true;
      Object.assign(put('disk.' + id, g, d[0], d[1] + (bay ? 0 : n * (d[3] + .09))), { blocks });
    });
    // battery
    if (K.battery && info.battery) {
      const b = K.battery, g = new T.Group(), n = 6;
      g.add(solid(plate(b[2], .07, b[3], .05), shell(.45, .8), line));
      const charge = new Towers(n, n, b[2] * .95, b[3] * .82, .05, .92, () => 1, .16, .3); charge.mesh.position.y = -.03; charge.flat = true; g.add(charge.mesh);
      Object.assign(put('battery', g, b[0], b[1]), { charge });
    }
    // network
    if (info.net) { const d = K.wifi && /^wl/.test(info.net) ? K.wifi : K.net, g = new T.Group(); g.add(solid(plate(d[2], .03, d[3], .02), chip(.4), line)); Object.assign(put('net.' + info.net, g, d[0], d[1]), {}); }
    // the chip that keeps the BIOS, with its eight contacts
    if (P?.flash) { const [x, z, w, l] = P.flash, g = new T.Group(); g.add(solid(plate(w, .018, l, .006), ink(1, .8), hot)); for (let i = 0; i < 8; i++) g.add(at(solid(plate(.009, .008, .012, .002), chip(.8), null), ((i % 4) - 1.5) * .0135, 0, (i < 4 ? -1 : 1) * (l / 2 + .005))); g.add(at(this._stamp('BIOS', w * .86, .024), 0, .0115, 0)); put('bios', g, x, z); this.parts.bios.anchor.position.y = .05; }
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

    this._work(info);
    if (P) this['_' + P.build](layer, line); else this._case(this.kind, W, D, layer, line, K);
    this._stage();
    shared.uReveal.value = -3.2; this.revealed = 0;
    this.focus(null);
  }

  /** The part that is looked at stays lit and the rest of the machine goes dark around it: every material learns to be dimmed, each mesh by its own measure. */
  _stage() {
    this.lit = { rest: 1 }; const owner = new Map();
    for (const [name, p] of Object.entries(this.parts)) {
      this.lit[name] = 1; p.base = p.group.position.y; const box = new T.Box3(); p.group.updateMatrixWorld(true); const back = p.group.matrixWorld.clone().invert(); p.group.traverse(o => { if (o.geometry && !o.isInstancedMesh && o !== this.easel?.mesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).applyMatrix4(back)); } });
      if (name !== 'fans') { // a frame that leaves the part again and again, as a sign: this one
        const edge = name === 'bios' ? .014 : .035, w = box.max.x + edge, d = box.max.z + edge, c = name === 'bios' ? .016 : .04; p.frames = [0, .5].map(from => { const m = new T.Mesh(pen([[-w + c, -d], [w - c, -d], [w, -d + c], [w, d - c], [w - c, d], [-w + c, d], [-w, d - c], [-w, -d + c]], name === 'bios' ? .005 : .011, true), rim(.72, 1.9)); m.material.side = T.DoubleSide; m.raycast = () => {}; m.visible = false; m.userData = { from, frame: true }; p.group.add(m); return m; });
      }
      for (const t of p.touch) t.traverse(o => owner.set(o, name));
    }
    this.world.traverse(o => {
      const m = o.material; if (!m?.uniforms || o.isPoints || o === this.easel?.mesh) return; const name = owner.get(o) || 'rest';
      if (!m.uniforms.uDim) { m.uniforms.uDim = { value: 1 }; const end = m.fragmentShader.lastIndexOf('}'); m.fragmentShader = 'uniform float uDim;' + m.fragmentShader.slice(0, end) + ';gl_FragColor.rgb*=uDim;}'; m.needsUpdate = true; }
      o.onBeforeRender = () => { m.uniforms.uDim.value = o.userData.frame ? o.userData.glow || 0 : this.lit[name]; m.uniformsNeedUpdate = true; };
    });
  }

  /** What each part does, seen only while that part is being looked at: packets that go from core to core, in and out. */
  _work(info) {
    const top = (towers, n) => { const v = V(towers.place[n].x, .012 + towers.foot + (towers.flat ? 1 : towers.values[n]) * towers.tall, towers.place[n].z); for (let o = towers.mesh; o && o.parent !== this.board; o = o.parent) if (o.parent?.parent) { o.updateMatrix(); v.applyMatrix4(o.matrix); if (o.parent.parent === this.board) break; } return v; }, any = n => Math.floor(Math.random() * n);
    const busy = towers => { let all = 0; for (const v of towers.values) all += v + .03; let at = Math.random() * all; for (let n = 0; n < towers.count; n++) if ((at -= towers.values[n] + .03) <= 0) return n; return 0; };
    const add = (name, count, speed, pick, size = 22) => { if (!this.parts[name]) return; for (let n = 0; n < count; n++) { const stream = new Stream(this.world, 26, size); stream.u.uOnce.value = 1; stream.points.visible = false; this.work.push({ name, stream, speed, pick, turn: (n + 1) / count, at: -Math.random() * 2, way: null }); } };
    const arc = (a, b, up) => [a, a.clone().add(b).multiplyScalar(.5).setY(Math.max(a.y, b.y) + up), b];
    const cpu = this.parts.cpu, t = cpu.towers, half = t.place.reduce((m, p) => Math.max(m, Math.abs(p.x) + p.w), 0) * 1.45, deep = this.one ? half * 1.12 : half;
    const pin = () => { const s = (Math.random() - .5) * 1.8, side = any(4); return V(side < 2 ? s * half : side === 2 ? half : -half, .03, side < 2 ? (side ? deep : -deep) : s * deep); };
    add('cpu', 30, 1.0, () => { const a = busy(t), from = top(t, a), r = Math.random(); if (r < .6) { const b = any(t.count), to = top(t, b === a ? (b + 1) % t.count : b); return { way: arc(from, to, .05 + from.distanceTo(to) * .45), heat: .45 + t.values[a] * .5 }; } return r < .8 ? { way: arc(pin(), from, .05), heat: .3 } : { way: arc(from, pin(), .05), heat: .85 }; });
    const gpu = info.graphics[0] && 'gpu.' + info.graphics[0], card = this.parts[gpu];
    if (card) {
      const g = card.grid, wide = Math.max(.5, g.place.reduce((m, p) => Math.max(m, Math.abs(p.x)), 0) * 4.4); this.easel = new Easel(wide, wide * .625); const m = this.easel.mesh; m.position.set(0, wide * .74, -wide * .16); m.rotation.set(-.28, -.5, 0, 'YXZ'); card.group.add(m); this.easelOf = gpu;
      add(gpu, 26, 1.1, () => { const from = top(g, any(g.count)); if (Math.random() < .45) { const to = top(g, any(g.count)); return { way: arc(from, to, .08), heat: .55 }; } m.updateMatrix(); const to = V((Math.random() - .5) * wide * .94, (Math.random() - .5) * wide * .58, 0).applyMatrix4(m.matrix); return { way: [from, from.clone().lerp(to, .5).add(V(0, .06, .05)), to], heat: .4 + Math.random() * .5 }; }, 18);
    }
    // what is what, pointed at: [words, where, how far up the label stands]
    const N = this.notes = {}, c = this.product ? 1 : 1.3, size = name => { const b = this.parts[name] && new T.Box3().setFromObject(this.parts[name].touch[0]); return b ? b.getSize(V(0, 0, 0)).multiplyScalar(.5) : V(.2, .1, .2); };
    { const s = t.place[t.columns] || t.place[0]; N.cpu = [['processor', V(half * .6, .1, -half * .7), 74, 1], ['n_cores', V(s.x, .2, s.z), 58]]; }
    if (card) N[gpu] = [['graphics', V(size(gpu).x * .5, .03, size(gpu).z * .9), -46, 1], ['n_picture', this.easel.mesh.position.clone().add(V(-.1, .16, 0)), 34]];
    { const s = size('memory'); N.memory = [['ram', V(s.x * .75, .04, -s.z * .5), 60, 1], ['n_chips', V(-s.x * .8, .04, 0), 44]]; }
    for (const name of Object.keys(this.parts).filter(n => n.startsWith('disk.'))) { const s = size(name); N[name] = name.startsWith('disk.mmc') ? [['@ssd', V(s.x, .01, 0), 84, 1], ['n_pins', V(-s.x * .3, .012, s.z * .8), -34]] : this.product?.drive ? [['@ssd', V(s.x, .03, 0), 92, 1], ['n_pins', V(0, .03, -s.z * .93), 40], ['n_control', V(s.x * .3, .04, -s.z * .6), 22], ['n_flash', V(-s.x * .5, .04, s.z * .62), -34]] : [['@ssd', V(0, .03, -s.z), 60, 1]]; }
    if (this.parts.bios) N.bios = [['bios_chip', V(.02, .02, -.03), 84, 1]];
    if (this.parts.battery) { const s = size('battery'); N.battery = [['battery', V(s.x * .3, .05, -s.z), 62, 1], ['n_cells', V(-s.x * .5, .05, 0), 54]]; }
    N.fans = [['fan', V(0, .06, 0), 92, 1], ...this.product?.quiet ? [['n_cold', V(0, -1.0, .15), -20], ['n_hot', V(-.12, -.06, -.62), -44]] : []];
    // the others give and take: towards the processor when they are read, from it when they are written
    this._between(info, top, any, busy);
    for (const [name, p] of Object.entries(this.parts)) {
      const towers = p.cells || p.blocks || p.charge; if (!towers || name === 'memory' && card) continue;
      const way = V(0, 0, 0).subVectors(cpu.group.position, p.group.position).setY(0).normalize();
      add(name, name === 'battery' ? 22 : 18, .9, () => { const a = busy(towers), near = top(towers, a); near.x += (Math.random() - .5) * towers.place[a].w * .8; near.z += (Math.random() - .5) * towers.place[a].d * .8; const far = near.clone().addScaledVector(way, .5 + Math.random() * .25).setY(.05);
        if (name === 'memory' && Math.random() < .4) { const to = top(towers, any(towers.count)); return { way: arc(near, to, .08), heat: .5 }; }
        const n = this.now, d = name.startsWith('disk.') && n?.disks.find(d => 'disk.' + d.name === name), out = name === 'battery' ? n?.battery?.state !== 'charging' : d ? Math.random() * (d.read + d.write + 2) < d.read + 1 : Math.random() < .5; return { way: out ? arc(near, far, .14) : arc(far, near, .14), heat: out ? .8 : .35 }; }, name === 'battery' ? 26 : 20);
    }
  }

  /** What goes from the memory to each part and comes back, from the very blocks that are theirs and in the same color. */
  _between(info, top, any, busy) {
    const memory = this.parts.memory, gpu = info.graphics[0] && 'gpu.' + info.graphics[0]; if (!memory) return;
    const cell = owner => { const all = (this.owned || []).flatMap((o, n) => o === owner ? [n] : []); return all.length ? { p: 'memory', v: top(memory.cells, all[any(all.length)]) } : null; };
    const spot = name => { const p = this.parts[name], towers = p.towers || p.grid || p.blocks; return { p: name, v: towers ? top(towers, name === 'cpu' ? busy(towers) : any(towers.count)) : V(0, .05, 0) }; };
    const give = (owner, name, out) => { const a = this.parts[name] && cell(owner); if (!a) return null; const b = spot(name), color = this.ram[owner].color; return { from: out ? a : b, to: out ? b : a, color, back: !out }; };
    const pick = aim => {
      const r = Math.random(), out = Math.random() < .68, drive = name => { const d = this.now?.disks.find(d => 'disk.' + d.name === name); return give(2, name, d ? Math.random() * (d.read + d.write + 2) > d.read + 1 : out); };
      if (aim === 'cpu') return give(r < .8 ? 0 : 2, 'cpu', out);
      if (aim === gpu) return give(1, gpu, out);
      if (aim.startsWith('disk') || aim.startsWith('net')) return aim.startsWith('disk') ? drive(aim) : give(0, aim, out);
      const first = info.disks[0] && 'disk.' + info.disks[0]; return r < .45 ? give(0, 'cpu', out) : r < .78 && gpu ? give(1, gpu, out) : r < .92 && first ? drive(first) : info.net ? give(0, 'net.' + info.net, out) : give(2, 'cpu', out);
    };
    for (let n = 0; n < 34; n++) { const s = new Stream(this.world, 26, 24); s.u.uOnce.value = 1; s.u.uOwn.value = 1; s.points.visible = false; this.flows.push({ stream: s, pick, turn: (n + 1) / 34, at: -Math.random() * 1.6, way: null }); }
    const middle = (owner, column = 3) => () => { const all = (this.owned || []).flatMap((o, n) => o === owner ? [n] : []); return all.length ? top(memory.cells, all.reduce((a, b) => Math.abs(b % 8 - column) < Math.abs(a % 8 - column) ? b : a)) : null; }, N = this.notes;
    N.cpu.push(['#0', middle(0, 2), -52, 0, 'memory']); if (N[gpu]) N[gpu].push(['#1', middle(1, 7), -46, 0, 'memory']);
    N.memory = [N.memory[0], ['#0', middle(0, 1), -120], ['#1', middle(1, 7), -46], ['#2', middle(2, 4), -84], ['processor', V(0, .2, 0), 46, 0, 'cpu'], ...gpu ? [['graphics', V(.05, .1, 0), 40, 0, gpu]] : []];
    for (const name of Object.keys(N).filter(n => n.startsWith('disk.'))) N[name].push(['#2', middle(2), 40, 0, 'memory']);
  }
  _flow(dt, soft) {
    const aim = this.aim; if (aim !== this.poured) { this.poured = aim; this._owners(); this.flows.forEach(f => { f.way = null; f.at = -Math.random() * 1.6; }); }
    const gives = aim && (aim === 'memory' || aim === 'cpu' || ['gpu', 'disk', 'net'].includes(aim.split('.')[0]));
    for (const f of this.flows) {
      const s = f.stream, p = this.parts[aim], load = Math.max(p?.shown || 0, p?.busy || 0), on = gives && this.motion && f.turn <= .7 + .3 * load; s.load += ((on ? 1 : 0) - s.load) * soft(3); s.points.visible = !!gives && s.load > .02; if (!s.points.visible) continue;
      f.at += dt * (.45 + .55 * load); if (f.at > 1 || !f.way) { if (f.way) f.at = -.3 - Math.random() * .5; f.way = f.pick(aim); } if (!f.way || !this.parts[f.way.from.p] || !this.parts[f.way.to.p]) { s.points.visible = false; f.way = null; continue; }
      const a = this.parts[f.way.from.p].group.localToWorld(s.u.uA.value.copy(f.way.from.v)), b = this.parts[f.way.to.p].group.localToWorld(s.u.uB.value.copy(f.way.to.v));
      s.u.uC.value.copy(a).add(b).multiplyScalar(.5).add(V(0, .1 + a.distanceTo(b) * .42, 0).applyQuaternion(this.body.quaternion)); s.u.uFlow.value = f.at; const c = f.way.color; s.u.uTint.value.set(c[0] + .12, c[1] + .12, c[2] + .12); s.u.uPower.value = (f.way.back ? 1.5 : 3) * s.load;
    }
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
   * Lenovo ThinkCentre M75q Gen 5 (Tiny), in ink over its own parts. Front and back from the photos of the PSREF sheet, in mm from the
   * middle and from the bottom of the case; what is inside, from the board drawn in the Hardware Maintenance Manual.
   */
  _thinkTiny(layer) {
    const body = this.body, M = v => v / 100, strong = rim(.6, 1.15), fine = rim(.5, .8), glow = rim(.72, 1.7), red = rim(.95, 1.3), darker = ink(.6);
    for (const m of [strong, fine, glow, red]) m.side = T.DoubleSide;
    body.rotation.set(0, 0, 0); body.position.y = 0;
    const W = 89.5, H = 91.45, LOW = -.17, TOP = .175;
    const round = (x, y, w, h, r) => [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]].flatMap(([cx, cy, from]) => Array.from({ length: 6 }, (_, i) => { const a = (from + i * 18) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }));
    const circle = (x, y, r, n = 32) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * 2 * Math.PI), y + r * Math.sin(i / n * 2 * Math.PI)]);
    const P = list => list.map(([x, y]) => [M(x), M(y)]), stroke = (list, width, closed, material) => new T.Mesh(pen(P(list), width * 1.8, closed), material);
    const draw = (to, list, y, width = .007, closed = true, material = fine) => { const m = stroke(list, width, closed, material); m.position.y = y; to.add(m); return m; };
    const block = (list, low, high, material) => { const g = new T.ExtrudeGeometry(new T.Shape(P(list).map(([x, z]) => new T.Vector2(x, -z))), { depth: high - low, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, low, 0); return new T.Mesh(g, material); };
    // a wall: drawn with x to the right as seen from the front, and y up from the bottom of the case
    const wall = (to, z) => { const g = new T.Group(); g.rotation.x = Math.PI / 2; g.position.set(0, LOW, M(z)); to.add(g); return (list, width = .006, closed = true, material = fine) => { const m = stroke(list.map(([x, y]) => [x, -y]), width, closed, material); g.add(m); return m; }; };
    const box = (cx, cy, w, h, r = .8) => round(cx - w / 2, cy - h / 2, w, h, r), frame = round(-W, -H, 179, 182.9, 4), high = 34.5;

    // the chassis: the floor with its four feet, and the back with every port
    const base = layer(new T.Group(), 0, -.42); base.add(block(frame, LOW, LOW + .008, darker)); draw(base, frame, LOW, .010, true, strong);
    for (const x of [-77, 77]) for (const y of [-76, 76]) base.add(at(solid(new T.CylinderGeometry(.055, .045, .02, 20), darker, fine), M(x), LOW - .011, M(y)));
    const back = wall(base, -H - .3), from = px => (771 - px) * .1195, up = px => (680 - px) * .1195, hole = (x0, y0, x1, y1, r = .6, width = .006, material = strong) => back(box((from(x0) + from(x1)) / 2, (up(y0) + up(y1)) / 2, Math.abs(from(x0) - from(x1)), up(y0) - up(y1), r), width, true, material); // points of the photo of the back
    back(box(0, high / 2, 177, high - 1, 2), .008, true, strong);
    for (let n = 0; n < 11; n++) for (const [a, b] of [[430, 478], [486, 532]]) hole(110 + n * 54.6, a, 155 + n * 54.6, b, .3, .005, fine); // the way out of the hot air, behind the heat sink
    hole(745, 434, 805, 460); back(circle(from(749), up(502), 4.5), .006); // the lock, and the screw of the cover
    for (const x of [985, 1270]) { hole(x - 88, 428, x + 88, 517, 4, .005, fine); for (const s of [-104, 104]) back(circle(from(x + s), up(470), 1.9, 16), .004); } // the two optional ports, closed
    for (const [x, y, r] of [[77, 456, 2], [1456, 456, 2], [92, 582, 3.2], [1441, 580, 3.3]]) back(circle(from(x), up(y), r, 20), .005);
    hole(150, 565, 264, 620, .8, .007); hole(178, 580, 236, 606, .3, .004, fine); // power
    back([[298, 568], [452, 568], [452, 620], [318, 620], [298, 602]].map(([x, y]) => [from(x), up(y)]), .007, true, strong); // DisplayPort
    back([[668, 568], [795, 568], [795, 594], [776, 615], [687, 615], [668, 594]].map(([x, y]) => [from(x), up(y)]), .007, true, strong); // HDMI
    for (const [a, b, y0, y1] of [[500, 620, 556, 612], [826, 940, 560, 610], [970, 1083, 560, 610], [1113, 1225, 560, 610]]) { hole(a, y0, b, y1, .5, .007); hole(a + 12, y0 + 12, b - 12, y0 + 24, .2, .004, fine); }
    hole(1252, 570, 1388, 650, .5, .007); hole(1290, 562, 1350, 584, .3, .005, fine); // network
    for (let n = 0; n < 8; n++) back([[from(1285 + n * 9), up(622)], [from(1285 + n * 9), up(642)]], .004, false, glow);

    // the fan that blows over the heat sink, above the memory: it has no reading of its own, so it is only drawn
    if (!this.parts.fans) { const fan = layer(new T.Group(), 0, .3), y = .11; for (const [r, w, m] of [[40, .008, strong], [33, .005, fine], [11, .006, strong]]) draw(fan, circle(38, 30, r, 48), y, w, true, m); for (let n = 0; n < 23; n++) { const a = n / 23 * 2 * Math.PI, spot = (r, t) => [38 + r * Math.cos(a + t), 30 + r * Math.sin(a + t)]; draw(fan, [spot(12, 0), spot(22, .16), spot(32, .42)], y, .0035, false); } }

    // the cover: the top, the sides and the front, with the bars of its grille and the ports
    const cover = layer(new T.Group(), 0, .78); cover.add(block(frame, TOP - .008, TOP, shell(.4, .22))); draw(cover, frame, TOP + .001, .012, true, strong); draw(cover, round(-W + 2.5, -H + 2.5, 174, 177.9, 3), TOP + .001, .004);
    for (const x of [-W, W]) for (const y of [-H + 4, H - 4]) { const post = new T.Mesh(new T.CylinderGeometry(.004, .004, TOP - LOW, 6), strong); cover.add(at(post, M(x), (TOP + LOW) / 2, M(y))); }
    const front = wall(cover, H + .3), y0 = 8.2;
    front(box(0, high / 2, 179, high, 2.5), .010, true, strong); front([[-W, 16.2], [W, 16.2]], .008, false, strong);
    for (let n = 0; n < 5; n++) front(box(0, 18 + n * 4.02, 178, 1.6, .5), .005, true, n === 4 ? strong : fine);
    front(circle(4.1, y0, 3.2, 24), .007, true, strong); front(circle(4.1, y0, 1.7, 16), .004); // headphones and microphone
    for (const x of [19.4, 37.7]) { front(box(x, y0, 13.5, 6, .6), .007, true, strong); front(box(x, y0 + 1, 11, 1.7, .2), .004); } // USB-A 10 Gbps, the second always on
    front(box(53.8, y0, 10, 4.2, 2.1), .007, true, strong); front(box(53.8, y0, 6.6, .9, .4), .004); // USB-C 10 Gbps
    front(circle(63.8, y0, .9, 12), .006, true, glow); front(circle(74.5, y0, 5.8, 40), .009, true, strong); front(circle(74.5, y0, .9, 12), .006, true, glow); // the light of the disk, and the power button with its own
    front(circle(52, 32.6, .7, 10), .006, true, red); // the red light above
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
    const any = !!this.product.any, flip = list => list.map(([x, y]) => [999 - x, y]).reverse(), soften = list => new T.CatmullRomCurve3(list.map(([x, y]) => V(x, 0, y)), false, 'centripetal').getPoints(44).map(p => [p.x, p.z]);
    const EDGE = any ? [[150, 21.6], [120, 24], [80, 35], [48, 55], [26, 85], [16, 118]] : [[164, 22.4], [130, 32], [89, 46.6], [61, 59.6], [50, 68], [42, 78], [36, 90]]; // the top of the controllers, where LB and RB begin
    this.places = (at, front) => { const x = at.x / S + 499.5, y = at.z / S + 224; 
      if (any && (y > 446 ? x > 150 && x < 849 : y > 427 && x > 176 && x < 824)) return null;
      if (front === 'rim') { const side = Math.min(x, 999 - x), n = EDGE.findIndex(p => p[0] <= side); return side < 40 || n === 0 && y < 32 || n > 0 && y < EDGE[n][1] + (EDGE[n - 1][1] - EDGE[n][1]) * (side - EDGE[n][0]) / (EDGE[n - 1][0] - EDGE[n][0]) + 10 ? 'rim' : null; }
      return x < (any ? 8 : 20) || x > (any ? 991 : 980) || y < 8 || y > (any ? 454 : 440) ? null : x < 176 || x > 824 ? 'pad' : front ? 'screen' : 'back'; };
    const draw = (to, list, y, width = .008, closed = true, material = fine) => { const m = new T.Mesh(pen(P(list), width, closed), material); m.position.y = y; to.add(m); return m; };
    const circle = (x, y, r, n = 48) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * 2 * Math.PI), y + r * Math.sin(i / n * 2 * Math.PI)]);
    const round = (x, y, w, h, r) => [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]].flatMap(([cx, cy, from]) => Array.from({ length: 6 }, (_, i) => { const a = (from + i * 18) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }));
    const turned = (list, cx, cy, degrees) => { const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return list.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]); };
    const block = (list, low, high) => { const s = new T.Shape(P(list).map(([x, z]) => new T.Vector2(x, -z))), g = new T.ExtrudeGeometry(s, { depth: high - low, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, low, 0); return g; };
    const around = (list, by) => { const n = list.length, cx = list.reduce((t, p) => t + p[0], 0) / n, cy = list.reduce((t, p) => t + p[1], 0) / n; return list.map(([x, y]) => [cx + (x - cx) * by, cy + (y - cy) * by]); };

    /** The case seen from its top edge, [place, height], all the way down: thin beside the controllers, a long slope on each side, thick in the middle. */
    const slab = list => { const g = new T.ExtrudeGeometry(new T.Shape(list.map(([x, h]) => new T.Vector2(X(x), h))), { depth: Z(427) - Z(21), bevelEnabled: false }); g.translate(0, 0, Z(21)); return g; };
    // the back: the shell, the grille of the fan across the top, the kickstand over most of the rest
    const frame = round(176, 21, 648, 406, 5);
    const back = layer(new T.Group(), -.12, -.5); back.add(new T.Mesh(slab(any ? [[176, -.02], [824, -.02], [824, .03], [176, .03]] : [[176, .05], [194, .05], [213, -.03], [787, -.03], [806, .05], [824, .05], [824, .07], [806, .07], [787, .03], [213, .03], [194, .07], [176, .07]]), darker));
    { const low3 = any ? [[176, -.022], [824, -.022]] : [[176, .048], [194, .048], [213, -.032], [787, -.032], [806, .048], [824, .048]], run = (list, material = fine, width = .0045) => back.add(new T.Mesh(new T.TubeGeometry(list.slice(1).reduce((path, p, i) => (path.add(new T.LineCurve3(list[i], p)), path), new T.CurvePath()), list.length * 6, width, 5), material));
      for (const y of [21, 427]) run(low3.map(([x, h]) => V(X(x), h, Z(y))), strong);
      for (const [x, h] of low3) run([V(X(x), h, Z(21)), V(X(x), h, Z(427))], strong); }
    for (let i = 0; i < 11; i++) for (const y of [-.034, .034]) draw(back, [[216, 68 + i * 10.5], [742, 68 + i * 10.5]], y, .006, false, fine);
    draw(back, round(751, 67, 26, 106, 3), -.034, .007, true, fine);
    if (any) { for (const s of [0, 1]) for (let i = 0; i < 9; i++) { const l = [[236 + i * 19, 330], [252 + i * 19, 372]]; draw(back, s ? flip(l) : l, -.034, .007, false, fine); } for (const [x, y] of [[196, 44], [803, 44], [196, 404], [803, 404], [499.5, 404]]) draw(back, circle(x, y, 5, 16), -.034, .006, true, fine); }
    const kick = round(225, 208, 550, 217, 5), stand = any ? null : layer(new T.Group(), -.2, -.75); if (stand) { stand.add(new T.Mesh(block(kick, -.006, .006), darker)); for (const y of [-.008, .008]) draw(stand, kick, y, .009, true, strong); }
    // the front: only its lines, so that everything inside is seen through it. The screen is 189.5 x 118.4 mm
    const glass = layer(new T.Group(), .1, .7); if (any) for (const y of [21, 427]) draw(glass, [[176, y], [824, y]], 0, .013, false, strong); else draw(glass, frame, 0, .013, true, strong); draw(glass, any ? round(204, 57, 591, 334, 4) : round(203, 39, 593, 370, 4), 0, .007, true, fine);
    const trace = this._screen(1.895, any ? 1.066 : 1.184); trace.position.y = -.002; glass.add(trace);
    this.glassSpot = at(new T.Object3D(), .62, .013, -.3); glass.add(this.glassSpot); // where the line of the screen ends
    // what holds front and back together at the corners
    const side = new T.Mesh(slab(any ? [[176, -.14], [824, -.14], [824, .1], [176, .1]] : [[176, -.07], [194, -.07], [213, -.15], [787, -.15], [806, -.07], [824, -.07], [824, .1], [176, .1]]), shell(.5, .7)); layer(side, 0, 0);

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
    if (stand) write(low(stand, 500, -.012, 321), 'LEGION', 2.7, 0, 0, .010);

    // the top edge, from the maker's own view of it: volume, USB-C, the card; the air, the headphones and the power button
    // where the maintenance manual of the 83E1 has it (figures 18 to 20): the blower in its housing, the fins of the cooler, the outlet of the top edge
    if (this.fans[0]) { const fins = new T.Group(); for (let i = 0; i < 18; i++) fins.add(at(solid(plate(.006, .07, .075, .002), chip(.4), null), -.319 + i * .026, 0, -.27)); for (const z of [-.23, -.31]) fins.add(at(solid(plate(.46, .012, .008, .003), chip(.5), null), -.098, .035, z));
      const housing = new T.Mesh(pen([[.135, -.225], ...Array.from({ length: 20 }, (_, i) => { const a = (-40 + i * 160 / 19) * Math.PI / 180; return [.215 * Math.cos(a), .215 * Math.sin(a)]; }), [-.327, .06], [-.327, -.225]], .008, true), fine); housing.position.y = .04; fins.add(housing); this.fans[0].group.add(fins);
      // only while the fan is being looked at: cold air in through the grille of the back, blue, and hot air out of the four holes of the top edge, red
      const breath = (hot, ...way) => { const stream = new Stream(this.world, hot ? 190 : 170, hot ? 46 : 50, hot ? .06 : .13); stream.u.uOwn.value = 1; stream.u.uTint.value.set(...(hot ? [1.35, .05, .015] : [.06, .55, 2.6])); stream.points.visible = false; this.breath.push({ hot, stream, way: way.map(([x, y, z]) => V(x, y, z)) }); };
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
    const foot = face(side, 499.5, -.025, 428.2, [1, 0, 0], [0, 0, 1]); mark(foot, round(240 - 499.5 - 14, -20, 28, 10, 5), .008); if (!any) mark(foot, [[-33, 37], [-27, 31], [27, 31], [33, 37]], .007, false);

    const round7 = any && soften([[176, 21], [150, 21.6], [120, 24], [80, 35], [48, 55], [26, 85], [14, 126], [10, 176], [12, 232], [18, 300], [30, 362], [50, 414], [76, 442], [104, 446], [130, 437], [154, 429], [176, 427]]);
    const LEFT = any ? round7 : [[176, 21], [164, 22], [130, 32], [89, 47], [61, 60], [50, 68], [42, 78], [36, 90], [31, 102], [31, 346], [36, 358], [42, 370], [50, 380], [61, 388], [89, 401], [130, 416], [164, 426], [176, 427]];
    const RIGHT = any ? flip(round7) : [[824, 21], [836, 21], [846, 24], [905, 44], [940, 59], [950, 66], [957, 74], [962, 82], [966, 95], [968, 110], [968, 338], [966, 353], [962, 366], [957, 374], [950, 382], [940, 389], [905, 404], [846, 424], [836, 427], [824, 427]];
    const TOP = .1, up = TOP + .004;
    // behind each one, the grip the palm closes around: half a round bar that goes on from the trigger down to the bottom edge
    const RIM = -.045, DEEP = any ? .25 : .285, HALF = any ? 77 : 72.5, MID = any ? [93, 906] : [103.5, 896], bulge = u => (1 - Math.min(1, Math.abs(u)) ** 2.3) ** (1 / 2.3);
    const MEET = 87, waist = y => { const d = y - MEET, ease = (a, b) => { const t = Math.min(1, Math.max(0, (d - a) / (b - a))); return t * t * (3 - 2 * t); }; return 1 - .20 * ease(13, 36) + .11 * ease(36, 95) - .10 * ease(215, 340); }; // a collar, the waist for the finger, the swell for the palm
    const pad = (shape, middle) => {
      const g = new T.Group(), curve = (x, y = MEET) => RIM - DEEP * bulge((x - middle) / HALF) * waist(y); g.add(new T.Mesh(block(shape, RIM, TOP), dark)); draw(g, shape, up, .013, !any, strong); draw(g, shape, RIM, .008, !any, fine);
      const end = x => { if (any) { const u = middle < 500 ? x : 999 - x, low5 = round7.slice(round7.findIndex(p => p[1] > 230)); for (let i = 1; i < low5.length; i++) if (low5[i][0] >= u) { const [a, b] = [low5[i - 1], low5[i]]; return a[1] + (b[1] - a[1]) * Math.max(0, u - a[0]) / Math.max(.01, b[0] - a[0]) - 4; } return 423; } const d = middle < 500 ? 176 - x : x - 824; return 427 - .335 * d - 45 * Math.max(0, (d - 95) / 49) ** 2.5; }, turn = d => .72 + .28 * (1 - (1 - Math.min(1, d / 36)) ** 2.4) ** (1 / 2.4); // the heel: round on every side, no corner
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
      const first = g.children.length, over = (by, list = edge) => list.map(([x, y], i) => { const a = list[Math.max(0, i - 1)], b = list[Math.min(list.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [x + sign * (b[1] - a[1]) / l * -by, y - Math.abs(b[0] - a[0]) / l * by]; });
      const shape = [...edge, ...over(11.5).reverse()], HIGH = TOP - .008, LOW = RIM + .004; g.add(new T.Mesh(block(shape, LOW, HIGH), dark));
      for (const y of [LOW - .002, HIGH + .002]) draw(g, shape, y, .009, true, strong);
      // around the face that is pressed, and once more inside it
      const belt = (list, a, b, width) => wire(g, [...list.map(([x, y]) => V(X(x), a, Z(y))), ...list.map(([x, y]) => V(X(x), b, Z(y))).reverse()], width, true);
      belt(over(11.8), HIGH, LOW, .0042);
      const whole = sign > 0 ? edge : edge.slice(0, -1), cutoff = ([a, b], by) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + (b[0] - a[0]) / l * by, a[1] + (b[1] - a[1]) / l * by]; }, inner = [cutoff(whole, Math.min(6, Math.hypot(whole[1][0] - whole[0][0], whole[1][1] - whole[0][1]) * .9)), ...whole.slice(1, -1), cutoff([...whole].reverse(), 6)];
      belt(over(12.2, inner), HIGH - .020, LOW + .020, .0026);
      for (const end of [0, edge.length - 1]) for (const y of [LOW, HIGH]) wire(g, [edge, over(11.5)].map(l => V(X(l[end][0]), y, Z(l[end][1]))), .0036);
      write(face(g, ...any ? [sign > 0 ? 97 : 902, .022, 18, [-40, 0, 11 * sign], [-11 * sign, 0, -40]] : [sign > 0 ? 121.5 : 877.5, .022, 20, [-75, 0, 24.2 * sign], [-24.2 * sign, 0, -75]]), name + 'B', 1.8, 0, 0, .009);
      const second = g.children.length;
      // a hollow for the finger: it leaves from the top of the band, sinks, and comes out again along the whole rim of the grip
      const middle = sign > 0 ? MID[0] : MID[1], BACK = DEEP - .004, N = 48, M = 18, spots = [], faces = [], tip = [], mouth = [];
      const top = x => { let y = 102; for (let i = 1; i < edge.length; i++) { const [a, b] = [edge[i - 1], edge[i]]; if ((x - a[0]) * (x - b[0]) <= 0 && a[0] !== b[0]) { y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); break; } } if (y === 102 && Math.abs(x - 499.5) < 340) y = 21; const d = any ? sign > 0 ? x - 15 : 984 - x : sign > 0 ? x - 31 : 968 - x; return Math.min(y, 102 - Math.min(24, d * 2.2)) - 7 * Math.min(1, d / 40); };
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
      const third = g.children.length; hot(name + 'B', g, first, second); hot(name + 'T', g, second, third);
    };
    // what lights up while it is pressed: a copy of the piece itself, in the warm color
    const hot = (name, g, from = 0, to = g.children.length, given = null) => {
      const m = new T.MeshBasicMaterial({ color: new T.Color(2.2, .75, .12), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }), copy = new T.Group();
      for (const one of given || g.children.slice(from, to)) if (!one.userData.hot) copy.add(given ? one : one.clone(true));
      copy.traverse(o => { if (o.isMesh) { o.material = m; o.raycast = () => {}; } }); copy.userData.hot = true; copy.visible = false; g.add(copy); const pieces = [copy, ...given ? [] : g.children.slice(from, to).filter(o => !o.userData.hot)], way = ['Y1', 'Y2', 'Y3', 'M3'].includes(name) ? V(0, 1, 0) : ['M1', 'M2'].includes(name) ? V(-1, 0, 0) : ['LB', 'RB'].includes(name) ? V(0, 0, 1.4) : ['LT', 'RT'].includes(name) ? V(0, .9, 2.4) : V(0, -1, 0); this.keys[name] = { copy, material: m, value: 0, goal: 0, pieces: name === 'PAD' || name === 'WHEEL' ? [] : pieces.map(o => [o, o.position.clone()]), way };
    }, named = (name, g, make) => { const from = g.children.length, made = make(); hot(name, g, from); return made; };
    const stick = (g, x, y, name) => {
      for (const r0 of [35.6, 30.4]) draw(g, circle(x, y, r0), up, .005, true, strong);  // the ring of light: only its borders while it is off
      const halo = new T.ShaderMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, uniforms: { uColor: { value: new T.Color(0, 0, 0) }, uOn: { value: 0 }, uTurn: { value: 0 }, uAll: { value: 0 }, uAt: { value: new T.Vector2(X(x), Z(y)) } },
        vertexShader: 'varying vec3 vAt; void main(){vAt=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'varying vec3 vAt; uniform vec3 uColor; uniform vec2 uAt; uniform float uOn,uTurn,uAll; void main(){if(uOn<.004)discard;float h=atan(vAt.z-uAt.y,vAt.x-uAt.x)/6.2832+uTurn;vec3 c=clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.)*1.7;gl_FragColor=vec4(mix(uColor,c,uAll)*uOn,1.);}' }); for (const [r0, w0] of [[33, .020], [33, .05]]) draw(g, circle(x, y, r0), up + .004, w0, true, halo); this.rings.push(halo);
      // what was tried of its turn: gold while it goes around, green where it already was
      const mark2 = new T.ShaderMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, uniforms: { uDone: { value: new Float32Array(32) }, uLive: { value: 0 }, uOn: { value: 0 }, uAt: { value: new T.Vector2(X(x), Z(y)) } }, vertexShader: halo.vertexShader,
        fragmentShader: 'varying vec3 vAt; uniform vec2 uAt; uniform float uDone[32],uLive,uOn; void main(){if(uOn<.004)discard;float h=mod(atan(vAt.z-uAt.y,vAt.x-uAt.x)/6.2832+1.,1.)*32.;int n=int(mod(floor(h+.5),32.));float d=0.;for(int i=0;i<32;i++)if(i==n)d=uDone[i];gl_FragColor=vec4((mix(vec3(.10,1.25,.42)*d,vec3(2.1,.75,.12),uLive))*uOn,1.);}' }); draw(g, circle(x, y, 33, 96), up + .006, .020, true, mark2).raycast = () => {};
      draw(g, circle(x, y, 28), up, .006, true, fine); draw(g, circle(x, y, 15.5), up + .002, .006, true, strong);
      const cap = new T.Group(); g.add(cap); this.sticks[name] = { cap, x: 0, y: 0, mark: mark2.uniforms };
      cap.add(at(new T.Mesh(new T.CylinderGeometry(13 * S, 15 * S, .07, 32), dark), X(x), TOP + .035, Z(y)), at(new T.Mesh(new T.CylinderGeometry(21 * S, 20 * S, .03, 40), dark), X(x), TOP + .085, Z(y)));
      draw(cap, circle(x, y, 21), TOP + .104, .010, true, strong); draw(cap, circle(x, y, 20), TOP + .068, .006, true, strong); draw(cap, circle(x, y, 14), TOP + .104, .006, true, fine); hot(name, cap);
    };
    const key = (g, list, high = .020, width = .007) => { const xs = list.map(p => p[0]), ys = list.map(p => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2; knob(face(g, cx, TOP, cy, [1, 0, 0], [0, 1, 0]), list.map(([x, y]) => [x - cx, y - cy]), high, width); };

    function screenLight(w, h) {
    // what the screen gives: as bright and as warm as it is
    const lit = new T.Mesh(new T.PlaneGeometry(w * S, h * S).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, depthTest: false })); lit.raycast = () => {}; layer(lit, TOP + .02, .3); lit.position.x = X(500); lit.position.z = Z(224); this.glass = lit.material;
    const paper = document.createElement('canvas'); paper.width = 200; paper.height = 120; const map = new T.CanvasTexture(paper), seen = new T.Mesh(lit.geometry, new T.MeshBasicMaterial({ map, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, depthTest: false })); seen.raycast = () => {}; lit.add(seen); this.print = { paper, map, material: seen.material };
    }
    if (any) { this._anyKeys({ pad, shoulder, stick, named, key, draw, circle, round, turned, hot, block, knob, face, wire }, { LEFT, RIGHT, EDGE, flip, MID, TOP, up, ABC, strong, fine, dark }); screenLight.call(this, 591, 334); return; }
    // left: the stick, the Legion button, the cross, Menu and View below it
    const left = pad(LEFT, 103.5); shoulder(left, [[164, 22.4], [130, 32], [89, 46.6], [61, 59.6], [50, 68], [42, 78], [36, 90], [31, 104]], 1, 'L');
    stick(left, 78, 113, 'L3');
    named('LL', left, () => key(left, turned([[116, 69.5], [121.5, 64], [142.5, 64], [148, 69.5], [142.5, 75], [121.5, 75]], 132, 69.5, 45)));
    draw(left, circle(149, 54, 4.2, 20), up, .006);
    const W = 12, L = 38, bend = (cx, cy, r, from, to) => Array.from({ length: 5 }, (_, i) => { const a = (from + (to - from) * i / 4) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
    const arm = [...bend(-W - 3, -W - 3, 3, 90, 0), ...bend(-W + 4, -L + 4, 4, 180, 270), ...bend(W - 4, -L + 4, 4, 270, 360)], cross = [0, 90, 180, 270].flatMap(turn => turned(arm, 0, 0, turn)).map(([x, y]) => [x + 118, y + 193]);
    key(left, cross, .026); draw(left, circle(118, 193, 8, 28), TOP + .029, .005, true, fine);
    for (const [name, turn] of [['UP', 0], ['RIGHT', 90], ['DOWN', 180], ['LEFT', 270]]) { const of = turned([[-W, -W], [-W, -L + 4], [-W + 4, -L], [W - 4, -L], [W, -L + 4], [W, -W], [0, -4]], 0, 0, turn).map(([x, y]) => [x + 118, y + 193]), lit2 = new T.Group(); for (const [y, w] of [[TOP + .034, .011], [TOP + .004, .008]]) draw(lit2, of, y, w, true, strong); lit2.add(new T.Mesh(block(of, TOP + .002, TOP + .034), dark)); hot(name, left, 0, 0, [lit2]); this.keys[name].pieces = []; } // above the cross: inside it nobody would see it
    for (const y of [285, 330]) named(y === 285 ? 'MENU' : 'VIEW', left, () => key(left, [[108, y - 6], [132, y - 6], [138, y], [132, y + 6], [108, y + 6], [102, y]], .018));
    for (const y of [281.5, 285, 288.5]) draw(left, [[147.5, y], [155.5, y]], up, .005, false);
    draw(left, [[146.5, 328], [153, 328], [153, 333.5], [146.5, 333.5]], up, .005); draw(left, [[149.5, 328], [149.5, 325], [156, 325], [156, 330.5], [153, 330.5]], up, .005, false);

    // right: the quick access button, A B X Y with their letters, the stick, the touchpad
    const right = pad(RIGHT, 896); shoulder(right, [[836, 21.2], [846, 24], [905, 43.9], [940, 59.3], [950, 66.4], [957, 74], [962, 82], [966, 95], [968, 108], [968, 110.5]], -1, 'R'); // it ends where M1 begins
    named('LR', right, () => key(right, turned([[847, 66.5], [852.5, 61], [873.5, 61], [879, 66.5], [873.5, 72], [852.5, 72]], 863, 66.5, -45)));
    draw(right, [[842, 49], [856, 49]], up, .005, false); draw(right, [[842, 56], [856, 56]], up, .005, false); draw(right, circle(852, 49, 2, 12), up, .005); draw(right, circle(846, 56, 2, 12), up, .005);
    for (const [name, x, y] of [['Y', 914, 87], ['X', 886, 114], ['B', 941, 114], ['A', 914, 142]]) named(name, right, () => { key(right, circle(x, y, 13, 32), .018); for (const stroke of ABC[name]) draw(right, stroke.map(([a, b]) => [x + a, y + b]), TOP + .024, .007, false, strong); });
    stick(right, 873, 193, 'R3');
    hot('PAD', right, 0, 0, [at(new T.Mesh(new T.PlaneGeometry(91 * S, 90 * S).rotateX(-Math.PI / 2), dark), X(834 + 45.5), TOP + .012, Z(245 + 45))]);
    const dot = new T.Mesh(new T.SphereGeometry(.028, 16, 12), new T.MeshBasicMaterial({ color: new T.Color(2.4, .9, .15) })); dot.visible = false; right.add(dot); this.finger = { dot, put: (x, y) => dot.position.set(X(834 + 91 * x), TOP + .03, Z(245 + 90 * y)) };
    draw(right, round(834, 245, 91, 90, 4), up, .010, true, strong); draw(right, round(837.5, 248.5, 84, 83, 3), up, .005, true, fine);

    // under the right one: the switch between OFF and FPS, and the eye of the laser below it
    const under = face(right, 908.6, .014, 404.2, [56, 0, -21], [21, 0, 56]);
    mark(under, round(-31, -11, 62, 22, 11), .009); mark(under, circle(0, 0, 9, 28), .009, true, glow); mark(under, round(-8, 26, 16, 16, 2), .009); mark(under, circle(0, 34, 4, 16), .008, true, glow);
    mark(under, [[0, -6], [0, 6]], .012, false); write(under, 'FPS', .42, -19, 0, .005); write(under, 'OFF', .42, 19, 0, .005);

    // behind: Y1 and Y2 on the left; the wheel, Y3 and M3 on the right; the latches that let the controllers go
    for (const [name, g, shape, size] of [['Y1', left, [132, 175, 35, 73, 9], .85], ['Y2', left, [132, 260, 35, 70, 9], .85], ['Y3', right, [832, 178, 35, 70, 10], .85], ['M3', right, [879, 178, 52, 70, 9], 1.1]]) named(name, g, () => g.on(round(...shape), .02, name, size));
    // the wheel: round, ribbed, half out of its slot
    const slot = right.on(turned(round(833, 101, 20, 42, 7), 843, 122, -28), .004, '', 1, .007), tilt = new T.Group(), roller = new T.Group(), R = 17 * S, HW = 6.5 * S;
    tilt.rotation.y = -28 * Math.PI / 180; tilt.position.y = -.012; slot.add(tilt); tilt.add(roller);
    const tyre = new T.CylinderGeometry(R, R, HW * 2, 40); tyre.rotateZ(Math.PI / 2); roller.add(new T.Mesh(tyre, round3));
    for (const x of [-HW, HW]) { const hoop = new T.TorusGeometry(R, .0034, 6, 48); hoop.rotateY(Math.PI / 2); roller.add(at3(new T.Mesh(hoop, strong), x)); }
    for (let i = 0; i < 22; i++) { const a = i / 22 * 2 * Math.PI; wire(roller, [V(-HW, R * Math.cos(a), R * Math.sin(a)), V(HW, R * Math.cos(a), R * Math.sin(a))], .0024, false, fine); }
    hot('WHEEL', roller); this.wheel = roller;
    left.on(round(149, 350, 13, 28, 5), .004, '', 1, .006); right.on(round(838, 350, 13, 28, 5), .004, '', 1, .006);
    // on the outer side: M1, where RB comes down around the corner, all one piece; and M2 below it
    const WIDE = -.088, side3 = (list, name, y) => { // seen from the side: [depth, place]
      const base = face(right, 968.3, 0, 224, [0, 0, -1], [1, 0, 0]), f = new T.Group(), flat = list.map(([h, at]) => [-Z(at) / S, -h / S]); f.position.y = 11.6 * S; base.add(f);
      knob(base, flat, 11.2 * S, .009, 1.6, .02); mark(f, swell(flat, -4), .005); write(f, name, 1.7, -Z(y) / S, 0, .009);
    };
    named('M1', right, () => side3([[TOP - .01, 112], [TOP - .01, 168], [WIDE, 168], [WIDE, 120], [RIM, 112]], 'M1', 140));
    named('M2', right, () => side3([[TOP - .01, 173], [TOP - .01, 240], [.02, 252], [WIDE, 240], [WIDE, 173]], 'M2', 206));
    screenLight.call(this, 612, 383);
  }

  /** The controls of a handheld that is no one in particular, with the same hand that drew the Legion Go. */
  _anyKeys({ pad, shoulder, stick, named, key, draw, circle, round, turned, hot, block }, { LEFT, RIGHT, EDGE, flip, MID, TOP, up, ABC, strong, fine, dark }) {
    const left = pad(LEFT, MID[0]), right = pad(RIGHT, MID[1]); shoulder(left, EDGE, 1, 'L'); shoulder(right, flip(EDGE), -1, 'R');
    stick(left, 92, 124, 'L3'); stick(right, 890, 236, 'R3');
    const W = 12, L = 36, cx = 109, cy = 236, move = list => list.map(([x, y]) => [x + cx, y + cy]), bend = (x, y, r, from, to) => Array.from({ length: 5 }, (_, i) => { const a = (from + (to - from) * i / 4) * Math.PI / 180; return [x + r * Math.cos(a), y + r * Math.sin(a)]; });
    const arm = [...bend(-W - 3, -W - 3, 3, 90, 0), ...bend(-W + 4, -L + 4, 4, 180, 270), ...bend(W - 4, -L + 4, 4, 270, 360)];
    key(left, move([0, 90, 180, 270].flatMap(turn => turned(arm, 0, 0, turn))), .026); draw(left, circle(cx, cy, 8, 28), TOP + .029, .005, true, fine);
    for (const [name, turn] of [['UP', 0], ['RIGHT', 90], ['DOWN', 180], ['LEFT', 270]]) { const of = move(turned([[-W, -W], [-W, -L + 4], [-W + 4, -L], [W - 4, -L], [W, -L + 4], [W, -W], [0, -4]], 0, 0, turn)), lit = new T.Group(); for (const [y, w] of [[TOP + .034, .011], [TOP + .004, .008]]) draw(lit, of, y, w, true, strong); lit.add(new T.Mesh(block(of, TOP + .002, TOP + .034), dark)); hot(name, left, 0, 0, [lit]); this.keys[name].pieces = []; }
    for (const [name, x, y] of [['Y', 890, 90], ['X', 862, 118], ['B', 918, 118], ['A', 890, 146]]) named(name, right, () => { key(right, circle(x, y, 13, 32), .018); for (const stroke of ABC[name]) draw(right, stroke.map(([a, b]) => [x + a, y + b]), TOP + .024, .007, false, strong); });
    for (const [name, g, x, y] of [['VIEW', left, 152, 62], ['MENU', right, 847, 62], ['LL', left, 158, 176], ['LR', right, 841, 176]]) named(name, g, () => key(g, round(x - 10, y - 6, 20, 12, 5.9), .016));
    for (let i = 0; i < 6; i++) { const slit = [[70 + i * 13, 330 + i * 2], [62 + i * 13, 362 + i * 2]]; draw(left, slit, up, .006, false, fine); draw(right, flip(slit), up, .006, false, fine); } // the speakers
    named('Y1', left, () => left.on(round(118, 206, 34, 82, 9), .02, 'M2', .95)); named('Y3', right, () => right.on(round(847, 206, 34, 82, 9), .02, 'M1', .95));
  }

  /**
   * ASUS ROG Flow Z13 (2022, GZ301), drawn in ink over its own parts, from the ASUS pages of the 2022 and 2023 series (the same
   * chassis): 302 x 204 x 12 mm, a 13.4" 16:10 screen, the keyboard cover of 302 x 220 x 5.6 mm. Every number is in millimetres
   * from the middle of the front, x to the right and y downwards, as one looks at the screen. Inside: the vapor chamber across
   * the top with a fan at each upper corner, the processor and the graphics with its four GDDR6 between them, the battery below
   * (the cooling film and the cut-away pictures of the series). Back: the 06 grille, the vents by the camera, the window with its
   * RGB light, the red mark, the kickstand (to 170 degrees) with the microSD and the SSD door under it. The edges and the back follow
   * the drawings of the ASUS E-Manual (GZ301ZE): right, power, volume, USB-A, audio; left, the battery light, Thunderbolt 4, the XG
   * Mobile port with a USB-C under its cover; top, the exhausts; bottom, the keyboard connector.
   */
  _flowZ13(layer) {
    const body = this.body, M = v => v / 100, P = list => list.map(([x, y]) => [M(x), M(y)]);
    const strong = rim(.6, 1.15), fine = rim(.5, .8), glow = rim(.72, 1.7), red = rim(.95, 1.3), dark = ink(), darker = ink(.6);
    for (const m of [strong, fine, glow, red]) m.side = T.DoubleSide;
    body.rotation.set(0, 0, 0); body.position.y = 0;
    const draw = (to, list, y, width = .008, closed = true, material = fine) => { const m = new T.Mesh(pen(P(list), width * 1.8, closed), material); m.position.y = y; to.add(m); return m; };
    const round = (x, y, w, h, r) => [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]].flatMap(([cx, cy, from]) => Array.from({ length: 6 }, (_, i) => { const a = (from + i * 18) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }));
    const circle = (x, y, r, n = 48) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * 2 * Math.PI), y + r * Math.sin(i / n * 2 * Math.PI)]);
    const block = (list, low, high, material = dark) => { const s = new T.Shape(P(list).map(([x, z]) => new T.Vector2(x, -z))), g = new T.ExtrudeGeometry(s, { depth: high - low, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, low, 0); return new T.Mesh(g, material); };
    const hatch = (to, x0, y0, x1, y1, step, lean, y, material = fine) => { for (let x = x0; x <= x1; x += step) draw(to, [[x, y1], [x + lean, y0]], y, .005, false, material); };
    const W = 151, H = 102, T0 = -.06, T1 = .06; // 302 x 204 x 12 mm
    const frame = round(-W, -H, 302, 204, 9);

    // the back, as seen through the front: the shell and everything printed and cut on it
    const back = layer(new T.Group(), -.1, -.45); back.add(block(frame, T0 - .01, T0, darker)); draw(back, frame, T0 - .012, .01, true, strong);
    const out = T0 + .003; // drawn on the inner side of the back, so that the front shows them as through glass
    const win = [[10, 7], [-123, 7], [-112, 45], [-21, 45]]; // the window, CNC-milled, with the board under it: a trapezoid
    back.add(block(win, T0, T0 + .002, ink(.9, .4)));
    const art = out => { // on both sides of the shell: seen through the front and from behind
      // measures from the drawings of the ASUS E-Manual (GZ301ZE, pages 16 and 18), turned to the front view
      draw(back, round(28, -59, 52, 57, 12), out, .007); draw(back, round(85, -59, 54, 57, 12), out, .007); // the 06 grille, 12 to 123 mm from the right edge
      hatch(back, 33, -55, 75, -6, 4.2, 7, out); hatch(back, 90, -55, 134, -6, 4.2, 7, out);
      hatch(back, -131, -62, -64, -14, 4.2, 9, out); // the field of slanted slits beside the camera
      hatch(back, -120, -1, 11, 4, 3, 2, out); // the strip of slits above the window
      draw(back, circle(-134.5, -82, 4.2, 20), out, .007, true, strong); draw(back, round(-140, -89, 12, 16, 3), out, .006); // the rear camera, 8 MP
      draw(back, circle(36, -92, 1, 10), out, .005); // the rear microphone
      draw(back, win, out, .012, true, glow); // the window, lit in RGB
      draw(back, [[114, 70], [142, 89], [114, 89]], out, .01, true, red); // the red mark of ROG
      draw(back, [[-W + 4, 7], [W - 4, 7]], out, .006, false); // where the kickstand begins
    };
    art(out); art(T0 - .016);
    // the kickstand, with its hinges at both ends and the microSD under it
    const stand = layer(new T.Group(), -.18, -.7);
    const kick = [[-W + 3, 8], [-125, 8], [-114, 47], [-19, 47], [12, 8], [W - 3, 8], [W - 3, H - 3], [-W + 3, H - 3]]; // 109 mm from the top down, around the window
    stand.add(block(kick, T0 - .03, T0 - .022, darker)); draw(stand, kick, T0 - .032, .009, true, strong);
    for (const x of [-140, 140]) draw(stand, round(x - 5, 9, 10, 16, 2), T0 - .034, .007, true, strong);
    draw(stand, round(81, 28, 23, 15, 2), T0 - .021, .006, true, fine); // the microSD, UHS-II
    draw(stand, round(-111, 48, 50, 40, 3), T0 - .021, .006, true, fine); // the door of the SSD M.2 2230, one screw
    // the sides: a frame, so that the parts inside show when it opens
    const sides = round(-W, -H, 302, 204, 9); sides.holes = undefined; const ring = new T.Shape(P(sides).map(([x, z]) => new T.Vector2(x, -z))); ring.holes.push(new T.Path(P(round(-W + 1.5, -H + 1.5, 299, 201, 8)).map(([x, z]) => new T.Vector2(x, -z))));
    { const g = new T.ExtrudeGeometry(ring, { depth: T1 - T0, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, T0, 0); layer(new T.Mesh(g, shell(.5, .7)), 0, 0); }
    // the edges: left, power with its light, Thunderbolt 4, the XG Mobile port, volume; right, USB-A and the jack; bottom, the keyboard connector
    const edge = layer(new T.Group(), 0, 0), port = (x, y, along, high, vertical = true, material = strong) => { const g = vertical ? new T.BoxGeometry(.012, M(high), M(along)) : new T.BoxGeometry(M(along), M(high), .012); const s = solid(g, darker, material); s.position.set(M(x), 0, M(y)); edge.add(s); return s; };
    // E-Manual, right and left views (mm from the top edge): right, power 31-45, volume 58-85, USB-A 141-154, audio jack 164-170, speaker 175-194;
    // left, battery light 65-67, Thunderbolt 4 77-86, under a rubber cover the XG Mobile 141-158 and USB-C 3.2 159-169, speaker 177-193
    const at0 = mm => mm - H, grille = (x, from, to) => { for (let y = from; y <= to; y += 3) port(x, at0(y), 1.4, 4, true, fine); };
    port(W, at0(38), 14, 3.5); port(W, at0(71.5), 27, 3); port(W, at0(147.5), 13, 5.5); port(W, at0(167), 6, 6); grille(W, 176, 193);
    edge.add(at(new T.Mesh(new T.SphereGeometry(.007, 10, 8), glow), M(-W - .5), 0, M(at0(66))));
    port(-W, at0(81.5), 9, 3.2); port(-W, at0(155.5), 37, 7, true, fine); port(-W, at0(149.5), 17, 4.5); port(-W, at0(164), 10, 3.2); grille(-W, 178, 192);
    // top: the exhaust of each fan at the corners; bottom: the keyboard connector (6 pins), its two latch holes and screws
    for (const [from, to] of [[-127, -62], [84, 147]]) for (let x = from; x <= to; x += 4) port(x, -H, 2, 3, false, fine);
    port(0, H, 16, 2.5, false); for (let i = 0; i < 6; i++) edge.add(at(new T.Mesh(new T.CylinderGeometry(.006, .006, .02, 8).rotateX(Math.PI / 2), glow), M(-6.25 + i * 2.5), 0, M(H + .4)));
    for (const x of [-22.5, 22.5]) port(x, H, 9, 2.5, false, fine);
    for (const x of [-32.5, 32.5]) edge.add(at(new T.Mesh(new T.CylinderGeometry(.008, .008, .02, 10).rotateX(Math.PI / 2), strong), M(x), 0, M(H + .4)));
    // the front: the glass, the 13.4" screen (288.5 x 180.3 mm) and the camera above it
    // bezels measured on the E-Manual front view: 6.7 mm left, 6.9 right, 9.9 top, 14.8 bottom; the camera 7.8 mm right of the middle
    const glass = layer(new T.Group(), .1, .7); draw(glass, frame, T1, .013, true, strong); draw(glass, round(-144.3, -92.1, 287.4, 179.8, 2), T1, .007, true, fine);
    const screen = this._screen(2.84, 1.77); screen.position.set(-.001, T1 - .002, M(-2.2)); glass.add(screen);
    draw(glass, circle(7.8, -96.4, 1.6, 16), T1, .006, true, strong); draw(glass, circle(25.3, -96.4, .6, 8), T1, .004, true, glow);
    // the keyboard cover, open in front of it: 302 x 220 x 5.6 mm, the keys and the touchpad, its light along the keys
    const cover = this.cover = layer(new T.Group(), -.02, -.12), K0 = H + 4, kb = round(-W, K0, 302, 220, 8); cover.visible = this.coverOn !== false; // only when it is on (app.js: now.cover)
    cover.add(block(kb, T0, T0 + .056, darker)); draw(cover, kb, T0 + .058, .012, true, strong);
    draw(cover, round(-136, K0 + 14, 272, 104, 4), T0 + .058, .007, true, glow);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 15; c++) { const w = 272 / 15, h = r ? 104 / 6 : 104 / 6 * .7, y = K0 + 14 + (r ? 104 / 6 * .7 + (r - 1) * 104 / 6 : 0); draw(cover, round(-136 + c * w + 1.2, y + 1.2, w - 2.4, h - 2.4, 1.2), T0 + .059, .0045, true, fine); }
    draw(cover, round(-52.5, K0 + 130, 105, 64, 4), T0 + .058, .008, true, strong); // the touchpad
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

  /** Golden contacts in a row, one missing for the notch. */
  _teeth(w, d, count, notch, material) {
    const s = w / count, shapes = Array.from({ length: count }, (_, n) => n).filter(n => n !== notch).map(n => { const x = (n + .5) * s - w / 2, r = s * .34; return new T.Shape([[x - r, -d / 2], [x + r, -d / 2], [x + r, d / 2], [x - r, d / 2]].map(p => new T.Vector2(...p))); });
    const g = new T.ShapeGeometry(shapes); g.rotateX(-Math.PI / 2); return new T.Mesh(g, material);
  }
  /** Words printed on a part, as on the real ones. */
  _stamp(words, w, h) {
    const c = document.createElement('canvas'); c.height = 64; c.width = Math.round(64 * w / h); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; let size = 56; do g.font = `650 ${size--}px Saira, sans-serif`; while (g.measureText(words).width > c.width * .96 && size > 8); g.fillText(words, c.width / 2, 34);
    const map = new T.CanvasTexture(c); map.anisotropy = 8;
    const m = new T.Mesh(new T.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { ...shared, uMap: { value: map } }, vertexShader: 'varying vec2 vAt; void main(){vAt=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D uMap; uniform float uReveal; varying vec2 vAt; void main(){gl_FragColor=vec4(vec3(.62,.8,.95)*texture2D(uMap,vAt).a*smoothstep(.5,2.5,uReveal),1.);}' }));
    return m;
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
    if (P.memory) { P.memory.goal = .3 + now.memory.load / 300; P.memory.load = now.memory.load / 100; this.ram = share(now); let at = 0; const ends = this.ram.map(r => at += r.part * 32), which = Array.from({ length: 32 }, (_, n) => Math.max(0, ends.findIndex(e => n + .5 < e))); P.memory.cells.set(which.map(n => this.ram[n].lit)); P.memory.cells.dye(which.map(n => this.ram[n].color)); this.owned = which; this._owners(); }
    for (const one of now.disks) { const p = P['disk.' + one.name]; if (p) { p.goal = one.temperature == null ? .35 : heatOf(one.temperature); p.load = one.load / 100; p.busy = Math.min(1, Math.log10(1 + (one.read + one.write) / 1e5) / 4); const full = one.room ? one.used / one.room : .2; p.blocks.set(Array.from({ length: 10 }, (_, n) => .12 + .88 * Math.min(1, Math.max(0, full * 10 - n)))); } }
    if (P.battery && now.battery) { P.battery.goal = .5; P.battery.load = Math.min(1, (now.battery.watts || 0) / 60); P.battery.charge.set(Array.from({ length: 6 }, (_, n) => Math.min(1, Math.max(0, now.battery.level / 100 * 6 - n)))); }
    for (const one of now.network) { const p = P['net.' + one.name]; if (p) { p.goal = .4; p.load = Math.min(1, Math.log10(1 + (one.received + one.sent) / 1e4) / 4); } }
    this.fans.forEach((f, n) => { f.speed = now.fans[n]?.[1] ?? 0; });
  }
  history(values) { if (this.trace) { const d = this.trace.image.data; for (let n = 0; n < 64; n++) d[n * 4] = (values[values.length - 64 + n] || 0) * 2.55; this.trace.needsUpdate = true; } }

  /** Flies to a part, or back to the whole machine. `view` is one of the pages that are not a part. */
  /** A piece of the kit in place of the machine (gear3d.js); null brings the machine back. */
  showGear(kind) {
    this.gearKind = kind;
    if (this.gearOn) { this.world.remove(this.gearOn.group); this.gearOn = null; this.body && (this.body.visible = true); this.links.forEach(l => { l.stream.points.visible = true; }); }
    if (!kind) return;
    this.gearMade ||= {};
    const made = this.gearMade[kind] ||= buildGear(kind, { T, pen, rim, ink, shell });
    this.gearOn = made; this.world.add(made.group); made.group.quaternion.identity();
    this.spin.identity(); this._gearGoal();
  }
  _gearGoal() {
    const wide = this.gl.domElement.clientWidth / Math.max(1, this.gl.domElement.clientHeight), f = this.gearOn.live.frame;
    this.aim = null; this.star = null; this.whole = false; this.openGoal = 0; this.calm = 0; this.zoom = 1;
    this.goal = { turn: f.turn || 0, tilt: f.tilt, far: f.far * (wide < 1 ? 1.5 : wide < 1.3 ? 1.18 : 1), shift: wide < 1 ? 0 : .2, rise: wide < 1 ? .2 : 0 };
  }
  /** A key, a mouse button or a touch of the buds: lit on the drawing while it is down. */
  pressGear(what, on) { return !!this.gearOn && pressGear(this.gearOn.live, what, on); }
  focus(name, view) {
    if (view === 'gear' && this.gearOn) return this._gearGoal();
    if (view !== 'gear' && this.gearOn) this.showGear(null);
    this.lastFocus = [name, view];
    const p = name && this.parts[name], wide = this.gl.domElement.clientWidth / Math.max(1, this.gl.domElement.clientHeight), narrow = wide < 1 ? 1.5 : wide < 1.3 ? 1.18 : 1, stand = this.stand;
    this.aim = p ? name : null; this.star = !p && this.product?.back && ['lights', 'pad'].includes(view) ? view : null; this.facing = ''; this.flipped = false; this.settle(); this.calm = 0; this.whole = !p && !view; this.zoom = 1;
    if (p) { this.openGoal = 1; this.goal = { turn: stand ? -.3 : -.7, tilt: stand ? .12 : .5, far: (name === 'battery' || name === 'fans' ? 3.8 : 2.7) * narrow, shift: wide < 1 ? 0 : .2, rise: wide < 1 ? .2 : 0 }; if (name === 'fans' && this.product?.quiet) { this.openGoal = .4; Object.assign(this.goal, { turn: 2.78, tilt: .34, far: 3.9 * narrow }); }
      else if (this.product?.quiet) { this.openGoal = .4; Object.assign(this.goal, { cpu: { turn: -.6, tilt: .68, far: 2.15 }, battery: { turn: -.3, tilt: .75, far: 3.5 }, memory: { turn: -.35, tilt: .78, far: 2.3 } }[name] || (name.startsWith('disk.mmc') ? { turn: -.45, tilt: .8, far: 1.05 } : name === 'bios' ? { turn: -.4, tilt: .85, far: 1.35 } : null) || (name.startsWith('gpu') ? { turn: -.5, tilt: .55, far: 2.15 } : { turn: -.45, tilt: .7, far: 1.7 })); this.goal.far *= narrow; }
      if (wide >= 1) this.goal.shift = .13; if (view) { this.goal.far *= 1.3; } }
    else if (this.star) { this.openGoal = 0; this.goal = { turn: 0, tilt: view === 'pad' ? this.follow ? 1.565 : 1.0 : 1.14, far: view === 'pad' ? 8 : 9.2, shift: view === 'pad' ? .13 : .115, rise: .02 }; }
    else if (view) { this.openGoal = view === 'computer' ? 1 : this.product ? .12 : .35; this.goal = { turn: view === 'processes' ? .6 : .5, tilt: stand ? .18 : view === 'sensors' ? 1.2 : .7, far: (view === 'computer' ? 10 : 9) * narrow, shift: wide < 1 ? 0 : .24, rise: wide < 1 ? .26 : 0 }; }
    else if (this.product) { const f = this.framing(); this.openGoal = .03; this.goal = { turn: f.turn || 0, tilt: f.tilt, far: f.far * narrow, shift: wide < 1 ? 0 : this.product.shift || 0, rise: this.product.rise }; } // a real machine: whole, from the front, as in the maker's photo
    else { this.openGoal = .55; this.goal = { turn: this.kind === 'laptop' ? -.42 : -.5, tilt: stand ? .16 : .56, far: ({ desktop: 9.6, tower: 11.6, allinone: 9.6, mini: 7.2 }[this.kind] || (this.kind === 'laptop' ? 10.2 : this.kind === 'tablet' ? 9.4 : 8.8)) * narrow, shift: 0, rise: .085 }; }
  }
  /** How a real machine is framed: a Flow Z13 without its keyboard cover is only the tablet. */
  framing() { return this.product && (this.coverOn === false && this.product.alone ? { ...this.product, ...this.product.alone } : this.product); }
  /** The keyboard cover of a Flow Z13 came on or off: it shows or hides, and the camera goes to what is there. */
  covered(on) { if (on === this.coverOn) return; this.coverOn = on; if (this.cover) this.cover.visible = on !== false; this.focus(...(this.lastFocus || [null])); }
  /** Energy goes through the whole machine: a change of mode. */
  pulse(name = 'cpu') { const p = this.parts[name] || this.parts.cpu; p.anchor.getWorldPosition(shared.uPulseFrom.value); shared.uPulse.value = 0; }
  /** The light of the sticks and of the screen, and what the hands do to the controllers. */
  _held(t, dt, soft) {
    this.clock = t;
    const L = this.lamp, dawn = this.motion ? Math.min(1, Math.max(0, (this.revealed - 2.4) / .8)) : 1, shown = (this.star === 'lights' ? 1 : this.star === 'pad' ? .7 : this.aim ? .1 : .4) * dawn; // the lights come on once the machine is drawn
    for (const ring of this.rings) {
      const speed = .15 + (L?.speed ?? 50) / 100 * 1.4; let on = L?.on ? (L.light / 100) ** .6 * shown : 0; const move = this.motion ? t * speed : 0;
      const u = ring.uniforms, ink2 = u.uColor.value; u.uAll.value = +(L?.effect === 'rainbow'); u.uTurn.value = move * .35 % 1; if (L?.effect === 'rainbow' || L?.effect === 'chroma') ink2.setHSL(move * .35 % 1, 1, .5); else { ink2.setRGB(...(L?.color || [0, 0, 0]).map(v => (v / 100) ** 1.6)); if (L?.effect === 'breathe') on *= .5 + .5 * Math.sin(move * 2.4); }
      ink2.multiplyScalar(1.7); u.uOn.value += (on - u.uOn.value) * soft(8);
    }
    if (this.glass) { const l = this.light || { share: 1, warm: 0 }, w = l.warm; this.glass.color.setRGB(1, 1 - .45 * Math.max(0, w) - .12 * Math.max(0, -w), 1 - .85 * Math.max(0, w)); if (w < 0) this.glass.color.r = 1 + .35 * w; this.glass.opacity += ((this.star === 'lights' ? .03 + .20 * l.share : 0) - this.glass.opacity) * soft(5); }
    const test = this.star === 'pad' && this.hands;
    if (test && test.wheel && t - (this.rolledAt || -9) > 1) this.rolling = Math.sign(test.wheel) * 9; // the wheel goes on a little by itself, so that it is seen
    const rolling = this.wheel && test && Math.abs(this.rolling || 0) > .4; if (rolling) this.wheel.rotation.x -= this.rolling * dt; this.rolling = test ? (this.rolling || 0) * (1 - soft(1.6)) : 0;
    for (const [name, k] of Object.entries(this.keys)) { k.goal = !test ? 0 : name === 'LT' ? test.lt : name === 'RT' ? test.rt : +(test.on.includes(name) || name === 'WHEEL' && rolling); k.value += (k.goal - k.value) * soft(k.goal > k.value ? 45 : 10); const ok = !!test && !!this.tested?.(name); k.sure = (k.sure || 0) + ((ok ? 1 : 0) - (k.sure || 0)) * soft(6); k.material.color.setRGB(.12 + 2.1 * k.value, 1.5 - .75 * k.value, .5 - .38 * k.value); k.material.opacity = Math.max(k.value * .9, k.sure * .42); k.copy.visible = k.material.opacity > .02; if (k.value > .001 || k.moved) { k.moved = k.value > .001; for (const [o, home] of k.pieces) o.position.copy(home).addScaledVector(k.way, k.value * .017); } }
    if (this.print) { this.print.material.opacity += ((test ? .55 : 0) - this.print.material.opacity) * soft(6); this.print.material.visible = this.print.material.opacity > .01; }
    for (const [name, one] of Object.entries(this.sticks)) { const at = test ? test.axes.slice(name === 'L3' ? 0 : 2, name === 'L3' ? 2 : 4) : [0, 0]; one.x += (at[0] - one.x) * soft(120); one.y += (at[1] - one.y) * soft(120); { const u = one.mark, live = Math.hypot(...at) > .15, done = test && this.wound?.(name); u.uLive.value += (live - u.uLive.value) * soft(live ? 20 : 5); u.uOn.value += (+!!done - u.uOn.value) * soft(6); if (done) done.forEach((v, n) => { u.uDone.value[n] = +v; }); } const down = (this.keys[name]?.value || 0) * .02, box = one.foot ||= new T.Box3().setFromObject(one.cap).isEmpty() ? V(0, 0, 0) : one.cap.children[0].position.clone(); one.cap.rotation.set(one.y * .42, 0, -one.x * .42); one.cap.position.copy(box).sub(box.clone().applyEuler(one.cap.rotation)).add(V(one.x * .045, -down, one.y * .045)); }
    if (this.finger) { this.finger.dot.visible = !!(test && test.touch); if (test && test.touch) this.finger.put(...test.touch); }
    // the buttons behind, or the ones of the side, are pressed: it turns to show them, and comes back
    const was = this.facing, on = test ? test.on : [], pull = test && (test.lt > .12 || test.rt > .12), to = this.follow ? '' : ['Y1', 'Y2', 'Y3', 'M3', 'WHEEL'].some(n => on.includes(n)) || rolling ? 'back' : ['M1', 'M2'].some(n => on.includes(n)) ? 'side' : pull ? 'top' : '';
    if (to) { this.facing = to; this.until = t + 1.8; } else if (on.some(n => this.facing !== 'top' || !['LB', 'RB'].includes(n)) || t > (this.until || 0)) this.facing = '';
    if (was !== this.facing) { this.settle(); if (this.star) this.goal.far = this.facing === 'side' ? 6.4 : 8; }
    // The pad's axes are x right, y into the screen, z up; the drawing's are x right, y out of the screen, z down: the same turn, seen through a half turn about x.
    const m = this.follow && test && test.turned, aim = this.lean ||= new T.Quaternion();
    if (m) { const s = [1, -1, -1], k = (i, j) => s[i] * s[j] * m[i * 3 + j]; aim.slerp(new T.Quaternion().setFromRotationMatrix(new T.Matrix4().set(k(0, 0), k(0, 1), k(0, 2), 0, k(1, 0), k(1, 1), k(1, 2), 0, k(2, 0), k(2, 1), k(2, 2), 0, 0, 0, 0, 1)), soft(14)); }
    else aim.slerp(new T.Quaternion(), soft(8));
    if (m || Math.abs(aim.w) < .99999) { this.body.quaternion.multiply(aim); this.body.updateMatrixWorld(true); } // while it follows, always: a turn too small to count would come and go
  }
  /** Where the words about the part in sight go: [words, x, y, height, main]. */
  /** Which blocks of the memory belong to the part in sight: they stay lit, and the others go dark. 0 the programs, 1 the graphics, 2 what was read from the disk. */
  _owners() {
    const a = this.aim, mine = a === 'cpu' ? [0, 2] : a?.startsWith('gpu') ? [1] : a?.startsWith('disk') ? [2] : a?.startsWith('net') ? [0] : null;
    if (this.ram && this.parts.memory) this.parts.memory.cells.set(this.owned.map(n => this.ram[n].lit * (!mine || mine.includes(n) ? 1 : .12)));
  }
  labels() {
    const p = this.parts[this.aim], list = this.notes?.[this.aim]; if (!p || !list) return [];
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; return list.map(([words, at, up, main, of]) => { const spot = typeof at === 'function' ? at() : at; if (!spot) return [words, -99, -99, up, main]; const v = (this.parts[of] || p).group.localToWorld(spot.clone()).project(this.camera); return [words, (v.x + 1) / 2 * w, (1 - v.y) / 2 * h, up, main]; });
  }
  where(name) { const p = this.parts[name], a = p ? p.anchor : name === 'pad' ? this.sticks.R3?.cap : name === 'system' ? this.parts.bios?.anchor : name === 'screen' ? this.glassSpot : null; if (!a) return null; const v = a.getWorldPosition(V(0, 0, 0)).project(this.camera), w = this.canvas.clientWidth, h = this.canvas.clientHeight; return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt((this.budget || 1e9) / Math.max(1, w * h))) * this.quality;
    if (!w || !h || this.sized === [w, h, ratio].join()) return;
    this.sized = [w, h, ratio].join();
    this.gl.setPixelRatio(ratio); this.gl.setSize(w, h, false); this.composer.setPixelRatio(ratio); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.behind.u.uWide.value.set(w / h, 1); this.behind.u.uPixel.value = 1 / (h * ratio);
    this.dust.material.uniforms.uScale.value = h * ratio / 800; this.links.forEach(l => { l.stream.u.uScale.value = h * ratio / 800; }); [...this.breath || [], ...this.work || [], ...this.flows || []].forEach(one => { one.stream.u.uScale.value = h * ratio / 800; });
  }

  /** For a modest card: fewer points, then no glow and no smoothing. */
  lighter() {
    this.quality -= .25; this.bloom.enabled = this.quality > .5;
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) if (target.samples) { this.samples = target.samples; target.samples = 0; target.dispose(); }
  }
  /** And back again, a step at a time. */
  fuller() {
    this.quality = Math.min(this.whole, this.quality + .25); this.bloom.enabled = this.quality > .5;
    if (this.quality === this.whole && this.samples) for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) { target.samples = this.samples; target.dispose(); }
  }

  /** `real` is the time that went by: without movement `dt` is long, and everything is at once where it goes. */
  frame(dt, real = dt) {
    const t = shared.uTime.value += this.motion ? dt : 0, soft = k => 1 - Math.exp(-dt * k);
    melt(soft(3)); const stops = all(); shared.uPalette.value.forEach((v, n) => v.set(...stops.slice(n * 3, n * 3 + 3).map(c => c * c))); // to linear light
    this.behind.u.uIn.value += (1 - this.behind.u.uIn.value) * soft(2.2);
    const back = this.own ? [1, 3, 5].map(i => parseInt(this.own.slice(i, i + 2), 16) / 255 * .35) : color(.02); this.ground.setRGB(back[0] * .006, back[1] * .006, back[2] * .010); this.gl.setClearColor(this.ground, 1);
    this.revealed += dt; shared.uReveal.value = this.motion ? -3.2 + Math.min(1, this.revealed / 2.4) ** 1.3 * 9 : 9;
    if (shared.uPulse.value < 20) shared.uPulse.value += dt * 5.5;
    CASE.value += ((this.aim ? .16 : 1) - CASE.value) * soft(3);
    this.open += (this.openGoal - this.open) * soft(2.6);
    for (const l of this.layers) l.position.y = l.userData.y + l.userData.gap * this.open;
    const breathe = this.motion ? Math.sin(t * .7) * .035 : 0; this.body.position.y = ({ desktop: .35, tower: .62, allinone: .55 }[this.kind] ?? -.05) + breathe;
    const body = this.body, pivot = V(0, 0, 0); this.calm = this.held ? 0 : this.calm + real;
    this.stance ||= body.quaternion.clone(); body.quaternion.copy(this.stance); body.position.x = body.position.z = 0;
    if (this.aim && this.parts[this.aim]) this.parts[this.aim].anchor.getWorldPosition(pivot); else pivot.set(0, { laptop: .62, tower: .5, desktop: .25, allinone: .35 }[this.kind] ?? (this.product?.back ? body.position.y : .08), this.framing()?.pivot ?? (this.kind === 'tablet' ? .4 : 0));
    const shows = this.motion && !this.parked && !this.held && this.whole && this.product?.back && this.calm > 10; if (!shows) this.turning = null;
    if (shows) this._show(dt);
    else if (this.upright || this.calm > 16 && !this.product?.back) this.spin.slerp(this.straight, soft(3));
    else if (!this.held && Math.abs(this.hand.x) + Math.abs(this.hand.y) > .02) { const quiet = this.calm, slow = Math.exp(-dt * 2.8); this.roll(this.hand.x * dt, this.hand.y * dt); this.hand.x *= slow; this.hand.y *= slow; this.calm = quiet; } // it goes on a little after the finger
    body.quaternion.premultiply(this.spin); body.position.sub(pivot).applyQuaternion(this.spin).add(pivot); body.updateMatrixWorld(true);
    if (this.gearOn) { const g = this.gearOn.group; g.quaternion.copy(this.spin); g.position.y = breathe; pivot.set(0, this.gearOn.live.frame.pivot, 0); moveGear(this.gearOn.live, dt); }
    for (const p of Object.values(this.parts)) {
      if (p.goal == null) continue;
      p.heat += (p.goal - p.heat) * soft(2); p.shown = (p.shown || 0) + ((p.load || 0) - (p.shown || 0)) * soft(3);
      p.group.children.forEach(one => one.traverse?.(o => { const u = o.material?.uniforms; if (u?.uGlow) { u.uHeat.value = p.heat; u.uGlow.value = .25 + p.shown; } }));
      p.towers?.move(soft(5)); p.cells?.move(soft(3)); p.charge?.move(soft(3));
      if (p.blocks) { if (this.motion && Math.random() < p.busy * .5) p.blocks.values[Math.floor(Math.random() * 10)] = 1.6; p.blocks.move(soft(6)); }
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
      if (this.star) s.u.uPower.value = 0; else if (this.aim && l.a !== this.aim && l.b !== this.aim) s.u.uPower.value *= this.lit.rest * .6;
    }
    for (const name in this.lit) this.lit[name] += ((this.star ? (name === 'rest' ? (this.star === 'pad' ? .62 : .4) : .05) : !this.aim ? 1 : name === this.aim ? (name === 'cpu' ? 1.9 : 1.3) : name === 'rest' ? .2 : name === 'memory' && /^(cpu|gpu|disk)/.test(this.aim) ? .95 : this.aim === 'memory' && /^(cpu|gpu)/.test(name) ? .7 : this.one && (name === 'cpu' && this.aim === this.easelOf || name === this.easelOf && this.aim === 'cpu') ? .5 : .16) - this.lit[name]) * soft(3);
    for (const [name, p] of Object.entries(this.parts)) {
      const on = name === this.aim; if (!p.frames) continue;
      p.up = (p.up || 0) + ((on ? 1 : 0) - (p.up || 0)) * soft(2.4); const both = this.one && (name === 'cpu' || name === this.easelOf) && (this.aim === 'cpu' || this.aim === this.easelOf); p.lift = (p.lift || 0) + ((on || both ? 1 : 0) - (p.lift || 0)) * soft(2.4); p.group.position.y = p.base + p.lift * .13; // one chip goes up whole
      for (const m of p.frames) { const at = this.motion ? (t * .42 + m.userData.from) % 1 : .1; m.visible = p.up > .05; m.position.y = -.02 - .11 * p.up; m.scale.set(1 + at * .3, 1, 1 + at * .3); m.userData.glow = p.up * (1 - at) ** 1.5; }
    }
    for (const w of this.work) {
      const p = this.parts[w.name], s = w.stream, load = Math.max(p.shown || 0, p.busy || 0), on = this.aim === w.name && this.motion && w.turn <= .4 + .6 * load; s.load += ((on ? 1 : 0) - s.load) * soft(3); s.points.visible = s.load > .02 && this.aim === w.name; if (!s.points.visible) continue;
      w.at += dt * w.speed * (.7 + .9 * load); if (w.at > 1 || !w.way) { if (w.way) w.at = -.3 - Math.random() * .3; Object.assign(w, w.pick()); }
      [s.u.uA, s.u.uC, s.u.uB].forEach((u, n) => p.group.localToWorld(u.value.copy(w.way[n]))); s.u.uFlow.value = w.at; s.u.uHeat.value = w.heat; s.u.uPower.value = 2.3 * s.load;
    }
    this.easel?.move(this.motion ? dt : 0, this.aim === this.easelOf, this.parts[this.easelOf].shown || 0);
    for (const { hot, stream, way } of this.breath) {
      const s = stream, turning = this.aim === 'fans' && this.fans[0]?.speed > 0; s.load += ((turning ? 1 : 0) - s.load) * soft(2.2); s.points.visible = s.load > .01; if (!s.points.visible) continue;
      [s.u.uA, s.u.uC, s.u.uB].forEach((u, n) => body.localToWorld(u.value.copy(way[n]))); s.u.uPower.value = (hot ? 1.0 : 1.6) * s.load;
      if (this.motion) s.u.uFlow.value = (s.u.uFlow.value + (hot ? 1 : -1) * dt * Math.min(.75, .12 + this.fans[0].speed / 18000) + 1) % 1;
    }
    this._held(t, dt, soft); this._flow(dt, soft);
    let n = 0;
    for (const [name, p] of Object.entries(this.parts)) if (n < 6 && name !== 'fans') { p.anchor.getWorldPosition(a); this.warm[n++].set(a.x, a.z, .10 + p.heat * .42 * (name === 'cpu' || name.startsWith('gpu') ? 1 : .4), name === 'battery' ? 1.6 : .9); }
    // the camera flies, and a hand can turn the machine while it does
    const e = this.eye, g = this.goal, k = soft(2.4);
    const drift = this.motion && !this.parked && !this.star && this.calm > 4 && !shows ? Math.sin(t * .16) * .16 : 0;
    const moved = !this.upright || Math.abs((this.zoom || 1) - 1) > .03 || !!this.flipped; if (moved !== this.astray) { this.astray = moved; this.moved?.(moved); }
    e.turn += (g.turn + drift - e.turn) * k * 1.4; e.tilt += (g.tilt - e.tilt) * k * 1.4; e.far += (g.far * (this.zoom || 1) - e.far) * k; const room = this.side == null || !this.product?.quiet ? g.shift : this.aim ? (.31 - this.side) / 2 : this.whole ? .013 - this.side / 2 : g.shift; this.shift += (room - this.shift) * k; this.rise += (g.rise - this.rise) * k; // the middle of what the bar and the words leave free
    this.look.lerp(pivot, k);
    this.camera.position.set(this.look.x + Math.sin(e.turn) * Math.cos(e.tilt) * e.far, this.look.y + Math.sin(e.tilt) * e.far, this.look.z + Math.cos(e.turn) * Math.cos(e.tilt) * e.far);
    this.camera.up.set(-Math.sin(e.turn) * Math.sin(e.tilt), Math.cos(e.tilt), -Math.cos(e.turn) * Math.sin(e.tilt)); // square to the sight: from straight above the picture would flip from side to side
    this.camera.lookAt(this.look);
    // the ground is under it and also a little behind it, as it is seen: the picture goes to where the eye finds the machine
    const e2 = this.camera.position, far2 = Math.min(.75, .7 * 1.25 / Math.max(.4, e2.y) * Math.hypot(e2.x, e2.z)) / Math.max(.01, Math.hypot(e2.x, e2.z)); this.behind.u.uUnder.value.set(-e2.x * far2, -e2.z * far2);
    const away = !!this.product?.back && !!this.whole && V(0, 1, 0).applyQuaternion(body.quaternion).dot(V(0, 0, 0).subVectors(this.camera.position, this.look).normalize()) < .25;
    const near = !!this.whole && (this.zoom || 1) < .78; if (near !== this.close) { this.close = near; this.approached?.(near); }
    if (away !== this.away) { this.away = away; this.turned?.(away); } // its front is not seen: nothing to point at
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (this.home) this.slide = this.slide.map(v => v * (1 - k)); this.camera.setViewOffset(w, h, (this.shift - this.slide[0]) * w, (this.rise - this.slide[1]) * h, w, h);
    if (this.gearOn) { body.visible = false; for (const s of [...this.links, ...this.work, ...this.flows, ...this.breath]) s.stream.points.visible = false; }
    this.composer.render(dt);
  }
}
