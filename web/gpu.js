// Draws what the core lists: boxes and quarter rings as instances, then text from a texture that
// holds words the browser has drawn once.

const BOX_VERTEX = `#version 300 es
layout(location=0) in vec4 a;
layout(location=1) in vec4 b;
uniform vec2 view;
uniform vec2 shift;
uniform vec4 palette[128];
flat out vec4 fill;
flat out vec4 stroke;
flat out vec4 geo;
flat out int shape;
flat out float opacity;
out vec2 p;
void main() {
  int code = int(b.y + 0.5);
  int style = code % 64;
  shape = code / 64;
  fill = palette[style * 2];
  stroke = palette[style * 2 + 1];
  geo = vec4(a.zw, min(b.x, min(a.z, a.w) * (shape == 0 ? 0.5 : 1.0)), b.w);
  opacity = b.z;
  float pad = shape == 0 ? 1.0 : 0.0;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  p = corner * (a.zw + pad * 2.0) - pad;
  vec2 at = (a.xy + shift + p) / view * 2.0 - 1.0;
  gl_Position = vec4(at.x, -at.y, 0.0, 1.0);
}`;

const BOX_FRAGMENT = `#version 300 es
precision highp float;
flat in vec4 fill;
flat in vec4 stroke;
flat in vec4 geo;
flat in int shape;
flat in float opacity;
in vec2 p;
out vec4 color;
void main() {
  if (shape == 0) {
    vec2 half_size = geo.xy * 0.5;
    vec2 q = abs(p - half_size) - half_size + geo.z;
    float d = min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - geo.z;
    float cover = clamp(0.5 - d, 0.0, 1.0);
    vec4 c = fill;
    if (geo.w > 0.0) c = mix(stroke, fill, clamp(0.5 - (d + geo.w), 0.0, 1.0));
    color = c * cover * opacity;
  } else {
    vec2 center = shape == 1 ? vec2(0.0, geo.y) : vec2(geo.x, 0.0);
    float d = abs(length(p - center) - geo.z);
    color = fill * clamp(0.5 + geo.w * 0.5 - d, 0.0, 1.0) * opacity;
  }
}`;

const TEXT_VERTEX = `#version 300 es
layout(location=0) in vec4 a;
layout(location=1) in vec4 b;
layout(location=2) in vec2 c;
uniform vec2 view;
out vec3 uv;
flat out float opacity;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 at = (a.xy + corner * a.zw) / view * 2.0 - 1.0;
  gl_Position = vec4(at.x, -at.y, 0.0, 1.0);
  uv = vec3((b.xy + corner * b.zw) / 2048.0, c.x);
  opacity = c.y;
}`;

const TEXT_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray words;
in vec3 uv;
flat in float opacity;
out vec4 color;
void main() { color = texture(words, uv) * opacity; }`;

export const PAGE = 2048;
export const PAGES = 5;

export class Gpu {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', desynchronized: false });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    this.canvas = canvas;
    this.build();
  }

  build() {
    const gl = this.gl;
    this.box = this.program(BOX_VERTEX, BOX_FRAGMENT, ['view', 'shift', 'palette']);
    this.word = this.program(TEXT_VERTEX, TEXT_FRAGMENT, ['view', 'words']);
    this.boxes = this.instances([4, 4]);
    this.small = this.instances([4, 4]);
    this.text = this.instances([4, 4, 2]);
    this.words = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.words);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, PAGE, PAGE, PAGES);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  program(vertex, fragment, names) {
    const gl = this.gl;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
    const at = {};
    for (const name of names) at[name] = gl.getUniformLocation(program, name);
    return { program, at };
  }

  instances(sizes) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = sizes.reduce((a, b) => a + b) * 4;
    let at = 0;
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, at);
      gl.vertexAttribDivisor(i, 1);
      at += size * 4;
    });
    return { vao, buffer, room: 0, count: 0 };
  }

  fill(set, data, count) {
    const gl = this.gl;
    set.count = count;
    if (!count) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, set.buffer);
    if (data.byteLength > set.room) {
      set.room = Math.ceil(data.byteLength * 1.5);
      gl.bufferData(gl.ARRAY_BUFFER, set.room, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
  }

  setTheme(ground, palette) {
    this.ground = ground;
    this.palette = palette;
  }

  begin(w, h, ground = this.ground) {
    const gl = this.gl;
    this.w = w;
    this.h = h;
    gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(ground[0], ground[1], ground[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  drawBoxes(set, x = 0, y = 0) {
    if (!set.count) return;
    const gl = this.gl;
    gl.useProgram(this.box.program);
    gl.uniform2f(this.box.at.view, this.w, this.h);
    gl.uniform2f(this.box.at.shift, x, y);
    gl.uniform4fv(this.box.at.palette, this.palette);
    gl.bindVertexArray(set.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, set.count);
  }

  drawText() {
    if (!this.text.count) return;
    const gl = this.gl;
    gl.useProgram(this.word.program);
    gl.uniform2f(this.word.at.view, this.w, this.h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.words);
    gl.uniform1i(this.word.at.words, 0);
    gl.bindVertexArray(this.text.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.text.count);
  }

  // Copies columns x0..x1 of the strip canvas to a page of the word texture.
  upload(strip, page, x0, y, w, h) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.words);
    const image = strip.getContext('2d').getImageData(x0, 0, w, h);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, x0, y, page, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, image);
  }

  // Draws off screen and reads the pixels back, for picture files.
  tile(w, h, paint) {
    const gl = this.gl;
    const target = gl.createFramebuffer();
    const store = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, store);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, store);
    const pixels = new Uint8ClampedArray(w * h * 4);
    try {
      paint();
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(target);
      gl.deleteRenderbuffer(store);
    }
    // GL rows run upwards.
    const line = new Uint8ClampedArray(w * 4);
    for (let a = 0, b = h - 1; a < b; a++, b--) {
      line.set(pixels.subarray(a * w * 4, (a + 1) * w * 4));
      pixels.copyWithin(a * w * 4, b * w * 4, (b + 1) * w * 4);
      pixels.set(line, b * w * 4);
    }
    return new ImageData(pixels, w, h);
  }
}
