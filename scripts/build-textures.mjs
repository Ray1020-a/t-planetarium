import fs from 'node:fs';
import sharp from 'sharp';

// Builds public/textures/planets/{2k,4k,8k}/*.webp and src/data/bright-stars.json from the
// original files in local-assets/textures/ (not committed; download links in CREDITS.md).
// Every map ends up equirectangular with longitude 0 in the middle, north up.
//   node scripts/build-textures.mjs [name,...]
const SRC = 'local-assets/textures/';
const OUT = 'public/textures/planets/';
const only = process.argv[2]?.split(',');
const want = (n) => !only || only.includes(n);
const open = (f) => sharp(SRC + f, { limitInputPixels: false });
const SIZES = { '2k': 2048, '4k': 4096, '8k': 8192 };
for (const s of Object.keys(SIZES)) fs.mkdirSync(OUT + s, { recursive: true });

async function save(name, img, sizes, { quality = 88, aspect = 2 } = {}) {
  const buf = await img.png({ compressionLevel: 1 }).toBuffer();
  await Promise.all(
    sizes.map(async (s) => {
      const f = `${OUT}${s}/${name}.webp`;
      const i = await sharp(buf, { limitInputPixels: false })
        .resize(SIZES[s], Math.round(SIZES[s] / aspect), { fit: 'fill', kernel: 'lanczos3' })
        .webp({ quality, alphaQuality: 95, effort: 4, smartSubsample: true })
        .toFile(f);
      console.log(f, (i.size / 1024).toFixed(0) + ' KB');
    })
  );
}
const raw = async (img) => {
  const { data, info } = await img.toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { d: data, w: info.width, h: info.height, n: info.channels };
};
const fromRaw = (r) => sharp(r.d, { raw: { width: r.w, height: r.h, channels: r.n }, limitInputPixels: false });
const each = (r, fn) => {
  const p = [0, 0, 0];
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) {
      const k = (y * r.w + x) * 3;
      p[0] = r.d[k], p[1] = r.d[k + 1], p[2] = r.d[k + 2];
      fn(p, x, y);
      for (let c = 0; c < 3; c++) r.d[k + c] = Math.max(0, Math.min(255, p[c]));
    }
  return r;
};
const lum = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Half a turn: maps published with longitude 180 in the middle.
const rollHalf = (r) => {
  const row = Buffer.alloc(r.w * 3), half = (r.w >> 1) * 3;
  for (let y = 0; y < r.h; y++) {
    const o = y * r.w * 3;
    r.d.copy(row, 0, o, o + r.w * 3);
    row.copy(r.d, o, half), row.copy(r.d, o + r.w * 3 - half, 0, half);
  }
  return r;
};

