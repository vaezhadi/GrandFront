/**
 * RegionPass — draws the mod region overlay.
 *
 * The region grid is uploaded once as an R16UI texture (one uint16 per tile,
 * 0 = no region). The fragment shader derives borders from neighbor changes,
 * so no border texture is stored. Drawn above territory, below units/names.
 *
 * Regions are states of the scenario, not owners: the pass draws their
 * outlines and nothing else, so the pixel engine's own territory shows
 * through, and a state is a border on the map rather than a block of colour.
 */

import type { RegionGrid } from "@openfront/engine-lib/regions/RegionGrid";
import layerVertSrc from "../shaders/map-layer/layer.vert.glsl?raw";
import regionFragSrc from "../shaders/region/region.frag.glsl?raw";
import {
  createMapQuad,
  createProgram,
  createTexture2D,
  shaderSrc,
} from "../utils/GlUtils";

export class RegionPass {
  private program: WebGLProgram;
  private regionTex: WebGLTexture;
  private vao: WebGLVertexArrayObject;
  private uCamera: WebGLUniformLocation;
  private uRegionTex: WebGLUniformLocation;
  private uVisible: WebGLUniformLocation;
  private uHighlightRegion: WebGLUniformLocation;
  private uHoveredRegion: WebGLUniformLocation;

  private _visible = true;
  private highlightRegion = 0;
  private hoveredRegion = 0;

  constructor(
    private gl: WebGL2RenderingContext,
    grid: RegionGrid,
    private mapW: number,
    private mapH: number,
  ) {
    this.program = createProgram(
      gl,
      shaderSrc(layerVertSrc, { MAP_W: mapW, MAP_H: mapH }),
      shaderSrc(regionFragSrc, { MAP_W: mapW, MAP_H: mapH }),
      "RegionPass",
    );
    this.uCamera = gl.getUniformLocation(this.program, "uCamera")!;
    this.uRegionTex = gl.getUniformLocation(this.program, "uRegionTex")!;
    this.uVisible = gl.getUniformLocation(this.program, "uVisible")!;
    this.uHighlightRegion = gl.getUniformLocation(
      this.program,
      "uHighlightRegion",
    )!;
    this.uHoveredRegion = gl.getUniformLocation(
      this.program,
      "uHoveredRegion",
    )!;

    this.regionTex = createTexture2D(gl, {
      width: grid.width,
      height: grid.height,
      internalFormat: gl.R16UI,
      format: gl.RED_INTEGER,
      type: gl.UNSIGNED_SHORT,
      data: grid.cells,
      filter: gl.NEAREST,
    });

    this.vao = createMapQuad(gl, mapW, mapH);
  }

  setVisible(visible: boolean): void {
    this._visible = visible;
  }

  /** Selected region number (0 = none). */
  setHighlightRegion(regionNumber: number): void {
    this.highlightRegion = regionNumber;
  }

  /** Hovered region number (0 = none). */
  setHoveredRegion(regionNumber: number): void {
    this.hoveredRegion = regionNumber;
  }

  draw(cam: Float32Array): void {
    const gl = this.gl;
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.regionTex);
    gl.uniform1i(this.uRegionTex, 0);

    gl.uniformMatrix3fv(this.uCamera, false, cam);
    gl.uniform1f(this.uVisible, this._visible ? 1.0 : 0.0);
    gl.uniform1ui(this.uHighlightRegion, this.highlightRegion);
    gl.uniform1ui(this.uHoveredRegion, this.hoveredRegion);

    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.program);
    gl.deleteTexture(this.regionTex);
    gl.deleteVertexArray(this.vao);
  }
}
