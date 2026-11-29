/**
 * GpuLattice - the only module that touches WebGL.
 *
 * One WebGL2 context, two programs sharing the same traversal:
 *   - color: fullscreen line-art render (live view, video/PNG)
 *   - id:    RGBA16UI rod-bay ID pass, read back by VectorLattice to
 *            seed the vector/plotter export with the exact visible set
 *
 * All frame state IS the uniform set (see LatticeParams.uniformsFor),
 * so context restoration is total: rebuild the programs and render
 * again.
 */
import type { Uniforms } from "../lattice-params";
import { FRAG, FRAG_ID, VERT } from "./lattice-shader";

/** A linked program and the uniform locations it has looked up. */
interface Program {
  prog: WebGLProgram;
  locs: Map<string, WebGLUniformLocation | null>;
}

// uniforms set as integers; everything else is float/vec by shape
const INT_UNIFORMS = new Set(["uDebug", "uSamples", "uClear"]);

export class GpuLattice {
  canvas: HTMLCanvasElement;
  lost = false;
  onRestored: (() => void) | null = null;
  gl: WebGL2RenderingContext;
  color!: Program;
  id: Program | null = null;
  _idTex: WebGLTexture | null = null;
  _idFbo: WebGLFramebuffer | null = null;
  _idW = 0;
  _idH = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    // kj.home: a clear canvas with premultiplied ink, so the Paper's ruling shows through (see the shader's finish()).
    const gl = canvas.getContext("webgl2", {
      antialias: false, // AA is analytic in the shader
      alpha: true,
      premultipliedAlpha: true,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance"
    });
    if (!gl) throw new Error("WebGL2 unavailable");
    this.gl = gl;
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestore);
    this._build();
  }

  private onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
  };

  private onRestore = () => {
    this.lost = false;
    this._build();
    if (this.onRestored) this.onRestored();
  };

  /** Frees the context: browsers keep only a few alive at once. */
  dispose(): void {
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestore);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  _compile(type: number, src: string): WebGLShader {
    const gl = this.gl;
    const sh = gl.createShader(type);
    if (!sh) throw new Error("couldn't create a shader");
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      const log = gl.getShaderInfoLog(sh);
      throw new Error(`shader compile failed:\n${log}`);
    }
    return sh;
  }

  _link(fragSrc: string): Program {
    const gl = this.gl;
    const prog = gl.createProgram();
    if (!prog) throw new Error("couldn't create a program");
    gl.attachShader(prog, this._compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, this._compile(gl.FRAGMENT_SHADER, fragSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`program link failed:\n${gl.getProgramInfoLog(prog)}`);
    }
    return { prog, locs: new Map<string, WebGLUniformLocation | null>() };
  }

  _build(): void {
    this.color = this._link(FRAG);
    this.id = null; // ID program + target are built lazily (export only)
    this._idTex = null;
    this._idFbo = null;
    this._idW = 0;
    this._idH = 0;
  }

  _setUniforms(P: Program, uniforms: Uniforms): void {
    const gl = this.gl;
    for (const [name, v] of Object.entries(uniforms)) {
      if (!P.locs.has(name)) P.locs.set(name, gl.getUniformLocation(P.prog, name));
      const loc = P.locs.get(name);
      if (!loc) continue;
      const values = v as readonly number[];
      if (typeof v === "number") {
        if (INT_UNIFORMS.has(name)) gl.uniform1i(loc, v | 0);
        else gl.uniform1f(loc, v);
      } else if (values.length === 2) gl.uniform2fv(loc, values);
      else if (values.length === 3) gl.uniform3fv(loc, values);
      else if (values.length === 4) gl.uniform4fv(loc, values);
    }
  }

  setSize(w: number, h: number): void {
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  /** Draw one frame from a LatticeParams.uniformsFor object. Returns false while the context is lost. */
  render(uniforms: Uniforms): boolean {
    const gl = this.gl;
    if (this.lost || gl.isContextLost()) return false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.color.prog);
    this._setUniforms(this.color, uniforms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  /**
   * ID pass for the vector exporter: render (family, i, j, bay) per
   * pixel into an RGBA16UI target of the given size and read it back
   * as a Uint16Array (4 per pixel, family 65535 = miss). Offline use
   * only - the readback is a full pipeline sync.
   */
  renderIdBuffer(uniforms: Uniforms, w: number, h: number): { data: Uint16Array; w: number; h: number } | null {
    const gl = this.gl;
    if (this.lost || gl.isContextLost()) return null;
    if (!this.id) this.id = this._link(FRAG_ID);
    if (this._idW !== w || this._idH !== h) {
      if (this._idTex) gl.deleteTexture(this._idTex);
      if (this._idFbo) gl.deleteFramebuffer(this._idFbo);
      this._idTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this._idTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16UI, w, h, 0, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, null);
      this._idFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this._idFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this._idTex, 0);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this._idW = 0;
        this._idH = 0;
        throw new Error(`ID framebuffer incomplete: 0x${status.toString(16)}`);
      }
      this._idW = w;
      this._idH = h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this._idFbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.id.prog);
    this._setUniforms(this.id, uniforms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const data = new Uint16Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, data);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { data, w, h };
  }
}
