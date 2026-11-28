// Generates small synthetic test media for tests/pages/render.html (two views, depth maps, a light-only edit,
// an ambient mask, a region loop, a transition clip, an overlay clip). Run: node tests/pages/media/gen.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const OUT = dirname(fileURLToPath(import.meta.url))
const W = 2048
const H = 1536
const VW = 1440
const VH = 1080
const even = n => Math.max(2, n - (n % 2))

const room = (shift = 0) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 2048 1536">
  <defs>
    <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8d9a9c"/><stop offset="1" stop-color="#5d6a6c"/></linearGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a4741"/><stop offset="1" stop-color="#26241f"/></linearGradient>
    <radialGradient id="lamp" cx="0.5" cy="0" r="0.9"><stop offset="0" stop-color="#fff8e0" stop-opacity="0.55"/><stop offset="1" stop-color="#fff8e0" stop-opacity="0"/></radialGradient>
    <linearGradient id="win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2a40"/><stop offset="1" stop-color="#3b4d66"/></linearGradient>
  </defs>
  <rect width="2048" height="1536" fill="url(#wall)"/>
  <polygon points="0,1536 2048,1536 1650,1120 400,1120" fill="url(#floor)"/>
  <polygon points="0,0 400,260 400,1120 0,1536" fill="#6f7b7d"/>
  <polygon points="2048,0 1650,260 1650,1120 2048,1536" fill="#6a7577"/>
  <rect x="400" y="260" width="1250" height="860" fill="#7f8b8d"/>
  <rect x="860" y="430" width="330" height="690" fill="#4b3a2a" stroke="#2b2118" stroke-width="10"/>
  <circle cx="1150" cy="790" r="16" fill="#c9b07a"/>
  <rect x="1240" y="300" width="370" height="430" fill="url(#win)" stroke="#d8d8d0" stroke-width="14"/>
  <line x1="1425" y1="300" x2="1425" y2="730" stroke="#d8d8d0" stroke-width="10"/>
  <g stroke="#2d3438" stroke-width="22" fill="none">
    <rect x="60" y="380" width="300" height="980"/>
    <line x1="60" y1="760" x2="360" y2="760"/>
    <line x1="60" y1="1060" x2="360" y2="1060"/>
  </g>
  <rect x="80" y="700" width="260" height="50" fill="#8b5560"/>
  <rect x="80" y="1000" width="260" height="50" fill="#55708b"/>
  <g fill="#c8c0a0"><rect x="${470 + shift}" y="1000" width="70" height="110" rx="10"/><rect x="${560 + shift}" y="1010" width="70" height="100" rx="10"/></g>
  <rect x="520" y="560" width="220" height="150" fill="#e8e2cc" stroke="#9a937c" stroke-width="4" transform="rotate(-2 630 635)"/>
  <rect width="2048" height="1536" fill="url(#lamp)"/>
  <rect x="900" y="40" width="250" height="26" fill="#f7f7ec"/>
</svg>`

const corridor = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 2048 1536">
  <defs>
    <linearGradient id="fl" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#5a5f58"/><stop offset="1" stop-color="#2c2f2b"/></linearGradient>
    <linearGradient id="cl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ea7a3"/><stop offset="1" stop-color="#4e5552"/></linearGradient>
    <radialGradient id="exit" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#40ff90" stop-opacity="0.7"/><stop offset="1" stop-color="#40ff90" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="2048" height="1536" fill="#3b403d"/>
  <polygon points="0,1536 2048,1536 1124,820 924,820" fill="url(#fl)"/>
  <polygon points="0,0 2048,0 1124,700 924,700" fill="url(#cl)"/>
  <polygon points="0,0 924,700 924,820 0,1536" fill="#76807b"/>
  <polygon points="2048,0 1124,700 1124,820 2048,1536" fill="#6d7772"/>
  <rect x="924" y="700" width="200" height="120" fill="#171a19"/>
  <g fill="#4a3628" stroke="#241a12" stroke-width="6">
    <polygon points="180,300 420,480 420,1060 180,1290"/>
    <polygon points="600,560 720,650 720,920 600,1000"/>
    <polygon points="1868,300 1628,480 1628,1060 1868,1290"/>
    <polygon points="1448,560 1328,650 1328,920 1448,1000"/>
  </g>
  <g fill="#f4f4e6">
    <polygon points="760,250 1288,250 1250,300 798,300"/>
    <polygon points="880,520 1168,520 1150,545 898,545"/>
  </g>
  <rect x="968" y="640" width="112" height="40" fill="#2fd27a"/>
  <circle cx="1024" cy="660" r="140" fill="url(#exit)"/>
</svg>`

