// Renderer WebGL2: teren, przekrój boczny i woda. Bez bibliotek.
export const SCALE = 0.62, BASE = -0.07;
const COMMON = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D tex, tex0; uniform float morph; uniform vec3 sun, sunCol, eye; uniform vec3 pal[8]; uniform float sea, grow, lines, texel;
vec2 uv(vec2 p){ return (p*.5+.5)*(1.-texel)+texel*.5; }
// Teren jest zawsze mieszanką poprzedniego i nowego kształtu.
vec4 land(vec2 p){ vec2 q=uv(p); return mix(textureLod(tex0,q,0.),textureLod(tex,q,0.),morph); }
float shade(vec3 p){ // miękki cień: marsz w stronę słońca po mapie wysokości
  float s=1.; vec3 d=sun*.014;
  for(int i=1;i<56;i++){ vec3 q=p+d*float(i)*(1.+float(i)*.02); if(abs(q.x)>1.||abs(q.z)>1.||q.y>${SCALE.toFixed(3)}) break;
    float g=max(land(q.xz).r,sea)*${SCALE.toFixed(3)}*grow; s=min(s,.5+(q.y-g)*90./float(i)+.35); if(s<=0.) return 0.; }
  return clamp(s,0.,1.); }
`;
const VS = `#version 300 es
in vec4 a; in float h0; in float h1; uniform mat4 mvp; uniform float grow, morph; out vec3 pos; out float h; out float side;
void main(){ h=a.y<-.5?-1.:mix(h0,h1,morph); side=a.w; pos=vec3(a.x, a.y<-.5 ? ${BASE.toFixed(3)} : h*${SCALE.toFixed(3)}*grow, a.z); gl_Position=mvp*vec4(pos,1.); }`;
const LAND = COMMON + `in vec3 pos; in float h; in float side; out vec4 o;
void main(){
  if(side>.5){ float y=(pos.y-(${BASE.toFixed(3)}))/.05; vec3 c=mix(pal[4]*.62,pal[4]*.8,step(.5,fract(y*.8))); vec3 n=side<1.5?vec3(1,0,0):vec3(0,0,1); o=vec4(c*(.72+.28*abs(dot(n,normalize(sun*vec3(1,0,1)+1e-4)))),1.); return; }
  vec4 t=land(pos.xz); vec3 n=normalize(vec3(-t.g*grow,1.,-t.b*grow));
  float e=clamp((h-sea)/(1.-sea+1e-4),0.,1.);
  vec3 c=mix(pal[0],pal[1],smoothstep(.02,.3,e)); c=mix(c,pal[2],smoothstep(.28,.62,e)); c=mix(c,pal[3],smoothstep(.66,.86,e));
  c=mix(c,pal[4],smoothstep(.42,.85,1.-n.y)*.75);
  if(h>sea) c=mix(c,pal[5],smoothstep(.02,.4,t.a)*(1.-smoothstep(.5,.75,e))*.9);
  else c=mix(pal[1],pal[6],clamp((sea-h)*5.,0.,1.));
  float m=(h-sea)*48., w=fwidth(m), l=1.-smoothstep(w*.7,w*1.7,abs(fract(m-.5)-.5));
  float M=m/5., W=fwidth(M), L=1.-smoothstep(W*.8,W*1.8,abs(fract(M-.5)-.5));
  c=mix(c,pal[7],lines*step(sea,h)*max(l*.26*(1.-smoothstep(.35,.8,w)),L*.5*(1.-smoothstep(.35,.8,W))));
  float d=max(dot(n,sun),0.)*shade(pos+n*.006);
  o=vec4(c*(vec3(.5,.54,.6)+sunCol*d*.72),1.); }`;
const WATER = COMMON + `in vec3 pos; in float h; in float side; out vec4 o;
void main(){ float d=side>.5?.25:sea-land(pos.xz).r; if(side<.5&&d<0.) discard;
  vec3 c=mix(pal[5],pal[6],1.-exp(-d*9.)); float s=side>.5?.8:.55+.45*shade(vec3(pos.x,pos.y+.004,pos.z));
  vec3 v=normalize(eye-pos), r=reflect(-sun,vec3(0,1,0)); float g=side>.5?0.:pow(max(dot(r,v),0.),60.)*.5;
  float shore=side>.5?0.:1.-smoothstep(.0,.012,d);
  o=vec4(mix(c*(vec3(.55)+sunCol*.45*s),vec3(1),shore*.45)+g*sunCol,mix(.72,.95,1.-exp(-d*8.))); }`;

export class Renderer {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl) throw new Error('brak WebGL2');
    this.canvas = canvas; this.land = this.program(LAND); this.water = this.program(WATER);
    this.tex = [gl.createTexture(), gl.createTexture()]; this.n = 0; this.meshes = {};
    gl.enable(gl.DEPTH_TEST); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  program(fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
    ['a', 'h0', 'h1'].forEach((k, i) => gl.bindAttribLocation(p, i, k)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  mesh(name, data, index) {
    const gl = this.gl, m = this.meshes[name] ??= { vao: gl.createVertexArray(), vb: gl.createBuffer(), ib: gl.createBuffer(), h: [gl.createBuffer(), gl.createBuffer()] };
    gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); m.count = index.length;
    m.h.forEach((b, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 1, gl.FLOAT, false, 0, 0); }); gl.bindVertexArray(null);
  }
  heights(name, which, data) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.meshes[name].h[which]); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); }
  /** Ściany boczne z linii punktów (x, y, z); dół ma y = -1, co shader zamienia na podstawę. */
  walls(name, n, height, inset = 1, extra = null) {
    const v = [], ix = [], P = i => (i / (n - 1) * 2 - 1) * inset;
    const strip = (f, side) => { const s = v.length / 4; for (let i = 0; i < n; i++) { const [x, z, h] = f(i); v.push(x, h, z, side, x, -1, z, side); if (i < n - 1) { const k = s + i * 2; ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } } };
    strip(i => [P(i), -inset, height(i, 0)], 2); strip(i => [P(i), inset, height(i, n - 1)], 2); strip(i => [-inset, P(i), height(0, i)], 1); strip(i => [inset, P(i), height(n - 1, i)], 1);
    if (extra) { const s = v.length / 4; v.push(-inset, extra, -inset, 0, inset, extra, -inset, 0, -inset, extra, inset, 0, inset, extra, inset, 0); ix.push(s, s + 1, s + 2, s + 2, s + 1, s + 3); }
    this.mesh(name, new Float32Array(v), new Uint32Array(ix));
    const own = Float32Array.from({ length: v.length / 4 }, (_, i) => v[i * 4 + 1]); this.heights(name, 0, own); this.heights(name, 1, own);
  }
  /** Siatka powstaje tylko raz. Później zmieniają się same wysokości. */
  grid(n) {
    const v = new Float32Array(n * n * 4), ix = new Uint32Array((n - 1) ** 2 * 6);
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) { v[i] = x / (n - 1) * 2 - 1; v[i + 2] = y / (n - 1) * 2 - 1; }
    for (let y = 0, o = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++, o += 6) { const a = y * n + x; ix[o] = a; ix[o + 1] = ix[o + 4] = a + n; ix[o + 2] = ix[o + 3] = a + 1; ix[o + 5] = a + n + 1; }
    this.mesh('land', v, ix); this.walls('side', n, () => 0); this.n = n;
    this.rim = []; const add = f => { for (let i = 0; i < n; i++) this.rim.push(f(i), -1); };
    add(i => i); add(i => (n - 1) * n + i); add(i => i * n); add(i => i * n + n - 1); // ta sama kolejność co w walls()
  }
  /** Dane kształtu: wysokość, dwa nachylenia i rzeki w jednej teksturze. */
  pack({ h, flow, n }) {
    const t = new Float32Array(n * n * 4), k = SCALE * (n - 1) / 4;
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const o = i * 4; t[o] = h[i];
      t[o + 1] = (h[x < n - 1 ? i + 1 : i] - h[x ? i - 1 : i]) * k; t[o + 2] = (h[y < n - 1 ? i + n : i] - h[y ? i - n : i]) * k; t[o + 3] = flow[i];
    }
    return t;
  }
  upload(which, t) {
    const gl = this.gl, n = this.n, h = new Float32Array(n * n); for (let i = 0; i < h.length; i++) h[i] = t[i * 4];
    this.heights('land', which, h); this.heights('side', which, Float32Array.from(this.rim, i => i < 0 ? -1 : h[i]));
    gl.activeTexture(gl.TEXTURE0 + which); gl.bindTexture(gl.TEXTURE_2D, this.tex[which]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, n, 0, gl.RGBA, gl.FLOAT, t);
    for (const [p, q] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, q);
  }
  /** Nowy kształt. morph mówi, jak daleko zaszło poprzednie przejście, żeby nowe zaczęło się dokładnie od tego, co widać. */
  setTerrain(terrain, morph = 1) {
    if (!this.n) this.grid(terrain.n);
    const next = this.pack(terrain);
    if (this.now) { if (morph < 1) for (let i = 0; i < next.length; i++) this.now[i] = this.was[i] + (this.now[i] - this.was[i]) * morph; this.was = this.now; } else this.was = next;
    this.now = next; this.upload(0, this.was); this.upload(1, this.now);
  }
  draw(cam, s) {
    const { gl, canvas } = this, d = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(...s.bg, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!this.n) return;
    if (this.seaMesh !== s.sea && s.sea > 0) { this.walls('water', 2, () => s.sea, 0.9985, s.sea); this.seaMesh = s.sea; }
    const pass = (pr, list) => {
      gl.useProgram(pr.p); const u = pr.u;
      gl.uniformMatrix4fv(u.mvp, false, cam.mvp); gl.uniform3fv(u.sun, s.sun); gl.uniform3fv(u.sunCol, s.sunCol); gl.uniform3fv(u.pal, s.pal); gl.uniform3fv(u.eye ?? null, cam.eye);
      gl.uniform1i(u.tex0, 0); gl.uniform1i(u.tex, 1); gl.uniform1f(u.morph, s.morph); gl.uniform1f(u.sea, s.sea); gl.uniform1f(u.grow, s.grow); gl.uniform1f(u.lines ?? null, s.lines); gl.uniform1f(u.texel, 1 / this.n);
      for (const m of list) { gl.bindVertexArray(this.meshes[m].vao); gl.drawElements(gl.TRIANGLES, this.meshes[m].count, gl.UNSIGNED_INT, 0); }
    };
    gl.disable(gl.BLEND); pass(this.land, ['land', 'side']);
    if (s.sea > 0) { gl.enable(gl.BLEND); pass(this.water, ['water']); }
  }
}

export function camera(yaw, pitch, dist, aspect, target) {
  const eye = [target[0] + Math.sin(yaw) * Math.cos(pitch) * dist, target[1] + Math.sin(pitch) * dist, target[2] + Math.cos(yaw) * Math.cos(pitch) * dist];
  const z = [eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]].map(v => v / dist), x = [Math.cos(yaw), 0, -Math.sin(yaw)], y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const dot = a => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]), f = 1 / Math.tan(0.3), N = 0.05, F = 20, A = (F + N) / (N - F), B = 2 * F * N / (N - F);
  const V = [x, y, z].map(a => [...a, dot(a)]), sx = f / aspect, m = new Float32Array(16);
  for (let c = 0; c < 4; c++) { m[c * 4] = V[0][c] * sx; m[c * 4 + 1] = V[1][c] * f; m[c * 4 + 2] = V[2][c] * A + (c === 3 ? B : 0); m[c * 4 + 3] = -V[2][c]; }
  return { mvp: m, eye, project: p => { const q = [0, 1, 3].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]); return [q[0] / q[2] * 0.5 + 0.5, 0.5 - q[1] / q[2] * 0.5]; } };
}
