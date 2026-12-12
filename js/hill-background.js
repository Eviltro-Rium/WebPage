/**
 * 主页 3D 背景：日夜主题下的青翠小山丘。
 * 白天使用暖黄暮空与软云，夜间切换为月光、星点和低照度的山坡。
 * 镜湖通过离屏相机绘制天空倒影，阅读时降低倒影更新频率。
 */
(function () {
  if (typeof THREE === "undefined") return;
  var scenePages = [
    "page-home",
    "page-projects",
    "page-materials",
    "page-guestbook",
    "page-launchpad"
  ];
  var isScenePage = scenePages.some(function (pageClass) {
    return document.body.classList.contains(pageClass);
  });
  if (!isScenePage) return;

  // 暖黄地平线配明亮浅米黄天顶；skyGlow 同时控制日夜状态，保持 1，仅降低着色器中的光晕增益。
  var LIGHT_PALETTE = {
    sky: 0xead6a5,
    zenith: 0xf4e4be,
    horizon: 0xe8c77e,
    fog: 0xd7c69d,
    fogNear: 38,
    fogFar: 92,
    soil: 0xc4a878,
    fieldLow: 0x548c2c,
    fieldHigh: 0xf0d060,
    lawn: 0x62a832,
    grassStem: 0x4e7a24,
    grassBlade: 0x68b034,
    grassTip: 0x9ed24e,
    flower: 0xfbfaf6,
    flowerHead: 0xf2c84a,
    particle: 0xffe9a0,
    sun: 0xff9a3a,
    cloud: 0xe5d4af,
    cloudOpacity: 0.72,
    ambient: 0.58,
    sunIntensity: 1.28,
    fill: 0x7eb8f0,
    fillIntensity: 0.28,
    rim: 0xffd080,
    rimIntensity: 0.46,
    haze: 0xf0b45a,
    hemi: 0.52,
    exposure: 1.04,
    skyGlow: 1.0,
    moonGlow: 0
  };

  var DARK_PALETTE = {
    sky: 0x07111f,
    zenith: 0x050914,
    horizon: 0x1a3150,
    fog: 0x101b2b,
    fogNear: 34,
    fogFar: 88,
    soil: 0x382f28,
    fieldLow: 0x1f4d36,
    fieldHigh: 0x6a7044,
    lawn: 0x2f5f3e,
    grassStem: 0x1f432e,
    grassBlade: 0x34754d,
    grassTip: 0x79ab62,
    flower: 0xcbd6e8,
    flowerHead: 0xd9b767,
    particle: 0xaac5e5,
    sun: 0xdbe7ff,
    cloud: 0x8493ad,
    cloudOpacity: 0,
    ambient: 0.25,
    sunIntensity: 0.34,
    fill: 0x405d88,
    fillIntensity: 0.24,
    rim: 0x91b6e8,
    rimIntensity: 0.44,
    haze: 0x516c92,
    hemi: 0.3,
    exposure: 0.88,
    skyGlow: 0,
    moonGlow: 1
  };

  var PALETTE = LIGHT_PALETTE;

  var HOME_POS = { x: 0, y: 7.2, z: 16.5 };
  var HOME_LOOK = { x: 0, y: 2.6, z: -6 };
  // 镜头前方偏左的椭圆湖：从默认机位能看见整面白天/月亮倒影。
  var LAKE = { x: 1.0, z: -9.8, rx: 11.0, rz: 7.4, level: 0.18 };
  var CELESTIAL_PEAK = { x: 18, y: 20, z: -58 };
  var MOON_PEAK = CELESTIAL_PEAK;
  var CELESTIAL_DROP = 46;

  var SKY_VERT = [
    "varying vec3 vDir;",
    "void main() {",
    "  vDir = normalize(position);",
    "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
    "}"
  ].join("\n");

  var SKY_COLOR_GLSL = [
    // 连续的方向坐标让银河与天空倒影共享同一条星带。
    "float starCloudNoise(vec2 p) {",
    "  vec2 i = floor(p), f = fract(p);",
    "  f = f * f * (3.0 - 2.0 * f);",
    "  vec4 n = dot(i, vec2(12.7, 31.1)) + vec4(0.0, 12.7, 31.1, 43.8);",
    "  vec4 h = fract(sin(n) * 4375.17);",
    "  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);",
    "}",
    "vec3 skyColor(vec3 dir) {",
    "  dir = normalize(dir);",
    "  float h = clamp(dir.y * 0.52 + 0.32, 0.0, 1.0);",
    "  vec3 col = mix(uHorizon, uZenith, smoothstep(0.02, 0.78, h));",
    "  float rayleigh = pow(1.0 - max(dir.y, 0.0), 2.6);",
    "  col = mix(col, uHaze * vec3(1.08, 0.9, 0.68), rayleigh * mix(0.06, 0.22, uSunGlow));",
    "  float band = exp(-pow((h - 0.06) / 0.12, 2.0));",
    "  col = mix(col, uHaze, band * mix(0.12, 0.38, uSunGlow));",
    "  col += uHaze * exp(-pow(dir.y * 4.4, 2.0)) * mix(0.04, 0.14, uSunGlow);",
    "  if (uSunGlow > 0.001) {",
    "    float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);",
    "    col += vec3(1.0, 0.78, 0.48) * pow(sunCos, 3.0) * uSunGlow * 0.075;",
    "    float sunDot = pow(sunCos, uCelestialFocus);",
    "    float sunDisk = smoothstep(0.993, 0.9997, sunDot) * uSunGlow;",
    "    col += vec3(1.0, 0.84, 0.60) * sunDisk * 0.85;",
    "    col += vec3(1.0, 0.55, 0.12) * pow(sunDot, 48.0) * uSunGlow * 0.12;",
    "    col += vec3(1.0, 0.65, 0.20) * pow(sunDot, 180.0) * uSunGlow * 0.10;",
    "    col += vec3(1.0, 0.60, 0.22) * pow(sunDot, 14.0) * uSunGlow * 0.045;",
    "  }",
    "  if (uMoonGlow > 0.001) {",
    "    float moonDot = pow(max(dot(dir, normalize(uMoonDir)), 0.0), uCelestialFocus);",
    "    float moonDisk = smoothstep(0.993, 0.9997, moonDot) * uMoonGlow;",
    "    col += vec3(0.94, 0.96, 1.0) * moonDisk;",
    "    col += vec3(0.72, 0.82, 1.0) * pow(moonDot, 14.0) * uMoonGlow * 0.32;",
    "    col += vec3(0.82, 0.88, 1.0) * pow(moonDot, 48.0) * uMoonGlow * 0.24;",
    "    col += vec3(0.7, 0.78, 1.0) * pow(moonDot, 6.0) * uMoonGlow * 0.11;",
    "    float latitude = dot(dir, vec3(0.32, 0.935, 0.15));",
    "    float belt = 1.0 - smoothstep(0.018, 0.155, abs(latitude));",
    "    if (belt > 0.0) {",
    "      vec2 uv = vec2(dir.x - dir.z * 0.45, latitude);",
    "      float clouds = starCloudNoise(uv * 19.0) * 0.66 + starCloudNoise(uv * 53.0) * 0.34;",
    "      float nebula = starCloudNoise(uv * 8.5);",
    "      vec3 beltTint = mix(vec3(0.08, 0.10, 0.17), vec3(0.14, 0.105, 0.185), nebula);",
    "      col += beltTint * belt * clouds * uMoonGlow * smoothstep(0.015, 0.12, dir.y);",
    "    }",
    "    if (uMeteor.z > 0.0 && dir.z < -0.5) {",
    "      vec2 delta = dir.xy / -dir.z - uMeteor.xy;",
    "      vec2 travel = vec2(0.94, -0.342);",
    "      float behind = -dot(delta, travel);",
    "      float width = abs(dot(delta, vec2(-travel.y, travel.x)));",
    "      float tail = smoothstep(-0.004, 0.001, behind) * (1.0 - smoothstep(0.0, 0.115, behind));",
    "      col += vec3(0.82, 0.90, 1.0) * tail * (1.0 - smoothstep(0.0006, 0.003, width)) * uMeteor.z;",
    "    }",
    "  }",
    "  return col;",
    "}"
  ].join("\n");

  var SKY_FRAG = [
    "uniform vec3 uZenith;",
    "uniform vec3 uHorizon;",
    "uniform vec3 uHaze;",
    "uniform vec3 uSunDir;",
    "uniform vec3 uMoonDir;",
    "uniform float uSunGlow;",
    "uniform float uMoonGlow;",
    "uniform float uCelestialFocus;",
    "uniform vec3 uMeteor;",
    "varying vec3 vDir;",
    SKY_COLOR_GLSL,
    "void main() {",
    "  gl_FragColor = vec4(skyColor(vDir), 1.0);",
    "}"
  ].join("\n");

  var WATER_VERT = [
    "uniform mat4 uReflectionMatrix;",
    "varying vec4 vReflection;",
    "varying vec3 vWorldPos;",
    "varying vec2 vUv;",
    "#include <common>",
    "#include <fog_pars_vertex>",
    "void main() {",
    "  vUv = uv;",
    "  vec4 worldPos = modelMatrix * vec4(position, 1.0);",
    "  vWorldPos = worldPos.xyz;",
    "  vReflection = uReflectionMatrix * worldPos;",
    "  vec4 mvPosition = viewMatrix * worldPos;",
    "  gl_Position = projectionMatrix * mvPosition;",
    "  #include <fog_vertex>",
    "}"
  ].join("\n");

  var WATER_FRAG = [
    "uniform vec3 uZenith;",
    "uniform vec3 uHorizon;",
    "uniform vec3 uHaze;",
    "uniform vec3 uSunDir;",
    "uniform vec3 uMoonDir;",
    "uniform float uSunGlow;",
    "uniform float uMoonGlow;",
    "uniform float uTime;",
    "uniform vec3 uWaterDeep;",
    "uniform sampler2D uReflection;",
    "varying vec4 vReflection;",
    "varying vec3 vWorldPos;",
    "varying vec2 vUv;",
    "#include <common>",
    "#include <fog_pars_fragment>",
    "void main() {",
    "  vec2 p = (vUv * 2.0 - 1.0) * 1.35;",
    "  float angle = atan(-p.y, p.x);",
    "  float edge = 1.0 + 0.12 * sin(angle * 3.0 + 0.5) + 0.065 * cos(angle * 5.0 - 0.8);",
    "  float r2 = dot(p, p) / (edge * edge);",
    "  if (r2 > 1.0) discard;",
    "  vec3 V = normalize(cameraPosition - vWorldPos);",
    // 两组斜交短波扰动表面法线；倒影和碎光共用法线，波动独立于反射贴图刷新。
    "  vec2 water = vWorldPos.xz;",
    "  float longWave = sin(dot(water, vec2(0.68, 1.24)) - uTime * 0.72);",
    "  float crest = sin(dot(water, vec2(2.35, 7.8)) - uTime * 1.65 + 1.7 * longWave);",
    "  float crossWave = cos(dot(water, vec2(-3.2, 2.65)) + uTime * 1.08);",
    "  vec3 N = normalize(vec3(0.046 * crest - 0.039 * crossWave, 1.0,",
    "                          0.105 * crest + 0.048 * crossWave + 0.032 * longWave));",
    "  vec2 reflectionUv = vReflection.xy / vReflection.w;",
    "  reflectionUv += N.xz * 0.018;",
    "  vec3 sky = texture2D(uReflection, clamp(reflectionUv, 0.001, 0.999)).rgb;",
    "  float shore = smoothstep(0.70, 1.0, r2);",
    "  float shallow = smoothstep(0.40, 0.88, r2);",
    "  vec3 shoreTint = mix(vec3(0.05, 0.13, 0.16), vec3(0.16, 0.34, 0.29), uSunGlow);",
    "  vec3 deepCol = mix(uWaterDeep, shoreTint, shallow * 0.48);",
    "  float fresnel = 0.04 + 0.96 * pow(1.0 - clamp(mix(V.y, dot(N, V), 0.15), 0.0, 1.0), 5.0);",
    "  vec3 col = mix(deepCol, sky, mix(0.62, 0.96, fresnel));",
    "  float glints = smoothstep(0.04, 0.80, crest * 0.54 + crossWave * 0.46);",
    "  if (uSunGlow > 0.001) {",
    "    float sun = pow(max(dot(N, normalize(uSunDir + V)), 0.0), 220.0);",
    "    col += glints * (1.0 - shore) * vec3(1.0, 0.78, 0.42) * sun * uSunGlow * 0.78;",
    "  }",
    "  if (uMoonGlow > 0.001) {",
    "    float moon = pow(max(dot(N, normalize(uMoonDir + V)), 0.0), 310.0);",
    "    col += glints * (1.0 - shore) * vec3(0.66, 0.80, 1.0) * moon * uMoonGlow * 0.42;",
    "  }",
    "  gl_FragColor = vec4(col, 1.0 - shore);",
    "  #include <fog_fragment>",
    "}"
  ].join("\n");

  var CLOUD_VERT = [
    "varying vec2 vUv;",
    "varying float vFogDepth;",
    "void main() {",
    "  vUv = uv;",
    "  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);",
    "  vFogDepth = -mvPosition.z;",
    "  gl_Position = projectionMatrix * mvPosition;",
    "}"
  ].join("\n");

  var CLOUD_FRAG = [
    "uniform sampler2D uMap;",
    "uniform vec3 uZenith;",
    "uniform vec3 uHorizon;",
    "uniform vec3 uHaze;",
    "uniform vec3 uTint;",
    "uniform vec3 uSunDir;",
    "uniform float uOpacity;",
    "uniform float uSunGlow;",
    "uniform vec3 fogColor;",
    "uniform float fogNear;",
    "uniform float fogFar;",
    "varying vec2 vUv;",
    "varying float vFogDepth;",
    "void main() {",
    "  float a = texture2D(uMap, vUv).a;",
    "  if (a < 0.02) discard;",
    "  vec3 sky = mix(uHorizon, uZenith, smoothstep(0.18, 0.88, vUv.y));",
    "  vec3 col = mix(sky, uTint, 0.72);",
    "  col = mix(col, vec3(1.0, 0.93, 0.78), 0.16);",
    "  float belly = smoothstep(0.72, 0.22, vUv.y);",
    "  col = mix(col, mix(uTint, uHaze, 0.32), belly * 0.19 * uSunGlow);",
    "  float twilight = 4.0 * uSunGlow * (1.0 - uSunGlow);",
    "  col = mix(col, vec3(0.95, 0.68, 0.64), twilight * 0.34);",
    "  float topRim = smoothstep(0.42, 0.94, vUv.y);",
    "  col += vec3(1.0, 0.91, 0.72) * topRim * uSunGlow * 0.085;",
    "  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);",
    "  col = mix(col, fogColor, fogFactor * 0.35);",
    "  a *= uOpacity * (1.0 - fogFactor * 0.28);",
    "  gl_FragColor = vec4(col * a, a);",
    "}"
  ].join("\n");

  // 山坡顶点与草株根部采样同一风场，亮带随实际风摆经过。
  var FIELD_WIND = [
    "float fieldSwell(float along, float across, float time) {",
    "  return sin(along * 0.31 - time * 0.82 + 0.85 * sin(across * 0.27 + along * 0.07));",
    "}"
  ].join("\n");

  var PLANT_VERT = [
    "attribute float aPart;",
    "uniform float uTime;",
    "uniform vec2 uWindDir;",
    "uniform float uBend;",
    "varying float vHeight;",
    "varying float vPart;",
    "varying float vShade;",
    "varying float vGrain;",
    "varying float vPatch;",
    "varying vec3 vWorldPos;",
    "varying vec3 vNormal;",
    "#include <common>",
    "#include <fog_pars_vertex>",
    FIELD_WIND,
    "void main() {",
    "  vHeight = position.y;",
    "  vPart = aPart;",
    "  vec3 pos = position;",
    "  vec4 world = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);",
    "  vec2 wpos = (modelMatrix * world).xz;",
    "  vec2 windDir = normalize(uWindDir);",
    "  vec2 crossDir = vec2(-windDir.y, windDir.x);",
    "  float along = dot(wpos, windDir);",
    "  float cross = dot(wpos, crossDir);",
    "  float swell = fieldSwell(along, cross, uTime);",
    "  float ripple = sin(along * 0.26 - uTime * 1.22 + cross * 0.04) * 0.32;",
    "  float wind = swell * 0.78 + ripple * 0.22;",
    "  float bend = pow(clamp(pos.y, 0.0, 1.2), 1.45);",
    "  vec2 offset = windDir * wind * bend * uBend;",
    "  float flutter = sin(along * 0.18 - uTime * 1.6 + pos.y * 2.0) * bend * bend * 0.045;",
    "  offset += crossDir * flutter;",
    "  pos.x += offset.x;",
    "  pos.z += offset.y;",
    "  vShade = 0.80 + 0.21 * smoothstep(-0.65, 0.85, swell);",
    "  vGrain = 0.94 + 0.10 * fract(sin(dot(wpos, vec2(12.9898, 78.233))) * 43758.5453);",
    "  vPatch = 0.5 + 0.5 * sin(wpos.x * 0.19 + wpos.y * 0.13) * cos(wpos.y * 0.17 - wpos.x * 0.11);",
    "  vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);",
    "  vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);",
    "  vWorldPos = worldPos.xyz;",
    "  vec4 mvPosition = viewMatrix * worldPos;",
    "  gl_Position = projectionMatrix * mvPosition;",
    "  #include <fog_vertex>",
    "}"
  ].join("\n");

  var GRASS_FRAG = [
    "uniform vec3 uColorA;",
    "uniform vec3 uColorB;",
    "uniform vec3 uColorHead;",
    "uniform vec3 uSunDir;",
    "uniform vec3 uRimColor;",
    "uniform float uDay;",
    "varying float vHeight;",
    "varying float vPart;",
    "varying float vShade;",
    "varying float vGrain;",
    "varying float vPatch;",
    "varying vec3 vWorldPos;",
    "varying vec3 vNormal;",
    "#include <common>",
    "#include <fog_pars_fragment>",
    "void main() {",
    "  vec3 N = normalize(vNormal);",
    "  vec3 V = normalize(cameraPosition - vWorldPos);",
    "  N = faceforward(N, -V, N);",
    "  vec3 L = uSunDir;",
    "  float wrap = clamp(dot(N, L) * 0.46 + 0.54, 0.0, 1.0);",
    "  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.2);",
    "  float h = clamp(vHeight / 0.52, 0.0, 1.0);",
    "  vec3 stem = uColorB * 0.88;",
    "  vec3 leaf = mix(uColorB, uColorA, 0.55);",
    "  vec3 tip = mix(uColorA, uColorHead, 0.64);",
    "  vec3 col = mix(stem, leaf, smoothstep(0.08, 0.46, h));",
    "  col = mix(col, tip, smoothstep(0.48, 0.92, h));",
    "  col *= mix(vec3(0.93, 1.02, 0.95), vec3(1.06, 1.01, 0.86), vPatch);",
    "  col *= vGrain * vShade * mix(0.80, 1.18, wrap);",
    "  if (uDay > 0.005) {",
    "    vec3 H = normalize(L + V);",
    "    float specBase = max(dot(N, H), 0.0);",
    "    float s2 = specBase * specBase; float s4 = s2 * s2; float s8 = s4 * s4;",
    "    float spec = s8 * s8 * s4;",
    "    float back = pow(max(dot(-N, L), 0.0), 1.35);",
    "    float sss = pow(max(dot(V, -L), 0.0), 3.5);",
    "    col += vec3(1.0, 0.77, 0.39) * sss * smoothstep(0.48, 0.96, h) * (0.32 + 0.68 * back) * vShade * 0.36 * uDay;",
    "    col += vec3(0.92, 1.0, 0.55) * spec * 0.08 * uDay;",
    "    col += vec3(0.55, 0.82, 0.28) * back * 0.08 * uDay;",
    "  }",
    "  col += uRimColor * rim * mix(0.24, 0.18, uDay);",
    "  col += vec3(0.08, 0.12, 0.04) * (1.0 - smoothstep(0.0, 0.35, h)) * 0.16;",
    "  gl_FragColor = vec4(col, 1.0);",
    "  #include <fog_fragment>",
    "}"
  ].join("\n");

  var FLOWER_FRAG = [
    "uniform vec3 uColorA;",
    "uniform vec3 uColorB;",
    "uniform vec3 uColorHead;",
    "uniform vec3 uSunDir;",
    "uniform vec3 uRimColor;",
    "uniform float uDay;",
    "varying float vHeight;",
    "varying float vPart;",
    "varying float vShade;",
    "varying float vGrain;",
    "varying vec3 vWorldPos;",
    "varying vec3 vNormal;",
    "#include <common>",
    "#include <fog_pars_fragment>",
    "void main() {",
    "  vec3 N = normalize(vNormal);",
    "  vec3 V = normalize(cameraPosition - vWorldPos);",
    "  N = faceforward(N, -V, N);",
    "  vec3 L = uSunDir;",
    "  float wrap = clamp(dot(N, L) * 0.46 + 0.54, 0.0, 1.0);",
    "  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);",
    "  vec3 stem = uColorB * 0.92;",
    "  vec3 petal = uColorA;",
    "  vec3 heart = uColorHead;",
    "  vec3 col = mix(stem, petal, smoothstep(0.4, 0.8, vPart));",
    "  col = mix(col, heart, smoothstep(1.4, 1.8, vPart));",
    "  col *= (0.97 + (vGrain - 0.94) * 0.7) * vShade * mix(0.86, 1.16, wrap);",
    "  col += petal * rim * mix(0.22, 0.32, uDay);",
    "  col += uRimColor * rim * mix(0.22, 0.12, uDay);",
    "  if (uDay > 0.005) {",
    "    vec3 H = normalize(L + V);",
    "    float sb = max(dot(N, H), 0.0);",
    "    float s2 = sb * sb; float s4 = s2 * s2; float s8 = s4 * s4;",
    "    float spec = s8 * s8 * s8 * s4;",
    "    col += vec3(1.0, 0.96, 0.72) * spec * 0.18 * uDay;",
    "  }",
    "  gl_FragColor = vec4(col, 1.0);",
    "  #include <fog_fragment>",
    "}"
  ].join("\n");

  function lerpHex(a, b, t) {
    var c1 = new THREE.Color(a);
    var c2 = new THREE.Color(b);
    return c1.lerp(c2, t).getHex();
  }

  function isSafariEngine() {
    var ua = navigator.userAgent || "";
    return /Safari/i.test(ua) && !/Chrome|Chromium|Android/i.test(ua);
  }

  function lockSrgbOutput(renderer) {
    if (renderer.outputEncoding !== undefined) renderer.outputEncoding = THREE.sRGBEncoding;
    var gl = renderer.getContext();
    if (!gl) return;
    try {
      if ("drawingBufferColorSpace" in gl) gl.drawingBufferColorSpace = "srgb";
      if ("unpackColorSpace" in gl) gl.unpackColorSpace = "srgb";
    } catch (e) { /* older WebKit */ }
  }

  function lakeRadius2(x, z) {
    var dx = (x - LAKE.x) / LAKE.rx;
    var dz = (z - LAKE.z) / LAKE.rz;
    // 岸线、湖床和植被共用轮廓，避免圆盘边缘与地形脱节。
    var angle = Math.atan2(dz, dx);
    var shore = 1 + 0.12 * Math.sin(angle * 3 + 0.5) + 0.065 * Math.cos(angle * 5 - 0.8);
    return (dx * dx + dz * dz) / (shore * shore);
  }

  function inLake(x, z) {
    return lakeRadius2(x, z) < 1.10;
  }

  function terrainHeight(x, z) {
    var hills =
      Math.sin(x * 0.11) * 1.55 +
      Math.cos(z * 0.09) * 1.2 +
      Math.sin((x + z) * 0.065) * 0.7 +
      Math.cos(x * 0.04 - z * 0.05) * 0.35;
    var clods =
      Math.sin(x * 1.35 + z * 0.62) * 0.045 +
      Math.cos(x * 0.88 - z * 1.18) * 0.032 +
      Math.sin(x * 2.4 + z * 1.9) * 0.018;
    var furrows = Math.sin(x * 0.72 + z * 0.28) * 0.055;
    var h = hills + clods + furrows;
    var r2 = lakeRadius2(x, z);
    if (r2 < 2.8) {
      // 在岸线处连续穿过水位，向外逐渐接回原草坡，不挖陡直的盆壁。
      var radius = Math.sqrt(r2);
      var bank = LAKE.level + (radius - 1) * 0.9;
      var t = THREE.MathUtils.clamp((r2 - 1.12) / 1.68, 0, 1);
      var blend = t * t * (3 - 2 * t);
      h = bank * (1 - blend) + h * blend;
    }
    return h;
  }

  function setPart(geo, part) {
    var arr = new Float32Array(geo.attributes.position.count);
    var i;
    for (i = 0; i < arr.length; i++) arr[i] = part;
    geo.setAttribute("aPart", new THREE.BufferAttribute(arr, 1));
    return geo;
  }

  function mergeGeometries(geometries) {
    var positions = [];
    var parts = [];
    var indices = [];
    var offset = 0;
    var g, pos, partAttr, i;
    for (g = 0; g < geometries.length; g++) {
      pos = geometries[g].attributes.position;
      partAttr = geometries[g].attributes.aPart;
      for (i = 0; i < pos.count; i++) {
        positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        parts.push(partAttr ? partAttr.getX(i) : 0);
      }
      if (geometries[g].index) {
        for (i = 0; i < geometries[g].index.count; i++) {
          indices.push(geometries[g].index.getX(i) + offset);
        }
      } else {
        for (i = 0; i < pos.count; i++) indices.push(offset + i);
      }
      offset += pos.count;
      geometries[g].dispose();
    }
    var merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    merged.setAttribute("aPart", new THREE.Float32BufferAttribute(parts, 1));
    merged.setIndex(indices);
    merged.computeVertexNormals();
    return merged;
  }

  function bladeAt(w, h, x, y, z, rotX, rotY, rotZ, segs) {
    var geo = new THREE.PlaneGeometry(w, h, 1, segs || 4);
    geo.translate(0, h * 0.5, 0);
    var pos = geo.attributes.position;
    var i, py, t;
    for (i = 0; i < pos.count; i++) {
      py = pos.getY(i);
      t = THREE.MathUtils.clamp(py / Math.max(h, 0.001), 0, 1);
      pos.setX(i, pos.getX(i) * (1.0 - t * 0.88));
      pos.setZ(i, pos.getZ(i) + t * t * 0.018);
    }
    geo.rotateX(rotX);
    geo.rotateY(rotY);
    geo.rotateZ(rotZ);
    geo.translate(x, y, z);
    return geo;
  }

  function planeAt(w, h, x, y, z, rotX, rotY, rotZ) {
    var geo = new THREE.PlaneGeometry(w, h, 1, 1);
    geo.translate(0, h * 0.5, 0);
    geo.rotateX(rotX);
    geo.rotateY(rotY);
    geo.rotateZ(rotZ);
    geo.translate(x, y, z);
    return geo;
  }

  function createGrassClumpGeometry() {
    var parts = [];
    var count = 10;
    var i, yaw, lean, h, w, ox, oz, rad;
    for (i = 0; i < count; i++) {
      yaw = (i / count) * Math.PI * 2 + (i % 3) * 0.14;
      lean = ((i % 5) - 2) * 0.075;
      h = 0.42 + (i % 4) * 0.072;
      w = 0.096 + (i % 3) * 0.02;
      rad = 0.09 + (i % 5) * 0.042;
      ox = Math.sin(yaw) * rad;
      oz = Math.cos(yaw) * rad;
      parts.push(bladeAt(w, h, ox, 0, oz, -0.08 - (i % 3) * 0.03, yaw, lean, 3));
      if (i % 2 === 0) {
        parts.push(bladeAt(w * 1.35, h * 0.34, ox + 0.025, h * 0.14, oz, -0.34, yaw + 0.45, 0.44, 1));
      }
    }
    return mergeGeometries(parts);
  }

  function createUndergrowthGeometry() {
    var parts = [];
    var count = 7;
    var i, yaw, ox, oz;
    for (i = 0; i < count; i++) {
      yaw = (i / count) * Math.PI * 2 + (i % 2) * 0.18;
      ox = Math.sin(yaw) * (0.08 + (i % 3) * 0.032);
      oz = Math.cos(yaw) * (0.08 + (i % 3) * 0.032);
      parts.push(bladeAt(0.088, 0.28 + (i % 3) * 0.045, ox, 0, oz, -0.07, yaw, (i - 3) * 0.065, 2));
    }
    return mergeGeometries(parts);
  }

  function createCarpetGeometry() {
    var parts = [];
    var count = 6;
    var i, yaw, ox, oz;
    for (i = 0; i < count; i++) {
      yaw = (i / count) * Math.PI * 2 + 0.15;
      ox = Math.sin(yaw) * (0.07 + (i % 3) * 0.03);
      oz = Math.cos(yaw) * (0.07 + (i % 3) * 0.03);
      parts.push(bladeAt(0.098, 0.17 + (i % 3) * 0.036, ox, 0, oz, -0.05, yaw, (i - 2.5) * 0.055, 1));
    }
    return mergeGeometries(parts);
  }

  function createFlowerGeometry() {
    var parts = [];
    var p, a, px, pz, i;
    parts.push(setPart(bladeAt(0.013, 0.4, 0, 0, 0, 0, 0, 0.025, 3), 0));
    parts.push(setPart(bladeAt(0.013, 0.4, 0, 0, 0, 0, Math.PI * 0.5, -0.02, 3), 0));
    for (i = 0; i < 2; i++) {
      a = i === 0 ? 0.55 : -0.55;
      parts.push(setPart(bladeAt(0.08, 0.06, Math.sin(a) * 0.018, 0.145 + i * 0.078, Math.cos(a) * 0.01, -0.45, a, 0.55, 2), 0));
      parts.push(setPart(bladeAt(0.07, 0.052, Math.sin(-a) * 0.016, 0.222 + i * 0.066, 0, 0.4, -a, -0.48, 2), 0));
    }
    for (p = 0; p < 7; p++) {
      a = (p / 7) * Math.PI * 2;
      px = Math.cos(a) * 0.038;
      pz = Math.sin(a) * 0.038;
      parts.push(setPart(planeAt(0.078, 0.064, px, 0.4, pz, -0.72, a, 0.08), 1));
      parts.push(setPart(planeAt(0.078, 0.064, px, 0.4, pz, -0.72, a + Math.PI * 0.5, 0.08), 1));
    }
    for (p = 0; p < 5; p++) {
      a = (p / 5) * Math.PI * 2 + 0.31;
      px = Math.cos(a) * 0.02;
      pz = Math.sin(a) * 0.02;
      parts.push(setPart(planeAt(0.046, 0.034, px, 0.411, pz, -0.55, a, 0.05), 1));
    }
    for (p = 0; p < 4; p++) {
      a = (p / 4) * Math.PI * 2 + 0.2;
      parts.push(setPart(planeAt(0.031, 0.02, Math.cos(a) * 0.009, 0.424, Math.sin(a) * 0.009, -0.2, a, 0), 2));
    }
    parts.push(setPart(planeAt(0.025, 0.024, 0, 0.428, 0, -0.15, 0, 0), 2));
    parts.push(setPart(planeAt(0.025, 0.024, 0, 0.428, 0, -0.15, Math.PI * 0.5, 0), 2));
    return mergeGeometries(parts);
  }

  // 两种野花共用植物着色器：五瓣金凤花与分层紫色花穗。
  function createWildflowerGeometry(spike) {
    var parts = [], height = spike ? 0.64 : 0.46;
    parts.push(setPart(bladeAt(0.016, height, 0, 0, 0, 0, 0, 0, 3), 0));
    parts.push(setPart(bladeAt(0.016, height, 0, 0, 0, 0, Math.PI / 2, 0, 3), 0));
    for (var leaf = 0; leaf < 3; leaf++) {
      parts.push(setPart(bladeAt(0.055, 0.14, 0, 0.12 + leaf * 0.07, 0, 0.75, leaf * 2.4, 0.3, 2), 0));
    }
    var tiers = spike ? 4 : 1, petals = spike ? 4 : 5;
    for (var tier = 0; tier < tiers; tier++) {
      for (var petal = 0; petal < petals; petal++) {
        var angle = petal / petals * Math.PI * 2 + tier * 0.8;
        var radius = spike ? 0.033 - tier * 0.004 : 0.051;
        var g = new THREE.CircleGeometry(spike ? 0.03 - tier * 0.003 : 0.045, 7);
        g.scale(spike ? 0.7 : 0.85, 1, 1);
        g.rotateX(spike ? -0.45 : -1.05);
        g.translate(0, 0, radius);
        g.rotateY(angle);
        g.translate(0, height - (spike ? 0.17 - tier * 0.055 : 0), 0);
        parts.push(setPart(g, 1));
      }
    }
    if (!spike) {
      var center = new THREE.CircleGeometry(0.024, 8);
      center.rotateX(-Math.PI / 2);
      center.translate(0, height + 0.01, 0);
      parts.push(setPart(center, 2));
    }
    return mergeGeometries(parts);
  }

  function canvasTex(w, h, paint) {
    var cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    paint(cv.getContext("2d"), w, h);
    var tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  }

  function makeSoilTexture() {
    var size = 256;
    var canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#6b5330";
    ctx.fillRect(0, 0, size, size);
    var i, x, y, r, g, dark;
    for (i = 0; i < 18; i++) {
      x = Math.random() * size;
      y = Math.random() * size;
      r = 16 + Math.random() * 42;
      g = ctx.createRadialGradient(x, y, 0, x, y, r);
      dark = Math.random() > 0.45;
      g.addColorStop(0, dark ? "rgba(42, 32, 18, 0.38)" : "rgba(120, 98, 58, 0.28)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    var img = ctx.getImageData(0, 0, size, size);
    var px = img.data;
    for (i = 0; i < px.length; i += 4) {
      var n = (Math.random() - 0.5) * 38;
      px[i] = Math.max(0, Math.min(255, px[i] + n));
      px[i + 1] = Math.max(0, Math.min(255, px[i + 1] + n * 0.85));
      px[i + 2] = Math.max(0, Math.min(255, px[i + 2] + n * 0.55));
    }
    ctx.putImageData(img, 0, 0);
    for (i = 0; i < 160; i++) {
      x = Math.random() * size;
      y = Math.random() * size;
      r = 0.5 + Math.random() * 1.6;
      var shade = 70 + Math.floor(Math.random() * 90);
      ctx.fillStyle = "rgba(" + shade + "," + (shade - 12) + "," + (shade - 28) + "," + (0.22 + Math.random() * 0.35) + ")";
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.55 + Math.random() * 0.55), Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(40, 28, 14, 0.12)";
    ctx.lineWidth = 1.0;
    for (i = 0; i < 10; i++) {
      y = (i / 10) * size + Math.random() * 6;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (x = 0; x <= size; x += 24) {
        ctx.lineTo(x, y + Math.sin(x * 0.06 + i) * 2.5);
      }
      ctx.stroke();
    }
    var texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  }

  function drawCloudLobe(ctx, x, y, rx, ry, alpha) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
    g.addColorStop(0, "rgba(255,255,255," + alpha + ")");
    g.addColorStop(0.55, "rgba(255,255,255," + (alpha * 0.96) + ")");
    g.addColorStop(0.82, "rgba(255,255,255," + (alpha * 0.42) + ")");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
        ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }

  function makeCloudTexture(variant) {
    var layouts = [
      [
        [0.5, 0.7, 0.4, 0.2, 0.95],
        [0.28, 0.54, 0.16, 0.18, 0.9],
        [0.42, 0.42, 0.18, 0.22, 0.95],
        [0.58, 0.4, 0.2, 0.24, 1],
        [0.73, 0.52, 0.15, 0.18, 0.88],
        [0.5, 0.56, 0.17, 0.16, 0.82]
      ],
      [
        [0.5, 0.72, 0.42, 0.18, 0.94],
        [0.24, 0.58, 0.14, 0.16, 0.86],
        [0.38, 0.44, 0.17, 0.2, 0.94],
        [0.54, 0.38, 0.19, 0.23, 1],
        [0.7, 0.46, 0.16, 0.19, 0.9],
        [0.82, 0.6, 0.12, 0.14, 0.8]
      ],
      [
        [0.5, 0.68, 0.36, 0.19, 0.92],
        [0.32, 0.5, 0.18, 0.2, 0.93],
        [0.5, 0.4, 0.2, 0.24, 1],
        [0.68, 0.5, 0.17, 0.19, 0.9],
        [0.44, 0.58, 0.14, 0.14, 0.8]
      ]
    ];
    var tex = canvasTex(256, 128, function (ctx, w, h) {
      ctx.clearRect(0, 0, w, h);
      var layout = layouts[variant % layouts.length];
      var i, lobe;
      for (i = 0; i < layout.length; i++) {
        lobe = layout[i];
        drawCloudLobe(ctx, lobe[0] * w, lobe[1] * h, lobe[2] * w, lobe[3] * h, lobe[4]);
      }
      ctx.globalCompositeOperation = "destination-in";
      var cut = ctx.createLinearGradient(0, h * 0.18, 0, h);
      cut.addColorStop(0, "rgba(0,0,0,0)");
      cut.addColorStop(0.16, "rgba(0,0,0,0.85)");
      cut.addColorStop(0.34, "rgba(0,0,0,1)");
      cut.addColorStop(0.8, "rgba(0,0,0,1)");
      cut.addColorStop(0.93, "rgba(0,0,0,0)");
      ctx.fillStyle = cut;
      ctx.fillRect(0, 0, w, h);
      var image = ctx.getImageData(0, 0, w, h);
      var px = image.data;
      for (i = 0; i < px.length; i += 4) {
        px[i] = 255;
        px[i + 1] = 255;
        px[i + 2] = 255;
      }
      ctx.putImageData(image, 0, 0);
    });
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.premultiplyAlpha = true;
    return tex;
  }

  function makePlantMaterial(frag, colorA, colorB, colorHead, extras) {
    var uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uWindDir: { value: new THREE.Vector2(0.92, 0.38).normalize() },
        uBend: { value: extras.bend },
        uColorA: { value: new THREE.Color(colorA) },
        uColorB: { value: new THREE.Color(colorB) },
        uColorHead: { value: new THREE.Color(colorHead) },
        uSunDir: { value: new THREE.Vector3(0.55, 0.62, -0.55) },
        uRimColor: { value: new THREE.Color(PALETTE.rim) },
        uDay: { value: 1 }
      }
    ]);
    return new THREE.ShaderMaterial({
      uniforms: uniforms,
      vertexShader: PLANT_VERT,
      fragmentShader: frag,
      side: THREE.DoubleSide,
      fog: true
    });
  }

  var sceneRuntime = window.RiumHillRuntime;
  var yieldWork = sceneRuntime ? sceneRuntime.yieldTask : function () { return new Promise(function (resolve) { setTimeout(resolve, 0); }); };

  async function scatterGrid(mesh, cols, rows, width, depth, zCenter, stagger, scaleBase, scaleJitter, heightScale) {
    var arr = mesh.instanceMatrix.array;
    var baseYaw = Math.atan2(0.38, 0.92);
    var r, c, u, v, x, z, y, s, sy, ry, rz, cy, syYaw, cz, szRoll, idx;
    var n = 0;
    for (r = 0; r < rows; r++) {
      v = r / Math.max(rows - 1, 1);
      for (c = 0; c < cols; c++) {
        u = c / Math.max(cols - 1, 1);
        x = (u - 0.5) * width + (Math.random() - 0.5) * 0.1 + (r % 2 ? stagger : 0);
        z = zCenter + (v - 0.5) * depth + (Math.random() - 0.5) * 0.1;
        y = terrainHeight(x, z);
        idx = n * 16;
        if (inLake(x, z)) {
          arr[idx] = arr[idx + 1] = arr[idx + 2] = arr[idx + 3] = 0;
          arr[idx + 4] = arr[idx + 5] = arr[idx + 6] = arr[idx + 7] = 0;
          arr[idx + 8] = arr[idx + 9] = arr[idx + 10] = arr[idx + 11] = 0;
        } else {
          ry = baseYaw + (Math.random() - 0.5) * 0.18;
          rz = (Math.random() - 0.5) * 0.04;
          s = scaleBase + Math.random() * scaleJitter;
          sy = s * heightScale * (0.88 + Math.random() * 0.28);
          cy = Math.cos(ry); syYaw = Math.sin(ry);
          cz = Math.cos(rz); szRoll = Math.sin(rz);
          arr[idx] = cy * cz * s;
          arr[idx + 1] = szRoll * s;
          arr[idx + 2] = -syYaw * cz * s;
          arr[idx + 3] = 0;
          arr[idx + 4] = -cy * szRoll * sy;
          arr[idx + 5] = cz * sy;
          arr[idx + 6] = syYaw * szRoll * sy;
          arr[idx + 7] = 0;
          arr[idx + 8] = syYaw * s;
          arr[idx + 9] = 0;
          arr[idx + 10] = cy * s;
          arr[idx + 11] = 0;
        }
        arr[idx + 12] = x;
        arr[idx + 13] = y;
        arr[idx + 14] = z;
        arr[idx + 15] = 1;
        n += 1;
      }
      if ((r + 1) % 8 === 0) await yieldWork();
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  async function scatterFlowers(mesh, count, width, depth, zCenter) {
    var dummy = new THREE.Object3D();
    var n = 0;
    var attempts = 0;
    var x, z, patch, s, viewDist, farBoost;

    function placeFlower(px, pz, extraScale) {
      if (inLake(px, pz)) return false;
      viewDist = Math.hypot(px - HOME_POS.x, pz - HOME_POS.z);
      farBoost = THREE.MathUtils.clamp((viewDist - 10) / 32, 0, 1);
      dummy.position.set(px, terrainHeight(px, pz) - 0.024 - farBoost * 0.016, pz);
      dummy.rotation.set((Math.random() - 0.5) * 0.08, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.08);
      s = extraScale * (0.94 + Math.random() * 0.18);
      var xz = s * (1 + farBoost * 0.95);
      var y = s * (0.98 + Math.random() * 0.1) * (1 + farBoost * 0.1);
      dummy.scale.set(xz, y, xz);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      n += 1;
      return true;
    }

    while (n < count && attempts < count * 20) {
      attempts += 1;
      x = (Math.random() - 0.5) * width;
      z = zCenter + (Math.random() - 0.5) * depth;
      patch = Math.sin(x * 0.31) * Math.cos(z * 0.27) + Math.sin(x * 0.17 + z * 0.21);
      if (Math.random() > 0.72 + patch * 0.2) continue;
      placeFlower(x, z, 0.92 + Math.random() * 0.32);
      if (n % 256 === 0) await yieldWork();
    }
    var fillTries = 0;
    while (n < count && fillTries < count * 40) {
      fillTries += 1;
      x = (Math.random() - 0.5) * width;
      z = zCenter + (Math.random() - 0.5) * depth;
      placeFlower(x, z, 0.96 + Math.random() * 0.24);
      if (n % 256 === 0) await yieldWork();
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  // 一张小图集容纳八种松树和八种阔叶树。留出边距，避免远处采样串色。
  function makeRidgeTrees(random) {
    return canvasTex(512, 512, function (ctx) {
      function tuft(x, y, rx, ry, color) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, -0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      for (var i = 0; i < 16; i++) {
        ctx.save();
        ctx.translate((i % 4) * 128 + 64, Math.floor(i / 4) * 128);
        ctx.fillStyle = '#354334';
        ctx.fillRect(-2, 35, 4, 88);
        if (i < 8) {
          // 由下往上叠加枝簇，每一层的向光面朝右。
          for (var row = 0; row < 9; row++) {
            var y = 98 - row * 10;
            var span = (10 - row) * (3.6 + random() * 1.5);
            for (var side = -1; side <= 1; side += 2) {
              var reach = span * side * (0.72 + random() * 0.34);
              ctx.fillStyle = side < 0 ? '#1e4039' : '#355c40';
              ctx.beginPath();
              ctx.moveTo(0, y - 14);
              for (var b = 6; b >= 0; b--) {
                ctx.lineTo(reach * b / 6, y + random() * 9 - (6 - b) * 0.85);
              }
              ctx.fill();
              tuft(reach * 0.62, y - 3, span * 0.26, 3, side < 0 ? '#345942' : '#668045');
            }
          }
        } else {
          var tint = i % 2 ? '#99ab47' : '#739647';
          tuft(0, 60, 37, 44, '#244738');
          for (var j = 0; j < 36; j++) {
            var a = j * 2.4;
            var r = Math.sqrt(random()) * 37;
            var cx = Math.cos(a) * r, cy = 58 + Math.sin(a) * r;
            var size = 9 + random() * 10;
            var lit = cx * 0.6 - cy + random() * 24;
            tuft(cx, cy, size, size * 0.85, lit < -45 ? '#285039' : '#527636');
            tuft(cx + 3, cy - 4, size * 0.78, size * 0.54, lit < -45 ? '#41673a' : tint);
          }
        }
        ctx.restore();
      }
    });
  }

  // 山坡按真实纵深展开。主场景和湖中倒影共用几何、纹理与日夜参数。
  async function createDistantRidges() {
    var seed = 7391;
    function jitter() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    var trees = makeRidgeTrees(jitter);
    // 透明边缘参与缩略图滤波，预乘后再还原树冠色，避免小树出现黑边。
    trees.premultiplyAlpha = true;
    var samples = Float32Array.from({ length: 1024 }, function () { return jitter() * 2 - 1; });
    function noise(x) {
      var i = Math.floor(x), f = x - i;
      return THREE.MathUtils.lerp(samples[i & 1023], samples[(i + 1) & 1023], f * f * (3 - 2 * f));
    }
    function hill(x, center, width) {
      return Math.exp(-Math.pow((x - center) / width, 2));
    }

    // 山口留在画面中央，两侧近坡错开，坐下时仍能看见远峰。
    var layers = [
      { z: -89, width: 202, depth: 18, crags: 1.8, trees: 0, crest: function (x) {
        return 6.4 + 5.6 * hill(x, -40, 16) + 3.6 * hill(x, -21, 8) +
          5.8 * hill(x, 50, 19) + 2.4 * noise(x * 0.075);
      } },
      { z: -69, width: 180, depth: 14, crags: 0.9, trees: 0.82, crest: function (x) {
        return 3.9 + 3.7 * hill(x, -21, 18) + 4.1 * hill(x, 34, 15) +
          1.6 * noise(x * 0.11 + 48) - 1.4 * hill(x, 7, 12);
      } },
      { z: -52, width: 156, depth: 12, crags: 0.38, trees: 1.2, crest: function (x) {
        return 2.3 + 3.4 * hill(x, 22, 16) + 1.5 * Math.sin(x * 0.104 + 0.9) +
          0.72 * noise(x * 0.18 + 72);
      } },
      { z: -39, width: 138, depth: 10, crags: 0.18, trees: 1.68, crest: function (x) {
        return -1.6 + 4.2 * hill(x, -22, 15) + 3.7 * hill(x, 33, 17) +
          0.8 * Math.cos(x * 0.18) + 0.5 * noise(x * 0.23 + 38);
      } }
    ];
    var positions = [], shades = [], uvs = [], indices = [];
    var cols = 288, rows = 12;
    function addTree(x, y, z, scale, fog, light, density) {
      var pine = jitter() < 0.18 + density * 0.36;
      var tile = Math.floor(jitter() * 8) + (pine ? 0 : 8);
      var u = tile % 4 / 4, v = 1 - Math.floor(tile / 4) / 4;
      var h = scale * (0.56 + jitter() * 0.88) * (pine ? 1.18 : 0.86);
      var w = h * (pine ? 0.43 : 0.62);
      var start = positions.length / 3;
      var sun = light + jitter() * 0.34 - 0.17;
      for (var k = 0; k < 4; k++) {
        var right = k % 2, top = k >> 1;
        positions.push(x + (2 * right - 1) * w, y + (top - 0.12) * h, z);
        uvs.push(u + right * 0.25, v - (1 - top) * 0.25);
        shades.push(fog + 0.15 * (1 - top), sun + top * 0.36, density, 0);
      }
      indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
    }

    for (var layer = 0; layer < layers.length; layer++) {
      var cfg = layers[layer];
      var start = positions.length / 3;
      var dx = cfg.width / cols;
      for (var row = 0; row <= rows; row++) {
        var t = row / rows;
        for (var col = 0; col <= cols; col++) {
          var x = (col - cols / 2) * dx;
          // 让山脊纹理顺着沟谷斜向延伸，远峰岩壁陡峭，近处逐渐过渡为缓坡。
          var fold = x + t * (5 * noise(x * 0.045 + layer) + 3) + layer * 81;
          var crags = noise(fold * 0.25) + 0.52 * noise(fold * 0.61) + 0.22 * noise(fold * 1.35);
          var y = cfg.crest(x) + cfg.crags * crags + t * noise(fold * 0.16) * 2.3;
          y -= t * (3 + cfg.crags * 3) + t * t * 5 + Math.pow(t, 8) * 9;
          var z = cfg.z + t * cfg.depth + x * x * 0.0012;
          var patch = noise(fold * 0.11 + t * 2) + noise(x * 0.42 - t * 4) * 0.38;
          var cover = noise(x * 0.14 + layer * 39 + t * 1.6) + 0.42 * noise(fold * 0.48 + t * 3);
          cover += 0.65 * noise(x * 0.22 - t * 6 + layer * 21);
          if (layer === 1) cover += 1.65 * hill(x, -25 - t * 17, 9) + hill(x, -14 + t * 8, 4);
          if (layer === 2) cover += hill(x, 3 - t * 13, 5) + 0.8 * hill(x, 14 + t * 7, 3.5);
          var density = cfg.trees ? THREE.MathUtils.smoothstep(cover, -0.25, 0.7) : 0;
          positions.push(x, y, z);
          // 负 U 标记坡面，V 的整数部分区分山脊，小数部分沿坡向下。
          uvs.push(x - 128, layer + t * 0.99);
          shades.push(0.65 - layer * 0.16 + t * 0.34, 0, density, patch);
        }
      }
      // 用相邻顶点的高差求出受光面，树根直接落在同一条网格边上。
      for (var j = 0; j < rows; j++) {
        for (var i = 0; i < cols; i++) {
          var a = start + j * (cols + 1) + i, b = a + cols + 1;
          indices.push(a, b, a + 1, b, b + 1, a + 1);
          var slope = (positions[3 * a + 4] - positions[3 * a + 1]) / dx;
          var light = -slope / Math.sqrt(0.22 + slope * slope);
          shades[4 * a + 1] = light;
          var woods = shades[4 * a + 2];
          if (j > 8 || woods < 0.08 || jitter() > woods * 1.38) continue;
          var f = jitter();
          addTree(positions[a * 3] + f * dx, positions[a * 3 + 1] + f * slope * dx,
            THREE.MathUtils.lerp(positions[a * 3 + 2], positions[a * 3 + 5], f),
            cfg.trees, shades[4 * a], light, woods);
        }
      }
      await yieldWork();
    }

    // 两个尺度共用同一张可平铺的噪声图，远处由 mipmap 平滑细纹。
    var grain = new THREE.DataTexture(Uint8Array.from({ length: 64 * 64 * 4 }, function () {
      return jitter() * 256;
    }), 64, 64, THREE.RGBAFormat);
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    grain.magFilter = THREE.LinearFilter;
    grain.minFilter = THREE.LinearMipmapLinearFilter;
    grain.generateMipmaps = true;
    grain.needsUpdate = true;
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute("aRidge", new THREE.Float32BufferAttribute(shades, 4));
    geo.setIndex(indices);
    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uTrees: { value: trees },
        uGrain: { value: grain },
        uHorizon: { value: new THREE.Color(PALETTE.horizon) },
        uHaze: { value: new THREE.Color(PALETTE.haze) },
        uSunGlow: { value: PALETTE.skyGlow }
      },
      vertexShader: [
        "attribute vec4 aRidge;",
        "varying vec4 vRidge;",
        "varying vec2 vUv;",
        "void main() {",
        "  vRidge = aRidge;",
        "  vUv = uv;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform sampler2D uTrees;",
        "uniform sampler2D uGrain;",
        "uniform vec3 uHorizon;",
        "uniform vec3 uHaze;",
        "uniform float uSunGlow;",
        "varying vec4 vRidge;",
        "varying vec2 vUv;",
        "void main() {",
        "  float fog = vRidge.x, sun = vRidge.y;",
        "  vec3 day;",
        "  if (vUv.x >= 0.0) {",
        "    vec4 tree = texture2D(uTrees, vUv);",
        "    if (tree.a < 0.36) discard;",
        "    day = tree.rgb / tree.a * (0.95 + sun * 0.23);",
        "  } else {",
        "    float x = vUv.x + 128.0, t = fract(vUv.y);",
        "    vec2 p = vec2(x * 0.018, vUv.y * 0.56 + vRidge.w * 0.018);",
        "    vec2 tuft = texture2D(uGrain, p).rg - 0.5;",
        "    vec2 fleck = texture2D(uGrain, p * vec2(4.3, 3.1)).rg - 0.5;",
        "    float grain = tuft.x * 0.62 + fleck.x * 0.46;",
        "    float field = vRidge.w + grain + sun * 0.26;",
        "    vec3 grass = mix(vec3(0.31, 0.54, 0.25), vec3(0.80, 0.79, 0.33),",
        "                     smoothstep(-1.0, 1.4, field));",
        "    float forest = smoothstep(0.07, 0.96, vRidge.z + grain * 0.48);",
        "    vec3 land = mix(grass, vec3(0.13, 0.29, 0.20), forest * 0.88);",
        "    float rock = 1.0 - smoothstep(0.55, 1.85, vUv.y);",
        "    day = mix(land, vec3(0.28, 0.39, 0.49), rock * (1.0 - forest * 0.80));",
        "    day += vec3(0.16, 0.115, 0.055) * (sun + grain) * (1.0 - forest * 0.54);",
        "    day += (tuft.y + fleck.y) * 0.088;",
        // 在中景草坡留一条向山口逐渐收细的土路，经过密林时隐去。
        "    if (floor(vUv.y) == 2.0) {",
        "      float trail = 2.0 + 13.0 * t + 4.0 * sin(10.0 * t - 0.9);",
        "      float d = abs(x - trail + grain * 0.18);",
        "      float width = 0.07 + t * 0.44;",
        "      float path = (1.0 - smoothstep(width, width + 0.20, d)) * (1.0 - forest);",
        "      day = mix(day, vec3(0.94, 0.83, 0.57) + grain * 0.12, path * 0.78);",
        "    }",
        "    fog += 0.10 * smoothstep(0.12, 0.72, t + tuft.x * 0.18);",
        "  }",
        "  float value = dot(day, vec3(0.36, 0.54, 0.10));",
        "  vec3 night = vec3(0.012, 0.036, 0.067) + vec3(0.17, 0.29, 0.36) * value;",
        "  vec3 haze = mix(uHorizon, uHaze, 0.30);",
        "  haze = mix(haze, vec3(0.94, 0.83, 0.79), smoothstep(0.50, 0.73, fog) * uSunGlow);",
        "  gl_FragColor = vec4(mix(mix(night, day, uSunGlow), haze, min(fog, 0.92)), 1.0);",
        "}"
      ].join("\n")
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.name = "distant-ridges";
    return mesh;
  }

  async function init() {
    var canvas = document.createElement("canvas");
    canvas.id = "hill-bg-canvas";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.colorScheme = "only light";
    document.body.prepend(canvas);

    var initialTheme =
      document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    PALETTE = initialTheme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
    function compactViewport() { return window.innerWidth < 820 || window.innerHeight < 560; }
    var mobile = compactViewport();
    if (mobile) {
      LAKE.x = -0.4;
      LAKE.rx = 6.6;
      LAKE.rz = 4.8;
    }
    var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var subpageBoot =
      document.documentElement.classList.contains("subpage-is-booting");
    var isHomePage = document.body.classList.contains("page-home");
    var isProjectsPage = document.body.classList.contains("page-projects");
    var isGuestbook = document.body.classList.contains("page-guestbook");
    var commentsReady = !isGuestbook || window.__riumCommentsReady === true;
    var windowLoaded = document.readyState === "complete";
    var assetsReady =
      isProjectsPage ||
      windowLoaded;
    var bootMode =
      !reducedMotion &&
      (document.documentElement.classList.contains("home-is-booting") ||
        document.documentElement.classList.contains("subpage-is-booting"));
    var bootStart = null;
    var lastBootFrame = null;
    var homeLoadingProgress = isHomePage && window.RiumHomeLoadingProgress
      ? window.RiumHomeLoadingProgress.create() : null;
    // The bar has no extra CSS easing: it follows the same value as the camera.
    var loadingBar = document.getElementById("home-loading-bar");
    if (homeLoadingProgress && loadingBar) loadingBar.style.transition = "none";
    var bootDuration = subpageBoot
      ? mobile
        ? 1650
        : 1950
      : mobile
        ? 2200
        : 2600;
    var bootFromPos = new THREE.Vector3(0, 2.3, 2.8);
    var bootFromLook = new THREE.Vector3(0, 1.2, -0.4);
    var bootLook = new THREE.Vector3();
    var homePos = new THREE.Vector3(HOME_POS.x, HOME_POS.y, HOME_POS.z);
    var homeLook = new THREE.Vector3(HOME_LOOK.x, HOME_LOOK.y, HOME_LOOK.z);

    // Rendering at the physical 2x DPR on Retina screens quadruples the
    // fragment workload while making little visual difference for this full
    // viewport background.  A 1.5x cap keeps the scene crisp and lowers GPU
    // usage substantially; mobile devices use an even lighter target.
    function cappedPixelRatio() {
      return Math.min(window.devicePixelRatio || 1, compactViewport() ? 1.25 : 1.5);
    }
    var renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: cappedPixelRatio() < 1.5,
      powerPreference: "high-performance",
      alpha: false,
      stencil: false
    });
    window.__hillBackgroundActive = true;
    function sizeRenderer() {
      renderer.setDrawingBufferSize(window.innerWidth, window.innerHeight, cappedPixelRatio());
    }
    sizeRenderer();
    var frameId = null, sceneBuilt = false, contextLost = false;
    var lastRender = null, nextFrame = 0, sceneTime = 0, mirrorFrames = 0;
    function pauseFrames() {
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
      lastRender = null;
      nextFrame = 0;
      mirrorFrames = 0;
    }
    canvas.addEventListener('webglcontextlost', function (event) {
      event.preventDefault();
      contextLost = true;
      document.body.classList.add('hill-background-fallback');
      pauseFrames();
    });
    canvas.addEventListener('webglcontextrestored', function () {
      contextLost = false;
      scheduleFrame();
    });
    renderer.setClearColor(PALETTE.sky, 1);
    if (THREE.ACESFilmicToneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = isSafariEngine() ? PALETTE.exposure * 0.94 : PALETTE.exposure;
    }
    lockSrgbOutput(renderer);

    var scene = new THREE.Scene();
    scene.background = new THREE.Color(PALETTE.sky);
    scene.fog = new THREE.Fog(lerpHex(PALETTE.fog, PALETTE.haze, 0.18), PALETTE.fogNear, PALETTE.fogFar);

    var camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 220);
    if (bootMode) {
      camera.position.copy(bootFromPos);
      camera.fov = 24;
      camera.lookAt(bootFromLook);
    } else {
      camera.position.copy(homePos);
      camera.lookAt(homeLook);
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    var hemi = new THREE.HemisphereLight(PALETTE.zenith, PALETTE.soil, PALETTE.hemi);
    scene.add(hemi);
    var ambient = new THREE.AmbientLight(0xffffff, PALETTE.ambient);
    scene.add(ambient);
    var sunLight = new THREE.DirectionalLight(PALETTE.sun, PALETTE.sunIntensity);
    sunLight.position.set(18, 22, 8);
    scene.add(sunLight);
    var fill = new THREE.DirectionalLight(PALETTE.fill, PALETTE.fillIntensity);
    fill.position.set(-8, 6, -4);
    scene.add(fill);
    var rim = new THREE.DirectionalLight(PALETTE.rim, PALETTE.rimIntensity);
    rim.position.set(-14, 9, -18);
    scene.add(rim);

    var skyGeo = new THREE.SphereGeometry(135, 32, 20);
    var skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color(PALETTE.zenith) },
        uHorizon: { value: new THREE.Color(PALETTE.horizon) },
        uHaze: { value: new THREE.Color(PALETTE.haze) },
        uSunDir: { value: new THREE.Vector3(0.55, 0.62, -0.55).normalize() },
        uMoonDir: { value: new THREE.Vector3(-0.5, 0.58, -0.64).normalize() },
        uSunGlow: { value: PALETTE.skyGlow },
        uMoonGlow: { value: PALETTE.moonGlow },
        uMeteor: { value: new THREE.Vector3() },
        uCelestialFocus: { value: 1 }
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false
    });
    var skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.renderOrder = 0;
    scene.add(skyDome);

    function pointFromCamera(localPoint) {
      var probe = new THREE.Object3D();
      var point = new THREE.Vector3();
      probe.position.set(localPoint.x, localPoint.y, localPoint.z);
      camera.add(probe);
      camera.updateMatrixWorld(true);
      probe.getWorldPosition(point);
      camera.remove(probe);
      return point;
    }

    var sunPeak = pointFromCamera({ x: mobile ? 7 : CELESTIAL_PEAK.x, y: CELESTIAL_PEAK.y, z: CELESTIAL_PEAK.z });
    var moonPeak = pointFromCamera(MOON_PEAK);
    var sunExit = sunPeak.clone();
    var moonExit = moonPeak.clone();
    var sunEntry = sunPeak.clone();
    var moonEntry = moonPeak.clone();
    sunExit.y -= CELESTIAL_DROP;
    moonExit.y -= CELESTIAL_DROP;
    sunEntry.y += CELESTIAL_DROP;
    moonEntry.y += CELESTIAL_DROP;

    var sunAnchor = new THREE.Object3D();
    var moonAnchor = new THREE.Object3D();
    sunAnchor.position.copy(PALETTE.skyGlow > 0.5 ? sunPeak : sunExit);
    moonAnchor.position.copy(PALETTE.moonGlow > 0.5 ? moonPeak : moonExit);
    scene.add(sunAnchor);
    scene.add(moonAnchor);

    var starCount = 480;
    var starPositions = new Float32Array(starCount * 3);
    var starSizes = new Float32Array(starCount);
    var starPhases = new Float32Array(starCount);
    var starTints = new Float32Array(starCount * 3);
    var starPalette = [
      [1.0, 0.96, 0.86],
      [0.95, 0.97, 1.0],
      [0.78, 0.88, 1.0],
      [1.0, 0.89, 0.72]
    ];
    var si, sTheta, sPhi, sRadius, sTint;
    for (si = 0; si < starCount; si++) {
      sTheta = Math.random() * Math.PI * 2;
      sPhi = Math.acos(0.08 + Math.random() * 0.92);
      sRadius = 104 + Math.random() * 14;
      starPositions[si * 3] = Math.sin(sPhi) * Math.cos(sTheta) * sRadius;
      starPositions[si * 3 + 1] = Math.cos(sPhi) * sRadius;
      starPositions[si * 3 + 2] = Math.sin(sPhi) * Math.sin(sTheta) * sRadius - 8;
      starSizes[si] = (si % 14 === 0) ? (2.2 + Math.random() * 1.4) : (0.9 + Math.random() * 1.1);
      starPhases[si] = Math.random() * Math.PI * 2;
      sTint = starPalette[si % starPalette.length];
      starTints[si * 3] = sTint[0];
      starTints[si * 3 + 1] = sTint[1];
      starTints[si * 3 + 2] = sTint[2];
    }
    var starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute("aSize", new THREE.BufferAttribute(starSizes, 1));
    starGeo.setAttribute("aPhase", new THREE.BufferAttribute(starPhases, 1));
    starGeo.setAttribute("aTint", new THREE.BufferAttribute(starTints, 3));
    var starMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uNight: { value: PALETTE.moonGlow },
        uPixelRatio: { value: renderer.getPixelRatio() }
      },
      vertexShader: [
        "attribute float aSize;",
        "attribute float aPhase;",
        "attribute vec3 aTint;",
        "uniform float uTime;",
        "uniform float uPixelRatio;",
        "varying float vTwinkle;",
        "varying vec3 vTint;",
        "void main() {",
        "  vTint = aTint;",
        "  vTwinkle = 0.58 + 0.42 * sin(uTime * 1.4 + aPhase);",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_PointSize = clamp(aSize * 2.1 * uPixelRatio, 1.5, 6.5);",
        "  gl_Position = projectionMatrix * mv;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float uNight;",
        "varying float vTwinkle;",
        "varying vec3 vTint;",
        "void main() {",
        "  float d = length(gl_PointCoord - 0.5) * 2.0;",
        "  if (d > 1.0) discard;",
        "  float glow = exp(-d * d * 7.5) * (1.0 - smoothstep(0.65, 1.0, d));",
        "  gl_FragColor = vec4(vTint, glow * vTwinkle * 0.88 * uNight);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    var stars = new THREE.Points(starGeo, starMat);
    stars.visible = PALETTE.moonGlow > 0.01;
    stars.renderOrder = 1;
    scene.add(stars);

    var clouds = new THREE.Group();
    var cloudMaps = [makeCloudTexture(0), makeCloudTexture(1), makeCloudTexture(2)];
    var cloudMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uMap: { value: cloudMaps[0] },
          uZenith: { value: new THREE.Color(PALETTE.zenith) },
          uHorizon: { value: new THREE.Color(PALETTE.horizon) },
          uHaze: { value: new THREE.Color(PALETTE.haze) },
          uTint: { value: new THREE.Color(PALETTE.cloud) },
          uSunDir: { value: new THREE.Vector3(0.55, 0.62, -0.55).normalize() },
          uOpacity: { value: PALETTE.cloudOpacity },
          uSunGlow: { value: PALETTE.skyGlow }
        }
      ]),
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
      premultipliedAlpha: true
    });
    var cloudGeo = new THREE.PlaneGeometry(1, 1);
    var cloudLayouts = [
      [-22, 13.4, -38, 16.5, 6.4, 0],
      [6, 14.8, -44, 18.5, 7.0, 1],
      [24, 13.0, -34, 13.5, 5.2, 2],
      [-8, 16.2, -50, 20.0, 7.4, 1],
      [16, 12.6, -26, 11.5, 4.6, 0]
    ];
    var cloudMaterials = [];
    var ci;
    for (ci = 0; ci < cloudLayouts.length; ci++) {
      var layout = cloudLayouts[ci];
      var cMat = cloudMat.clone();
      cMat.uniforms.uMap.value = cloudMaps[layout[5]];
      cloudMaterials.push(cMat);
      var cloudMesh = new THREE.Mesh(cloudGeo, cMat);
      cloudMesh.position.set(layout[0], layout[1], layout[2]);
      cloudMesh.scale.set(layout[3], layout[4], 1);
      clouds.add(cloudMesh);
    }
    scene.add(clouds);
    clouds.visible = PALETTE.cloudOpacity > 0.01;

    var world = new THREE.Group();
    scene.add(world);
    await yieldWork();

    var terrainGeo = new THREE.PlaneGeometry(72, 56, 112, 88);
    terrainGeo.rotateX(-Math.PI / 2);
    var terrainPos = terrainGeo.attributes.position;
    var terrainColors = new Float32Array(terrainPos.count * 3);
    var terrainColorsDark = new Float32Array(terrainPos.count * 3);
    var lightSoil = new THREE.Color(LIGHT_PALETTE.soil);
    var lightFieldLow = new THREE.Color(LIGHT_PALETTE.fieldLow);
    var lightLawn = new THREE.Color(LIGHT_PALETTE.lawn);
    var lightWetShore = new THREE.Color(0x2a4a32);
    var darkSoil = new THREE.Color(DARK_PALETTE.soil);
    var darkFieldLow = new THREE.Color(DARK_PALETTE.fieldLow);
    var darkLawn = new THREE.Color(DARK_PALETTE.lawn);
    var darkWetShore = new THREE.Color(0x132620);
    var tmpColor = new THREE.Color();
    var ti, tx, tz, ty, heightT, furrow, grit, lakeWet;
    function paintTerrainColor(x, z, y, paletteSoil, paletteField, paletteLawn, wetColor) {
      heightT = THREE.MathUtils.clamp((y + 2.2) / 5.2, 0, 1);
      furrow = 0.5 + 0.5 * Math.sin(x * 0.72 + z * 0.28);
      tmpColor.copy(paletteField).lerp(paletteLawn, 0.45 + heightT * 0.35);
      tmpColor.lerp(paletteSoil, 0.05 + (1 - furrow) * 0.03);
      grit = 0.94 + ((Math.sin(x * 7.1 + z * 5.3) * 0.5 + 0.5) * 0.12);
      tmpColor.multiplyScalar(grit);
      lakeWet = THREE.MathUtils.clamp((1.45 - lakeRadius2(x, z)) / 0.73, 0, 1);
      lakeWet = lakeWet * lakeWet * (3 - 2 * lakeWet);
      if (lakeWet > 0) tmpColor.lerp(wetColor, lakeWet * 0.72);
    }
    for (ti = 0; ti < terrainPos.count; ti++) {
      tx = terrainPos.getX(ti);
      tz = terrainPos.getZ(ti);
      ty = terrainHeight(tx, tz);
      terrainPos.setY(ti, ty);
      paintTerrainColor(tx, tz, ty, lightSoil, lightFieldLow, lightLawn, lightWetShore);
      terrainColors[ti * 3] = tmpColor.r;
      terrainColors[ti * 3 + 1] = tmpColor.g;
      terrainColors[ti * 3 + 2] = tmpColor.b;
      paintTerrainColor(tx, tz, ty, darkSoil, darkFieldLow, darkLawn, darkWetShore);
      terrainColorsDark[ti * 3] = tmpColor.r;
      terrainColorsDark[ti * 3 + 1] = tmpColor.g;
      terrainColorsDark[ti * 3 + 2] = tmpColor.b;
    }
    terrainGeo.setAttribute("color", new THREE.BufferAttribute(terrainColors, 3));
    terrainGeo.setAttribute("aDarkColor", new THREE.BufferAttribute(terrainColorsDark, 3));
    terrainGeo.computeVertexNormals();
    var soilMap = makeSoilTexture();
    soilMap.repeat.set(18, 14);
    var terrainMat = new THREE.MeshLambertMaterial({
      map: soilMap,
      vertexColors: true,
      color: 0x96c44a
    });
    terrainMat.onBeforeCompile = function (shader) {
      shader.uniforms.uTime = grassMat.uniforms.uTime;
      shader.uniforms.uWindDir = grassMat.uniforms.uWindDir;
      shader.uniforms.uDay = grassMat.uniforms.uDay;
      shader.vertexShader = 'attribute vec3 aDarkColor;\nuniform float uTime;\nuniform vec2 uWindDir;\nuniform float uDay;\n' + FIELD_WIND + '\n' +
        shader.vertexShader.replace('#include <color_vertex>', [
          '#include <color_vertex>',
          'vColor = mix(aDarkColor, vColor, uDay);',
          'vec2 ground = (modelMatrix * vec4(position, 1.0)).xz;',
          'float swell = fieldSwell(dot(ground, uWindDir), dot(ground, vec2(-uWindDir.y, uWindDir.x)), uTime);',
          'vColor *= mix(0.90, 1.04, smoothstep(-0.65, 0.85, swell));'
        ].join('\n'));
    };
    world.add(new THREE.Mesh(terrainGeo, terrainMat));

    var distantRidges = await createDistantRidges();
    scene.add(distantRidges);

    // 只镜像天空、云、星星与远山，避免为倒影重复绘制数万株草木。
    var reflectionScene = new THREE.Scene();
    reflectionScene.fog = scene.fog;
    var reflectionSky = skyDome.clone();
    var reflectionClouds = clouds.clone();
    var reflectionStars = stars.clone();
    var reflectionRidges = distantRidges.clone();
    reflectionScene.add(reflectionSky, reflectionRidges, reflectionClouds, reflectionStars);
    var mirrorSize = compactViewport() ? 256 : 512;
    var reflectionTarget = new THREE.WebGLRenderTarget(mirrorSize, mirrorSize, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false
    });
    var reflectionCamera = new THREE.PerspectiveCamera();
    var reflectionMatrix = new THREE.Matrix4();
    var reflectionLook = new THREE.Vector3();
    var reflectionDirection = new THREE.Vector3();
    function updateLakeReflection() {
      camera.updateMatrixWorld();
      camera.getWorldDirection(reflectionDirection);
      reflectionCamera.position.copy(camera.position);
      reflectionCamera.position.y = 2 * LAKE.level - camera.position.y;
      reflectionDirection.y *= -1;
      reflectionLook.copy(reflectionCamera.position).add(reflectionDirection);
      reflectionCamera.up.set(0, -1, 0);
      reflectionCamera.projectionMatrix.copy(camera.projectionMatrix);
      reflectionCamera.lookAt(reflectionLook);
      reflectionCamera.updateMatrixWorld();
      reflectionMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      reflectionMatrix.multiply(reflectionCamera.projectionMatrix).multiply(reflectionCamera.matrixWorldInverse);
      reflectionClouds.position.copy(clouds.position);
      reflectionClouds.visible = clouds.visible;
      for (var i = 0; i < clouds.children.length; i++) {
        reflectionClouds.children[i].quaternion.copy(clouds.children[i].quaternion);
      }
      reflectionStars.visible = stars.visible;
      var previousTarget = renderer.getRenderTarget();
      renderer.setRenderTarget(reflectionTarget);
      renderer.render(reflectionScene, reflectionCamera);
      renderer.setRenderTarget(previousTarget);
    }

    var waterGeo = new THREE.PlaneGeometry(2.7, 2.7);
    waterGeo.rotateX(-Math.PI / 2);
    var waterMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uZenith: { value: new THREE.Color(PALETTE.zenith) },
          uHorizon: { value: new THREE.Color(PALETTE.horizon) },
          uHaze: { value: new THREE.Color(PALETTE.haze) },
          uSunDir: { value: new THREE.Vector3(0.55, 0.62, -0.55).normalize() },
          uMoonDir: { value: new THREE.Vector3(-0.5, 0.58, -0.64).normalize() },
          uSunGlow: { value: PALETTE.skyGlow },
          uMoonGlow: { value: PALETTE.moonGlow },
          uTime: { value: 0 },
          uWaterDeep: { value: new THREE.Color(0x1c3d36) },
          uReflection: { value: reflectionTarget.texture },
          uReflectionMatrix: { value: reflectionMatrix }
        }
      ]),
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      transparent: true,
      depthWrite: true,
      fog: true
    });
    // merge 会复制贴图与矩阵，这里必须引用实时反射目标。
    waterMat.uniforms.uReflection.value = reflectionTarget.texture;
    waterMat.uniforms.uReflectionMatrix.value = reflectionMatrix;
    var lake = new THREE.Mesh(waterGeo, waterMat);
    lake.name = "valley-lake";
    lake.position.set(LAKE.x, LAKE.level, LAKE.z);
    lake.scale.set(LAKE.rx, 1, LAKE.rz);
    lake.renderOrder = 1;
    world.add(lake);

    // 风化岩块共用低面数几何与材质；埋入地形让草遮住接缝，不增加动态阴影。
    var rockGeo = new THREE.IcosahedronGeometry(1, 2);
    var rockPos = rockGeo.attributes.position;
    var rockColors = new Float32Array(rockPos.count * 3);
    var rockStone = new THREE.Color(0x3b3930);
    var rockTint = new THREE.Color();
    for (var ri = 0; ri < rockPos.count; ri++) {
      var rx = rockPos.getX(ri), ry = rockPos.getY(ri), rz = rockPos.getZ(ri);
      var weathering = 1 + 0.13 * Math.sin(rx * 5.7 + rz * 3.1) + 0.08 * Math.cos(ry * 8.3 - rx * 2.8);
      var ridge = Math.sin(ry * 13 + rx * 2 + rz * 4);
      rockPos.setXYZ(ri, rx * weathering + ry * 0.12, Math.max(-0.65, ry * weathering), rz * weathering);
      rockTint.copy(rockStone).multiplyScalar(0.58 + (ry + 1) * 0.2 + ridge * 0.06);
      rockColors[ri * 3] = rockTint.r;
      rockColors[ri * 3 + 1] = rockTint.g;
      rockColors[ri * 3 + 2] = rockTint.b;
    }
    rockGeo.setAttribute('color', new THREE.BufferAttribute(rockColors, 3));
    rockGeo.computeVertexNormals();
    var rockMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    // 苔藓画在露出的岩面上，避免只有埋进草里的底部略微偏绿。
    // 局部坐标让斑块随岩块一起旋转；程序纹理不增加贴图请求或绘制批次。
    rockMat.onBeforeCompile = function (shader) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRockPosition;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRockPosition = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRockPosition;')
        .replace('#include <color_fragment>', [
          '#include <color_fragment>',
          'vec3 p = vRockPosition;',
          'float patches = 0.5 + 0.23 * sin(p.x * 5.0 + p.z * 3.0) * cos(p.y * 6.0 - p.z * 4.0)',
          '  + 0.14 * sin(p.z * 9.0 - p.y * 7.0 + p.x * 3.0)',
          '  + 0.07 * sin(p.x * 23.0 + p.y * 19.0 + p.z * 17.0);',
          'float moss = smoothstep(0.52, 0.64, patches + 0.10 - 0.30 * smoothstep(0.1, 0.85, p.y));',
          'float grain = fract(sin(dot(floor(p * 95.0), vec3(127.1, 311.7, 74.7))) * 43758.5453);',
          'vec3 mossColor = mix(vec3(0.045, 0.11, 0.014), vec3(0.075, 0.16, 0.024), grain);',
          'diffuseColor.rgb = mix(diffuseColor.rgb, mossColor, moss * 0.95);'
        ].join('\n'));
    };
    // x、z、横向/高度/纵深、朝向；近处成簇，远处留一两块孤石。
    var rockLayout = [
      [-10, 1, 2.5, 2.2, 1.8, 0.4], [-7.8, 2.2, 1.2, 1.0, 1.1, 1.8],
      [-12.1, -1.3, 1.5, 1.5, 1.5, 2.7],
      [11, -10, 3.0, 3.1, 2.0, 1.2], [8.6, -8, 1.4, 1.3, 1.2, 2.4],
      [13.1, -7.5, 1.8, 1.2, 1.5, 0.2],
      [-5.2, -24, 2.0, 2.6, 1.6, 2.1], [-3.4, -23, 1.1, 1.3, 1.0, 0.8],
      [18, -27, 2.4, 2.1, 1.6, 1.7]
    ];
    var rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockLayout.length);
    rocks.name = 'wilderness-boulders';
    rocks.frustumCulled = false;
    var rockTransform = new THREE.Object3D();
    rockLayout.forEach(function (rock, index) {
      var x = rock[0] * (mobile ? 0.48 : 1);
      var z = rock[1];
      rockTransform.position.set(x, terrainHeight(x, z) + rock[3] * 0.3, z);
      rockTransform.rotation.set(0, rock[5], 0);
      if (inLake(x, z)) rockTransform.scale.set(0, 0, 0);
      else rockTransform.scale.set(rock[2], rock[3], rock[4]);
      rockTransform.updateMatrix();
      rocks.setMatrixAt(index, rockTransform.matrix);
    });
    rocks.instanceMatrix.needsUpdate = true;
    world.add(rocks);


    // 长椅背朝来访者，面向负 Z 的远山；座位视线高于椅背。
    var bench = new THREE.Group();
    var benchX = mobile ? 2.0 : 5.3, benchZ = mobile ? 3.5 : 5;
    var benchGround = terrainHeight(benchX, benchZ) + 0.22;
    var benchScale = 1.25;
    bench.position.set(benchX, benchGround, benchZ);
    bench.scale.setScalar(benchScale);
    var benchRed = new THREE.MeshLambertMaterial({ color: 0x6e090b });
    var benchMetal = new THREE.MeshLambertMaterial({ color: 0x25352e });
    function benchPart(w, h, d, x, y, z, mat) {
      var part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      part.position.set(x, y, z);
      bench.add(part);
    }
    for (var slat = 0; slat < 4; slat++) benchPart(2.5, 0.075, 0.15, 0, 0.58, -0.3 + slat * 0.19, benchRed);
    for (var rail = 0; rail < 3; rail++) benchPart(2.5, 0.18, 0.075, 0, 0.85 + rail * 0.23, 0.38, benchRed);
    [-0.94, 0.94].forEach(function (x) {
      [-0.25, 0.3].forEach(function (z) { benchPart(0.085, 0.65, 0.085, x, 0.29, z, benchMetal); });
      benchPart(0.075, 1.18, 0.075, x, 0.72, 0.4, benchMetal);
      benchPart(0.095, 0.07, 0.75, x, 0.86, 0, benchMetal);
    });
    world.add(bench);
    var seated = document.documentElement.classList.contains('is-seated'), seatBlend = 0;
    var standingFov = 48;
    var standingFocalLength = 1 / Math.tan(THREE.MathUtils.degToRad(standingFov / 2));
    var seatedFov = 70;
    var seatEye = new THREE.Vector3(benchX, benchGround + 1.72 * benchScale, benchZ + 0.04 * benchScale);
    var seatLook = new THREE.Vector3(benchX - 2.5, seatEye.y + 0.18, -25);
    var seatPanX = 0, seatPanY = 0;
    var seatViewLook = new THREE.Vector3();
    document.addEventListener('rium-seat-change', function (event) { seated = !!(event.detail && event.detail.active); });

    var grassGeo = createGrassClumpGeometry();
    var underGeo = createUndergrowthGeometry();
    var carpetGeo = createCarpetGeometry();
    var flowerGeo = createFlowerGeometry();

    var grassMat = makePlantMaterial(GRASS_FRAG, PALETTE.grassBlade, PALETTE.grassStem, PALETTE.grassTip, { bend: 0.34 });
    var underMat = makePlantMaterial(GRASS_FRAG, PALETTE.fieldLow, PALETTE.grassStem, PALETTE.grassBlade, { bend: 0.22 });
    var carpetMat = makePlantMaterial(GRASS_FRAG, PALETTE.fieldLow, PALETTE.grassStem, PALETTE.grassBlade, { bend: 0.14 });
    var flowerMat = makePlantMaterial(FLOWER_FRAG, PALETTE.flower, PALETTE.grassStem, PALETTE.flowerHead, { bend: 0.16 });
    underMat.uniforms.uTime = grassMat.uniforms.uTime;
    underMat.uniforms.uWindDir = grassMat.uniforms.uWindDir;
    underMat.uniforms.uSunDir = grassMat.uniforms.uSunDir;
    carpetMat.uniforms.uTime = grassMat.uniforms.uTime;
    carpetMat.uniforms.uWindDir = grassMat.uniforms.uWindDir;
    carpetMat.uniforms.uSunDir = grassMat.uniforms.uSunDir;
    flowerMat.uniforms.uTime = grassMat.uniforms.uTime;
    flowerMat.uniforms.uWindDir = grassMat.uniforms.uWindDir;
    flowerMat.uniforms.uSunDir = grassMat.uniforms.uSunDir;

    var grassCols = mobile ? 78 : 126;
    var grassRows = mobile ? 54 : 84;
    var underCols = mobile ? 74 : 120;
    var underRows = mobile ? 52 : 80;
    var carpetCols = mobile ? 68 : 110;
    var carpetRows = mobile ? 48 : 72;
    var flowerCount = mobile ? 420 : 1050;

    var grass = new THREE.InstancedMesh(grassGeo, grassMat, grassCols * grassRows);
    grass.frustumCulled = false;
    await scatterGrid(grass, grassCols, grassRows, 66, 44, -5, 0.14, 1.12, 0.28, 1.02);
    world.add(grass);

    var undergrowth = new THREE.InstancedMesh(underGeo, underMat, underCols * underRows);
    undergrowth.frustumCulled = false;
    await scatterGrid(undergrowth, underCols, underRows, 68, 46, -5, 0.12, 1.18, 0.26, 0.82);
    world.add(undergrowth);

    var carpet = new THREE.InstancedMesh(carpetGeo, carpetMat, carpetCols * carpetRows);
    carpet.frustumCulled = false;
    await scatterGrid(carpet, carpetCols, carpetRows, 70, 48, -5, 0.1, 1.34, 0.22, 0.62);
    world.add(carpet);

    var whiteFlowerCount = Math.floor(flowerCount * 0.5);
    var flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, whiteFlowerCount);
    flowers.frustumCulled = false;
    await scatterFlowers(flowers, whiteFlowerCount, 66, 42, -5);
    world.add(flowers);
    var wildflowerMaterials = [], wildflowers = [];
    var flowerVariants = [
      { spike: false, color: 0xf6c64d, heart: 0xb97823, count: Math.floor(flowerCount * 0.3) },
      { spike: true, color: 0xa58bd4, heart: 0xe9ce88, count: flowerCount - whiteFlowerCount - Math.floor(flowerCount * 0.3) }
    ];
    for (var fi = 0; fi < flowerVariants.length; fi++) {
      var variant = flowerVariants[fi];
      var fm = makePlantMaterial(FLOWER_FRAG, variant.color, PALETTE.grassStem, variant.heart, { bend: 0.16 });
      fm.uniforms.uTime = grassMat.uniforms.uTime;
      fm.uniforms.uWindDir = grassMat.uniforms.uWindDir;
      fm.uniforms.uSunDir = grassMat.uniforms.uSunDir;
      var mesh = new THREE.InstancedMesh(createWildflowerGeometry(variant.spike), fm, variant.count);
      mesh.frustumCulled = false;
      await scatterFlowers(mesh, variant.count, 66, 42, -5);
      world.add(mesh);
      wildflowerMaterials.push(fm);
      wildflowers.push(mesh);
    }


    var plantLayers = [];
    var plantFrustum = new THREE.Frustum();
    var plantProjection = new THREE.Matrix4();
    async function addPlantTiles(mesh) {
      if (!sceneRuntime) return;
      mesh.geometry.computeBoundingSphere();
      var sphere = mesh.geometry.boundingSphere;
      var tiles = await sceneRuntime.partitionInstances(mesh.instanceMatrix.array, sphere.center, sphere.radius + 1, 12);
      tiles.forEach(function (tile) {
        tile.bounds = new THREE.Box3(new THREE.Vector3().fromArray(tile.min), new THREE.Vector3().fromArray(tile.max));
        tile.visible = null;
      });
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      plantLayers.push({ mesh: mesh, tiles: tiles });
    }
    await addPlantTiles(grass);
    await addPlantTiles(undergrowth);
    await addPlantTiles(carpet);
    await addPlantTiles(flowers);
    for (var wi = 0; wi < wildflowers.length; wi++) await addPlantTiles(wildflowers[wi]);
    function cullPlantTiles() {
      if (!sceneRuntime) return;
      camera.updateMatrixWorld();
      plantProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      plantFrustum.setFromProjectionMatrix(plantProjection);
      plantLayers.forEach(function (layer) {
        var changed = false;
        layer.tiles.forEach(function (tile) {
          var visible = plantFrustum.intersectsBox(tile.bounds);
          if (tile.visible !== visible) { tile.visible = visible; changed = true; }
        });
        if (!changed) return;
        var count = sceneRuntime.packVisibleInstances(layer.mesh.instanceMatrix.array, layer.tiles);
        layer.mesh.count = count;
        layer.mesh.visible = count > 0;
        if (count) {
          layer.mesh.instanceMatrix.updateRange.offset = 0;
          layer.mesh.instanceMatrix.updateRange.count = count * 16;
          layer.mesh.instanceMatrix.needsUpdate = true;
        }
      });
    }

    var pollenCount = mobile ? 24 : 36;
    var pollenPos = new Float32Array(pollenCount * 3);
    for (var pi = 0; pi < pollenCount; pi++) {
      pollenPos[pi * 3] = (Math.random() - 0.5) * 18;
      pollenPos[pi * 3 + 1] = 2.2 + Math.random() * 4.8;
      pollenPos[pi * 3 + 2] = 9 - Math.random() * 19;
    }
    var pollenGeo = new THREE.BufferGeometry();
    pollenGeo.setAttribute("position", new THREE.BufferAttribute(pollenPos, 3));
    var pollenMat = new THREE.PointsMaterial({
      color: 0xffefcb, size: 0.064, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    pollenMat.onBeforeCompile = function (shader) {
      shader.uniforms.uTime = grassMat.uniforms.uTime;
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'float phase = position.z * 1.7 + position.y;',
        'transformed.x += 1.4 * sin(uTime * 0.21 + phase);',
        'transformed.z += 0.55 * sin(uTime * 0.21 + phase);',
        'transformed.y += 0.30 * sin(uTime * 0.34 + phase);'
      ].join('\n'));
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_particle_fragment>',
        'diffuseColor.a *= 1.0 - smoothstep(0.06, 0.5, length(gl_PointCoord - 0.5));');
    };
    var pollen = new THREE.Points(pollenGeo, pollenMat);
    world.add(pollen);

    // 日间蝶翼与夜间萤火都复用已有渲染循环，实例化后总共只增加三个绘制批次。
    var butterflyCount = mobile ? 3 : 6;
    var wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.bezierCurveTo(0.16, 0.36, 0.47, 0.34, 0.38, 0.08);
    wingShape.bezierCurveTo(0.5, -0.2, 0.14, -0.26, 0, 0);
    var wingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, side: THREE.DoubleSide, transparent: true, depthWrite: false
    });
    var butterflyWings = new THREE.InstancedMesh(new THREE.ShapeGeometry(wingShape, 8), wingMat, butterflyCount * 2);
    var butterflyBodyMat = new THREE.MeshBasicMaterial({ color: 0x554b30, transparent: true });
    var butterflyBodies = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), butterflyBodyMat, butterflyCount);
    butterflyWings.name = 'day-butterfly-wings';
    butterflyBodies.name = 'day-butterfly-bodies';
    butterflyWings.frustumCulled = butterflyBodies.frustumCulled = false;
    butterflyWings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    butterflyBodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    var butterflyColors = [0xf3d18a, 0xe8e5cf, 0xd49d61];
    var butterflyTransform = new THREE.Object3D();
    for (var bi = 0; bi < butterflyCount; bi++) {
      var wingColor = new THREE.Color(butterflyColors[bi % butterflyColors.length]);
      butterflyWings.setColorAt(bi * 2, wingColor);
      butterflyWings.setColorAt(bi * 2 + 1, wingColor);
    }
    world.add(butterflyWings, butterflyBodies);

    var fireflyCount = mobile ? 22 : 42;
    var fireflyPositions = new Float32Array(fireflyCount * 3);
    var fireflyPhases = new Float32Array(fireflyCount);
    for (var fi = 0; fi < fireflyCount; fi++) {
      // 固定分布，刷新和主题切换不会重新撒点；保持在草面上方。
      var fx = Math.sin(fi * 2.399) * (5 + (fi % 7) * 1.8);
      var fz = 8 - (fi % 11) * 2.1;
      fireflyPositions[fi * 3] = fx;
      fireflyPositions[fi * 3 + 1] = Math.max(LAKE.level + 1.2, terrainHeight(fx, fz) + 1.6 + (fi % 4) * 0.38);
      fireflyPositions[fi * 3 + 2] = fz;
      fireflyPhases[fi] = fi * 2.399;
    }
    var fireflyGeo = new THREE.BufferGeometry();
    fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
    fireflyGeo.setAttribute('aPhase', new THREE.BufferAttribute(fireflyPhases, 1));
    var fireflyMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uPixelRatio: { value: renderer.getPixelRatio() } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: [
        'attribute float aPhase;',
        'uniform float uTime;',
        'uniform float uPixelRatio;',
        'varying float vGlow;',
        'void main() {',
        '  vec3 p = position;',
        '  p.x += sin(uTime * 0.23 + aPhase) * 0.5;',
        '  p.y += sin(uTime * 0.41 + aPhase) * 0.25;',
        '  p.z += cos(uTime * 0.19 + aPhase) * 0.4;',
        '  vec4 view = modelViewMatrix * vec4(p, 1.0);',
        '  vGlow = 0.22 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 0.85 + aPhase), 2.0);',
        '  gl_PointSize = clamp(130.0 / max(1.0, -view.z), 3.0, 10.0) * uPixelRatio;',
        '  gl_Position = projectionMatrix * view;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uNight;',
        'varying float vGlow;',
        'void main() {',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  if (d > 1.0) discard;',
        '  float glow = exp(-d * d * 6.0) * (1.0 - smoothstep(0.7, 1.0, d));',
        '  gl_FragColor = vec4(0.76, 0.92, 0.36, glow * vGlow * uNight);',
        '}'
      ].join('\n')
    });
    var fireflies = new THREE.Points(fireflyGeo, fireflyMat);
    fireflies.name = 'night-fireflies';
    fireflies.frustumCulled = false;
    world.add(fireflies);

    // 用可见场景的夜间时间计时。每次从夜空前方不同位置划过。
    function meteorInterval() { return 10 + Math.random() * 8; }
    var meteorClock = -meteorInterval();
    var meteorStart = new THREE.Vector2();
    function updateMeteor(dt) {
      var meteor = skyMat.uniforms.uMeteor.value;
      if (PALETTE.moonGlow < 0.98) {
        if (meteorClock >= 0) meteorClock = -meteorInterval();
        meteor.z = 0;
        return;
      }
      var previous = meteorClock;
      meteorClock += dt;
      if (meteorClock < 0) return;
      if (previous < 0) meteorStart.set(-0.22 + Math.random() * 0.16, 0.14 + Math.random() * 0.05);
      var progress = meteorClock / 0.85;
      if (progress >= 1) {
        meteor.z = 0;
        meteorClock = -meteorInterval();
        return;
      }
      meteor.set(meteorStart.x + 0.37 * progress, meteorStart.y - 0.135 * progress, Math.sin(progress * Math.PI));
    }

    function updateNature(time) {
      if (fireflies.visible) fireflyMat.uniforms.uTime.value = time;
      if (!butterflyWings.visible) return;
      for (var i = 0; i < butterflyCount; i++) {
        var phase = i * 2.399;
        var x = (i % 2 ? 1 : -1) * ((mobile ? 1.6 : 5.5) + i * (mobile ? 0.35 : 0.75)) + Math.sin(time * 0.2 + phase) * (mobile ? 0.6 : 1.4);
        var z = 5 - i * 2.6 + Math.cos(time * 0.16 + phase) * 0.8;
        var y = Math.max(LAKE.level + 1.4, terrainHeight(x, z) + 2 + Math.sin(time * 0.7 + phase) * 0.3);
        var flap = 0.35 + (0.5 + 0.5 * Math.sin(time * 16 + phase)) * 0.9;
        butterflyTransform.position.set(x, y, z);
        butterflyTransform.scale.setScalar(0.8);
        for (var side = 0; side < 2; side++) {
          butterflyTransform.rotation.set(0.2, side ? Math.PI - flap : flap, Math.sin(time * 0.4 + phase) * 0.15);
          butterflyTransform.updateMatrix();
          butterflyWings.setMatrixAt(i * 2 + side, butterflyTransform.matrix);
        }
        butterflyTransform.rotation.set(0.2, 0, 0);
        butterflyTransform.scale.set(0.025, 0.15, 0.025);
        butterflyTransform.updateMatrix();
        butterflyBodies.setMatrixAt(i, butterflyTransform.matrix);
      }
      butterflyWings.instanceMatrix.needsUpdate = true;
      butterflyBodies.instanceMatrix.needsUpdate = true;
    }
    updateNature(0);

    var sunDirWorld = new THREE.Vector3();
    var moonDirWorld = new THREE.Vector3();
    var lightDirWorld = new THREE.Vector3();
    var plantMaterials = [grassMat, underMat, carpetMat, flowerMat].concat(wildflowerMaterials);
    var paletteColorKeys = [
      "sky",
      "zenith",
      "horizon",
      "fog",
      "soil",
      "fieldLow",
      "fieldHigh",
      "lawn",
      "grassStem",
      "grassBlade",
      "grassTip",
      "flower",
      "flowerHead",
      "particle",
      "sun",
      "cloud",
      "fill",
      "rim",
      "haze"
    ];
    var paletteColorKeySet = {};
    var pcki;
    for (pcki = 0; pcki < paletteColorKeys.length; pcki++) {
      paletteColorKeySet[paletteColorKeys[pcki]] = true;
    }

    var twilight = { sky: 0xc68c98, zenith: 0x887ba6, horizon: 0xf0ae99, fog: 0xb799a3, haze: 0xe3a494, cloud: 0xdba8a3 };
    function blendPalettes(from, to, progress) {
      var blended = {};
      var key;
      for (key in from) {
        if (!Object.prototype.hasOwnProperty.call(from, key)) continue;
        if (key in twilight) {
          blended[key] = progress < 0.5 ? lerpHex(from[key], twilight[key], progress * 2)
            : lerpHex(twilight[key], to[key], progress * 2 - 1);
        } else if (paletteColorKeySet[key]) {
          blended[key] = lerpHex(from[key], to[key], progress);
        } else {
          blended[key] = THREE.MathUtils.lerp(from[key], to[key], progress);
        }
      }
      return blended;
    }

    function setPlantColor(material, uniformName, color) {
      material.uniforms[uniformName].value.setHex(color);
    }

    function applyPalette(palette) {
      var i;
      PALETTE = palette;
      renderer.setClearColor(palette.sky, 1);
      if (THREE.ACESFilmicToneMapping) {
        renderer.toneMappingExposure = isSafariEngine() ? palette.exposure * 0.94 : palette.exposure;
      }
      scene.background.setHex(palette.sky);
      scene.fog.color.setHex(lerpHex(palette.fog, palette.haze, 0.18));
      scene.fog.near = palette.fogNear;
      scene.fog.far = palette.fogFar;

      hemi.color.setHex(palette.zenith);
      hemi.groundColor.setHex(palette.soil);
      hemi.intensity = palette.hemi;
      ambient.intensity = palette.ambient;
      sunLight.color.setHex(palette.sun);
      sunLight.intensity = palette.sunIntensity;
      fill.color.setHex(palette.fill);
      fill.intensity = palette.fillIntensity;
      rim.color.setHex(palette.rim);
      rim.intensity = palette.rimIntensity;

      skyMat.uniforms.uZenith.value.setHex(palette.zenith);
      skyMat.uniforms.uHorizon.value.setHex(palette.horizon);
      skyMat.uniforms.uHaze.value.setHex(palette.haze);
      skyMat.uniforms.uSunGlow.value = palette.skyGlow;
      skyMat.uniforms.uMoonGlow.value = palette.moonGlow;
      waterMat.uniforms.uZenith.value.setHex(palette.zenith);
      waterMat.uniforms.uHorizon.value.setHex(palette.horizon);
      waterMat.uniforms.uHaze.value.setHex(palette.haze);
      waterMat.uniforms.uSunGlow.value = palette.skyGlow;
      waterMat.uniforms.uMoonGlow.value = palette.moonGlow;
      waterMat.uniforms.uWaterDeep.value.setHex(lerpHex(0x0b1a28, 0x1c3d36, palette.skyGlow));

      distantRidges.material.uniforms.uHorizon.value.setHex(palette.horizon);
      distantRidges.material.uniforms.uHaze.value.setHex(palette.haze);
      distantRidges.material.uniforms.uSunGlow.value = palette.skyGlow;

      for (i = 0; i < cloudMaterials.length; i++) {
        cloudMaterials[i].uniforms.uZenith.value.setHex(palette.zenith);
        cloudMaterials[i].uniforms.uHorizon.value.setHex(palette.horizon);
        cloudMaterials[i].uniforms.uHaze.value.setHex(palette.haze);
        cloudMaterials[i].uniforms.uTint.value.setHex(palette.cloud);
        cloudMaterials[i].uniforms.uOpacity.value = palette.cloudOpacity;
        cloudMaterials[i].uniforms.uSunGlow.value = palette.skyGlow;
      }
      clouds.visible = palette.cloudOpacity > 0.01;

      for (i = 0; i < plantMaterials.length; i++) {
        setPlantColor(plantMaterials[i], "uRimColor", palette.rim);
        plantMaterials[i].uniforms.uDay.value = palette.skyGlow;
      }
      setPlantColor(grassMat, "uColorA", palette.grassBlade);
      setPlantColor(grassMat, "uColorB", palette.grassStem);
      setPlantColor(grassMat, "uColorHead", palette.grassTip);
      setPlantColor(underMat, "uColorA", palette.fieldLow);
      setPlantColor(underMat, "uColorB", palette.grassStem);
      setPlantColor(underMat, "uColorHead", palette.grassBlade);
      setPlantColor(carpetMat, "uColorA", palette.fieldLow);
      setPlantColor(carpetMat, "uColorB", palette.grassStem);
      setPlantColor(carpetMat, "uColorHead", palette.grassBlade);
      setPlantColor(flowerMat, "uColorA", palette.flower);
      setPlantColor(flowerMat, "uColorB", palette.grassStem);
      setPlantColor(flowerMat, "uColorHead", palette.flowerHead);

      for (i = 0; i < wildflowerMaterials.length; i++) {
        setPlantColor(wildflowerMaterials[i], "uColorB", palette.grassStem);
        wildflowerMaterials[i].uniforms.uColorA.value.setHex(flowerVariants[i].color).multiplyScalar(0.58 + palette.skyGlow * 0.42);
        wildflowerMaterials[i].uniforms.uColorHead.value.setHex(flowerVariants[i].heart).multiplyScalar(0.58 + palette.skyGlow * 0.42);
      }

      pollen.visible = palette.skyGlow > 0.01;
      pollenMat.opacity = 0.62 * palette.skyGlow;
      wingMat.opacity = 0.88 * palette.skyGlow;
      butterflyBodyMat.opacity = palette.skyGlow;
      butterflyWings.visible = butterflyBodies.visible = palette.skyGlow > 0.01;
      fireflyMat.uniforms.uNight.value = palette.moonGlow;
      fireflies.visible = palette.moonGlow > 0.01;
      starMat.uniforms.uNight.value = palette.moonGlow;
      stars.visible = palette.moonGlow > 0.01;
    }

    function syncSkyDirections() {
      var i;
      sunAnchor.getWorldPosition(sunDirWorld);
      moonAnchor.getWorldPosition(moonDirWorld);
      sunDirWorld.sub(camera.position).normalize();
      moonDirWorld.sub(camera.position).normalize();
      skyMat.uniforms.uSunDir.value.copy(sunDirWorld);
      skyMat.uniforms.uMoonDir.value.copy(moonDirWorld);
      waterMat.uniforms.uSunDir.value.copy(sunDirWorld);
      waterMat.uniforms.uMoonDir.value.copy(moonDirWorld);
      lightDirWorld
        .copy(sunDirWorld)
        .lerp(moonDirWorld, 1 - PALETTE.skyGlow)
        .normalize();
      for (i = 0; i < plantMaterials.length; i++) {
        plantMaterials[i].uniforms.uSunDir.value.copy(lightDirWorld);
      }
      for (i = 0; i < cloudMaterials.length; i++) {
        cloudMaterials[i].uniforms.uSunDir.value.copy(sunDirWorld);
      }
      sunLight.position.copy(lightDirWorld).multiplyScalar(40);
      fill.position.copy(lightDirWorld).multiplyScalar(-18);
      rim.position.copy(lightDirWorld).multiplyScalar(-32);
      rim.position.y = Math.max(8, Math.abs(rim.position.y));
    }

    function setCelestialState(theme) {
      if (theme === "dark") {
        sunAnchor.position.copy(sunExit);
        moonAnchor.position.copy(moonPeak);
      } else {
        sunAnchor.position.copy(sunPeak);
        moonAnchor.position.copy(moonExit);
      }
    }

    var lastCamX = NaN, lastCamY = NaN, lastCamZ = NaN, lastCamFov = NaN, skyDirsDirty = true;

    function onThemeTransition(event) {
      var detail = event.detail || {};
      var from = detail.from === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
      var to = detail.to === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
      var progress = THREE.MathUtils.clamp(Number(detail.progress) || 0, 0, 1);
      var palette = blendPalettes(from, to, progress);
      applyPalette(palette);
      // The outgoing body sets below the horizon; the incoming body drops in from above.
      if (detail.to === "dark") {
        sunAnchor.position.lerpVectors(sunPeak, sunExit, progress);
        moonAnchor.position.lerpVectors(moonEntry, moonPeak, progress);
      } else {
        sunAnchor.position.lerpVectors(sunEntry, sunPeak, progress);
        moonAnchor.position.lerpVectors(moonPeak, moonExit, progress);
      }
      skyDirsDirty = true;
      syncSkyDirections();
    }

    function onThemeChange(event) {
      mirrorFrames = 0;
      var theme = event.detail && event.detail.theme === "dark" ? "dark" : "light";
      applyPalette(theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE);
      setCelestialState(theme);
      skyDirsDirty = true;
      syncSkyDirections();
    }

    document.addEventListener("rium-theme-transition", onThemeTransition);
    document.addEventListener("rium-theme-change", onThemeChange);
    // 异步建场期间可能已收到正文的主题，此处读取宿主最新状态。
    onThemeChange({ detail: { theme: document.documentElement.dataset.theme } });

    function faceCloudsToCamera() {
      var i, mesh;
      for (i = 0; i < clouds.children.length; i++) {
        mesh = clouds.children[i];
        mesh.lookAt(camera.position.x, mesh.position.y, camera.position.z);
      }
    }

    var mouseX = 0;
    var mouseY = 0;
    var onMove = function (e) {
      mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      mouseY = -(e.clientY / window.innerHeight - 0.5) * 2;
    };
    document.addEventListener("mousemove", onMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", function () { mouseX = mouseY = 0; });

    var onResize = function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      sizeRenderer();
      var pixelRatio = renderer.getPixelRatio();
      fireflyMat.uniforms.uPixelRatio.value = pixelRatio;
      starMat.uniforms.uPixelRatio.value = pixelRatio;
      var size = compactViewport() ? 256 : 512;
      reflectionTarget.setSize(size, size);
      mirrorFrames = 0;
      lastCamFov = -1;
      skyDirsDirty = true;
    };
    window.addEventListener("resize", onResize);
    // 建场期间可能发生旋转或跨屏；仅在尺寸变化时重设绘图缓冲。
    var initialSize = renderer.getSize(new THREE.Vector2());
    if (initialSize.x !== window.innerWidth || initialSize.y !== window.innerHeight ||
        renderer.getPixelRatio() !== cappedPixelRatio()) onResize();

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) pauseFrames();
      else scheduleFrame();
    });

    var loadingPercent = document.getElementById("home-loading-percent");
    var loadingLabelNode = document.getElementById("home-loading-label");
    var loadingStages = document.querySelectorAll("[data-loading-stage]");
    var lastLoadingStage = null;
    function updateHomeLoading(progress, label, stage) {
      var percent = Math.round(THREE.MathUtils.clamp(progress, 0, 1) * 100);
      if (homeLoadingProgress && progress < 1) percent = Math.min(99, percent);
      if (loadingBar) loadingBar.style.width = (homeLoadingProgress ? progress * 100 : percent) + "%";
      if (loadingPercent && loadingPercent.textContent !== percent + "%") loadingPercent.textContent = percent + "%";
      if (loadingLabelNode && label && loadingLabelNode.textContent !== label) loadingLabelNode.textContent = label;
      if (stage && stage !== lastLoadingStage) {
        lastLoadingStage = stage;
        var stageEls = loadingStages;
        var stageNames = ["scene", "assets", "page", "enter"];
        var stageIndex = stageNames.indexOf(stage);
        Array.prototype.forEach.call(stageEls, function (stageEl) {
          var currentIndex = stageNames.indexOf(stageEl.getAttribute("data-loading-stage"));
          stageEl.classList.toggle("is-active", currentIndex === stageIndex);
          stageEl.classList.toggle("is-done", currentIndex >= 0 && currentIndex < stageIndex);
        });
      }
    }

    function refreshAssetsReady() {
      assetsReady = isProjectsPage || windowLoaded;
      if (!bootMode && assetsReady && commentsReady) finishHomeLoading();
    }

    function finishHomeLoading() {
      if (!assetsReady) {
        updateHomeLoading(0.76, "正在等待页面资源加载…", "assets");
        return;
      }
      if (isGuestbook && !commentsReady) {
        updateHomeLoading(0.86, "正在等待留言加载…", "comments");
        return;
      }
      var loader = document.getElementById("home-loading");
      document.documentElement.classList.remove("home-is-booting", "subpage-is-booting");
      updateHomeLoading(1, isGuestbook ? "留言已加载" : "场景已就绪", "enter");
      document.dispatchEvent(new CustomEvent("rium-home-ready"));
      if (!loader) return;
      loader.classList.add("is-done");
      window.setTimeout(function () {
        if (loader.parentNode) loader.parentNode.removeChild(loader);
      }, 850);
    }

    window.addEventListener("load", function () {
      windowLoaded = true;
      refreshAssetsReady();
    });
    document.addEventListener("rium-page-assets-ready", function () {
      refreshAssetsReady();
    });
    document.addEventListener("rium-comments-ready", function () {
      commentsReady = true;
      refreshAssetsReady();
    });

    await yieldWork();
    if (!contextLost) {
      renderer.compile(scene, camera);
      await yieldWork();
      if (!contextLost) {
        updateLakeReflection();
        renderer.render(scene, camera);
        if (sceneRuntime) await sceneRuntime.waitForGpu(renderer.getContext());
      }
    }
    var firstFrameReady = false;
    function revealScene() {
      document.body.classList.remove('hill-background-fallback');
      if (firstFrameReady) return;
      firstFrameReady = true;
      windowLoaded = document.readyState === "complete";
      refreshAssetsReady();
      document.dispatchEvent(new CustomEvent("rium-scene-ready"));
    }
    if (!contextLost && !document.body.classList.contains('hill-background-fallback')) revealScene();

    function scheduleFrame() {
      if (sceneBuilt && !document.hidden && !contextLost && frameId === null) {
        frameId = requestAnimationFrame(animate);
      }
    }
    function animate(timestamp) {
      frameId = null;
      scheduleFrame();
      var highMotion = seated || seatBlend > 0 || bootMode || document.documentElement.classList.contains('theme-animating');
      var interval = 1000 / (highMotion ? 60 : 30);
      if (timestamp + 0.5 < nextFrame) return;
      // 沿用目标时刻以适配高刷屏；长间隔后从当前帧重新计时。
      nextFrame = nextFrame && timestamp - nextFrame < interval ? nextFrame + interval : timestamp + interval;
      var dt = lastRender === null ? 0 : Math.min((timestamp - lastRender) / 1000, 0.05);
      lastRender = timestamp;
      sceneTime += dt;
      var time = sceneTime;
      var t = time * 1000;
      if (!reducedMotion) {
        updateNature(time);
        grassMat.uniforms.uTime.value = time;
        waterMat.uniforms.uTime.value = time;
        if (stars.visible) starMat.uniforms.uTime.value = time;
        clouds.position.x = Math.sin(time * 0.03) * 2.4;
        updateMeteor(dt);

        if (bootMode) {
          if (bootStart === null) bootStart = t;
          var rawBootProgress = THREE.MathUtils.clamp(
            (t - bootStart) / bootDuration,
            0,
            1
          );
          var readyForReveal = assetsReady && commentsReady;
          var bootProgress = readyForReveal
            ? rawBootProgress
            : Math.min(rawBootProgress, 0.92);

          var galleryProgress = isHomePage
            ? THREE.MathUtils.clamp(Number(window.__riumGalleryProgress) || 0, 0, 1)
            : windowLoaded
              ? 1
              : 0;
          var loadingProgress;
          var loadingLabel;
          var loadingStage;

          if (rawBootProgress < 0.22) {
            loadingProgress = (rawBootProgress / 0.22) * 0.18;
            loadingStage = "scene";
            loadingLabel = "正在初始化 3D 场景…";
          } else if (!assetsReady) {
            loadingProgress = 0.18 + galleryProgress * 0.58;
            loadingStage = "assets";
            loadingLabel = isHomePage
              ? galleryProgress > 0
                ? "正在加载相册图片…"
                : "正在加载页面资源…"
              : "正在加载页面资源…";
          } else if (isGuestbook && !commentsReady) {
            loadingProgress = 0.86;
            loadingStage = "page";
            loadingLabel = "正在加载留言…";
          } else {
            loadingProgress = 0.86 + rawBootProgress * 0.14;
            loadingStage = rawBootProgress >= 0.9 ? "enter" : "page";
            loadingLabel = rawBootProgress >= 0.9
              ? "即将进入页面…"
              : "正在整理页面布局…";
          }

          // A failed asset/CDN callback must not keep the camera in its loading
          // pose after the HTML safety timeout has already revealed the page.
          var released = isHomePage && !document.documentElement.classList.contains("home-is-booting");
          var displayedProgress = homeLoadingProgress
            ? homeLoadingProgress.step(released ? 1 : loadingProgress, lastBootFrame === null ? 0 : t - lastBootFrame)
            : loadingProgress;
          lastBootFrame = t;
          var cameraProgress = homeLoadingProgress ? displayedProgress : bootProgress;
          var bootEase = homeLoadingProgress ? cameraProgress
            : cameraProgress * cameraProgress * (3 - 2 * cameraProgress);
          camera.position.lerpVectors(bootFromPos, homePos, bootEase);
          bootLook.lerpVectors(bootFromLook, homeLook, bootEase);
          camera.lookAt(bootLook);
          camera.fov = THREE.MathUtils.lerp(24, 48, bootEase);
          camera.updateProjectionMatrix();
          updateHomeLoading(displayedProgress, loadingLabel, loadingStage);

          if (cameraProgress >= 1) {
            bootMode = false;
            camera.position.copy(homePos);
            camera.lookAt(homeLook);
            camera.fov = 48;
            camera.updateProjectionMatrix();
            if (!released) finishHomeLoading();
          }
        } else {
          var follow = 1 - Math.pow(1 - 0.035, dt * 60);
          camera.position.x += (HOME_POS.x + mouseX * 1.6 - camera.position.x) * follow;
          camera.position.y += (HOME_POS.y + mouseY * 0.8 - camera.position.y) * follow;
          camera.position.z += (HOME_POS.z - camera.position.z) * follow;
          camera.fov = 48;
          camera.lookAt(homeLook);
        }
      } else {
        camera.position.copy(homePos);
        camera.fov = 48;
        camera.lookAt(homeLook);
      }
      seatBlend = reducedMotion ? (seated ? 1 : 0) : THREE.MathUtils.clamp(seatBlend + (seated ? 1 : -1) * dt / 1.8, 0, 1);
      if (seatBlend > 0) {
        var seatEase = seatBlend * seatBlend * (3 - 2 * seatBlend);
        camera.position.lerpVectors(homePos, seatEye, seatEase);
        seatViewLook.lerpVectors(homeLook, seatLook, seatEase);
        // 转动视线，镜头仍固定在座位上。时间插值让不同帧率下的跟随速度一致。
        var panSmoothing = 1 - Math.exp(-dt * 7);
        seatPanX += ((seated && !reducedMotion ? mouseX : 0) - seatPanX) * panSmoothing;
        seatPanY += ((seated && !reducedMotion ? mouseY : 0) - seatPanY) * panSmoothing;
        seatViewLook.x += seatPanX * 4.0 * seatEase;
        seatViewLook.y += seatPanY * 2.0 * seatEase;
        camera.lookAt(seatViewLook);
        camera.fov = THREE.MathUtils.lerp(standingFov, seatedFov, seatEase);
      }
      camera.updateProjectionMatrix();
      // 按投影焦距补偿日月与光晕的角半径，广角下也保持接近原屏幕尺寸。
      var focalRatio = camera.projectionMatrix.elements[5] / standingFocalLength;
      skyMat.uniforms.uCelestialFocus.value = seatBlend > 0 ? focalRatio * focalRatio : 1;
      var camMoved = Math.abs(camera.position.x - lastCamX) > 1e-4 ||
        Math.abs(camera.position.y - lastCamY) > 1e-4 ||
        Math.abs(camera.position.z - lastCamZ) > 1e-4 ||
        Math.abs(camera.fov - lastCamFov) > 1e-4 ||
        seatBlend > 0;
      if (camMoved || skyDirsDirty) {
        syncSkyDirections();
        skyDirsDirty = false;
      }
      if (camMoved) {
        faceCloudsToCamera();
        cullPlantTiles();
        lastCamX = camera.position.x;
        lastCamY = camera.position.y;
        lastCamZ = camera.position.z;
        lastCamFov = camera.fov;
      }
      if (highMotion || mirrorFrames === 0) updateLakeReflection();
      mirrorFrames = highMotion ? 0 : (mirrorFrames + 1) % 4;
      renderer.render(scene, camera);
      if (!firstFrameReady || document.body.classList.contains('hill-background-fallback')) revealScene();
    }

    sceneBuilt = true;
    scheduleFrame();
    if (reducedMotion) finishHomeLoading();
  }

  function start() {
    init().catch(function (error) {
      console.error('[Hill scene]', error);
      var canvas = document.getElementById('hill-bg-canvas');
      if (canvas) canvas.remove();
      document.documentElement.classList.remove('home-is-booting', 'subpage-is-booting');
      var loader = document.getElementById('home-loading');
      if (loader) loader.remove();
      document.dispatchEvent(new CustomEvent('rium-scene-ready'));
      document.dispatchEvent(new CustomEvent('rium-home-ready'));
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
