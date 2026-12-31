import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

/* ==================== PHYSICAL CONSTANTS & ASTROPHYSICS ==================== */
const D = Math.PI / 180
const TAU = Math.PI * 2
const AU_KM = 149597870.7
const C_KMS = 299792.458
const C_MS = 299792458
const G_SI = 6.67430e-11
const M_SUN_KG = 1.98847e30
const MU_SUN_KM = 1.32712440018e11
const K_GAUSS = 0.01720209895
const G_GAL = 4.30091e-6
const KMS_TO_KPC_MYR = 1.022712e-3
const SIGMA_SB = 5.670374419e-8
const SOLAR_FLUX_1AU = 1361.0
const SUN_MASS_EARTH = 332946.0487
const ECLIPTIC_GALACTIC_INCL = 60.19 * D

const MW = {
  Mb: 1.4e10, ab: 0.6,
  Md: 6.8e10, ad: 3.5, bd: 0.3,
  M0: 4.5e11, rs: 16.0,
  R0: 8.178,
  z0: 0.0208,
  zAmp: 0.085,
  epicycleAmp: 0.32,
}

// Kerr Rotating Black Hole (Sagittarius A*: M = 4.3e6 M_sun)
function computeKerrMetrics(massSolar, aStar) {
  const a = THREE.MathUtils.clamp(aStar, 0, 0.998)
  const Mkg = massSolar * M_SUN_KG
  const rgM = (G_SI * Mkg) / (C_MS * C_MS) // Gravitational radius GM/c^2 (m)
  const rgKm = rgM / 1000
  const sqrtTerm = Math.sqrt(Math.max(1 - a * a, 0))
  const rPlusRg = 1 + sqrtTerm             // Outer Event Horizon r_+ / r_g
  const rMinusRg = 1 - sqrtTerm            // Inner Cauchy Horizon r_- / r_g
  const rErgoEqRg = 2.0                    // Equatorial Ergosphere r_E / r_g

  // Bardeen-Press-Teukolsky Prograde ISCO radius
  const z1 = 1 + Math.cbrt(1 - a * a) * (Math.cbrt(1 + a) + Math.cbrt(1 - a))
  const z2 = Math.sqrt(3 * a * a + z1 * z1)
  const rIscoRg = 3 + z2 - Math.sqrt(Math.max((3 - z1) * (3 + z1 + 2 * z2), 0))

  // Prograde Equatorial Photon Sphere radius
  const rPhRg = 2 * (1 + Math.cos((2 / 3) * Math.acos(-a)))

  // Horizon frame-dragging angular velocity: Omega_H = a*c / (2 * r_+ * r_g)
  const omegaH = (a * C_MS) / (2 * rPlusRg * rgM) // rad/s
  const periodMin = omegaH > 1e-9 ? (TAU / omegaH) / 60 : Infinity

  // Novikov-Thorne radiative efficiency: eta = 1 - sqrt(1 - 2/(3*r_ISCO))
  const etaPct = (1 - Math.sqrt(Math.max(1 - 2 / (3 * rIscoRg), 0))) * 100

  return {
    rgMkm: rgKm / 1e6,
    rPlusMkm: (rPlusRg * rgKm) / 1e6,
    rPlusRg,
    rMinusRg,
    rErgoEqRg,
    rIscoRg,
    rPhRg,
    omegaH,
    periodMin,
    etaPct,
  }
}

// [file, a(AU), e, i(deg), node(deg), argPeri(deg), M0(deg), sceneR, spin(h), tilt(deg), massEarth, radKm, albedo, greenhouseK, fallbackHex]
const BODIES = [
  ['Mercury', 0.3871, 0.2056, 7.00, 48.33, 29.12, 174.8, 0.72, 1407.6, 0.03, 0.0553, 2439.7, 0.088, 0, 0x9b9288],
  ['Venus', 0.7233, 0.0068, 3.39, 76.68, 54.88, 50.1, 1.12, 5832.5, 177.36, 0.815, 6051.8, 0.76, 510, 0xe5c88c],
  ['Earth', 1.0000, 0.0167, 0.00, 0.00, 102.94, 357.5, 1.18, 23.934, 23.44, 1.000, 6371.0, 0.306, 33, 0x2d68b8],
  ['Mars', 1.5237, 0.0934, 1.85, 49.56, 286.50, 19.4, 0.90, 24.623, 25.19, 0.107, 3389.5, 0.25, 6, 0xc86342],
  ['Ceres', 2.7675, 0.0758, 10.59, 80.31, 73.60, 6.0, 0.42, 9.074, 4.0, 0.000157, 469.7, 0.09, 0, 0x8a857e],
  ['Jupiter', 5.2044, 0.0489, 1.30, 100.46, 273.87, 19.7, 2.85, 9.925, 3.13, 317.8, 69911, 0.503, 18, 0xd4b28c],
  ['Saturn', 9.5826, 0.0565, 2.49, 113.66, 339.39, 317.0, 2.42, 10.656, 26.73, 95.16, 58232, 0.342, 12, 0xe3cf9d],
  ['Uranus', 19.191, 0.0472, 0.77, 74.01, 96.99, 142.2, 1.72, 17.24, 97.77, 14.54, 25362, 0.30, 5, 0x8fe0e8],
  ['Neptune', 30.070, 0.0086, 1.77, 131.78, 273.19, 256.2, 1.66, 16.11, 28.32, 17.15, 24622, 0.29, 12, 0x456ef0],
  ['orcus', 39.42, 0.227, 20.59, 268.8, 72.3, 140.0, 0.45, 13.19, 0.0, 0.000106, 455, 0.23, 0, 0x9aa4b2],
  ['Pluto', 39.482, 0.2488, 17.16, 110.30, 113.83, 14.9, 0.56, 153.29, 122.53, 0.00218, 1188.3, 0.52, 0, 0xcab9a3],
  ['Haumea', 43.13, 0.195, 28.21, 122.1, 239.0, 192.0, 0.56, 3.915, 126.0, 0.00067, 780, 0.51, 0, 0xd8dce4],
  ['quaoar', 43.69, 0.041, 7.99, 188.9, 147.5, 260.0, 0.46, 17.68, 0.0, 0.00020, 555, 0.11, 0, 0x9d7a68],
  ['Makemake', 45.43, 0.161, 28.98, 79.6, 294.8, 140.0, 0.50, 22.83, 0.0, 0.00052, 715, 0.81, 0, 0xc99c7b],
  ['gonggong', 67.38, 0.503, 30.74, 336.9, 207.7, 90.0, 0.50, 22.40, 0.0, 0.00029, 615, 0.14, 0, 0xa85848],
  ['Eris', 67.86, 0.436, 44.04, 35.95, 151.6, 190.0, 0.56, 378.9, 78.0, 0.00278, 1163, 0.96, 0, 0xd8dee8],
  ['sedna', 506.0, 0.8496, 11.93, 144.4, 311.3, 357.8, 0.46, 10.27, 0.0, 0.00017, 498, 0.32, 0, 0xb55a44],
]

const ATMOS = {
  Venus: [[0.92, 0.78, 0.48], [1.0, 0.62, 0.25], 1.07, 1.15],
  Earth: [[0.30, 0.62, 1.00], [1.0, 0.42, 0.18], 1.065, 1.25],
  Mars: [[0.85, 0.46, 0.32], [0.95, 0.55, 0.35], 1.045, 0.65],
  Jupiter: [[0.86, 0.74, 0.58], [0.95, 0.55, 0.30], 1.045, 0.62],
  Saturn: [[0.90, 0.82, 0.62], [0.95, 0.65, 0.34], 1.048, 0.62],
  Uranus: [[0.58, 0.90, 0.94], [0.45, 0.75, 0.95], 1.055, 0.78],
  Neptune: [[0.28, 0.48, 1.00], [0.35, 0.55, 1.00], 1.055, 0.90],
  Pluto: [[0.55, 0.75, 0.96], [0.65, 0.72, 0.92], 1.045, 0.35],
}

const title = (s) => s[0].toUpperCase() + s.slice(1)
const compressAU = (au) => 22 * Math.sqrt(Math.max(au, 0))
const detectMobileDevice = () =>
  typeof window !== 'undefined' &&
  (window.innerWidth < 768 || /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent))

function solveKeplerHalley(M, e) {
  let m = ((M % TAU) + TAU) % TAU
  if (m > Math.PI) m -= TAU
  let E = e < 0.8 ? m + e * Math.sin(m) + 0.5 * e * e * Math.sin(2 * m) : Math.sign(m || 1) * Math.PI * 0.85
  for (let k = 0; k < 6; k++) {
    const sE = Math.sin(E), cE = Math.cos(E)
    const f = E - e * sE - m
    const fp = 1 - e * cE
    const fpp = e * sE
    const step = (2 * f * fp) / (2 * fp * fp - f * fpp)
    E -= step
    if (Math.abs(step) < 1e-12) break
  }
  return E
}

function grPrecessionRadPerOrbit(aAU, e) {
  const aKm = aAU * AU_KM
  return (6 * Math.PI * MU_SUN_KM) / (aKm * (1 - e * e) * C_KMS * C_KMS)
}

