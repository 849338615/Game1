/**
 * GLSL ES 3.00 sources.
 *  scene pass  one view (still or video base, masked loop + overlay, depth parallax, darkness, flashlight,
 *              procedural layers: light / snow / steam / dust / frost) rendered in SCREEN space into an FBO (A or B).
 *              A split CCTV monitor renders up to four feeds into quadrant viewports of target A.
 *  post pass   composites A/B (crossfade, whip-pan slide + directional blur + roll, walk zoom + radial blur),
 *              then CCTV look, effects, flash image, vignette, chroma fringe and film grain → canvas.
 * Texture convention: every texture's row 0 is the TOP of the image; uv (0,0) = top-left everywhere.
 */

export const VERT = /* glsl */ `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`

const COMMON = /* glsl */ `
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
float hash2(vec2 p, float seed) {
  uvec2 q = uvec2(ivec2(floor(p)) + 32768);
  return float(pcg(q.x + pcg(q.y + pcg(uint(seed))))) * (1.0 / 4294967295.0);
}
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash2(i, 1.0), b = hash2(i + vec2(1.0, 0.0), 1.0);
  float c = hash2(i + vec2(0.0, 1.0), 1.0), d = hash2(i + vec2(1.0, 1.0), 1.0);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.7); a *= 0.5; }
  return s;
}
`

export const SCENE_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 outColor;

uniform vec4 uFit;
uniform float uZoom;
uniform vec2 uPar;
uniform int uUseDepth;
uniform sampler2D uBase;
uniform sampler2D uDepth;

uniform sampler2D uLoop;
uniform vec4 uLoopRect;
uniform vec4 uLoopMap;
uniform vec2 uLoopFeather;
uniform float uLoopA;

uniform sampler2D uOver;
uniform vec4 uOverRect;
uniform vec4 uOverMap;
uniform vec2 uOverFeather;
uniform float uOverA;
uniform int uOverDark;

uniform int uDark;
uniform float uDarkLevel;
uniform float uDarkMix;
uniform sampler2D uDarkImg;
uniform sampler2D uAmb;
uniform float uHasAmb;

uniform sampler2D uLo0;
uniform sampler2D uLo1;
uniform sampler2D uLo2;
uniform sampler2D uLo3;
uniform int uLoCount;

uniform vec4 uBeam;
uniform float uTime;
uniform float uGlow;
uniform float uNoise;

// procedural layers (src/render/layers.ts packLayers): rect, tint + alpha, (code, amount, glow | wind, seed)
uniform int uLCount;
uniform vec4 uLRect[8];
uniform vec4 uLCol[8];
uniform vec4 uLP[8];

${COMMON}

float rectMask(vec2 p, vec4 r, vec2 fe) {
  vec2 a = smoothstep(r.xy, r.xy + fe, p);
  vec2 b = 1.0 - smoothstep(r.zw - fe, r.zw, p);
  return a.x * a.y * b.x * b.y;
}

float maxc(vec3 c) { return max(c.r, max(c.g, c.b)); }
float sat(vec3 c) { float m = maxc(c); return m > 1e-4 ? (m - min(c.r, min(c.g, c.b))) / m : 0.0; }

// area mask of a layer: soft-edged rect, or the soft ellipse inscribed in it
float areaMask(vec2 p, vec4 r, float ellipse) {
  vec2 c = (r.xy + r.zw) * 0.5;
  vec2 hs = max((r.zw - r.xy) * 0.5, vec2(1e-4));
  if (ellipse > 0.5) {
    float d = length((p - c) / hs);
    return 1.0 - smoothstep(0.5, 1.0, d);
  }
  vec2 q = abs(p - c) / hs;
  vec2 fe = clamp(vec2(0.01, 0.0133) / hs, vec2(0.001), vec2(0.5));
  vec2 m = 1.0 - smoothstep(1.0 - fe, vec2(1.0), q);
  return m.x * m.y;
}

