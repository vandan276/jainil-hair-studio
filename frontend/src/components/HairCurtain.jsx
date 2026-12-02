import React, { useEffect, useRef } from "react";

// Deterministic noise so the hair looks the same on every load
const rand = (n) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
const mix = (a, b, t) => a + (b - a) * t;
const ease = (x) => x * x * (3 - 2 * x);
const SEGMENTS = 56;

export const HAIR_COLORS = [
  { id: "black", label: "Jet black", swatch: "#17151a", root: [0.02, 0.017, 0.022], sheen: [0.3, 0.3, 0.36] },
  { id: "espresso", label: "Espresso", swatch: "#4a2f20", root: [0.055, 0.033, 0.023], sheen: [0.58, 0.39, 0.27] },
  { id: "chestnut", label: "Chestnut", swatch: "#7a3f20", root: [0.12, 0.048, 0.024], sheen: [0.74, 0.4, 0.22] },
  { id: "copper", label: "Copper", swatch: "#b4582a", root: [0.22, 0.07, 0.025], sheen: [0.95, 0.5, 0.25] },
  { id: "honey", label: "Honey", swatch: "#c79a55", root: [0.27, 0.16, 0.065], sheen: [0.92, 0.72, 0.42] },
  { id: "silver", label: "Silver", swatch: "#b9babd", root: [0.2, 0.2, 0.215], sheen: [0.84, 0.85, 0.88] },
];

const VERTEX = `#version 300 es
layout(location=0) in vec2 aCorner;   // t along the strand, edge -1..1
layout(location=1) in vec4 aStrand;   // u, wave, phase, width
layout(location=2) in vec2 aLook;     // shade, length
layout(location=3) in float aBend;
uniform vec2 uSize;
uniform vec3 uGap;                    // root, mid, tip
uniform float uPart, uTime, uGrip, uCurl;
out float vT; out float vEdge; out float vShade; out float vCurl;

vec2 strand(float t) {
  float side = aStrand.x < 0. ? -1. : 1.;
  float d = abs(aStrand.x), cx = uSize.x * .5, H = uSize.y;
  float wave = aStrand.y, sway = sin(uTime * .8 + aStrand.z) * 7.;
  float rx = cx + side * mix(d, uGap.x + d, uPart) * cx;
  float mx = cx + side * mix(d, uGap.y + d * .6, uPart) * cx + wave + aBend * uGrip;
  float ex = cx + side * mix(d, uGap.z + d * .68, uPart) * cx - wave * .7 + aBend * .5;
  float mid = .5;
  float x;
  if (t < mid) {
    float s = t / mid, r = 1. - s;
    x = r*r*r*rx + 3.*r*r*s*rx + 3.*r*s*s*(mx + sway*.4 - wave*.5) + s*s*s*(mx + sway*.6);
  } else {
    float s = (t - mid) / mid, r = 1. - s;
    x = r*r*r*(mx + sway*.6) + 3.*r*r*s*(mx + sway*.8 + wave*.5) + 3.*r*s*s*(ex + aBend*.3 + sway) + s*s*s*(ex + sway*1.4);
  }
  float turn = t * (13. + 13. * uCurl) + (aStrand.x * 7. + aStrand.z * .14);
  x += sin(turn) * uCurl * 27. * smoothstep(.04, .4, t);
  return vec2(x, -12. + t * (H * aLook.y + 12.));
}
void main() {
  vec2 p = strand(aCorner.x);
  vec2 dir = strand(min(1., aCorner.x + .02)) - strand(max(0., aCorner.x - .02));
  vec2 n = normalize(vec2(dir.y, -dir.x));
  p += n * aCorner.y * aStrand.w * .5 * mix(1., .3, smoothstep(.72, 1., aCorner.x));
  vT = aCorner.x; vEdge = aCorner.y; vShade = aLook.x;
  vCurl = cos(aCorner.x * (13. + 13. * uCurl) + (aStrand.x * 7. + aStrand.z * .14)) * uCurl * smoothstep(.04, .4, aCorner.x);
  gl_Position = vec4(p.x / uSize.x * 2. - 1., 1. - p.y / uSize.y * 2., 0., 1.);
}`;