function evaluateOrbit(body, daysSinceJ2000, outPos, outMeta = null) {
  const [, a, e, incDeg, nodeDeg, periDeg, M0Deg, , , , massE, , albedo, greenhouse] = body
  const nRadDay = K_GAUSS / Math.pow(a, 1.5)
  const orbitsElapsed = (daysSinceJ2000 * nRadDay) / TAU
  const grShiftRad = grPrecessionRadPerOrbit(a, e) * orbitsElapsed

  const M = M0Deg * D + daysSinceJ2000 * nRadDay
  const E = solveKeplerHalley(M, e)
  const cosE = Math.cos(E), sinE = Math.sin(E)
  const sqrtOneMinusE2 = Math.sqrt(Math.max(1 - e * e, 1e-12))

  const xOrb = a * (cosE - e)
  const yOrb = a * sqrtOneMinusE2 * sinE
  const rAU = a * (1 - e * cosE)

  const w = periDeg * D + grShiftRad
  const cw = Math.cos(w), sw = Math.sin(w)
  const cO = Math.cos(nodeDeg * D), sO = Math.sin(nodeDeg * D)
  const ci = Math.cos(incDeg * D), si = Math.sin(incDeg * D)

  const u = xOrb * cw - yOrb * sw
  const v = xOrb * sw + yOrb * cw

  const ex = u * cO - v * ci * sO
  const ey = v * si
  const ez = -(u * sO + v * ci * cO)

  const scale = rAU > 1e-9 ? compressAU(rAU) / rAU : 0
  outPos.set(ex * scale, ey * scale, ez * scale)

  if (outMeta) {
    const rKm = rAU * AU_KM
    const aKm = a * AU_KM
    const vKms = Math.sqrt(Math.max(MU_SUN_KM * (2 / rKm - 1 / aKm), 0))
    const trueAnom = Math.atan2(sqrtOneMinusE2 * sinE, cosE - e)
    const specEnergyMJ = -MU_SUN_KM / (2 * aKm)
    const hillAU = a * (1 - e) * Math.cbrt(massE / (3 * SUN_MASS_EARTH))
    const flux = SOLAR_FLUX_1AU / (rAU * rAU)
    const tEqK = Math.pow((flux * (1 - albedo)) / (4 * SIGMA_SB), 0.25) + greenhouse
    const dilationPpb = (MU_SUN_KM / (rKm * C_KMS * C_KMS) + 0.5 * (vKms * vKms) / (C_KMS * C_KMS)) * 1e9
    const grArcsecCentury = grPrecessionRadPerOrbit(a, e) * (36525 / (TAU / nRadDay)) * (180 / Math.PI) * 3600

    outMeta.rAU = rAU
    outMeta.vKms = vKms
    outMeta.nuDeg = (((trueAnom / D) % 360) + 360) % 360
    outMeta.specEnergyMJ = specEnergyMJ
    outMeta.hillKm = hillAU * AU_KM
    outMeta.flux = flux
    outMeta.tempK = tEqK
    outMeta.dilationPpb = dilationPpb
    outMeta.grArcsecCentury = grArcsecCentury
    outMeta.periodYr = Math.pow(a, 1.5)
  }
  return outPos
}

function milkyWayRotationCurve(rKpc) {
  const r = Math.max(rKpc, 0.05)
  const vBulge2 = (G_GAL * MW.Mb * r) / Math.pow(r + MW.ab, 2)
  const s = MW.ad + MW.bd
  const vDisk2 = (G_GAL * MW.Md * r * r) / Math.pow(r * r + s * s, 1.5)
  const x = r / MW.rs
  const vHalo2 = (G_GAL * MW.M0 / r) * (Math.log(1 + x) - x / (1 + x))
  const vTotal = Math.sqrt(Math.max(vBulge2 + vDisk2 + vHalo2, 0))
  return {
    vTotal,
    vBulge: Math.sqrt(vBulge2),
    vDisk: Math.sqrt(vDisk2),
    vHalo: Math.sqrt(vHalo2),
    omegaRadMyr: (vTotal * KMS_TO_KPC_MYR) / r,
  }
}

const SUN_GAL = milkyWayRotationCurve(MW.R0)
const SUN_GAL_PERIOD_MYR = TAU / SUN_GAL.omegaRadMyr

function sunInGalaxy(myr, outPos, outGalMeta = null) {
  const phase = (TAU * myr) / SUN_GAL_PERIOD_MYR
  const R = MW.R0 + MW.epicycleAmp * Math.cos(2 * phase)
  const z = MW.zAmp * Math.sin(3 * phase)
  const visualR = R * 14.2
  outPos.set(visualR * Math.cos(phase), z * 120, visualR * Math.sin(phase))
  if (outGalMeta) {
    const rc = milkyWayRotationCurve(R)
    outGalMeta.R = R
    outGalMeta.zPc = z * 1000
    outGalMeta.vTotal = rc.vTotal
    outGalMeta.vHalo = rc.vHalo
    outGalMeta.vDisk = rc.vDisk
    outGalMeta.periodMyr = SUN_GAL_PERIOD_MYR
    outGalMeta.orbits = myr / SUN_GAL_PERIOD_MYR
  }
  return outPos
}

/* ==================== PROCEDURAL PLANET TEXTURE FALLBACK ==================== */
function makeProceduralPlanet(name, radius, fallbackHex, brightBoost = false, lowRes = false) {
  const w = lowRes ? 256 : 512
  const h = lowRes ? 128 : 256
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')
  const key = name.toLowerCase()

  const base = new THREE.Color(fallbackHex)
  ctx.fillStyle = `#${base.getHexString()}`
  ctx.fillRect(0, 0, w, h)

  let seed = [...key].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)
  const nextRand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
  const sc = lowRes ? 0.5 : 1

  if (key === 'earth') {
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#eef5ff'); g.addColorStop(0.1, '#184b8a')
    g.addColorStop(0.5, '#133f7a'); g.addColorStop(0.9, '#184b8a'); g.addColorStop(1, '#eef5ff')
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 42; i++) {
      const x = nextRand() * w, y = (26 + nextRand() * 204) * sc
      const rx = (14 + nextRand() * 44) * sc, ry = (10 + nextRand() * 24) * sc
      ctx.fillStyle = nextRand() > 0.3 ? '#3b7d45' : '#9c8a5a'
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, nextRand() * Math.PI, 0, TAU); ctx.fill()
    }
    ctx.fillStyle = 'rgba(255,255,255,0.28)'
    for (let i = 0; i < 65; i++) {
      ctx.beginPath()
      ctx.ellipse(nextRand() * w, nextRand() * h, (18 + nextRand() * 55) * sc, (3 + nextRand() * 9) * sc, (nextRand() - 0.5) * 0.4, 0, TAU)
      ctx.fill()
    }
  } else if (key === 'jupiter' || key === 'saturn') {
    const bands = key === 'jupiter'
      ? ['#d8c3a5', '#b57b52', '#e8dcc8', '#c68f65', '#9e5d3b', '#dfd1bc', '#b88560', '#e3d5c1']
      : ['#ead9b1', '#d6bf8d', '#f0e2be', '#c9b07e', '#e5d4a8', '#d2bc8a']
    for (let y = 0; y < h; y += 2) {
      ctx.fillStyle = bands[Math.floor((y / h) * bands.length * 2) % bands.length]
      ctx.fillRect(0, y, w, 3)
    }
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(255,245,230,${0.08 + nextRand() * 0.14})`
      ctx.fillRect(0, nextRand() * h, w, (1 + nextRand() * 4) * sc)
    }
    if (key === 'jupiter') {
      ctx.fillStyle = '#b94e32'
      ctx.beginPath(); ctx.ellipse(w * 0.62, h * 0.64, 24 * sc, 13 * sc, 0, 0, TAU); ctx.fill()
      ctx.strokeStyle = '#e5b08a'; ctx.lineWidth = 2 * sc; ctx.stroke()
    }
  } else if (key === 'mars') {
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#f2eee8'); g.addColorStop(0.08, '#c8603c')
    g.addColorStop(0.5, '#b85130'); g.addColorStop(0.92, '#c8603c'); g.addColorStop(1, '#f2eee8')
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = nextRand() > 0.5 ? 'rgba(90,32,18,0.28)' : 'rgba(225,135,90,0.22)'
      ctx.beginPath()
      ctx.ellipse(nextRand() * w, (20 + nextRand() * 216) * sc, (8 + nextRand() * 34) * sc, (5 + nextRand() * 18) * sc, nextRand(), 0, TAU)
      ctx.fill()
    }
  } else if (key === 'uranus' || key === 'neptune' || key === 'venus') {
    for (let i = 0; i < 50; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.05 + nextRand() * 0.12})`
      ctx.fillRect(0, nextRand() * h, w, (2 + nextRand() * 8) * sc)
    }
  } else {
    for (let i = 0; i < 95; i++) {
      const r = (2 + nextRand() * 12) * sc
      ctx.fillStyle = nextRand() > 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.14)'
      ctx.beginPath(); ctx.arc(nextRand() * w, nextRand() * h, r, 0, TAU); ctx.fill()
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const segW = lowRes ? 32 : 48
  const segH = lowRes ? 22 : 32
  const group = new THREE.Group()
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, segW, segH),
    new THREE.MeshStandardMaterial({
      map: tex,
      roughness: key === 'earth' ? 0.55 : 0.78,
      metalness: 0.04,
      emissive: brightBoost ? new THREE.Color(fallbackHex) : new THREE.Color(0x000000),
      emissiveIntensity: brightBoost ? 0.35 : 0.0,
    })
  )
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)

  if (key === 'saturn') {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 1.32, radius * 2.32, lowRes ? 44 : 64),
      new THREE.MeshStandardMaterial({
        color: 0xdcc79c, side: THREE.DoubleSide, transparent: true, opacity: 0.78, roughness: 0.9, metalness: 0.0,
      })
    )
    ring.rotation.x = Math.PI / 2
    ring.castShadow = true
    ring.receiveShadow = true
    group.add(ring)
  }
  return group
}

/* ==================== CUSTOM GLSL SHADERS ==================== */
const GLSL_NOISE = `
float hash(vec3 p){
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x){
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}
float fbm(vec3 p){
  float s = 0.0, a = 0.5;
  for(int i = 0; i < 4; i++){
    s += a * noise(p);
    p = p * 2.04 + vec3(13.1, 7.7, 5.3);
    a *= 0.5;
  }
  return s;
}`

const STD_VERT = `
varying vec2 vUv;
varying vec3 vN, vP, vV, vWorldPos, vWorldN;
void main(){
  vUv = uv;
  vP = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldN = normalize(mat3(modelMatrix) * normal);
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`

