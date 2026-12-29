import * as THREE from "three";
import { mulberry32 } from "@/lib/engine/calculators";

/* A long-exposure photograph of the profit line: headlights in one lane, tail lights in the other, mirrored in a wet road.
   Height is the running total, distance is time. Side on it reads as a chart; `ride` takes the camera down the road and back out. */
const SEG = 720, H = 24, GROUND = -3.2;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** The point of the line the camera is at, 0 to 1, for a scroll position of 0 to 1. */
export const rideAt = (p: number) => clamp((p - 0.1) / 0.78);

const smooth = (v: Float32Array, sigma: number) => {
  const r = Math.ceil(sigma * 3), out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const j = clamp(i + k, 0, v.length - 1), g = Math.exp(-(k * k) / (2 * sigma * sigma)); s += v[j] * g; w += g; } out[i] = s / w; }
  return out;
};
const RIBBON_V = /* glsl */ `
  attribute vec3 prev, next, calm; attribute float side, t, wide, glow; attribute vec3 tint;
  uniform float uPx, uMirror, uMin, uRide; varying float vSide, vT, vDist, vGlow, vDeep; varying vec3 vTint;
  vec3 flip(vec3 p) { return uMirror > .5 ? vec3(p.x, 2. * ${GROUND.toFixed(1)} - p.y, p.z) : p; }
  void main() {
    // Up close the exact line is all steps, so on the road it settles into the hills it makes from afar.
    vec3 here = position + vec3(0., calm.x * uRide, 0.);
    vec4 p = modelViewMatrix * vec4(flip(here), 1.);
    vec3 dir = (modelViewMatrix * vec4(flip(next + vec3(0., calm.z * uRide, 0.)) - flip(prev + vec3(0., calm.y * uRide, 0.)), 0.)).xyz;
    vec3 n = normalize(cross(normalize(dir), normalize(p.xyz)) + vec3(1e-5));
    float w = max(wide * (1. + uMirror * 1.6), uMin * uPx * -p.z);
    p.xyz += n * side * w;
    vSide = side; vT = t; vDist = -p.z; vGlow = glow; vTint = tint; vDeep = uMirror * (here.y - ${GROUND.toFixed(1)});
    gl_Position = projectionMatrix * p;
  }`;
const RIBBON_F = /* glsl */ `
  uniform float uDraw, uFog, uGain, uTime, uHead, uRide; varying float vSide, vT, vDist, vGlow, vDeep; varying vec3 vTint;
  void main() {
    if (vT > uDraw) discard;
    float edge = exp(-vSide * vSide * 3.6) - .027;
    float light = edge * mix(.62, .05 * (1. - .6 * uRide), vGlow) * uGain * exp(-vDist * uFog) * smoothstep(.4, 2.6, vDist);
    light *= exp(-vDeep * .13);
    float car = fract(uTime * .045), wake = (vT < car ? exp((vT - car) * 26.) : exp((car - vT) * 400.));
    light *= 1. + wake * 1.5 * (1. - uRide);
    light *= 1. + uRide * 1.6 * exp(-pow((vT - uHead - .035) * 60., 2.));
    light += edge * (1. - vGlow * .8) * uGain * exp(-(uDraw - vT) * 140.) * step(uDraw, .999);
    gl_FragColor = vec4(vTint * light, light);
  }`;