const roomDepth = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768" viewBox="0 0 2048 1536">
  <defs><radialGradient id="g" cx="0.5" cy="0.45" r="0.75"><stop offset="0" stop-color="#303030"/><stop offset="1" stop-color="#e0e0e0"/></radialGradient></defs>
  <rect width="2048" height="1536" fill="url(#g)"/>
  <rect x="400" y="260" width="1250" height="860" fill="#3a3a3a"/>
  <rect x="60" y="380" width="300" height="980" fill="#d8d8d8"/>
  <rect x="520" y="560" width="220" height="150" fill="#5a5a5a"/>
  <polygon points="0,1536 2048,1536 1650,1120 400,1120" fill="#9a9a9a"/>
</svg>`

const corridorDepth = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768" viewBox="0 0 2048 1536">
  <defs><radialGradient id="g" cx="0.5" cy="0.49" r="0.7"><stop offset="0" stop-color="#000000"/><stop offset="0.25" stop-color="#404040"/><stop offset="1" stop-color="#f0f0f0"/></radialGradient></defs>
  <rect width="2048" height="1536" fill="url(#g)"/>
</svg>`

// light-only edit for the room: a handprint and scrawl on the wall (alpha cut-out)
const lightOnly = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 2048 1536">
  <g fill="none" stroke="#5a0f12" stroke-width="16" stroke-linecap="round" opacity="0.9">
    <path d="M520 420 q60 -80 120 0 t120 0 t120 0"/>
    <path d="M540 470 l40 60 l40 -60 l40 60 l40 -60 l40 60"/>
  </g>
  <g fill="#3a0a0c" opacity="0.85">
    <ellipse cx="1500" cy="900" rx="60" ry="80"/>
    <rect x="1440" y="790" width="22" height="70" rx="10"/><rect x="1470" y="770" width="22" height="80" rx="10"/>
    <rect x="1500" y="768" width="22" height="82" rx="10"/><rect x="1530" y="782" width="22" height="72" rx="10"/>
  </g>
</svg>`

const ambCorridor = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768" viewBox="0 0 2048 1536">
  <rect width="2048" height="1536" fill="#000"/>
  <defs><radialGradient id="g" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient></defs>
  <circle cx="1024" cy="660" r="190" fill="url(#g)"/>
</svg>`

async function svgTo(svg, file, fmt) {
  const img = sharp(Buffer.from(svg))
  if (fmt === 'webp') await img.webp({ quality: 82 }).toFile(file)
  else if (fmt === 'png-gray') await img.grayscale().png().toFile(file)
  else await img.png().toFile(file)
  console.log('wrote', file)
}

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' })
}

