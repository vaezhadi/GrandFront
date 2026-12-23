#version 300 es
precision highp float;
precision highp usampler2D;

// Region grid (R16UI): 0 = no region, n = region at index n - 1 of regions.json.
uniform usampler2D uRegionTex;

// 0.0 = hidden (overlay toggle), 1.0 = visible.
uniform float uVisible;

// Region numbers (0 = none) for the selected and hovered regions.
uniform uint uHighlightRegion;
uniform uint uHoveredRegion;

in vec2 vUV;
out vec4 fragColor;

uint regionAt(ivec2 tc) {
  return texelFetch(uRegionTex, tc, 0).r;
}

void main() {
  if (uVisible < 0.5) discard;

  ivec2 tc = ivec2(int(vUV.x * float(MAP_W)), int(vUV.y * float(MAP_H)));
  tc = clamp(tc, ivec2(0), ivec2(MAP_W - 1, MAP_H - 1));

  uint region = regionAt(tc);
  if (region == 0u) discard;

  // A state's outline: where the region number changes, or the state ends.
  // Only the line is drawn — the land under it is the territory fill, so a
  // state is a border on the map, not a block of colour.
  bool border = false;
  if (tc.x > 0 && regionAt(tc + ivec2(-1, 0)) != region) border = true;
  if (tc.x < MAP_W - 1 && regionAt(tc + ivec2(1, 0)) != region) border = true;
  if (tc.y > 0 && regionAt(tc + ivec2(0, -1)) != region) border = true;
  if (tc.y < MAP_H - 1 && regionAt(tc + ivec2(0, 1)) != region) border = true;

  if (uHighlightRegion != 0u && region == uHighlightRegion) {
    fragColor = vec4(1.0, 0.84, 0.18, 0.30);
    return;
  }
  if (uHoveredRegion != 0u && region == uHoveredRegion) {
    fragColor = vec4(1.0, 1.0, 1.0, 0.16);
    return;
  }

  // A thin ink line: states are metadata on the map, so their outlines sit
  // under the country borders rather than competing with them.
  if (border) {
    fragColor = vec4(0.03, 0.035, 0.045, 0.42);
    return;
  }

  discard;
}