export interface Trail { ride: number; resize(): void; dispose(): void; running(on: boolean): void }
export function createTrail(canvas: HTMLCanvasElement, values: number[], opts: { marks?: number[]; still?: boolean; low?: boolean } = {}): Trail {
  const gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  gl.setClearColor(0, 0);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 0.1, 1200), box = () => canvas.parentElement!.getBoundingClientRect();
  const first = box(), L = 170 * clamp(first.width / Math.max(1, first.height) / 1.6, 0.34, 1.15);

  const lo = Math.min(0, ...values), span = Math.max(1e-6, Math.max(0, ...values) - lo), raw = new Float32Array(SEG + 1);
  for (let i = 0; i <= SEG; i++) { const x = (i / SEG) * (values.length - 1), k = Math.floor(x), f = x - k; raw[i] = (((values[k] ?? 0) * (1 - f) + (values[k + 1] ?? values[k] ?? 0) * f - lo) / span) * H; }
  const ys = smooth(raw, 1.3), soft = smooth(raw, 5), road = smooth(raw, 9), zero = (-lo / span) * H, crest = Math.max(zero, ...ys.subarray(0, Math.round(SEG * 0.45))), summit = Math.max(...ys);
  const bend = (t: number) => 4.6 * Math.sin(t * 9.1 + 0.6) + 2.2 * Math.sin(t * 21 + 2);
  const pick = (a: Float32Array, t: number) => { const x = clamp(t) * SEG, k = Math.min(SEG - 1, Math.floor(x)); return a[k] + (a[k + 1] - a[k]) * (x - k); };

  const rand = mulberry32(7), normal = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(6.2832 * rand());
  const strands = opts.low ? 26 : 44, count = strands * (SEG + 1) * 2, a = { position: new Float32Array(count * 3), prev: new Float32Array(count * 3), next: new Float32Array(count * 3), calm: new Float32Array(count * 3), tint: new Float32Array(count * 3), side: new Float32Array(count), t: new Float32Array(count), wide: new Float32Array(count), glow: new Float32Array(count) };
  const index: number[] = [], RED = [[0.86, 0.1, 0.05], [1, 0.16, 0.07], [0.7, 0.05, 0.03]], WHITE = [[1, 0.93, 0.82], [1, 0.84, 0.66], [0.92, 0.95, 1]];
  let v = 0;
  for (let s = 0; s < strands; s++) {
    const glow = s < 6, red = glow ? s % 3 !== 0 : s % 5 > 1, c = (red ? RED : WHITE)[s % 3], dy = (glow ? 0 : normal() * 0.17) + (red ? 0 : 0.34), dz = (red ? 1.15 : -1.15) + (glow ? 0 : normal() * 0.5);
    const wide = glow ? 1.5 + rand() * 1.8 : 0.018 + rand() ** 3 * 0.075, wave = 5 + rand() * 9, phase = rand() * 6.28, dim = glow ? 1 : 0.35 + rand() * 0.75;
    const at = (i: number): [number, number, number] => { const k = clamp(i, 0, SEG), t = k / SEG; return [t * L + (i - k) * 0.01, (glow ? soft : ys)[k] + dy * (0.7 + 0.5 * Math.sin(t * wave + phase)), bend(t) + dz + 0.2 * Math.sin(t * wave * 1.7 + phase)]; };
    for (let i = 0; i <= SEG; i++) {
      const reach = glow ? 12 : 1, p = at(i), q = at(i - reach), n = at(i + reach); // a wide ribbon needs a calmer direction, or it folds over itself in bends
      const ease3 = [i, i - reach, i + reach].map((k) => { const j = clamp(k, 0, SEG); return road[j] - (glow ? soft : ys)[j]; });
      for (const side of [-1, 1]) {
        a.position.set(p, v * 3); a.prev.set(q, v * 3); a.next.set(n, v * 3); a.calm.set(ease3, v * 3); a.tint.set([c[0] * dim, c[1] * dim, c[2] * dim], v * 3);
        a.side[v] = side; a.t[v] = i / SEG; a.wide[v] = wide; a.glow[v] = glow ? 1 : 0;
        if (i < SEG && side < 0) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        v++;
      }
    }
  }
  const ribbon = new THREE.BufferGeometry(); ribbon.setIndex(index);
  for (const [k, arr] of Object.entries(a)) ribbon.setAttribute(k, new THREE.BufferAttribute(arr, arr.length === count ? 1 : 3));
  const shared = { uPx: { value: 0.001 }, uMin: { value: 0.75 }, uDraw: { value: opts.still ? 1 : 0 }, uFog: { value: 0 }, uTime: { value: 0 }, uHead: { value: 0 }, uRide: { value: 0 } };
  const glow = (mirror: number, gain: number) => new THREE.ShaderMaterial({ vertexShader: RIBBON_V, fragmentShader: RIBBON_F, uniforms: { ...shared, uMirror: { value: mirror }, uGain: { value: gain } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
  const lights = new THREE.Mesh(ribbon, glow(0, 1)), wet = new THREE.Mesh(ribbon, glow(1, 0.34));
  lights.frustumCulled = wet.frustumCulled = false; scene.add(wet, lights);

  // Road furniture: lane dashes, roadside reflector posts, and a taller red post at each milestone.
  const quads = new THREE.BufferGeometry(), qp: number[] = [], qc: number[] = [];
  const quad = (p: number[][], c: number[]) => { for (const i of [0, 1, 2, 0, 2, 3]) { qp.push(...p[i]); qc.push(...c); } };
  for (let x = 0; x < L; x += 2.6) {
    const t = x / L, z = bend(t), z2 = bend((x + 1.1) / L);
    quad([[x, GROUND, z - 0.05], [x + 1.1, GROUND, z2 - 0.05], [x + 1.1, GROUND, z2 + 0.05], [x, GROUND, z + 0.05]], [0.3, 0.3, 0.3]);
    for (const e of [-6, 6]) quad([[x, GROUND, z + e], [x + 0.05, GROUND, z + e], [x + 0.05, GROUND + 0.8, z + e], [x, GROUND + 0.8, z + e]], e < 0 ? [0.42, 0.4, 0.38] : [0.42, 0.06, 0.04]);
  }
  for (const t of opts.marks ?? []) { const x = t * L, y = pick(ys, t), z = bend(t); quad([[x, GROUND, z - 0.035], [x, GROUND, z + 0.035], [x, y, z + 0.035], [x, y, z - 0.035]], [0.8, 0.14, 0.09]); quad([[x - 0.035, GROUND, z], [x + 0.035, GROUND, z], [x + 0.035, y, z], [x - 0.035, y, z]], [0.8, 0.14, 0.09]); }
  quads.setAttribute("position", new THREE.Float32BufferAttribute(qp, 3)); quads.setAttribute("tint", new THREE.Float32BufferAttribute(qc, 3));
  const paint = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: shared, blending: THREE.AdditiveBlending, premultipliedAlpha: true,
    vertexShader: "attribute vec3 tint; varying vec3 c; varying float d; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); c = tint; d = -p.z; gl_Position = projectionMatrix * p; }",
    fragmentShader: "uniform float uFog, uRide; varying vec3 c; varying float d; void main(){ float f = exp(-d * uFog) * smoothstep(.5, 3., d) * mix(.22, 1., uRide); gl_FragColor = vec4(c * f, f * .6); }" });
  const furniture = new THREE.Mesh(quads, paint); furniture.frustumCulled = false; scene.add(furniture);
  // Break-even, so that height means something in the side view.
  const level = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-L, zero, 0), new THREE.Vector3(L * 2, zero, 0)]), levelMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 });
  scene.add(new THREE.Line(level, levelMat));

  const pos = new THREE.Vector3(), look = new THREE.Vector3(), eye = new THREE.Vector3(), aim = new THREE.Vector3(), side = new THREE.Vector3(), sideAim = new THREE.Vector3(), mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const headline = canvas.closest("section")?.querySelector("[data-headline]");
  let started = false, under = 0, on = false, frame = 0, last = 0, clock = 0, shownRide = 0;
  const api: Trail = { ride: 0, resize, dispose, running(next) { if (next === on) return; on = next; last = 0; if (on && !opts.still) frame = requestAnimationFrame(tick); else cancelAnimationFrame(frame); if (on && opts.still) draw(1); } };

  function place(p: number) {
    const m = ease(0, 0.13, p) * (1 - ease(0.88, 1, p)), t = rideAt(p), out = p > 0.5;
    const half = Math.tan((cam.fov * Math.PI) / 360), D = (L * (cam.aspect < 1 ? 0.56 : 0.5)) / (half * cam.aspect);
    // Side on, a little to the right, so that today is nearest. The end of the ride settles straight on.
    side.set(L * (out ? 0.5 : 0.66), H * (cam.aspect < 1 ? 0.4 : 0.85), D * (out ? 1.08 : 0.94)); sideAim.set(L * (out ? 0.5 : 0.475), H * (cam.aspect < 1 ? 0.5 : out ? 0.62 : 0.86), 0);
    // A narrow screen sees less of the road, so there the camera hangs back and rides higher.
    const tall = cam.aspect < 1, back = t - (tall ? 15 : 7.5) / L, front = t + (tall ? 15 : 11) / L, ahead = pick(road, front);
    eye.set(back * L, Math.max(pick(road, back), pick(road, t) - 1) + (tall ? 5.2 : 1.9), bend(clamp(back)) + 0.5); aim.set(front * L, ahead + 0.5, bend(clamp(front)));
    // The headline sits top left, so the start of the line stays under it. On a narrow screen it spans the width, so all of the line does.
    const drop = Math.max(0, (tall ? summit : crest) - sideAim.y - (1 - 2 * (under + 0.045)) * half * D) * (out ? 0.4 : 1); side.y += drop; sideAim.y += drop;
    pos.lerpVectors(side, eye, m); look.lerpVectors(sideAim, aim, m);
    pos.x += mouse.x * (1 - m) * L * 0.035 + mouse.x * m * 0.3; pos.y += mouse.y * ((1 - m) * H * 0.18 + m * 0.4);
    cam.position.copy(pos); cam.lookAt(look);
    shared.uRide.value = m; shared.uFog.value = 0.02 * m; shared.uHead.value = t; levelMat.opacity = 0.16 * (1 - m);
  }
  function draw(dt: number) {
    if (headline && api.ride < 0.005) { const r = box(), to = clamp((headline.getBoundingClientRect().bottom - r.top) / Math.max(1, r.height), 0, 0.78); under = under ? under + (to - under) * Math.min(1, dt * 6) : to; }
    shownRide = opts.still ? api.ride : shownRide + (api.ride - shownRide) * (1 - Math.exp(-dt * 7));
    mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 2.5); mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 2.5);
    place(shownRide); gl.render(scene, cam);
  }
  function tick(now: number) {
    if (!on) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now; clock += dt;
    shared.uTime.value = clock; shared.uDraw.value = Math.max(1 - (1 - clamp(clock / 2.4)) ** 3, api.ride > 0.02 ? 1 : 0);
    draw(dt); frame = requestAnimationFrame(tick);
  }
  function resize() {
    const r = box(); if (!r.width || !r.height) return;
    gl.setPixelRatio(Math.min(devicePixelRatio, opts.low ? 1.5 : 2)); gl.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix();
    shared.uPx.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / r.height;
    if (opts.still || (started && !on)) draw(1); started = true;
  }
  const move = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; mouse.tx = (e.clientX / innerWidth) * 2 - 1; mouse.ty = 1 - (e.clientY / innerHeight) * 2; };
  if (!opts.still) addEventListener("pointermove", move, { passive: true });
  function dispose() { on = false; cancelAnimationFrame(frame); removeEventListener("pointermove", move); ribbon.dispose(); quads.dispose(); level.dispose(); levelMat.dispose(); paint.dispose(); (lights.material as THREE.Material).dispose(); (wet.material as THREE.Material).dispose(); gl.dispose(); }
  resize();
  return api;
}