const FRAGMENT = `#version 300 es
precision mediump float;
in float vT; in float vEdge; in float vShade; in float vCurl;
uniform vec3 uRoot, uSheen;
uniform float uCurlMix;
out vec4 color;
void main() {
  vec3 root = uRoot * mix(.4, 1.5, vShade);
  vec3 sheen = mix(uRoot * 1.6, uSheen, .12 + .88 * vShade);
  float band = exp(-pow((vT - .4) / .13, 2.)) + .6 * exp(-pow((vT - .8) / .13, 2.));
  band = mix(band, .5 + .5 * vCurl, abs(uCurlMix));
  vec3 c = mix(root, sheen, clamp(band, 0., 1.));
  c *= 1. - .45 * vEdge * vEdge;      // round each strand
  color = vec4(c, 1.);
}`;

function createProgram(gl) {
  const program = gl.createProgram();
  [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]].forEach(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  });
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

function growStrands(width, hanging) {
  const make = (count, seed, under) =>
    Array.from({ length: count }, (_, i) => {
      const n = i + seed;
      const u = ((i + rand(n)) / count) * 2.2 - 1.1; // across the width
      const lock = Math.floor((u + 1.1) * 15);
      return {
        u,
        z: rand(n + 900),
        wave: ((rand(lock + 50) - 0.5) * 40 + (rand(n + 300) - 0.5) * 22) * (under ? 0.15 : 1),
        phase: under ? u * 2 : rand(lock + 7) * 6.28 + rand(n) * 0.7,
        width: under ? 20 : 1.4 + rand(n + 60) * 2.4,
        shade: under ? 0 : Math.min(1, rand(n + 20) * 0.6 + rand(lock + 11) * 0.5),
        length: hanging ? 0.62 + 0.3 * Math.sqrt(1 - Math.min(1, u * u)) + rand(n + 5) * 0.12 : 1.04 + rand(n + 5) * 0.12,
        bend: 0,
        v: 0,
      };
    });
  const top = make(hanging ? Math.round(Math.max(900, width * 1.9)) : Math.round(Math.min(1300, Math.max(420, width * 0.85))), 0, false);
  // a dense, dark underlayer so no light leaks between locks
  const under = make(Math.round(Math.max(60, width / 8)), 5000, true);
  if (hanging) return top.map((s) => ({ ...s, u: s.u * 0.72, wave: s.wave * 0.45 })).sort((a, b) => a.z - b.z);
  return [...under, ...top.sort((a, b) => a.z - b.z)];
}

/**
 * Live hair. By default a full curtain that parts as the tall `sectionRef` track scrolls;
 * with `hanging`, a loose length of hair that never parts. `look` is { color, curl, density }.
 */
