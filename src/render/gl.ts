/** Thin WebGL2 helpers: programs with cached uniform locations, textures, render targets. */

export class Program {
  readonly prog: WebGLProgram
  private locs = new Map<string, WebGLUniformLocation | null>()

  constructor(private gl: WebGL2RenderingContext, vs: string, fs: string) {
    const v = compile(gl, gl.VERTEX_SHADER, vs)
    const f = compile(gl, gl.FRAGMENT_SHADER, fs)
    const p = gl.createProgram()
    if (!p) throw new Error('createProgram failed')
    gl.attachShader(p, v)
    gl.attachShader(p, f)
    gl.bindAttribLocation(p, 0, 'aPos')
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      const log = gl.getProgramInfoLog(p)
      throw new Error('program link failed: ' + log)
    }
    gl.deleteShader(v)
    gl.deleteShader(f)
    this.prog = p
  }

  use(): void { this.gl.useProgram(this.prog) }

  loc(name: string): WebGLUniformLocation | null {
    let l = this.locs.get(name)
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.prog, name)
      this.locs.set(name, l)
    }
    return l
  }

  f1(n: string, v: number): void { this.gl.uniform1f(this.loc(n), v) }
  f2(n: string, a: number, b: number): void { this.gl.uniform2f(this.loc(n), a, b) }
  f3(n: string, a: number, b: number, c: number): void { this.gl.uniform3f(this.loc(n), a, b, c) }
  f4(n: string, a: number, b: number, c: number, d: number): void { this.gl.uniform4f(this.loc(n), a, b, c, d) }
  i1(n: string, v: number): void { this.gl.uniform1i(this.loc(n), v) }
  /** vec4 array uniform (name of the array, e.g. 'uLRect') */
  f4v(n: string, v: Float32Array): void { this.gl.uniform4fv(this.loc(n), v) }
  /** mat3 uniform from a ROW-major 3×3 (transposed here: WebGL takes column-major and no transpose flag) */
  m3(n: string, r: ArrayLike<number>): void {
    this.gl.uniformMatrix3fv(this.loc(n), false, [r[0]!, r[3]!, r[6]!, r[1]!, r[4]!, r[7]!, r[2]!, r[5]!, r[8]!])
  }

  dispose(): void { this.gl.deleteProgram(this.prog) }
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)
  if (!s) throw new Error('createShader failed')
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const log = gl.getShaderInfoLog(s)
    gl.deleteShader(s)
    throw new Error('shader compile failed: ' + log)
  }
  return s
}

export function createTexture(gl: WebGL2RenderingContext, filter: number = gl.LINEAR): WebGLTexture {
  const t = gl.createTexture()
  if (!t) throw new Error('createTexture failed')
  gl.bindTexture(gl.TEXTURE_2D, t)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return t
}

/** 1×1 texture of a solid colour (RGBA bytes) */
export function solidTexture(gl: WebGL2RenderingContext, rgba: [number, number, number, number]): WebGLTexture {
  const t = createTexture(gl, gl.NEAREST)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba))
  return t
}

export class Target {
  tex: WebGLTexture
  fbo: WebGLFramebuffer
  w = 0
  h = 0

  constructor(private gl: WebGL2RenderingContext) {
    this.tex = createTexture(gl, gl.LINEAR)
    const f = gl.createFramebuffer()
    if (!f) throw new Error('createFramebuffer failed')
    this.fbo = f
  }

  resize(w: number, h: number): void {
    if (w === this.w && h === this.h) return
    const gl = this.gl
    this.w = w
    this.h = h
    gl.bindTexture(gl.TEXTURE_2D, this.tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  dispose(): void {
    this.gl.deleteTexture(this.tex)
    this.gl.deleteFramebuffer(this.fbo)
  }
}