const encode = (dir, out, fps = 30) =>
  ffmpeg(['-framerate', String(fps), '-i', join(dir, 'f%04d.png'), '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    '-crf', '24', '-movflags', '+faststart', '-an', out])

async function main() {
  mkdirSync(OUT, { recursive: true })
  await svgTo(room(), join(OUT, 'room.webp'), 'webp')
  await svgTo(corridor, join(OUT, 'corridor.webp'), 'webp')
  await svgTo(roomDepth, join(OUT, 'room.depth.png'), 'png-gray')
  await svgTo(corridorDepth, join(OUT, 'corridor.depth.png'), 'png-gray')
  await svgTo(lightOnly, join(OUT, 'room.light.png'), 'png')
  await svgTo(ambCorridor, join(OUT, 'corridor.amb.png'), 'png-gray')

  const roomBuf = await sharp(Buffer.from(room())).resize(VW, VH).png().toBuffer()
  const corBuf = await sharp(Buffer.from(corridor)).resize(VW, VH).png().toBuffer()

  // region loop: the room window [0.6, 0.19, 0.79, 0.48] with a curtain swaying (ping-pong so it loops cleanly)
  const tmp = join(OUT, '.tmp')
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp)
  const reg = { x: Math.round(0.6 * VW), y: Math.round(0.19 * VH), w: even(Math.round(0.19 * VW)), h: even(Math.round(0.29 * VH)) }
  const crop = await sharp(roomBuf).extract({ left: reg.x, top: reg.y, width: reg.w, height: reg.h }).png().toBuffer()
  const N = 90
  for (let i = 0; i < N; i++) {
    const ph = Math.sin((i / N) * Math.PI * 2)
    const sway = 18 * ph
    const curtain = `<svg xmlns="http://www.w3.org/2000/svg" width="${reg.w}" height="${reg.h}">
      <path d="M0 0 L${reg.w * 0.42 + sway} 0 Q${reg.w * 0.32 + sway * 2} ${reg.h * 0.5} ${reg.w * 0.38 + sway * 3} ${reg.h} L0 ${reg.h} Z" fill="#c9c2a8" opacity="0.92"/>
      <path d="M${reg.w * 0.12} 0 Q${reg.w * 0.18 + sway} ${reg.h * 0.5} ${reg.w * 0.1 + sway * 2} ${reg.h}" stroke="#a39c84" stroke-width="5" fill="none"/>
    </svg>`
    await sharp(crop).composite([{ input: Buffer.from(curtain) }]).png().toFile(join(tmp, `f${String(i).padStart(4, '0')}.png`))
  }
  encode(tmp, join(OUT, 'loop_window.mp4'))
  rmSync(tmp, { recursive: true, force: true })

  // transition room → corridor: push in on the door, then dissolve into the corridor (last frame = corridor)
  mkdirSync(tmp)
  const T = 60
  for (let i = 0; i < T; i++) {
    const t = i / (T - 1)
    const z = 1 + 0.9 * (t * t * (3 - 2 * t))
    const cw = Math.round(VW / z)
    const ch = Math.round(VH / z)
    const cx = Math.round((0.5 * VW) - cw / 2 + (0.025 * VW) * t)
    const cy = Math.round((0.52 * VH) - ch / 2)
    let frame = await sharp(roomBuf).extract({ left: Math.min(VW - cw, Math.max(0, cx)), top: Math.min(VH - ch, Math.max(0, cy)), width: cw, height: ch }).resize(VW, VH).png().toBuffer()
    const mix = Math.min(1, Math.max(0, (t - 0.55) / 0.4))
    if (mix > 0) {
      const z2 = 1.35 - 0.35 * mix
      const cw2 = Math.round(VW / z2)
      const ch2 = Math.round(VH / z2)
      const cor = await sharp(corBuf).extract({ left: Math.round((VW - cw2) / 2), top: Math.round((VH - ch2) / 2), width: cw2, height: ch2 }).resize(VW, VH)
        .ensureAlpha(mix).png().toBuffer()
      frame = await sharp(frame).composite([{ input: cor }]).png().toBuffer()
    }
    if (i === T - 1) frame = corBuf
    await sharp(frame).toFile(join(tmp, `f${String(i).padStart(4, '0')}.png`))
  }
  encode(tmp, join(OUT, 'trans_room_corridor.mp4'))
  rmSync(tmp, { recursive: true, force: true })

  // overlay clip for the corridor: a dark figure crossing the far end, region [0.36, 0.36, 0.64, 0.62]
  mkdirSync(tmp)
  const or = { x: Math.round(0.36 * VW), y: Math.round(0.36 * VH), w: even(Math.round(0.28 * VW)), h: even(Math.round(0.26 * VH)) }
  const ocrop = await sharp(corBuf).extract({ left: or.x, top: or.y, width: or.w, height: or.h }).png().toBuffer()
  const O = 75
  for (let i = 0; i < O; i++) {
    const t = i / (O - 1)
    const x = -40 + (or.w + 80) * t
    const fig = `<svg xmlns="http://www.w3.org/2000/svg" width="${or.w}" height="${or.h}">
      <g fill="#050605" opacity="0.88"><ellipse cx="${x}" cy="${or.h * 0.4}" rx="9" ry="12"/><rect x="${x - 12}" y="${or.h * 0.45}" width="24" height="${or.h * 0.33}" rx="8"/></g></svg>`
    await sharp(ocrop).composite([{ input: Buffer.from(fig) }]).png().toFile(join(tmp, `f${String(i).padStart(4, '0')}.png`))
  }
  encode(tmp, join(OUT, 'overlay_figure.mp4'))
  rmSync(tmp, { recursive: true, force: true })

  if (existsSync(tmp)) rmSync(tmp, { recursive: true, force: true })
}

main().catch(e => { console.error(e); process.exit(1) })