export default function HairCurtain({ sectionRef, look, hanging = false }) {
  const canvasRef = useRef(null);
  const lookRef = useRef(look);
  lookRef.current = look;
  const redrawRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const section = sectionRef.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const gl = canvas.getContext("webgl2", { antialias: true, premultipliedAlpha: true });
    const program = gl && createProgram(gl);
    let W = 1, H = 1, strands = [], bends = new Float32Array(0), frame = 0, part = 0, visible = true, u = {};
    let bendBuffer = null, strandBuffer = null, builtWidth = 0;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0, on: 0, target: 0, vx: 0 };
    const now = { root: [...lookRef.current.color.root], sheen: [...lookRef.current.color.sheen], curl: lookRef.current.curl, density: lookRef.current.density };
    let last = 0;

    if (program) {
      gl.useProgram(program);
      ["uSize", "uGap", "uPart", "uTime", "uGrip", "uCurl", "uCurlMix", "uRoot", "uSheen"].forEach((k) => { u[k] = gl.getUniformLocation(program, k); });
      const corners = [];
      for (let i = 0; i <= SEGMENTS; i++) corners.push(i / SEGMENTS, -1, i / SEGMENTS, 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      strandBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, strandBuffer);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0);
      gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16);
      gl.vertexAttribDivisor(2, 1);
      bendBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, bendBuffer);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(3, 1);
    }

    const build = () => {
      W = canvas.clientWidth || 1;
      H = canvas.clientHeight || 1;
      if (!program) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (builtWidth === W) return;
      builtWidth = W;
      strands = growStrands(W, hanging);
      bends = new Float32Array(strands.length);
      gl.bindBuffer(gl.ARRAY_BUFFER, strandBuffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array(strands.flatMap((s) => [s.u, s.wave, s.phase, s.width, s.shade, s.length])),
        gl.STATIC_DRAW
      );
    };

    const scrollProgress = () => {
      const r = section.getBoundingClientRect();
      const track = r.height - window.innerHeight;
      return track > 0 ? Math.min(1, Math.max(0, -r.top / track)) : 0;
    };

    const draw = (time) => {
      // everything eases by elapsed time, so it feels the same at 60 or 120 Hz
      const elapsed = Math.min(0.5, Math.max(0.001, (time - last) / 1000));
      const dt = Math.min(0.05, elapsed); // keeps the springs stable on slow frames
      last = time;
      const k = dt * 60;
      const ease01 = (speed) => (still ? 1 : 1 - Math.exp(-elapsed * speed));

      const want = lookRef.current;
      const c = ease01(3.5);
      for (let i = 0; i < 3; i++) {
        now.root[i] = mix(now.root[i], want.color.root[i], c);
        now.sheen[i] = mix(now.sheen[i], want.color.sheen[i], c);
      }
      now.curl = mix(now.curl, want.curl, c);
      now.density = mix(now.density, want.density, c);

      if (!hanging) {
        const goal = still ? 1 : Math.min(1, scrollProgress() / 0.8);
        part = mix(part, goal, ease01(5));
        if (Math.abs(part - goal) < 0.0004) part = goal;
        section.style.setProperty("--part", part.toFixed(4));
      }
      if (!program) return;

      const px = pointer.x;
      pointer.x = mix(pointer.x, pointer.tx, ease01(14));
      pointer.y = mix(pointer.y, pointer.ty, ease01(14));
      pointer.on = mix(pointer.on, pointer.target, ease01(6));
      const speed = Math.max(-26, Math.min(26, (pointer.x - px) / k));

      const p = ease(part);
      const narrow = W < 800;
      const gap = narrow ? [0.1, 0.74, 0.92] : [0.07, 0.43, 0.36];
      const reach = narrow ? 80 : 130;
      const damp = Math.pow(0.9, k);
      strands.forEach((s, i) => {
        const d = Math.abs(s.u);
        const x = W / 2 + (s.u < 0 ? -1 : 1) * mix(d, gap[1] + d * 0.6, p) * (W / 2) + s.wave;
        // the pointer combs the hair aside, with a soft gaussian falloff
        const away = x - pointer.x;
        const pull = pointer.on * Math.exp((-away * away) / (reach * reach));
        const push = Math.tanh(away / 26) * pull * 2 + speed * pull * 0.09;
        s.v = (s.v + (push - s.bend * 0.024) * k) * damp;
        s.bend += s.v * k;
        bends[i] = s.bend;
      });

      gl.bindBuffer(gl.ARRAY_BUFFER, bendBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, bends, gl.DYNAMIC_DRAW);
      gl.uniform2f(u.uSize, W, H);
      gl.uniform3f(u.uGap, gap[0], gap[1], gap[2]);
      gl.uniform1f(u.uPart, p);
      gl.uniform1f(u.uTime, still ? 0 : time / 1000);
      gl.uniform1f(u.uGrip, 0.4 + 0.6 * Math.min(1, Math.max(0, pointer.y / H)));
      gl.uniform1f(u.uCurl, now.curl);
      gl.uniform1f(u.uCurlMix, now.curl * 0.75);
      gl.uniform3fv(u.uRoot, now.root);
      gl.uniform3fv(u.uSheen, now.sheen);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const shown = hanging ? Math.round(strands.length * Math.min(1, now.density)) : strands.length;
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2, shown);
    };

    const loop = (time) => {
      draw(time);
      frame = visible && !still ? requestAnimationFrame(loop) : 0;
    };

    const onMove = (e) => {
      const r = canvas.getBoundingClientRect();
      pointer.tx = e.clientX - r.left;
      pointer.ty = e.clientY - r.top;
      if (pointer.target === 0 && pointer.on < 0.05) {
        pointer.x = pointer.tx;
        pointer.y = pointer.ty;
      }
      pointer.target = 1;
    };
    const onLeave = () => { pointer.target = 0; };

    redrawRef.current = still ? () => draw(performance.now()) : null;
    build();
    const ro = new ResizeObserver(() => { build(); draw(performance.now()); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && still) draw(performance.now());
      else if (visible && !frame) frame = requestAnimationFrame(loop);
    });
    io.observe(section);
    section.addEventListener("pointermove", onMove);
    section.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      section.removeEventListener("pointermove", onMove);
      section.removeEventListener("pointerleave", onLeave);
    };
  }, [sectionRef, hanging]);

  // With reduced motion there is no loop, so repaint when the look changes
  useEffect(() => { redrawRef.current?.(); }, [look]);

  return <canvas ref={canvasRef} className="jl-curtain" aria-hidden="true" />;
}