// bloom halo around a light's area (1 inside, exponential falloff outside; aspect-corrected distance)
float haloMask(vec2 p, vec4 r, float ellipse) {
  vec2 c = (r.xy + r.zw) * 0.5;
  vec2 hs = max((r.zw - r.xy) * 0.5, vec2(1e-4));
  float d;
  if (ellipse > 0.5) {
    vec2 q = (p - c) / hs;
    d = max(length(q) - 1.0, 0.0) * min(hs.x, hs.y * 0.75);
  } else {
    vec2 o = max(abs(p - c) - hs, vec2(0.0));
    d = length(o * vec2(1.0, 0.75));
  }
  float rad = 0.012 + 0.6 * min(hs.x, hs.y * 0.75);
  return exp(-d / rad);
}

// falling snow: three depth layers of hashed flakes drifting with the wind
float snowField(vec2 p, float t, float wind, float dens, float seed) {
  float acc = 0.0;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float cells = 26.0 + fk * 18.0;
    float speed = 0.16 - fk * 0.035;
    vec2 q = vec2(p.x * cells, p.y * cells * 0.75);
    float fall = t * speed * cells * 0.75;
    q.y -= fall;
    q.x -= wind * fall * 0.8;
    vec2 cell = floor(q);
    vec2 fr = fract(q);
    float h = hash2(cell, seed + fk * 17.0);
    if (h > dens * (0.55 - fk * 0.1)) continue;
    vec2 c = 0.25 + 0.5 * vec2(hash2(cell, seed + fk * 17.0 + 3.0), hash2(cell, seed + fk * 17.0 + 5.0));
    c.x += 0.16 * sin(t * (0.8 + h * 1.7) + h * 40.0) * (1.0 - abs(wind));
    float r = 0.11 - fk * 0.025;
    acc += (1.0 - smoothstep(r * 0.35, r, length(fr - c))) * (1.0 - fk * 0.28);
  }
  return clamp(acc, 0.0, 1.0);
}

// rising steam: fbm wisps, dense at the bottom of the area, thinning out at the top
float steamField(vec2 p, vec4 r, float t, float wind, float seed) {
  vec2 u = (p - r.xy) / max(r.zw - r.xy, vec2(1e-4));
  float rise = 1.0 - u.y;
  vec2 q = vec2(u.x * 3.0 - wind * t * 0.25 - rise * wind * 0.8, u.y * 2.2 + t * 0.35);
  float n = fbm(q + seed * 0.37);
  float n2 = fbm(q * 2.1 + vec2(t * 0.1, t * 0.2) + seed * 0.71);
  float dens = (1.0 - pow(clamp(rise, 0.0, 1.0), 1.6)) * (1.0 - smoothstep(0.28, 0.5, abs(u.x - 0.5 + rise * wind * 0.15)));
  return smoothstep(0.42, 0.78, n * 0.65 + n2 * 0.35) * dens;
}

// steam in dark views: gain of the wisps added after the dark grade (strength 0.5 peaks near +0.12)
const float STEAM_DARK = 0.75;
// steam in lit views: the most a wisp mixes the picture toward the steam colour
const float STEAM_LIT = 0.9;

// dust motes: small, slow, twinkling; the caller multiplies them by the light reaching them
float dustField(vec2 p, float t, float wind, float dens, float seed) {
  float acc = 0.0;
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float cells = 70.0 + fk * 50.0;
    vec2 q = vec2(p.x * cells, p.y * cells * 0.75);
    q += vec2(t * (0.12 + wind * 0.6) * (1.0 + fk), -t * 0.07 * (1.0 + fk));
    q += 0.4 * vec2(sin(t * 0.3 + fk), cos(t * 0.27 + fk * 2.0));
    vec2 cell = floor(q);
    vec2 fr = fract(q);
    float h = hash2(cell, seed + 31.0 + fk * 11.0);
    if (h > dens * 0.35) continue;
    vec2 c = 0.2 + 0.6 * vec2(hash2(cell, seed + 41.0 + fk), hash2(cell, seed + 43.0 + fk));
    c += 0.15 * vec2(sin(t * (0.5 + h) + h * 30.0), cos(t * (0.4 + h) + h * 20.0));
    float tw = 0.6 + 0.4 * sin(t * (1.0 + h * 3.0) + h * 50.0);
    acc += (1.0 - smoothstep(0.03, 0.09, length(fr - c))) * tw;
  }
  return clamp(acc, 0.0, 1.0);
}

