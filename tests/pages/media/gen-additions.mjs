// Extra synthetic media for the WP-PRES render checks (tests/render/additions.e2e.mjs):
//   green_patch.webp   a grey room with a bright saturated green sign (DarkSpec.glow)
//   green_clip.mp4     a 2 s clip of the same picture (glow during a dark transition clip)
// Run: node tests/pages/media/gen-additions.mjs  (needs ffmpeg)
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = dirname(fileURLToPath(import.meta.url))
const draw = 'drawbox=x=0:y=0:w=iw:h=ih:color=0x5a6266:t=fill,drawbox=x=iw*0.42:y=ih*0.18:w=iw*0.16:h=ih*0.1:color=0x14f048:t=fill,drawbox=x=iw*0.1:y=ih*0.6:w=iw*0.3:h=ih*0.3:color=0x8a8478:t=fill'
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=1024x768:d=1', '-vf', draw, '-frames:v', '1', join(OUT, 'green_patch.webp')])
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=640x480:d=2:r=30', '-vf', draw + ',noise=alls=4:allf=t',
  '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-movflags', '+faststart', '-an', join(OUT, 'green_clip.mp4')])
console.log('wrote green_patch.webp, green_clip.mp4')
