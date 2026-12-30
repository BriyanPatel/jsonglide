// Makes the finished render ready for the page: npm run film -- /path/to/final.mp4 [--poster=39.5]
// It writes the film (H.264, starts to play while it loads) and its poster to the places named in src/features.json.
// Afterwards set "film" under "works" in that file to true and build. Needs ffmpeg.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const site = join(import.meta.dirname, '..'), { film } = JSON.parse(readFileSync(join(site, 'src/features.json'), 'utf8'));
const from = process.argv.slice(2).find((a) => !a.startsWith('--')), at = process.argv.find((a) => a.startsWith('--poster='))?.slice(9) ?? '39.5';
if (!from || !existsSync(from)) { console.error('Name the finished film: npm run film -- /path/to/final.mp4'); process.exit(1); }
const to = join(site, 'public', film.file), poster = join(site, 'public', film.poster), ffmpeg = (...a) => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...a], { stdio: 'inherit' });
mkdirSync(dirname(to), { recursive: true });
ffmpeg('-i', from, '-vf', `scale=${film.w}:${film.h}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-maxrate', '8M', '-bufsize', '16M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', to);
ffmpeg('-ss', at, '-i', from, '-frames:v', '1', '-vf', `scale=${film.w}:${film.h}`, '-c:v', 'libsvtav1', '-preset', '4', '-crf', '30', '-pix_fmt', 'yuv420p', '-svtav1-params', 'scm=0', poster);
console.log(`${film.file}: ${(statSync(to).size / 1e6).toFixed(1)} MB, ${film.poster}: ${Math.round(statSync(poster).size / 1000)} KB. Now set "film" to true in src/features.json and run npm run build.`);