// frost: an fbm front growing from one side (or all edges, or the centre) as coverage goes 0 → 1
float frostField(vec2 p, vec4 r, float from, float cov, float seed) {
  vec2 u = clamp((p - r.xy) / max(r.zw - r.xy, vec2(1e-4)), 0.0, 1.0);
  float g;
  if (from < 0.5) g = 2.0 * min(min(u.x, 1.0 - u.x), min(u.y, 1.0 - u.y));
  else if (from < 1.5) g = u.y;
  else if (from < 2.5) g = 1.0 - u.y;
  else if (from < 3.5) g = u.x;
  else if (from < 4.5) g = 1.0 - u.x;
  else g = clamp(length(u - 0.5) * 1.414, 0.0, 1.0);
  if (from > 0.5 && from < 4.5) {
    // edge origin: a slight fan from the middle of the edge and a slow wobble along it, so the front is not a
    // straight line (a strong fan opens an hourglass of clear glass and loses coverage; a reversed one bares the
    // rect's far edge)
    float along = from < 2.5 ? u.x : u.y;
    g = clamp(g + 0.15 * pow(abs(along - 0.5) * 2.0, 2.0) + 0.42 * (vnoise(vec2(along * 2.6, seed * 0.29 + 5.0)) - 0.5), 0.0, 1.0);
  }
  float n = fbm(u * 7.0 + seed * 0.13);
  float v = clamp(g * 0.75 + n * 0.35 - 0.05, 0.0, 1.0);
  return 1.0 - smoothstep(cov * 1.1 - 0.1, cov * 1.1, v);
}

// dark grade: ~linear light, mostly desaturated, scaled to ~10% luminance at level 0.9,
// shadows crushed with a toe, tinted cold
vec3 darkGrade(vec3 c, float level) {
  vec3 l = c * c;
  float y = dot(l, vec3(0.2126, 0.7152, 0.0722));
  vec3 d = mix(vec3(y), l, 0.32);
  float k = mix(1.0, 0.085, clamp(level / 0.9, 0.0, 1.0));
  k *= clamp(1.0 - max(level - 0.9, 0.0) * 6.5, 0.12, 1.0);
  d *= k;
  d = d * d / (d + 0.012);
  d *= vec3(0.66, 0.84, 1.25);
  return sqrt(max(d, 0.0)) + vec3(0.002, 0.003, 0.006);
}

// ambient light sources (window glow, exit sign) keep their colour but dim and cool a little
vec3 ambientGrade(vec3 c) {
  vec3 l = c * c * vec3(0.52, 0.58, 0.68);
  return sqrt(l);
}

// the phone flashlight: warm white, hot centre, faint lens rings
vec3 beamGrade(vec3 c, float rd) {
  vec3 l = c * c;
  float fall = mix(1.32, 0.5, smoothstep(0.0, 1.0, rd));
  float rings = 1.0 + 0.04 * sin(rd * 27.0 - 0.6) * smoothstep(0.12, 0.7, rd);
  l *= vec3(1.0, 0.95, 0.83) * fall * rings;
  return sqrt(l);
}

