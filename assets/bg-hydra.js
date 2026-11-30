/*
 * Background after the Hydra example sketch "Flor de Fuego"
 * (by Flor de Fuego, https://flordefuego.github.io/ — from the example gallery
 * of Hydra, the live-coding video synth by Olivia Jack, https://hydra.ojack.xyz):
 *
 *   osc(30,0.01,1)
 *   .mult(osc(20,-0.1,1).modulate(noise(3,1)).rotate(0.7))
 *   .posterize([3,10,2].fast(0.5).smooth(1))
 *   .modulateRotate(o0,()=>mouse.x*0.003)
 *   .out()
 *
 * Re-implemented in plain WebGL (no hydra-synth dependency) with Hydra's own
 * definitions of osc, noise, modulate, rotate, mult, posterize and
 * modulateRotate, including the o0 feedback loop (two ping-pong framebuffers).
 * A second pass maps the result onto the page's paper colour (black becomes
 * paper, colours become soft tints) so text in front stays readable. Tuning knobs are in CONFIG.
 */
(function () {
  'use strict';

  var CONFIG = {
    tint: 0.30,        // how strongly the colours show over the paper (0 = plain paper, 1 = raw Hydra colours).
                       // Black areas always become paper, so only the colour bands tint the page
    zoom: 0.5,         // <1 enlarges the shapes: 0.5 gives roughly 2–3 bands across instead of 5–6
    speed: 1 / 3,      // time scale: 1/3 runs everything three times slower than the original sketch
    resolution: 0.5,   // render scale relative to the screen (lower = softer and cheaper)
    mouseFactor: 0.003 // the sketch's mouse.x multiplier
  };

  var canvas = document.createElement('canvas');
  canvas.id = 'bg-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;';
  document.body.insertBefore(canvas, document.body.firstChild);

  var gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
  var css = getComputedStyle(document.documentElement);
  var paperHex = (css.getPropertyValue('--paper') || '#F5F6F3').trim();
  if (!gl) { canvas.style.background = paperHex; return; }

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function hexToVec(hex) {
    var m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex) || [0, 'f5', 'f6', 'f3'];
    return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255];
  }
  var PAPER = hexToVec(paperHex);

  var VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';

  // Hydra's GLSL for the functions used by the sketch (noise is Ashima's 3D simplex, as in Hydra).
  var SKETCH = [
    'precision highp float;',
    'uniform vec2 resolution; uniform float time; uniform float bins; uniform float rotMult; uniform float zoom;',
    'uniform sampler2D o0;',
    'vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}',
    'vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}',
    'vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}',
    'vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}',
    'float snoise(vec3 v){',
    '  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);',
    '  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);',
    '  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);',
    '  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;',
    '  i=mod289(i);',
    '  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));',
    '  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;',
    '  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);',
    '  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);',
    '  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);',
    '  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));',
    '  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;',
    '  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);',
    '  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));',
    '  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;',
    '  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;',
    '  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));',
    '}',
    'vec4 osc(vec2 st,float freq,float sync,float offset){',
    '  float r=sin((st.x-offset/freq+time*sync)*freq)*0.5+0.5;',
    '  float g=sin((st.x+time*sync)*freq)*0.5+0.5;',
    '  float b=sin((st.x+offset/freq+time*sync)*freq)*0.5+0.5;',
    '  return vec4(r,g,b,1.0);',
    '}',
    'vec4 noise(vec2 st,float scale,float offset){ return vec4(vec3(snoise(vec3(st*scale,offset*time))),1.0); }',
    'vec2 rotate(vec2 st,float ang){ vec2 xy=st-0.5; xy=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*xy; return xy+0.5; }',
    'vec4 posterize(vec4 c,float b,float gamma){',
    '  vec4 c2=pow(c,vec4(gamma)); c2*=vec4(b); c2=floor(c2); c2/=vec4(b); c2=pow(c2,vec4(1.0/gamma));',
    '  return vec4(c2.xyz,c.a);',
    '}',
    'void main(){',
    '  vec2 st=gl_FragCoord.xy/resolution;',
    // .modulateRotate(o0, mouse.x*0.003): rotate by the previous frame's red channel
    '  vec4 fb=texture2D(o0,st);',
    '  vec2 st1=rotate(st,fb.x*rotMult);',
    // zoom in on the generated pattern (bigger shapes); the feedback is still read at screen coordinates
    '  st1=(st1-0.5)*zoom+0.5;',
    // osc(30,0.01,1)
    '  vec4 a=osc(st1,30.0,0.01,1.0);',
    // .mult(osc(20,-0.1,1).modulate(noise(3,1)).rotate(0.7))
    '  vec2 sr=rotate(st1,0.7);',
    '  vec2 sm=sr+noise(sr,3.0,1.0).xy*0.1;',
    '  vec4 b=osc(sm,20.0,-0.1,1.0);',
    '  vec4 c=a*b;',
    // .posterize([3,10,2].fast(0.5).smooth(1))
    '  gl_FragColor=posterize(c,bins,0.6);',
    '}'
  ].join('\n');

  var DISPLAY = [
    'precision mediump float;',
    'uniform vec2 resolution; uniform sampler2D src; uniform vec3 paper; uniform float tint;',
    'void main(){',
    '  vec3 c=texture2D(src,gl_FragCoord.xy/resolution).rgb;',
    '  float k=tint*max(c.r,max(c.g,c.b));',
    '  gl_FragColor=vec4(mix(paper,c,k),1.0);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(fsrc) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  var sketchProg, displayProg;
  try { sketchProg = program(SKETCH); displayProg = program(DISPLAY); }
  catch (e) { canvas.style.background = paperHex; return; }

  var quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  function bindQuad(p) {
    var loc = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  // Ping-pong targets for the o0 feedback.
  var targets = [], RW = 1, RH = 1;
  function makeTarget(w, h) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex: tex, fb: fb };
  }
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
    canvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
    RW = Math.max(1, Math.round(window.innerWidth * CONFIG.resolution));
    RH = Math.max(1, Math.round(window.innerHeight * CONFIG.resolution));
    targets.forEach(function (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); });
    targets = [makeTarget(RW, RH), makeTarget(RW, RH)];
  }
  window.addEventListener('resize', resize);
  resize();

  // Hydra's mouse.x is the pointer's x in CSS pixels.
  var mouseX = 0;
  window.addEventListener('mousemove', function (e) { mouseX = e.clientX; }, { passive: true });
  window.addEventListener('touchmove', function (e) {
    if (e.touches && e.touches[0]) mouseX = e.touches[0].clientX;
  }, { passive: true });

  // [3,10,2].fast(0.5).smooth(1) at Hydra's default 30 bpm: each value holds 4 s,
  // easing linearly into the next.
  var BINS = [3, 10, 2];
  function bins(t) {
    var pos = t * 0.5 * (30 / 60), i = Math.floor(pos), f = pos - i;
    var a = BINS[i % BINS.length], b = BINS[(i + 1) % BINS.length];
    return a + (b - a) * f;
  }

  var U = {
    s: ['resolution', 'time', 'bins', 'rotMult', 'zoom', 'o0'].reduce(function (o, n) { o[n] = gl.getUniformLocation(sketchProg, n); return o; }, {}),
    d: ['resolution', 'src', 'paper', 'tint'].reduce(function (o, n) { o[n] = gl.getUniformLocation(displayProg, n); return o; }, {})
  };

  var start = performance.now(), cur = 0;
  function frame(now) {
    var t = (now - start) / 1000 * CONFIG.speed;
    var read = targets[cur], write = targets[1 - cur];

    gl.useProgram(sketchProg); bindQuad(sketchProg);
    gl.bindFramebuffer(gl.FRAMEBUFFER, write.fb);
    gl.viewport(0, 0, RW, RH);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, read.tex);
    gl.uniform1i(U.s.o0, 0);
    gl.uniform2f(U.s.resolution, RW, RH);
    gl.uniform1f(U.s.time, t);
    gl.uniform1f(U.s.bins, bins(t));
    gl.uniform1f(U.s.rotMult, mouseX * CONFIG.mouseFactor);
    gl.uniform1f(U.s.zoom, CONFIG.zoom);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.useProgram(displayProg); bindQuad(displayProg);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindTexture(gl.TEXTURE_2D, write.tex);
    gl.uniform1i(U.d.src, 0);
    gl.uniform2f(U.d.resolution, canvas.width, canvas.height);
    gl.uniform3f(U.d.paper, PAPER[0], PAPER[1], PAPER[2]);
    gl.uniform1f(U.d.tint, CONFIG.tint);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    cur = 1 - cur;
    if (!reduced) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