const SUN_FRAG = `
uniform sampler2D map;
uniform float hasMap;
uniform float time;
varying vec2 vUv;
varying vec3 vN, vP, vV;
${GLSL_NOISE}
void main(){
  vec3 dir = normalize(vP);
  float lat = asin(clamp(dir.y, -1.0, 1.0));
  float diffRot = time * (0.12 - 0.045 * sin(lat) * sin(lat));
  float c = cos(diffRot), s = sin(diffRot);
  vec3 rotP = vec3(dir.x * c - dir.z * s, dir.y, dir.x * s + dir.z * c);

  vec3 q = rotP * 6.5;
  float warp = fbm(q + vec3(0.0, time * 0.08, time * 0.06));
  float gran = fbm(q * 2.1 + warp * 2.2 - time * 0.09);
  float fine = noise(rotP * 32.0 + gran * 3.0);

  float belt = exp(-pow((abs(lat) - 0.34) / 0.22, 2.0));
  float spotField = fbm(rotP * 4.5 + vec3(4.2, -1.7, time * 0.02));
  float spot = smoothstep(0.71, 0.79, spotField * (0.45 + 0.65 * belt));

  float mu = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float om = 1.0 - mu;
  float limb = 1.0 - 0.38 * om - 0.18 * om * om;

  vec3 hot = vec3(1.00, 1.00, 1.00);
  vec3 mid = vec3(0.95, 0.96, 0.99);
  vec3 cool = vec3(0.78, 0.82, 0.88);
  vec3 procCol = mix(cool, mid, smoothstep(0.20, 0.60, gran));
  procCol = mix(procCol, hot, smoothstep(0.54, 0.86, gran * 0.75 + fine * 0.35));

  vec3 col = procCol;
  if(hasMap > 0.5){
    vec3 tex = texture2D(map, vUv + (gran - 0.5) * 0.012).rgb;
    float lum = dot(tex, vec3(0.299, 0.587, 0.114));
    col = mix(procCol, vec3(lum) * vec3(0.98, 0.99, 1.0) * 1.15, 0.45);
  }

  col = mix(col, vec3(0.32, 0.34, 0.38), spot * 0.55);
  col += vec3(0.92, 0.96, 1.00) * pow(om, 3.0) * 0.65;
  gl_FragColor = vec4(col * limb * 1.95, 1.0);
}`

const CORONA_FRAG = `
uniform float time;
varying vec3 vN, vP, vV;
${GLSL_NOISE}
void main(){
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  float ndv = abs(dot(n, v));
  float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.4);
  vec3 d = normalize(vP);
  float rays = fbm(d * 5.0 + vec3(time * 0.14, -time * 0.1, time * 0.08));
  float streamers = smoothstep(0.28, 0.85, rays);
  float alpha = rim * (0.22 + 0.78 * streamers) * smoothstep(0.0, 0.42, ndv);
  vec3 col = mix(vec3(0.84, 0.91, 1.0), vec3(1.0, 1.0, 1.0), streamers * rim);
  gl_FragColor = vec4(col * 1.35, alpha * 0.68);
}`

const ATMO_FRAG = `
uniform vec3 rayleighColor;
uniform vec3 sunsetColor;
uniform vec3 sunPos;
uniform float intensity;
varying vec3 vWorldPos, vWorldN;
void main(){
  vec3 N = normalize(vWorldN);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(sunPos - vWorldPos);

  float ndv = max(dot(N, V), 0.0);
  float ndl = dot(N, L);
  float fresnel = pow(1.0 - ndv, 3.2);
  float dayFactor = smoothstep(-0.22, 0.38, ndl);
  float terminator = exp(-pow((ndl - 0.03) / 0.24, 2.0));
  float cosTheta = dot(-V, L);
  float g = 0.76;
  float miePhase = (1.0 - g * g) / (4.0 * 3.14159 * pow(max(1.0 + g * g - 2.0 * g * cosTheta, 0.02), 1.5));
  float forwardGlow = clamp(miePhase * 0.18, 0.0, 1.2) * smoothstep(-0.35, 0.15, ndl);

  vec3 col = mix(rayleighColor, sunsetColor, terminator * 0.72) + sunsetColor * forwardGlow * 0.65;
  float alpha = fresnel * (dayFactor * 0.88 + terminator * 0.32 + forwardGlow * 0.22) * intensity;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
}`

const SKY_FRAG = `
varying vec3 vP;
${GLSL_NOISE}
vec3 starColor(float t){
  if(t < 0.15) return vec3(0.68, 0.80, 1.00);
  if(t < 0.45) return vec3(0.95, 0.97, 1.00);
  if(t < 0.72) return vec3(1.00, 0.96, 0.90);
  if(t < 0.90) return vec3(1.00, 0.80, 0.60);
  return vec3(1.00, 0.60, 0.45);
}
void main(){
  vec3 d = normalize(vP);
  vec3 gPole = normalize(vec3(-0.8676, 0.4972, 0.0));
  vec3 gCore = normalize(vec3(-0.0549, -0.0968, 0.9938));
  float lat = dot(d, gPole);
  float coreAlign = pow(max(dot(d, gCore), 0.0), 5.0);
  float band = exp(-lat * lat * (26.0 - coreAlign * 14.0)) * (0.32 + coreAlign * 1.15);
  float clouds = fbm(d * 5.5 + vec3(1.2, 2.3, 0.7));
  float dust = smoothstep(0.42, 0.74, fbm(d * 12.0)) * exp(-lat * lat * 170.0);

  vec3 mw = mix(vec3(0.11, 0.15, 0.27), vec3(0.48, 0.34, 0.21), coreAlign);
  mw = mw * band * (0.35 + clouds * 0.95) * (1.0 - dust * 0.82) * 0.65;

  vec3 g1 = floor(d * 460.0);
  float s1 = step(0.9968, hash(g1)) * pow(hash(g1 + 19.3), 2.0);
  vec3 g2 = floor(d * 920.0);
  float s2 = step(0.9978, hash(g2)) * pow(hash(g2 + 41.7), 3.0) * 0.65;
  vec3 stars = starColor(hash(g1 + 7.1)) * s1 * 1.35 + starColor(hash(g2 + 3.7)) * s2;
  gl_FragColor = vec4(mw + stars, 1.0);
}`

const BELT_VERT = `
attribute vec4 el;
attribute vec4 ang;
uniform float days, px;
varying float vBright;
varying float vSpec;
void main(){
  float a = max(el.x, 0.2);
  float e = el.y;
  float M = mod(el.w + days * 0.01720209895 / pow(a, 1.5), 6.283185307);
  float E = M + e * sin(M);
  for(int k = 0; k < 4; k++){
    float sE = sin(E), cE = cos(E);
    float f = E - e * sE - M;
    float fp = 1.0 - e * cE;
    E -= (2.0 * f * fp) / (2.0 * fp * fp - f * e * sE);
  }
  vec2 q = vec2(a * (cos(E) - e), a * sqrt(max(1.0 - e * e, 0.0001)) * sin(E));
  float cw = cos(ang.y), sw = sin(ang.y), cO = cos(ang.x), sO = sin(ang.x);
  float ci = cos(el.z), si = sin(el.z);
  float u = q.x * cw - q.y * sw;
  float v = q.x * sw + q.y * cw;
  vec3 pAU = vec3(u * cO - v * ci * sO, v * si, -(u * sO + v * ci * cO));
  float rAU = max(length(pAU), 0.01);
  vec3 p = pAU * (22.0 / sqrt(rAU));

  vec3 toSun = normalize(-p);
  vec3 toCam = normalize(cameraPosition - p);
  float phase = 0.45 + 0.55 * max(dot(toSun, toCam), 0.0);
  vBright = phase * (0.45 + 0.55 * ang.z);
  vSpec = ang.w;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = clamp(px * (0.55 + ang.z * 1.15) / max(-mv.z, 1.0), 1.0, 5.2);
  gl_Position = projectionMatrix * mv;
}`

const BELT_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
varying float vBright;
varying float vSpec;
void main(){
  float d = length(gl_PointCoord - 0.5);
  if(d > 0.5) discard;
  float soft = smoothstep(0.5, 0.08, d);
  gl_FragColor = vec4(mix(colorA, colorB, vSpec) * vBright, soft * 0.92);
}`

// Upgraded Oort Cloud Shader: Bright equatorial Hills Disk + Spherical Outer Shell with Limb Rim
const OORT_VERT = `
attribute float zone; // 0 = Bright Inner Hills Disk, 1 = Outer Spherical Shell
uniform float px;
varying float vZone;
varying float vFade;
void main(){
  vZone = zone;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFade = smoothstep(180.0, 680.0, length(cameraPosition));
  float baseSz = zone < 0.5 ? 1.45 : 1.05;
  gl_PointSize = clamp(px * baseSz / max(-mv.z * 0.11, 1.0), 1.1, 3.8);
  gl_Position = projectionMatrix * mv;
}`

const OORT_FRAG = `
varying float vZone;
varying float vFade;
void main(){
  float d = length(gl_PointCoord - 0.5);
  if(d > 0.5) discard;
  float falloff = smoothstep(0.5, 0.0, d);
  vec3 innerCol = vec3(0.78, 0.93, 1.00);
  vec3 outerCol = vec3(0.56, 0.72, 0.88);
  vec3 col = mix(innerCol, outerCol, vZone);
  float alpha = falloff * (vZone < 0.5 ? (0.35 + 0.50 * vFade) : (0.18 + 0.44 * vFade));
  gl_FragColor = vec4(col, alpha);
}`

const GAL_VERT = `
attribute vec3 col;
attribute float kind;
attribute float sz;
uniform float myr, px;
varying vec3 vC;
varying float vKind;

float omegaGal(float r){
  float R = max(r, 0.12);
  float vb2 = (4.30091e-6 * 1.4e10 * R) / pow(R + 0.6, 2.0);
  float vd2 = (4.30091e-6 * 6.8e10 * R * R) / pow(R * R + 14.44, 1.5);
  float x = R / 16.0;
  float vh2 = (4.30091e-6 * 4.5e11 / R) * (log(1.0 + x) - x / (1.0 + x));
  float vc = sqrt(max(vb2 + vd2 + vh2, 0.0));
  return (vc * 1.022712e-3) / R;
}