const jobs = {
  // Solar System Scope (CC BY 4.0)
  mercury: () => save('mercury', open('8k_mercury.jpg'), ['2k', '4k', '8k'], { quality: 82 }),
  venus: () => save('venus', open('4k_venus_atmosphere.jpg'), ['2k', '4k']),
  // Less saturated than the original: closer to the butterscotch seen by orbiters and rovers.
  mars: () => save('mars', open('8k_mars.jpg').modulate({ saturation: 0.74, brightness: 1.1 }), ['2k', '4k', '8k'], { quality: 82 }),
  jupiter: () => save('jupiter', open('8k_jupiter.jpg'), ['2k', '4k'], { quality: 92 }),
  saturn: () => save('saturn', open('8k_saturn.jpg'), ['2k', '4k'], { quality: 92 }),
  sun: () => save('sun', open('8k_sun.jpg'), ['2k', '4k']),
  milkyway: () => save('milkyway', open('8k_stars_milky_way.jpg'), ['2k', '4k', '8k'], { quality: 97 }),
  // The band of the Milky Way only, brightened, for the school's ceilings.
  async ceiling() {
    const cut = await open('8k_stars_milky_way.jpg').extract({ left: 0, top: 1100, width: 8192, height: 2048 }).gamma(1.5).linear(1.5, -6).png().toBuffer();
    await save('ceiling', sharp(cut), ['4k'], { quality: 92, aspect: 4 });
  },
  async 'saturn-ring'() {
    const f = OUT + '4k/saturn-ring.webp';
    await open('8k_saturn_ring_alpha.png').resize(4096, 8, { fit: 'fill' }).webp({ lossless: true }).toFile(f);
    fs.copyFileSync(f, OUT + '2k/saturn-ring.webp');
  },
  uranus: () => save('uranus', open('2k_uranus.jpg'), ['2k'], { quality: 94 }),
  // The usual deep-blue Neptune comes from contrast-stretched Voyager images. Irwin et al.
  // (MNRAS 2024) show it is a pale greenish blue, only slightly bluer than Uranus: keep the
  // cloud detail of the map, replace its colour.
  async neptune() {
    const r = await raw(open('2k_neptune.jpg'));
    let m = 0;
    for (let k = 0; k < r.d.length; k += 3) m += lum([r.d[k], r.d[k + 1], r.d[k + 2]]);
    m /= r.d.length / 3;
    each(r, (p) => {
      const l = 1 + (lum(p) / m - 1) * 0.6;
      p[0] = 142 * l, p[1] = 190 * l, p[2] = 214 * l;
    });
    await save('neptune', fromRaw(r), ['2k'], { quality: 94 });
  },
  // Daymap with the cloud map laid over it, and the night lights.
  async earth() {
    const W = 8192, H = 4096;
    const day = await raw(open('8k_earth_daymap.jpg').resize(W, H));
    const cl = await raw(open('8k_earth_clouds.jpg').resize(W, H));
    each(day, (p, x, y) => {
      if (p[2] > p[0] * 2 && p[2] > p[1] * 1.6) (p[0] = p[0] * 0.7 + 6), (p[1] = p[1] * 0.8 + 30), (p[2] = p[2] * 0.85 + 34); // the map's ocean is almost pure navy
      const c = Math.pow(cl.d[(y * W + x) * 3] / 255, 0.9) * 0.92;
      for (let k = 0; k < 3; k++) p[k] = mix(p[k], 250, c);
    });
    await save('earth', fromRaw(day), ['2k', '4k']);
    const n = each(await raw(open('8k_earth_nightmap.jpg').resize(4096, 2048)), (p) => {
      const l = Math.max(0, p[0] - 38) / 217; // lights only; the map's blue land is removed
      p[0] = 255 * l, p[1] = 196 * l, p[2] = 120 * l;
    });
    await save('earth-night', fromRaw(n), ['2k'], { quality: 90 });
  },
  // NASA SVS CGI Moon Kit: LRO camera colour, and a normal map from LOLA altimetry.
  async moon() {
    const c = await open('lroc4k.tif').toColourspace('srgb').png().toBuffer();
    await save('moon', sharp(c).linear(0.8, 0), ['2k', '4k'], { quality: 90 });
    const { data, info } = await open('ldem_16_uint.tif').toColourspace('grey16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true });
    const h = new Uint16Array(data.buffer, data.byteOffset, data.byteLength / 2);
    const { width: w, height: H, channels: ch } = info;
    const at = (x, y) => h[(Math.max(0, Math.min(H - 1, y)) * w + ((x + w) % w)) * ch] * 0.5; // metres
    const cell = (2 * Math.PI * 1737400) / w; // metres per pixel at the equator
    const EXAGGERATE = 2.5; // relief made steeper, so it still shows from a distance
    const out = Buffer.alloc(w * H * 3);
    for (let y = 0; y < H; y++) {
      const lat = Math.PI * (0.5 - (y + 0.5) / H);
      const cx = Math.max(0.12, Math.cos(lat));
      for (let x = 0; x < w; x++) {
        const nx = (-(at(x + 1, y) - at(x - 1, y)) / (2 * cell * cx)) * EXAGGERATE;
        const ny = (-(at(x, y - 1) - at(x, y + 1)) / (2 * cell)) * EXAGGERATE;
        const l = Math.hypot(nx, ny, 1), k = (y * w + x) * 3;
        out[k] = 127.5 + (127.5 * nx) / l, out[k + 1] = 127.5 + (127.5 * ny) / l, out[k + 2] = 127.5 + 127.5 / l;
      }
    }
    await save('moon-normal', sharp(out, { raw: { width: w, height: H, channels: 3 } }), ['2k', '4k'], { quality: 93 });
  },
  // New Horizons colour map PIA11707 (NASA/JHUAPL/SwRI), centred on 180°. The far south was
  // in polar night in 2015 and has never been photographed: filled with a plain tone.
  async pluto() {
    const r = await raw(open('PIA11707.jpg').resize(4096, 2048));
    const edge = new Float32Array(r.w), W = r.w;
    const dark = (x, y) => { const k = (y * W + x) * 3; return r.d[k] + r.d[k + 1] + r.d[k + 2] < 24; };
    for (let x = 0; x < W; x++) {
      let y = r.h - 1;
      while (y > 0 && dark(x, y)) y--;
      edge[x] = y - 6;
    }
    each(r, (p, x, y) => {
      const t = dark(x, y) ? 1 : smooth(edge[x] - 26, edge[x], y);
      if (!t) return;
      p[0] = mix(p[0], 146, t), p[1] = mix(p[1], 124, t), p[2] = mix(p[2], 110, t);
    });
    await save('pluto', fromRaw(rollHalf(r)), ['2k', '4k'], { quality: 90 });
  },
  // Dawn map PIA20354 (NASA/JPL-Caltech/UCLA/MPS/DLR/IDA), longitudes 0–360. Its colours are
  // enhanced; Ceres is really dark grey, so only the brightness is used.
  async ceres() {
    const r = await raw(open('PIA20354.jpg').resize(4096, 2048));
    each(r, (p, x, y) => {
      const l = 12 + lum(p) * 1.02, t = smooth(1905, 2000, y);
      p[0] = mix(l * 1.02, 96, t), p[1] = mix(l, 93, t), p[2] = mix(l * 0.96, 90, t);
    });
    await save('ceres', fromRaw(rollHalf(r)), ['2k', '4k'], { quality: 88 });
  },
  // Yale Bright Star Catalogue, 5th ed.: stars visible to the naked eye, in galactic
  // coordinates. Flat array: l°, b°, magnitude, colour temperature.
  async stars() {
    const list = JSON.parse(fs.readFileSync(SRC + 'bsc5-short.json', 'utf8'));
    const D = Math.PI / 180, out = [];
    const P = 192.85948 * D, Q = 27.12825 * D, L = 122.93192 * D; // galactic pole J2000
    for (const s of list) {
      const v = Number(s.V);
      if (!s.RA || !s.V || !(v <= 6)) continue;
      const [h, m, c] = s.RA.match(/[\d.]+/g).map(Number);
      const [d, dm, ds] = s.Dec.match(/[\d.]+/g).map(Number);
      const ra = (h + m / 60 + c / 3600) * 15 * D;
      const de = (d + dm / 60 + ds / 3600) * (/^[-−]/.test(s.Dec) ? -1 : 1) * D;
      const b = Math.asin(Math.sin(Q) * Math.sin(de) + Math.cos(Q) * Math.cos(de) * Math.cos(ra - P));
      const l = L - Math.atan2(Math.cos(de) * Math.sin(ra - P), Math.sin(de) * Math.cos(Q) - Math.cos(de) * Math.sin(Q) * Math.cos(ra - P));
      out.push(+((((l / D) % 360) + 360) % 360).toFixed(2), +(b / D).toFixed(2), v, Number(s.K) || 6500);
      if (['2491', '2061', '424'].includes(s.HR)) console.log('HR', s.HR, out.slice(-4).join(' '));
    }
    fs.writeFileSync('src/data/bright-stars.json', JSON.stringify(out));
    console.log('bright stars', out.length / 4);
  },
};
await Promise.all(Object.entries(jobs).filter(([n]) => want(n)).map(([n, f]) => f().catch((e) => { console.error('✗', n, e.message); process.exitCode = 1; })));