void main() {
  vec2 c = vUv * uFit.xy + uFit.zw;
  vec2 z = 0.5 + (c - 0.5) / uZoom;
  vec2 f;
  if (uUseDepth == 1) {
    float d = textureLod(uDepth, z, 0.0).r;
    f = z + uPar * (d - 0.5) * 2.0;
  } else {
    f = z + uPar * 0.5;
  }

  vec3 still = textureLod(uBase, f, 0.0).rgb;
  vec3 lit = still;
  if (uLoopA > 0.001) {
    float m = rectMask(f, uLoopRect, uLoopFeather) * uLoopA;
    if (m > 0.0) lit = mix(lit, textureLod(uLoop, (f - uLoopMap.xy) / uLoopMap.zw, 0.0).rgb, m);
  }
  // overlay clip; dark footage (Clip.dark) on a dark view goes into the dark layer only, after the grade (below)
  vec3 ovc = vec3(0.0);
  float ovm = 0.0;
  bool ovDark = uOverDark == 1 && uDark != 0;
  if (uOverA > 0.001) {
    ovm = rectMask(f, uOverRect, uOverFeather) * uOverA;
    if (ovm > 0.0) ovc = textureLod(uOver, (f - uOverMap.xy) / uOverMap.zw, 0.0).rgb;
    if (!ovDark && ovm > 0.0) lit = mix(lit, ovc, ovm);
  }

  // layers, before grading: snow, steam and frost change the picture; a dead light darkens its area
  // (so the beam shows it dead too)
  for (int i = 0; i < 8; i++) {
    if (i >= uLCount) break;
    vec4 lp = uLP[i];
    int kind = int(mod(lp.x, 8.0) + 0.5);
    if (kind == 3) continue;
    float sub = floor(lp.x / 8.0 + 0.001);
    vec4 lr = uLRect[i];
    float ell = kind == 0 ? mod(sub, 2.0) : 0.0;
    float m = areaMask(f, lr, ell) * uLCol[i].a;
    if (m <= 0.001) continue;
    if (kind == 0) {
      if (sub >= 1.5) lit *= 1.0 - 0.7 * lp.y * m;
    } else if (kind == 1) {
      float sn = snowField(f, uTime, lp.z, lp.y, lp.w);
      lit = mix(lit, uLCol[i].rgb, sn * m);
    } else if (kind == 2) {
      float st = steamField(f, lr, uTime, lp.z, lp.w);
      // capped at 0.9 (was 0.6): pale wisps over a pale wall (the ending-1 thermos) still read
      lit = mix(lit, uLCol[i].rgb, st * m * min(1.0, lp.y) * STEAM_LIT);
    } else if (kind == 4) {
      float fr = frostField(f, lr, sub, min(1.0, uLCol[i].a * lp.y), lp.w);
      // fine rime grain: two octaves of rotated value noise in frame space, low contrast (rect-scaled,
      // axis-aligned noise at 90 cells read as a pixel mosaic on a full-frame close-up)
      vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * (f * vec2(1.0, 0.75)) * 260.0 + lp.w;
      float crystal = 0.86 + 0.14 * (0.6 * vnoise(q) + 0.4 * vnoise(q * 2.7 + 13.1));
      vec3 fc = vec3(0.80, 0.87, 0.94) * uLCol[i].rgb * crystal;
      lit = mix(lit, fc + lit * 0.2, fr * 0.85 * areaMask(f, lr, 0.0));
    }
  }

  // light-only edits: add each edit's difference from the still (works for opaque edits and alpha cut-outs)
  vec3 detail = lit;
  if (uLoCount > 0) { vec4 e = textureLod(uLo0, f, 0.0); detail += (e.rgb - still) * e.a; }
  if (uLoCount > 1) { vec4 e = textureLod(uLo1, f, 0.0); detail += (e.rgb - still) * e.a; }
  if (uLoCount > 2) { vec4 e = textureLod(uLo2, f, 0.0); detail += (e.rgb - still) * e.a; }
  if (uLoCount > 3) { vec4 e = textureLod(uLo3, f, 0.0); detail += (e.rgb - still) * e.a; }
  detail = clamp(detail, 0.0, 1.0);

  float beam = 0.0;
  float halo = 0.0;
  float rd = 1.0;
  if (uBeam.w > 0.001) {
    vec2 dv = (f - uBeam.xy) * vec2(1.0, 0.75);
    float dist = length(dv);
    rd = dist / uBeam.z;
    float core = 1.0 - smoothstep(0.1, 1.0, rd);
    beam = core * uBeam.w;
    halo = (1.0 - smoothstep(0.7, 2.6, rd)) * uBeam.w;
  }

  vec3 col;
  if (uDark == 0) {
    vec3 warm = detail * mix(vec3(1.0), vec3(1.07, 1.02, 0.93), 1.0 - rd * 0.6);
    col = mix(lit, warm, beam);
  } else {
    vec3 dk = darkGrade(lit, uDarkLevel);
    if (uDark == 2) {
      dk = textureLod(uDarkImg, f, 0.0).rgb + (dk - darkGrade(still, uDarkLevel));
    }
    if (uHasAmb > 0.5) dk = mix(dk, ambientGrade(lit), textureLod(uAmb, f, 0.0).r);
    // DarkSpec.glow: bright saturated sources (signs, lamps) keep their colour in the dark grade
    if (uGlow > 0.001) dk = mix(dk, ambientGrade(lit), uGlow * smoothstep(0.5, 0.85, maxc(lit)) * (0.4 + 0.6 * sat(lit)));
    // light layers light their area in the dark (tinted)
    for (int i = 0; i < 8; i++) {
      if (i >= uLCount) break;
      vec4 lp = uLP[i];
      if (int(mod(lp.x, 8.0) + 0.5) != 0) continue;
      float sub = floor(lp.x / 8.0 + 0.001);
      if (sub >= 1.5) continue;
      float m = areaMask(f, uLRect[i], mod(sub, 2.0)) * uLCol[i].a;
      if (m > 0.001) dk = mix(dk, ambientGrade(lit) * uLCol[i].rgb, clamp(lp.y * m, 0.0, 1.0));
    }
    // already-dark footage replaces the dark layer as it is (the beam still shows the lit still, as with a DRK_ edit)
    if (ovDark && ovm > 0.0) dk = mix(dk, ovc, ovm);
    dk = mix(lit, dk, uDarkMix);
    vec3 bl = beamGrade(detail, rd);
    col = mix(dk, bl, beam);
    col = mix(col, mix(dk, bl, 0.3), halo * 0.22 * (1.0 - beam));
  }

  // layers, after the beam: light bloom (and flicker dimming in lit views), dust motes caught by the light
  for (int i = 0; i < 8; i++) {
    if (i >= uLCount) break;
    vec4 lp = uLP[i];
    int kind = int(mod(lp.x, 8.0) + 0.5);
    float a = uLCol[i].a;
    if (kind == 0) {
      float sub = floor(lp.x / 8.0 + 0.001);
      if (sub >= 1.5) continue;
      float ell = mod(sub, 2.0);
      if (uDark == 0) col *= mix(1.0, 0.55 + 0.45 * clamp(lp.y, 0.0, 1.0), areaMask(f, uLRect[i], ell) * a);
      if (lp.z > 0.001) col += uLCol[i].rgb * lp.z * lp.y * a * haloMask(f, uLRect[i], ell) * 0.5;
    } else if (kind == 3) {
      float m = areaMask(f, uLRect[i], 0.0) * a;
      if (m <= 0.001) continue;
      float motes = dustField(f, uTime, lp.z, lp.y, lp.w);
      float light = uDark == 0 ? 0.3 : 0.08 + 0.9 * beam;
      col += uLCol[i].rgb * motes * m * light * 0.55;
    } else if (kind == 2 && uDark != 0) {
      // the dark grade crushes the grey wisps mixed in before it, so in dark views they are also lit after it
      // (brighter where the beam catches them)
      float m = areaMask(f, uLRect[i], 0.0) * a;
      if (m <= 0.001) continue;
      float st = steamField(f, uLRect[i], uTime, lp.z, lp.w);
      col += uLCol[i].rgb * st * m * min(1.0, lp.y) * STEAM_DARK * (1.0 + 1.5 * beam) * uDarkMix;
    }
  }

  if (uNoise > 0.001) {
    float n = hash2(floor(gl_FragCoord.xy / 2.0), uTime * 60.0 + 7.0);
    float roll = 0.75 + 0.25 * sin(gl_FragCoord.y * 0.15 + uTime * 30.0);
    col = mix(col, vec3(0.78, 0.86, 0.8) * n * roll, uNoise);
  }
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`

export const POST_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uA;
uniform sampler2D uB;
uniform sampler2D uFlash;
uniform vec2 uRes;
uniform float uAspect;
uniform int uHasA;
uniform int uHasB;
uniform int uSlide;
uniform float uMix;
uniform vec2 uOffA;
uniform vec2 uOffB;
uniform float uZoomA;
uniform float uZoomB;
uniform float uRollA;
uniform float uRollB;
uniform vec2 uBlur;
uniform float uRadial;
uniform vec2 uRadC;
uniform float uBright;
uniform vec4 uFx1;      // white, fade, glitch, heart
uniform vec4 uFx2;      // shakeX, shakeY, breath, breathT
uniform float uFlashA;
uniform vec4 uFlashFit;
uniform float uCctv;
uniform float uStatic;
uniform vec3 uPost;     // grain, vignette, chroma
uniform float uTime;
uniform float uFrame;

${COMMON}

vec2 xform(vec2 uv, vec2 off, float zoom, float roll) {
  vec2 p = uv - 0.5 - off;
  p.x *= uAspect;
  float cs = cos(roll), sn = sin(roll);
  p = vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y);
  p.x /= uAspect;
  p /= zoom;
  return p + 0.5;
}
vec3 tex(sampler2D t, vec2 uv) { return textureLod(t, vec2(uv.x, 1.0 - uv.y), 0.0).rgb; }

vec3 comp(vec2 uv) {
  if (uHasA == 0) return vec3(0.0);
  vec2 pa = xform(uv, uOffA, uZoomA, uRollA);
  if (uHasB == 0) return tex(uA, pa);
  vec2 pb = xform(uv, uOffB, uZoomB, uRollB);
  if (uSlide == 1) {
    return (pa.x >= 0.0 && pa.x <= 1.0) ? tex(uA, pa) : tex(uB, pb);
  }
  return mix(tex(uA, pa), tex(uB, pb), uMix);
}

void main() {
  vec2 uv = vUv + uFx2.xy;
  float g = uFx1.z;
  if (g > 0.0) {
    float slot = floor(uTime * 22.0);
    float band = floor(uv.y * 26.0 + hash2(vec2(slot, 3.0), 5.0) * 4.0);
    if (hash2(vec2(band, slot), 2.0) < 0.38 * g) uv.x += (hash2(vec2(band, slot), 9.0) - 0.5) * 0.14 * g;
  }

  float edge = 1.0;
  vec2 cuv = uv;
  if (uCctv > 0.5) {
    vec2 p = uv - 0.5;
    vec2 pa = p * vec2(uAspect, 1.0);
    p *= (1.0 + 0.11 * dot(pa, pa)) * 0.955;
    cuv = p + 0.5;
    edge = smoothstep(0.0, 0.015, cuv.x) * smoothstep(0.0, 0.015, cuv.y)
         * (1.0 - smoothstep(0.985, 1.0, cuv.x)) * (1.0 - smoothstep(0.985, 1.0, cuv.y));
    vec2 lowres = vec2(floor(300.0 * uAspect), 300.0);
    uv = (floor(cuv * lowres) + 0.5) / lowres;
  }

  vec3 col;
  float blurLen = length(uBlur);
  if (blurLen > 0.0005 || uRadial > 0.0005) {
    col = vec3(0.0);
    float ws = 0.0;
    for (int i = 0; i < 9; i++) {
      float k = float(i) / 8.0;
      float t = k - 0.5;
      float w = 1.0 - abs(t) * 1.1;
      vec2 o = uBlur * t + (uv - uRadC) * uRadial * k;
      col += comp(uv - o) * w;
      ws += w;
    }
    col /= ws;
  } else if ((uPost.z > 0.0 && uCctv < 0.5) || g > 0.0) {
    vec2 d = (uv - 0.5) * (0.0022 * uPost.z) + vec2(0.007 * g, 0.0);
    col = vec3(comp(uv + d).r, comp(uv).g, comp(uv - d).b);
  } else {
    col = comp(uv);
  }
  col *= uBright;

  // cold breath: a fog puff rising from the bottom of the screen
  if (uFx2.z > 0.001) {
    float t = uFx2.w;
    vec2 q = vec2((vUv.x - 0.5) * uAspect, vUv.y);
    vec2 centre = vec2(0.04 * sin(t * 3.0), 1.12 - t * 0.62);
    float rad = 0.2 + t * 0.42;
    float dsh = length((q - centre) * vec2(0.85, 1.2)) / rad;
    float shape = 1.0 - smoothstep(0.15, 1.0, dsh);
    float n = fbm(q * 3.4 + vec2(0.0, t * 1.6) + vec2(uTime * 0.07, 0.0));
    float dens = shape * smoothstep(0.32, 0.82, n) * uFx2.z;
    // lit by the picture: it fades out with it on black frames (lap blackouts, fade-to-black clips, 'black' swaps)
    float pl = lum(col);
    col += vec3(0.52, 0.58, 0.64) * dens * (0.3 + 0.6 * pl) * smoothstep(0.006, 0.05, pl);
  }

  if (uCctv > 0.5) {
    float y = lum(col);
    y = clamp((y - 0.04) * 1.25, 0.0, 1.0);
    y = pow(y, 0.85);
    col = vec3(0.66, 0.84, 0.70) * y + vec3(0.03, 0.05, 0.035);
    float lines = 300.0;
    col *= 0.78 + 0.22 * (0.5 + 0.5 * cos(cuv.y * lines * 6.2831853));
    float bar = fract(cuv.y * 0.85 - uTime * 0.11);
    col *= 1.0 + 0.14 * smoothstep(0.0, 0.06, bar) * (1.0 - smoothstep(0.06, 0.2, bar));
    col += (hash2(vUv * uRes, uFrame) - 0.5) * 0.11;
    col *= 0.93 + 0.07 * hash2(vec2(floor(uTime * 14.0), 1.0), 7.0);
    vec2 vq = (cuv - 0.5) * 1.6;
    col *= (1.0 - 0.45 * dot(vq, vq)) * edge;
  }
  if (uStatic > 0.001) {
    float n = hash2(floor(vUv * uRes / 2.0), uFrame * 1.7 + 11.0);
    float roll = 0.75 + 0.25 * sin(vUv.y * 40.0 + uTime * 30.0);
    col = mix(col, vec3(0.78, 0.86, 0.8) * n * roll, uStatic);
  }

  if (uFlashA > 0.001) {
    vec2 fuv = vUv * uFlashFit.xy + uFlashFit.zw;
    col = mix(col, textureLod(uFlash, fuv, 0.0).rgb, uFlashA);
  }

  float r = length((vUv - 0.5) * vec2(1.0, 0.86)) * 1.42;
  float vig = uPost.y + uFx1.w * 0.55;
  col *= 1.0 - smoothstep(0.32, 1.08, r) * clamp(vig, 0.0, 0.95);
  col *= 1.0 - uFx1.w * 0.12;

  col = mix(col, vec3(1.0), clamp(uFx1.x, 0.0, 1.0));
  float fade = clamp(uFx1.y, 0.0, 1.0);
  col *= 1.0 - fade;

  float l = lum(col);
  float gr = hash2(vUv * uRes, uFrame) + hash2(vUv * uRes + 0.5, uFrame + 3.0) - 1.0;
  col += gr * uPost.x * (0.55 - 0.42 * l) * (1.0 - fade);
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`