void main(){
  float r = length(position.xz);
  float th = atan(position.z, position.x);
  float omega = (kind > 0.5 && kind < 1.5) ? 0.0265 : omegaGal(r);
  th += omega * myr;
  vec3 p = vec3(r * cos(th), position.y, r * sin(th)) * 10.0;
  vC = col;
  vKind = kind;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = clamp((px * sz) / max(-mv.z, 1.0), 1.0, kind > 0.5 && kind < 1.5 ? 6.5 : 4.2);
  gl_Position = projectionMatrix * mv;
}`

const GAL_FRAG = `
varying vec3 vC;
varying float vKind;
void main(){
  float d = length(gl_PointCoord - 0.5);
  if(d > 0.5) discard;
  float core = exp(-d * d * (vKind > 0.5 && vKind < 1.5 ? 11.0 : 18.0));
  gl_FragColor = vec4(vC, core * (vKind > 0.5 && vKind < 1.5 ? 0.58 : 0.85));
}`

/* ==================== PROCEDURAL GENERATORS ==================== */
const rand = (a, b) => a + Math.random() * (b - a)
const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1 - Math.random(), 1e-12))) * Math.cos(TAU * Math.random())
const attr = (g, name, arr, n) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(arr), n))
const shader = (vertexShader, fragmentShader, uniforms = {}, extra = {}) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...extra })
const glowOpts = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }

function createBelt(count, pick, colorA, colorB, uniforms) {
  const el = [], ang = []
  for (let n = 0; n < count; n++) {
    const [a, e, inc, M, spec = Math.random(), node = rand(0, TAU), peri = rand(0, TAU)] = pick()
    el.push(a, e, inc, M)
    ang.push(node, peri, Math.random(), spec)
  }
  const g = new THREE.BufferGeometry()
  attr(g, 'position', new Array(count * 3).fill(0), 3)
  attr(g, 'el', el, 4)
  attr(g, 'ang', ang, 4)
  const pts = new THREE.Points(g, shader(BELT_VERT, BELT_FRAG, {
    ...uniforms,
    colorA: { value: new THREE.Color(colorA) },
    colorB: { value: new THREE.Color(colorB) },
  }, { transparent: true, depthWrite: false }))
  pts.frustumCulled = false
  return pts
}

function mainBeltBody() {
  let a
  do a = 2.72 + gauss() * 0.36
  while (a < 2.08 || a > 3.27 || [2.50, 2.825, 2.958].some((g) => Math.abs(a - g) < 0.026))
  const spec = THREE.MathUtils.clamp(1.0 - (a - 2.1) / 1.15 + gauss() * 0.18, 0, 1)
  return [a, Math.abs(gauss()) * 0.085, Math.abs(gauss()) * 7.5 * D, rand(0, TAU), spec]
}

function trojanBody() {
  const lead = (Math.random() < 0.5 ? 1 : -1) * 60 + gauss() * 10
  const node = rand(0, TAU), peri = rand(0, TAU)
  const L = (100.46 + 273.87 + 19.7 + lead) * D
  return [5.204 + gauss() * 0.06, Math.random() * 0.09, Math.abs(gauss()) * 9.5 * D, L - node - peri, 0.25 + Math.random() * 0.35, node, peri]
}

function kuiperBody() {
  const scattered = Math.random() < 0.24
  const a = scattered ? rand(48, 88) : rand(38.5, 48.5)
  const e = scattered ? rand(0.22, 0.52) : Math.abs(gauss()) * 0.09
  const inc = (scattered ? Math.abs(gauss()) * 18 : Math.abs(gauss()) * 7) * D
  return [a, e, inc, rand(0, TAU), Math.random()]
}

// Structured Oort Cloud: Bright Inner Hills Torus + Distinct Spherical Outer Shell
function createOortCloud(uniforms, count) {
  const pos = [], zone = []
  const hillsCount = Math.floor(count * 0.32)
  for (let n = 0; n < count; n++) {
    if (n < hillsCount) {
      // Bright flattened inner Hills disk/torus extending around the ecliptic plane
      const r = rand(460, 1150)
      const th = rand(0, TAU)
      const y = gauss() * (32 + (r - 460) * 0.065)
      pos.push(r * Math.cos(th), y, r * Math.sin(th))
      zone.push(0)
    } else {
      // Spherical Outer Oort Cloud shell (concentrated toward outer shell for crisp silhouette)
      const r = THREE.MathUtils.lerp(1050, 2050, Math.pow(Math.random(), 0.42))
      const v = new THREE.Vector3().randomDirection().multiplyScalar(r)
      pos.push(v.x, v.y, v.z)
      zone.push(1)
    }
  }
  const g = new THREE.BufferGeometry()
  attr(g, 'position', pos, 3)
  attr(g, 'zone', zone, 1)
  const pts = new THREE.Points(g, shader(OORT_VERT, OORT_FRAG, uniforms, glowOpts))
  pts.frustumCulled = false
  return pts
}

function createMilkyWay(uniforms, total) {
  const pos = [], col = [], kind = [], sz = []
  const barAngle = 27 * D
  const pitchTan = Math.tan(12.8 * D)
  const bulgeEnd = Math.floor(total * 0.183)
  const barEnd = Math.floor(total * 0.108)
  const armEnd = Math.floor(total * 0.733)
  const spurStart = Math.floor(total * 0.696)
  const haloStart = Math.floor(total * 0.942)

  for (let n = 0; n < total; n++) {
    if (n < bulgeEnd) {
      const isBar = n < barEnd
      const bx = isBar ? gauss() * 1.95 : gauss() * 0.95
      const bz = isBar ? gauss() * 0.62 : gauss() * 0.85
      const by = gauss() * (0.48 * Math.exp(-Math.hypot(bx, bz) / 2.6))
      const x = bx * Math.cos(barAngle) - bz * Math.sin(barAngle)
      const z = bx * Math.sin(barAngle) + bz * Math.cos(barAngle)
      pos.push(x, by, z)
      const hotCore = Math.exp(-Math.hypot(x, z) * 0.7)
      col.push(1.0, 0.76 + hotCore * 0.2, 0.44 + hotCore * 0.36)
      kind.push(0)
      sz.push(1.2 + Math.random() * 1.1)
    } else if (n < armEnd) {
      const isSpur = n > spurStart
      const r = isSpur ? rand(10.0, 12.6) : Math.min(1.6 + Math.pow(Math.random(), 1.35) * 14.0, 16.0)
      const armIdx = n % 4
      const baseAngle = isSpur ? 0.55 : (armIdx * TAU) / 4
      const scatter = isSpur ? gauss() * 0.08 : gauss() * (0.14 + 0.015 * r)
      const th = baseAngle - Math.log(r / 1.5) / pitchTan + scatter
      const y = gauss() * (0.11 + 0.012 * r)
      pos.push(r * Math.cos(th), y, r * Math.sin(th))
      const isHII = Math.random() < 0.075 && r > 2.8 && r < 13.5
      if (isHII) {
        col.push(1.0, 0.34, 0.58); kind.push(1); sz.push(2.4 + Math.random() * 2.0)
      } else {
        const blueWeight = THREE.MathUtils.clamp((r - 2.0) / 10.0, 0, 1)
        col.push(0.54 + 0.32 * (1 - blueWeight), 0.70 + 0.14 * blueWeight, 0.96)
        kind.push(1); sz.push(1.0 + Math.random() * 1.4)
      }
    } else {
      if (n > haloStart) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(2.0 + Math.pow(Math.random(), 2.2) * 18.5)
        pos.push(v.x, v.y * 0.7, v.z); col.push(0.76, 0.68, 0.56); kind.push(2); sz.push(0.9 + Math.random() * 0.8)
      } else {
        const r = Math.min(-4.0 * Math.log(Math.max(Math.random() * Math.random(), 1e-9)) * 0.75 + 0.8, 16.5)
        const th = rand(0, TAU)
        pos.push(r * Math.cos(th), gauss() * 0.24, r * Math.sin(th))
        col.push(0.72, 0.64, 0.58); kind.push(0); sz.push(0.85 + Math.random() * 1.1)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  attr(g, 'position', pos, 3); attr(g, 'col', col, 3); attr(g, 'kind', kind, 1); attr(g, 'sz', sz, 1)
  const pts = new THREE.Points(g, shader(GAL_VERT, GAL_FRAG, uniforms, glowOpts))
  pts.frustumCulled = false
  return pts
}

function createSpaceEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envScene = new THREE.Scene()
  envScene.background = new THREE.Color(0x050814)
  const l1 = new THREE.Mesh(new THREE.SphereGeometry(2, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }))
  l1.position.set(12, 6, 10)
  const l2 = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 16), new THREE.MeshBasicMaterial({ color: 0x263a66 }))
  l2.position.set(-14, -8, -10)
  envScene.add(l1, l2)
  const rt = pmrem.fromScene(envScene, 0.04)
  pmrem.dispose()
  return rt
}

/* ==================== MAIN COMPONENT ==================== */
export default function App() {
  const mount = useRef(null)
  const [isMobile, setIsMobile] = useState(detectMobileDevice)
  const [mobileStatsOpen, setMobileStatsOpen] = useState(false)
  const [ui, setUi] = useState({
    view: 'solar', // 'solar' | 'helical' | 'galaxy' | 'blackhole'
    focus: 'Earth',
    speed: 6,
    kerrSpin: 0.92, // Dimensionless Kerr spin parameter a* = Jc / GM^2
    paused: false,
    orbits: true,
    belts: true,
    atmos: true,
    labels: true,
  })
  const [status, setStatus] = useState('Loading 3D models…')
  const [telemetry, setTelemetry] = useState({ clock: '', mode: 'solar', data: null })

  const live = useRef(ui)
  const resetReq = useRef(0)
  useEffect(() => { live.current = ui }, [ui])
  const set = (patch) => setUi((u) => ({ ...u, ...patch }))

  useEffect(() => {
    const onWinResize = () => setIsMobile(window.innerWidth < 768)
    window.addEventListener('resize', onWinResize)
    return () => window.removeEventListener('resize', onWinResize)
  }, [])

  useEffect(() => {
    const el = mount.current
    const mobileGPU = detectMobileDevice()

    const renderer = new THREE.WebGLRenderer({
      antialias: !mobileGPU,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileGPU ? 1.5 : 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.AgXToneMapping
    renderer.toneMappingExposure = 1.08
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.domElement.style.touchAction = 'none'
    renderer.domElement.style.display = 'block'

    const onContextLost = (e) => e.preventDefault()
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false)

    const labelsRenderer = new CSS2DRenderer()
    Object.assign(labelsRenderer.domElement.style, { position: 'absolute', inset: 0, pointerEvents: 'none' })
    el.append(renderer.domElement, labelsRenderer.domElement)

    const envRT = createSpaceEnvMap(renderer)

    const solarScene = new THREE.Scene()
    const helicalScene = new THREE.Scene()
    const galaxyScene = new THREE.Scene()
    const bhScene = new THREE.Scene()
    solarScene.environment = envRT.texture
    helicalScene.environment = envRT.texture
    galaxyScene.environment = envRT.texture
    bhScene.environment = envRT.texture

    const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 35000)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.07
    controls.rotateSpeed = mobileGPU ? 0.72 : 0.9
    controls.zoomSpeed = mobileGPU ? 0.9 : 1.0
    controls.maxDistance = 5600
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }

    const initW = Math.max(el.clientWidth, 1), initH = Math.max(el.clientHeight, 1)
    const renderTarget = new THREE.WebGLRenderTarget(initW, initH, {
      type: THREE.HalfFloatType,
      samples: !mobileGPU && renderer.capabilities.isWebGL2 ? 4 : 0,
    })
    const composer = new EffectComposer(renderer, renderTarget)
    const renderPass = new RenderPass(solarScene, camera)
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(mobileGPU ? Math.floor(initW / 2) : initW, mobileGPU ? Math.floor(initH / 2) : initH),
      mobileGPU ? 0.42 : 0.52,
      0.42,
      0.90
    )
    composer.addPass(renderPass)
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())

    const timeU = { value: 0 }
    const beltU = { days: { value: 0 }, px: { value: 120 } }
    const oortU = { px: { value: 120 } }
    const galU = { myr: { value: 0 }, px: { value: 360 } }
    const sunWorldPos = new THREE.Vector3(0, 0, 0)

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(14000, mobileGPU ? 36 : 64, mobileGPU ? 24 : 40),
      shader(STD_VERT, SKY_FRAG, {}, { side: THREE.BackSide, depthWrite: false })
    )
    solarScene.add(sky)

    const sunPointLight = new THREE.PointLight(0xffffff, 2.3, 0, 0)
    const shadowLight = new THREE.DirectionalLight(0xffffff, 1.85)
    shadowLight.castShadow = true
    const shadowRes = mobileGPU ? 1024 : 2048
    shadowLight.shadow.mapSize.set(shadowRes, shadowRes)
    shadowLight.shadow.bias = -0.0005
    shadowLight.shadow.normalBias = 0.02
    const shadowTarget = new THREE.Object3D()
    shadowLight.target = shadowTarget
    const ambientLight = new THREE.AmbientLight(0x283552, 0.25)
    solarScene.add(sunPointLight, shadowLight, shadowTarget, ambientLight)

    const beltGroup = new THREE.Group()
    beltGroup.add(
      createBelt(mobileGPU ? 12000 : 34000, mainBeltBody, '#786e63', '#c8b69c', beltU),
      createBelt(mobileGPU ? 2000 : 5500, trojanBody, '#7b6c5c', '#a8927a', beltU),
      createBelt(mobileGPU ? 9000 : 24000, kuiperBody, '#68829c', '#a8bfd4', beltU),
      createOortCloud(oortU, mobileGPU ? 22000 : 60000)
    )
    solarScene.add(beltGroup)

    const solarLabels = [], helicalLabels = [], galLabels = [], bhLabels = []
    const makeLabel = (parent, text, y, bucket, onClick = null) => {
      const btn = document.createElement('button')
      btn.textContent = text
      btn.style.cssText = mobileGPU
        ? 'background:rgba(8,14,28,0.62);border:1px solid rgba(130,170,255,0.28);border-radius:4px;padding:1px 5px;color:#dceaff;font:10px system-ui,sans-serif;cursor:pointer;pointer-events:auto;white-space:nowrap;touch-action:manipulation;'
        : 'background:rgba(8,14,28,0.58);backdrop-filter:blur(4px);border:1px solid rgba(130,170,255,0.28);border-radius:4px;padding:1px 6px;color:#dceaff;font:11px system-ui,sans-serif;cursor:pointer;pointer-events:auto;white-space:nowrap;'
      if (onClick) btn.onclick = onClick
      else btn.style.pointerEvents = 'none'
      const obj = new CSS2DObject(btn)
      obj.position.y = y
      parent.add(obj)
      bucket.push(obj)
      return obj
    }

    const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')
    const loader = new GLTFLoader().setDRACOLoader(draco)
    const objects = {}, failed = []
    const atmoMeshes = []
    let disposed = false, pending = BODIES.length + 1

    const makeSunBundle = (targetParent, sunRad) => {
      const root = new THREE.Group()
      const seg = mobileGPU ? 40 : 64
      const coreMesh = new THREE.Mesh(
        new THREE.SphereGeometry(sunRad, seg, Math.floor(seg * 0.75)),
        shader(STD_VERT, SUN_FRAG, { map: { value: null }, hasMap: { value: 0 }, time: timeU })
      )
      const coronaMesh = new THREE.Mesh(
        new THREE.SphereGeometry(sunRad * 1.48, 32, 24),
        shader(STD_VERT, CORONA_FRAG, { time: timeU }, { ...glowOpts, side: THREE.FrontSide })
      )
      root.add(coreMesh, coronaMesh)
      targetParent.add(root)
      return { root, coreMesh }
    }

    const solarSun = makeSunBundle(solarScene, 4.2)
    makeLabel(solarScene, 'Sun', 5.8, solarLabels, () => set({ focus: 'Sun', view: 'solar' }))

    // Load directly from public/ (matching your actual folder structure) with lowercase retry
    const loadModel = (name, radius, fallbackHex, onReady) => {
      const base = import.meta.env.BASE_URL
      const candidates = [...new Set([
        `${base}${name}.glb`,
        `${base}${name.toLowerCase()}.glb`,
      ])]

      const tryLoad = (idx) => {
        loader.load(candidates[idx], (gltf) => {
          if (disposed) return
          const model = gltf.scene
          model.updateMatrixWorld(true)
          const box = new THREE.Box3()
          model.traverse((m) => { if (m.isMesh && !/ring/i.test(m.name)) box.expandByObject(m) })
          const size = box.getSize(new THREE.Vector3())
          const maxDim = Math.max(size.x, size.y, size.z) || 1
          const s = (2 * radius) / maxDim
          model.scale.multiplyScalar(s)
          model.position.sub(box.getCenter(new THREE.Vector3()).multiplyScalar(s))

          model.traverse((m) => {
            if (!m.isMesh) return
            const isRing = /ring/i.test(m.name)
            m.castShadow = true
            m.receiveShadow = true
            const mats = Array.isArray(m.material) ? m.material : [m.material]
            mats.forEach((mat) => {
              if (!mat) return
              if (isRing) {
                mat.side = THREE.DoubleSide
                mat.transparent = true
                mat.depthWrite = false
                mat.roughness = 0.88
                mat.metalness = 0.0
              } else if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
                mat.metalness = name === 'Earth' ? Math.min(mat.metalness, 0.12) : Math.min(mat.metalness, 0.05)
                mat.roughness = name === 'Earth' ? Math.max(mat.roughness, 0.52) : Math.max(mat.roughness, 0.78)
                mat.envMapIntensity = 0.32
              }
            })
          })

          onReady(model, true)
          if (--pending === 0) setStatus('')
        }, undefined, () => {
          if (disposed) return
          if (idx + 1 < candidates.length) {
            tryLoad(idx + 1)
            return
          }
          failed.push(name)
          pending--
          const fallback = makeProceduralPlanet(name, radius, fallbackHex, false, mobileGPU)
          onReady(fallback, false)
          if (pending === 0) setStatus('')
        })
      }
      tryLoad(0)
    }

    loadModel('Sun', 4.2, 0xffffff, (model, loaded) => {
      if (!loaded) return
      let tex = null
      model.traverse((m) => { if (m.isMesh && !tex) tex = m.material?.map || m.material?.emissiveMap })
      if (tex) {
        solarSun.coreMesh.material.uniforms.map.value = tex
        solarSun.coreMesh.material.uniforms.hasMap.value = 1.0
      }
    })

    const orbitLines = new THREE.Group()
    solarScene.add(orbitLines)

    BODIES.forEach((b) => {
      const [name, , e, , , , , radius, , tilt, , , , , fallbackHex] = b
      const displayName = title(name)
      const group = new THREE.Group()
      const axis = new THREE.Group()
      const spinner = new THREE.Group()
      axis.rotation.z = tilt * D
      axis.add(spinner)
      group.add(axis)
      solarScene.add(group)

      objects[displayName] = { b, group, spinner, radius, meta: {} }
      makeLabel(group, displayName, radius + 0.85, solarLabels, () => set({ focus: displayName, view: 'solar' }))

      if (ATMOS[name]) {
        const [rCol, sCol, scaleRatio, intensity] = ATMOS[name]
        const atmo = new THREE.Mesh(
          new THREE.SphereGeometry(radius * scaleRatio, mobileGPU ? 32 : 48, mobileGPU ? 22 : 32),
          shader(STD_VERT, ATMO_FRAG, {
            rayleighColor: { value: new THREE.Color(...rCol) },
            sunsetColor: { value: new THREE.Color(...sCol) },
            sunPos: { value: sunWorldPos },
            intensity: { value: intensity },
          }, glowOpts)
        )
        group.add(atmo)
        atmoMeshes.push(atmo)
      }

      loadModel(name, radius, fallbackHex, (model) => spinner.add(model))

      const pts = []
      const tmp = new THREE.Vector3()
      const dummy = [...b]
      dummy[6] = 0
      const stepDeg = mobileGPU ? 2 : 1
      for (let k = 0; k <= 360; k += stepDeg) {
        const E = k * D
        const M = E - e * Math.sin(E)
        const fakeDays = M / (K_GAUSS / Math.pow(b[1], 1.5))
        pts.push(evaluateOrbit(dummy, fakeDays, tmp.clone()))
      }
      const isMajor = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'].includes(name)
      orbitLines.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: isMajor ? 0x5c82c4 : 0x4b5c7d, transparent: true, opacity: isMajor ? 0.42 : 0.2 })
      ))
    })

    /* ==================== HELICAL GALACTIC MOTION SCENE ==================== */
    const helicalSky = sky.clone()
    helicalScene.add(helicalSky)
    helicalScene.add(
      new THREE.PointLight(0xffffff, 3.2, 0, 0),
      new THREE.DirectionalLight(0xdceaff, 1.0),
      new THREE.AmbientLight(0x566894, 0.85)
    )
    const helicalSun = makeSunBundle(helicalScene, 3.2)
    makeLabel(helicalSun.root, 'Sun', 4.6, helicalLabels)

    const galPlaneGrid = new THREE.GridHelper(380, 22, 0x3b5899, 0x1a2848)
    galPlaneGrid.material.transparent = true
    galPlaneGrid.material.opacity = 0.24
    helicalScene.add(galPlaneGrid)

    const starCount = mobileGPU ? 1800 : 4500
    const starPos = new Float32Array(starCount * 3)
    const starCol = new Float32Array(starCount * 3)
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = rand(-280, 280)
      starPos[i * 3 + 1] = rand(-180, 180)
      starPos[i * 3 + 2] = rand(-360, 180)
      const c = new THREE.Color().setHSL(rand(0.55, 0.68), 0.45, rand(0.65, 0.98))
      starCol[i * 3] = c.r; starCol[i * 3 + 1] = c.g; starCol[i * 3 + 2] = c.b
    }
    const streamGeom = new THREE.BufferGeometry()
    streamGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    streamGeom.setAttribute('color', new THREE.BufferAttribute(starCol, 3))
    helicalScene.add(new THREE.Points(
      streamGeom,
      new THREE.PointsMaterial({ size: mobileGPU ? 1.8 : 1.5, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    ))

    const TRAIL_LEN = mobileGPU ? 140 : 260
    const trailDt = mobileGPU ? 0.058 : 0.032
    const trailZStep = mobileGPU ? 1.65 : 0.9
    const helicalBodies = BODIES.map((b, idx) => {
      const [name, , , , , , , radius, , , , , , , hex] = b
      const hRad = Math.max(radius * 1.05, 1.05)
      const mesh = makeProceduralPlanet(name, hRad, hex, true, mobileGPU)
      helicalScene.add(mesh)
      makeLabel(mesh, title(name), hRad + 1.2, helicalLabels)

      const positions = new Float32Array(TRAIL_LEN * 3)
      const colors = new Float32Array(TRAIL_LEN * 3)
      const baseC = new THREE.Color(hex)
      for (let k = 0; k < TRAIL_LEN; k++) {
        const fade = Math.pow(1 - k / (TRAIL_LEN - 1), 1.5)
        colors[k * 3] = baseC.r * fade
        colors[k * 3 + 1] = baseC.g * fade
        colors[k * 3 + 2] = baseC.b * fade
      }
      const tg = new THREE.BufferGeometry()
      tg.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      tg.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      const trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending }))
      trail.frustumCulled = false
      helicalScene.add(trail)

      const orbitR = 8.5 + idx * 4.4
      return { b, mesh, trail, positions, orbitR }
    })

    const sunTrailPos = new Float32Array(TRAIL_LEN * 3)
    const sunTrailCol = new Float32Array(TRAIL_LEN * 3)
    for (let k = 0; k < TRAIL_LEN; k++) {
      const f = Math.pow(1 - k / (TRAIL_LEN - 1), 1.4)
      sunTrailCol[k * 3] = 0.96 * f; sunTrailCol[k * 3 + 1] = 0.98 * f; sunTrailCol[k * 3 + 2] = 1.0 * f
    }
    const sunTrailG = new THREE.BufferGeometry()
    sunTrailG.setAttribute('position', new THREE.BufferAttribute(sunTrailPos, 3))
    sunTrailG.setAttribute('color', new THREE.BufferAttribute(sunTrailCol, 3))
    const sunTrail = new THREE.Line(sunTrailG, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending }))
    sunTrail.frustumCulled = false
    helicalScene.add(sunTrail)

    /* ==================== MILKY WAY & DEDICATED KERR BLACK HOLE SCENES ==================== */
    galaxyScene.add(createMilkyWay(galU, mobileGPU ? 45000 : 120000))

    const bhSky = sky.clone()
    bhScene.add(bhSky, new THREE.AmbientLight(0x404860, 0.7), new THREE.PointLight(0xffddb0, 2.5, 0, 0))

    // Helper to build a procedural fallback Kerr Black Hole if blackhole.glb needs conversion
    const makeFallbackBH = (scale) => {
      const g = new THREE.Group()
      const horizon = new THREE.Mesh(new THREE.SphereGeometry(scale * 0.22, 32, 24), new THREE.MeshBasicMaterial({ color: 0x000000 }))
      const photon = new THREE.Mesh(
        new THREE.RingGeometry(scale * 0.23, scale * 0.29, 64),
        new THREE.MeshBasicMaterial({ color: 0xffeed0, side: THREE.DoubleSide, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })
      )
      const disk = new THREE.Mesh(
        new THREE.RingGeometry(scale * 0.29, scale * 0.95, 64),
        new THREE.MeshBasicMaterial({ color: 0xff8c38, side: THREE.DoubleSide, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending })
      )
      disk.rotation.x = Math.PI / 2 - 0.16
      g.add(horizon, photon, disk)
      return g
    }

    const galBHFallback = makeFallbackBH(14)
    const viewBHFallback = makeFallbackBH(16)
    galaxyScene.add(galBHFallback)
    bhScene.add(viewBHFallback)

    const galBHSpin = new THREE.Group()
    const viewBHSpin = new THREE.Group()
    galaxyScene.add(galBHSpin)
    bhScene.add(viewBHSpin)

    let galBHMixer = null
    let viewBHMixer = null

    // Load public/blackhole.glb for BOTH the Milky Way center and the dedicated Kerr Black Hole view
    const loadBlackHoleInto = (parent, fallbackGroup, targetDiameter, setMixer) => {
      loader.load(`${import.meta.env.BASE_URL}blackhole.glb`, (gltf) => {
        if (disposed) return
        const bh = gltf.scene
        bh.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(bh)
        const size = box.getSize(new THREE.Vector3())
        const maxDim = Math.max(size.x, size.y, size.z) || 1
        const s = targetDiameter / maxDim
        bh.scale.multiplyScalar(s)
        bh.position.sub(box.getCenter(new THREE.Vector3()).multiplyScalar(s))
        parent.add(bh)
        fallbackGroup.visible = false

        if (gltf.animations?.length) {
          const mixer = new THREE.AnimationMixer(bh)
          gltf.animations.forEach((clip) => mixer.clipAction(clip).play())
          setMixer(mixer)
        }
      }, undefined, (err) => {
        console.warn('blackhole.glb load failed (ensure PBR metalrough conversion if needed):', err)
      })
    }

    loadBlackHoleInto(galBHSpin, galBHFallback, 22, (m) => { galBHMixer = m })
    loadBlackHoleInto(viewBHSpin, viewBHFallback, 26, (m) => { viewBHMixer = m })

    const sunMark = new THREE.Mesh(new THREE.SphereGeometry(1.5, 18, 18), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    const sunRing = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.3, 32),
      new THREE.MeshBasicMaterial({ color: 0x6cb4ff, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
    )
    sunRing.rotation.x = Math.PI / 2 - ECLIPTIC_GALACTIC_INCL
    sunMark.add(sunRing)

    const galTrackPts = []
    for (let k = 0; k < 360; k++) {
      galTrackPts.push(sunInGalaxy((k / 360) * SUN_GAL_PERIOD_MYR, new THREE.Vector3()))
    }
    const galTrack = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(galTrackPts),
      new THREE.LineBasicMaterial({ color: 0xeaf2ff, transparent: true, opacity: 0.55 })
    )
    galaxyScene.add(sunMark, galTrack)

    makeLabel(sunMark, 'Solar System (Orion Spur, 8.18 kpc)', 4.5, galLabels)
    makeLabel(galaxyScene, 'Sagittarius A* (Click to Inspect)', 8.5, galLabels, () => set({ view: 'blackhole' }))
    makeLabel(bhScene, 'Sagittarius A* — Kerr Rotating Black Hole', 13.5, bhLabels)

    const resize = () => {
      const w = Math.max(el.clientWidth, 1), h = Math.max(el.clientHeight, 1)
      const dpr = renderer.getPixelRatio()
      renderer.setSize(w, h)
      labelsRenderer.setSize(w, h)
      composer.setSize(w, h)
      bloomPass.setSize(mobileGPU ? Math.floor(w / 2) : w, mobileGPU ? Math.floor(h / 2) : h)
      camera.aspect = w / h
      camera.fov = w < h ? 58 : 48
      camera.updateProjectionMatrix()
      const refDim = Math.min(w, h)
      beltU.px.value = dpr * refDim * 0.14
      oortU.px.value = dpr * refDim * 0.17
      galU.px.value = dpr * refDim * 0.44
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()

    /* ==================== SIMULATION LOOP ==================== */
    const clock = new THREE.Clock()
    const target = new THREE.Vector3()
    const delta = new THREE.Vector3()
    const sunDir = new THREE.Vector3()
    const galMeta = {}

    const nowJ2000Days = () => (Date.now() - Date.UTC(2000, 0, 1, 12)) / 864e5
    let days = nowJ2000Days()
    let myr = 0
    let helicalTime = 0
    let activeView = null
    let activeFocus = null
    let lastReset = 0
    let tick = 0

    const tiltQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - ECLIPTIC_GALACTIC_INCL, 0, 0))
    const hVec = new THREE.Vector3()

    const setBucketVisible = (bucket, show) => {
      for (let i = 0; i < bucket.length; i++) {
        bucket[i].visible = show
        bucket[i].element.style.display = show ? '' : 'none'
      }
    }

    renderer.setAnimationLoop(() => {
      const s = live.current
      const dt = Math.min(clock.getDelta(), 0.05)

      if (resetReq.current !== lastReset) {
        lastReset = resetReq.current
        days = nowJ2000Days()
        myr = 0
        helicalTime = 0
      }

      const rate = s.paused ? 0 : s.speed
      const dayStep = s.view === 'solar' ? rate * dt : 0
      days += dayStep
      if (s.view === 'galaxy') myr += rate * 1.4 * dt
      if (s.view === 'helical') helicalTime += rate * 0.14 * dt

      // Rotate Black Hole model & play DiskRotation animation scaled by Kerr spin a*
      const spinFactor = 0.25 + s.kerrSpin * 1.4
      if (!s.paused) {
        if (s.view === 'galaxy') {
          galBHSpin.rotation.y += dt * 0.45 * spinFactor
          galBHFallback.rotation.y += dt * 0.45 * spinFactor
          galBHMixer?.update(dt * Math.max(Math.abs(rate) * 0.12, 0.5) * spinFactor)
        } else if (s.view === 'blackhole') {
          viewBHSpin.rotation.y += dt * 0.32 * spinFactor
          viewBHFallback.rotation.y += dt * 0.32 * spinFactor
          viewBHMixer?.update(dt * Math.max(Math.abs(rate) * 0.12, 0.55) * spinFactor)
        }
      }

      timeU.value += dt
      beltU.days.value = days
      galU.myr.value = myr

      for (const [name, o] of Object.entries(objects)) {
        const wantMeta = s.view === 'solar' && s.focus === name
        evaluateOrbit(o.b, days, o.group.position, wantMeta ? o.meta : null)
        const spinRad = (dayStep * 24 / o.b[8]) * TAU
        o.spinner.rotation.y += THREE.MathUtils.clamp(spinRad, -0.18, 0.18)
      }

      if (s.view === 'helical') {
        const forwardSpeed = 28.0
        const sArr = streamGeom.attributes.position.array
        const dz = (s.paused ? 0 : rate * 0.14 * dt) * forwardSpeed * 1.4
        for (let i = 0; i < starCount; i++) {
          let z = sArr[i * 3 + 2] - dz
          if (z < -360) z += 540
          sArr[i * 3 + 2] = z
        }
        streamGeom.attributes.position.needsUpdate = true

        const sunBob = Math.sin(helicalTime * 0.25) * 2.2
        helicalSun.root.position.set(0, sunBob, 0)
        for (let k = 0; k < TRAIL_LEN; k++) {
          const backT = helicalTime - k * trailDt
          sunTrailPos[k * 3] = 0
          sunTrailPos[k * 3 + 1] = Math.sin(backT * 0.25) * 2.2
          sunTrailPos[k * 3 + 2] = -k * trailZStep
        }
        sunTrailG.attributes.position.needsUpdate = true

        helicalBodies.forEach((hb, idx) => {
          const angVel = 3.2 / Math.pow(hb.b[1], 0.52)
          const phase0 = idx * 1.25
          for (let k = 0; k < TRAIL_LEN; k++) {
            const tSample = helicalTime - k * trailDt
            const ang = phase0 + tSample * angVel
            hVec.set(Math.cos(ang) * hb.orbitR, 0, Math.sin(ang) * hb.orbitR).applyQuaternion(tiltQuat)
            const yBob = Math.sin(tSample * 0.25) * 2.2
            const zWake = -k * trailZStep
            hb.positions[k * 3] = hVec.x
            hb.positions[k * 3 + 1] = hVec.y + yBob
            hb.positions[k * 3 + 2] = hVec.z + zWake
            if (k === 0) hb.mesh.position.set(hVec.x, hVec.y + yBob, hVec.z)
          }
          hb.trail.geometry.attributes.position.needsUpdate = true
        })
      }

      sunInGalaxy(myr, sunMark.position, galMeta)

      orbitLines.visible = s.orbits
      beltGroup.visible = s.belts
      atmoMeshes.forEach((m) => { m.visible = s.atmos })

      const portraitMul = el.clientWidth < el.clientHeight ? 1.35 : 1.0

      if (s.view !== activeView) {
        activeView = s.view
        activeFocus = null
        renderPass.scene =
          activeView === 'solar' ? solarScene
          : activeView === 'helical' ? helicalScene
          : activeView === 'galaxy' ? galaxyScene
          : bhScene
        if (activeView === 'galaxy') {
          controls.target.set(0, 0, 0)
          camera.position.set(0, 260 * portraitMul, 185 * portraitMul)
        } else if (activeView === 'helical') {
          controls.target.set(0, 0, -55)
          camera.position.set(125 * portraitMul, 68 * portraitMul, 92 * portraitMul)
        } else if (activeView === 'blackhole') {
          controls.target.set(0, 0, 0)
          camera.position.set(0, 12 * portraitMul, 34 * portraitMul)
        }
      }

      setBucketVisible(solarLabels, s.labels && activeView === 'solar')
      setBucketVisible(helicalLabels, s.labels && activeView === 'helical')
      setBucketVisible(galLabels, s.labels && activeView === 'galaxy')
      setBucketVisible(bhLabels, s.labels && activeView === 'blackhole')

      if (activeView === 'solar') {
        const o = objects[s.focus]
        target.copy(o ? o.group.position : delta.set(0, 0, 0))
        if (s.focus !== activeFocus) {
          activeFocus = s.focus
          const dist = (o ? o.radius * 7.2 : 68) * portraitMul
          controls.target.copy(target)
          camera.position.copy(target).add(delta.set(dist * 0.62, dist * 0.36, dist * 0.72))
        } else {
          delta.subVectors(target, controls.target)
          camera.position.add(delta)
          controls.target.copy(target)
        }

        if (o) {
          sunDir.copy(target).negate().normalize()
          const span = s.focus === 'Saturn' ? o.radius * 5.2 : o.radius * 3.2
          shadowLight.intensity = 1.95
          sunPointLight.intensity = 1.4
          shadowLight.position.copy(target).addScaledVector(sunDir, span * 3.5)
          shadowTarget.position.copy(target)
          shadowLight.shadow.camera.left = -span
          shadowLight.shadow.camera.right = span
          shadowLight.shadow.camera.top = span
          shadowLight.shadow.camera.bottom = -span
          shadowLight.shadow.camera.near = 0.5
          shadowLight.shadow.camera.far = span * 7.5
          shadowLight.shadow.camera.updateProjectionMatrix()
        } else {
          shadowLight.intensity = 0
          sunPointLight.intensity = 2.6
        }
        sky.position.copy(camera.position)
      } else if (activeView === 'helical') {
        helicalSky.position.copy(camera.position)
      } else if (activeView === 'blackhole') {
        bhSky.position.copy(camera.position)
      }

      controls.update()
      composer.render()
      labelsRenderer.render(renderPass.scene, camera)

      if (++tick % 15 === 0) {
        if (activeView === 'solar') {
          const o = objects[s.focus]
          const dateStr = new Date(Date.UTC(2000, 0, 1, 12) + days * 864e5).toISOString().slice(0, 10)
          setTelemetry({
            clock: `UTC ${dateStr}`,
            mode: 'solar',
            data: o ? { name: s.focus, ...o.meta } : { name: 'Sun', isSun: true },
          })
        } else if (activeView === 'helical') {
          setTelemetry({ clock: '', mode: 'helical', data: null })
        } else if (activeView === 'blackhole') {
          setTelemetry({
            clock: `a* = ${s.kerrSpin.toFixed(3)}`,
            mode: 'blackhole',
            data: computeKerrMetrics(4.3e6, s.kerrSpin),
          })
        } else {
          setTelemetry({
            clock: `${myr.toFixed(1)} Myr (${(myr / SUN_GAL_PERIOD_MYR).toFixed(2)} Gal. Yr)`,
            mode: 'galaxy',
            data: { ...galMeta },
          })
        }
      }
    })

    return () => {
      disposed = true
      observer.disconnect()
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost)
      renderer.setAnimationLoop(null)
      controls.dispose()
      draco.dispose()
      composer.dispose()
      renderTarget.dispose()
      envRT.dispose()
      for (const root of [solarScene, helicalScene, galaxyScene, bhScene]) {
        root.traverse((o) => {
          o.geometry?.dispose()
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose())
          else o.material?.dispose()
        })
      }
      renderer.dispose()
      el.replaceChildren()
    }
  }, [])

  const btn = (active = false) => ({
    background: active ? 'linear-gradient(135deg,#2554b8,#1a3a82)' : 'rgba(13,20,38,0.88)',
    color: '#eaf2ff',
    border: `1px solid ${active ? '#6fa8ff' : '#334770'}`,
    borderRadius: 8,
    padding: isMobile ? '7px 10px' : '6px 11px',
    fontSize: isMobile ? 11.5 : 12,
    cursor: 'pointer',
    backdropFilter: 'blur(8px)',
    whiteSpace: 'nowrap',
    flexShrink: 0,
    touchAction: 'manipulation',
  })

  const d = telemetry.data
  const showTelemetryBody = !isMobile || mobileStatsOpen

  return (
    <div style={{
      position: 'fixed', inset: 0, width: '100%', height: '100dvh',
      background: '#000', color: '#e6eeff',
      fontFamily: 'system-ui,-apple-system,sans-serif', overflow: 'hidden', userSelect: 'none',
    }}>
      <div ref={mount} style={{ position: 'absolute', inset: 0 }} />

      {/* Top Navigation Bar (Inner / Giants / Oort removed; Black Hole view added) */}
      <div style={{
        position: 'absolute',
        top: 'calc(10px + env(safe-area-inset-top, 0px))',
        left: 'calc(10px + env(safe-area-inset-left, 0px))',
        right: isMobile ? 'calc(10px + env(safe-area-inset-right, 0px))' : '302px',
        display: 'flex',
        flexWrap: isMobile ? 'nowrap' : 'wrap',
        overflowX: isMobile ? 'auto' : 'visible',
        WebkitOverflowScrolling: 'touch',
        scrollbarWidth: 'none',
        gap: 6,
        alignItems: 'center',
      }}>
        <button style={btn(ui.view === 'solar')} onClick={() => set({ view: 'solar' })}>Solar System</button>
        <button style={btn(ui.view === 'helical')} onClick={() => set({ view: 'helical' })}>
          {isMobile ? 'Helical Orbit' : 'Helical Motion (Milky Way)'}
        </button>
        <button style={btn(ui.view === 'galaxy')} onClick={() => set({ view: 'galaxy' })}>Milky Way</button>
        <button style={btn(ui.view === 'blackhole')} onClick={() => set({ view: 'blackhole' })}>Black Hole (Sgr A*)</button>
      </div>

      {/* Astrophysics Telemetry Panel (Hidden in Helical view) */}
      {telemetry.mode !== 'helical' && (
        <div style={{
          position: 'absolute',
          top: isMobile ? 'calc(52px + env(safe-area-inset-top, 0px))' : 'calc(10px + env(safe-area-inset-top, 0px))',
          right: 'calc(10px + env(safe-area-inset-right, 0px))',
          width: isMobile ? (mobileStatsOpen ? 'min(266px, calc(100vw - 20px))' : 'auto') : 284,
          background: 'rgba(8,14,28,0.82)',
          border: '1px solid rgba(90,130,210,0.38)',
          borderRadius: 10,
          padding: isMobile ? '7px 10px' : '10px 12px',
          backdropFilter: 'blur(10px)',
          fontSize: isMobile ? 11 : 12,
          lineHeight: 1.5,
        }}>
          <div
            onClick={() => isMobile && setMobileStatsOpen((o) => !o)}
            style={{
              fontWeight: 700, color: '#9cc4ff',
              marginBottom: showTelemetryBody ? 4 : 0,
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10,
              cursor: isMobile ? 'pointer' : 'default',
            }}
          >
            <span>
              {telemetry.mode === 'solar' ? (d?.name || 'Sun')
                : telemetry.mode === 'blackhole' ? 'Kerr Black Hole (Sgr A*)'
                : 'Milky Way'}
            </span>
            <span style={{ fontWeight: 400, color: '#90a6cc', fontSize: 10.5 }}>
              {telemetry.clock}{isMobile ? (mobileStatsOpen ? ' ▴' : ' ▾') : ''}
            </span>
          </div>

          {showTelemetryBody && telemetry.mode === 'solar' && d && !d.isSun && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '2px 8px', color: '#d4e2fa' }}>
              <span>Distance r</span><strong>{d.rAU?.toFixed(4)} AU</strong>
              <span>Orbital Speed v</span><strong>{d.vKms?.toFixed(2)} km/s</strong>
              <span>True Anomaly ν</span><strong>{d.nuDeg?.toFixed(1)}°</strong>
              <span>Orbital Period T</span><strong>{d.periodYr?.toFixed(2)} yr</strong>
              <span>Specific Energy ε</span><strong>{d.specEnergyMJ?.toFixed(1)} MJ/kg</strong>
              <span>GR Precession Δϖ</span><strong>{d.grArcsecCentury?.toFixed(2)}″/cy</strong>
              <span>Hill Sphere r_H</span><strong>{(d.hillKm / 1e6)?.toFixed(2)}M km</strong>
              <span>Irradiance S(r)</span><strong>{d.flux?.toFixed(1)} W/m²</strong>
              <span>Eq. Temp T_eq</span><strong>{d.tempK?.toFixed(0)} K</strong>
              <span>Time Dilation</span><strong>{d.dilationPpb?.toFixed(2)} ppb</strong>
            </div>
          )}

          {showTelemetryBody && telemetry.mode === 'solar' && d?.isSun && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '2px 8px', color: '#d4e2fa' }}>
              <span>Mass M☉</span><strong>1.9885×10³⁰ kg</strong>
              <span>Photosphere</span><strong>5,778 K (White)</strong>
              <span>Schwarzschild r_s</span><strong>2.953 km</strong>
              <span>Galactic Speed v☉</span><strong>{SUN_GAL.vTotal.toFixed(1)} km/s</strong>
              <span>Galactic Year</span><strong>{SUN_GAL_PERIOD_MYR.toFixed(1)} Myr</strong>
            </div>
          )}

          {showTelemetryBody && telemetry.mode === 'galaxy' && d && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '2px 8px', color: '#d4e2fa' }}>
              <span>Galactocentric R</span><strong>{d.R?.toFixed(2)} kpc</strong>
              <span>Midplane Height z</span><strong>{d.zPc?.toFixed(1)} pc</strong>
              <span>Rotation v_c(R)</span><strong>{d.vTotal?.toFixed(1)} km/s</strong>
              <span>Disk v_d</span><strong>{d.vDisk?.toFixed(1)} km/s</strong>
              <span>NFW Halo v_h</span><strong>{d.vHalo?.toFixed(1)} km/s</strong>
              <span>Galactic Orbits</span><strong>{d.orbits?.toFixed(2)}</strong>
            </div>
          )}

          {showTelemetryBody && telemetry.mode === 'blackhole' && d && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '2px 8px', color: '#d4e2fa' }}>
              <span>Mass M</span><strong>4.30×10⁶ M☉</strong>
              <span>Grav. Radius r_g</span><strong>{d.rgMkm?.toFixed(2)}M km</strong>
              <span>Horizon r₊ = r_g(1+√(1-a*²))</span><strong>{d.rPlusRg?.toFixed(3)} r_g</strong>
              <span>Cauchy Horizon r₋</span><strong>{d.rMinusRg?.toFixed(3)} r_g</strong>
              <span>Ergosphere r_E (eq)</span><strong>{d.rErgoEqRg?.toFixed(2)} r_g</strong>
              <span>Prograde ISCO r_ISCO</span><strong>{d.rIscoRg?.toFixed(3)} r_g</strong>
              <span>Photon Sphere r_ph</span><strong>{d.rPhRg?.toFixed(3)} r_g</strong>
              <span>Frame-Drag Ω_H</span><strong>{(d.omegaH * 1e3)?.toFixed(2)} mrad/s</strong>
              <span>Horizon Spin Period</span><strong>{isFinite(d.periodMin) ? `${d.periodMin.toFixed(1)} min` : '∞'}</strong>
              <span>Accretion Efficiency η</span><strong>{d.etaPct?.toFixed(1)}%</strong>
            </div>
          )}
        </div>
      )}

      {/* Bottom Control Bar */}
      <div style={{
        position: 'absolute',
        left: 'calc(10px + env(safe-area-inset-left, 0px))',
        right: 'calc(10px + env(safe-area-inset-right, 0px))',
        bottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
        display: 'flex',
        flexDirection: isMobile ? 'column' : 'row',
        flexWrap: isMobile ? 'nowrap' : 'wrap',
        gap: isMobile ? 6 : 8,
        alignItems: isMobile ? 'stretch' : 'center',
        background: 'rgba(8,14,28,0.82)',
        border: '1px solid rgba(90,130,210,0.34)',
        borderRadius: 12,
        padding: isMobile ? '8px 10px' : '8px 12px',
        backdropFilter: 'blur(10px)',
        fontSize: isMobile ? 11.5 : 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: isMobile ? 'nowrap' : 'wrap', overflowX: isMobile ? 'auto' : 'visible', scrollbarWidth: 'none' }}>
          {ui.view === 'solar' && (
            <select style={btn()} value={ui.focus} aria-label="Follow body" onChange={(e) => set({ focus: e.target.value, view: 'solar' })}>
              {['Sun', ...BODIES.map((b) => title(b[0]))].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          )}

          <button style={btn(ui.paused)} onClick={() => set({ paused: !ui.paused })}>{ui.paused ? 'Play' : 'Pause'}</button>
          <button style={btn()} onClick={() => { resetReq.current += 1 }}>Reset</button>

          {ui.view === 'blackhole' ? (
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, flex: isMobile ? '1 1 auto' : '0 0 auto', minWidth: isMobile ? 140 : 200 }}>
              <span style={{ whiteSpace: 'nowrap' }}>Kerr Spin a* ({ui.kerrSpin.toFixed(2)})</span>
              <input
                type="range" min="0" max="0.998" step="0.002"
                value={ui.kerrSpin}
                onChange={(e) => set({ kerrSpin: +e.target.value })}
                style={{ width: '100%', accentColor: '#ffaa55' }}
              />
            </label>
          ) : (
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, flex: isMobile ? '1 1 auto' : '0 0 auto', minWidth: isMobile ? 120 : 170 }}>
              <span style={{ whiteSpace: 'nowrap' }}>{ui.speed.toFixed(0)}×</span>
              <input
                type="range" min="-200" max="200" step="1"
                value={ui.speed}
                onChange={(e) => set({ speed: +e.target.value })}
                style={{ width: '100%', accentColor: '#6fa8ff' }}
              />
            </label>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none' }}>
          {ui.view === 'solar' && (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                <input type="checkbox" checked={ui.orbits} onChange={(e) => set({ orbits: e.target.checked })} /> Orbits
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                <input type="checkbox" checked={ui.belts} onChange={(e) => set({ belts: e.target.checked })} /> Belts
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                <input type="checkbox" checked={ui.atmos} onChange={(e) => set({ atmos: e.target.checked })} /> Atmos
              </label>
            </>
          )}
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
            <input type="checkbox" checked={ui.labels} onChange={(e) => set({ labels: e.target.checked })} /> Labels
          </label>
          {status && <span style={{ color: '#9cc4ff', marginLeft: 'auto', fontSize: 11, whiteSpace: 'nowrap' }}>{status}</span>}
        </div>
      </div>
    </div>
  )
}
