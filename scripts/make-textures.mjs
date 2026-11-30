// Bakes the hero's material textures into small seamless WebP tiles.
//   public/textures/plaster.webp  lime-plaster wall (lit stucco relief)
//   public/textures/wood.webp     counter wood grain (stretched noise)
//   public/textures/speckle.webp  fine grit for pavement, clay tiles, crema
//   public/textures/limewash.webp broad soft relief, laid over the plaster at a
//                                 different tile size so neither repeat shows
//   public/textures/grain.webp    neutral film grain that dithers the sky
//                                 gradients (stops colour banding)
//
// Technique: SVG filter noise (feTurbulence, stitched so it tiles) lit with
// feDiffuseLighting, then turned into an alpha map (dark colour + varying
// opacity) so the scene can lay it over any fill with plain opacity: no blend
// modes and no live SVG filters while the page scrolls.
// Run: npm run textures
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const OUT = 'public/textures';
await mkdir(OUT, { recursive: true });

/** Render an SVG filter to greyscale, then map darkness -> alpha of one colour. */
async function bake(name, { w, h, filter, rgb, gain, floor = 0, invert = false }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <filter id="f" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">${filter}</filter>
    <rect width="${w}" height="${h}" filter="url(#f)"/>
  </svg>`;
  const { data } = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer({ resolveWithObject: true });
  // normalise the lit surface so every texture uses its full range
  let lo = 255;
  let hi = 0;
  for (const v of data) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const out = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    let t = (data[i] - lo) / Math.max(1, hi - lo); // 0 = shadow, 1 = lit
    if (invert) t = 1 - t;
    const a = Math.max(0, Math.min(1, (1 - t - floor) / (1 - floor))) ** 1.2 * gain;
    out[i * 4] = rgb[0];
    out[i * 4 + 1] = rgb[1];
    out[i * 4 + 2] = rgb[2];
    out[i * 4 + 3] = Math.round(a * 255);
  }
  await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .webp({ quality: 82, alphaQuality: 80, effort: 6 })
    .toFile(`${OUT}/${name}.webp`);
  console.log('saved', `${OUT}/${name}.webp`);
}

/** Plain noise as neutral grey around 50%, fully opaque: for an overlay blend
    (lighter and darker than the base in equal measure, so colours don't shift). */
async function bakeGrain(name, { w, h, filter, spread }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <filter id="f" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">${filter}</filter>
    <rect width="${w}" height="${h}" filter="url(#f)"/>
  </svg>`;
  const { data } = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer({ resolveWithObject: true });
  let sum = 0;
  for (const v of data) sum += v;
  const mean = sum / data.length;
  const out = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i++) out[i] = Math.max(0, Math.min(255, Math.round(128 + (data[i] - mean) * spread)));
  await sharp(out, { raw: { width: w, height: h, channels: 1 } })
    .webp({ quality: 80, effort: 6 })
    .toFile(`${OUT}/${name}.webp`);
  console.log('saved', `${OUT}/${name}.webp`);
}

const roast950 = [0x1c, 0x11, 0x0b];

// Lime plaster: broad trowel waves + fine grit, lit from the upper right (the sun).
await bake('plaster', {
  w: 256,
  h: 256,
  rgb: roast950,
  gain: 1,
  floor: 0.28,
  filter: `
    <feTurbulence type="fractalNoise" baseFrequency="0.0234" numOctaves="3" seed="4" stitchTiles="stitch" result="broad"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="3" seed="9" stitchTiles="stitch" result="grit"/>
    <feComposite in="broad" in2="grit" operator="arithmetic" k2="0.95" k3="0.35" result="mix"/>
    <feColorMatrix in="mix" type="luminanceToAlpha" result="height"/>
    <feDiffuseLighting in="height" surfaceScale="4" diffuseConstant="1.15" lighting-color="#fff">
      <feDistantLight azimuth="-35" elevation="48"/>
    </feDiffuseLighting>`,
});

// Wood grain: noise stretched along the plank (low x, high y frequency); a second,
// coarser stretched layer makes the lines drift and bunch like real grain.
await bake('wood', {
  w: 1024,
  h: 128,
  rgb: roast950,
  gain: 0.9,
  floor: 0.2,
  filter: `
    <feTurbulence type="fractalNoise" baseFrequency="0.0039 0.1875" numOctaves="4" seed="21" stitchTiles="stitch" result="grain"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.0078 0.0625" numOctaves="3" seed="3" stitchTiles="stitch" result="bands"/>
    <feComposite in="grain" in2="bands" operator="arithmetic" k2="0.65" k3="0.55" result="mix"/>
    <feColorMatrix in="mix" type="luminanceToAlpha" result="height"/>
    <feDiffuseLighting in="height" surfaceScale="2" diffuseConstant="1.1" lighting-color="#fff">
      <feDistantLight azimuth="-80" elevation="55"/>
    </feDiffuseLighting>`,
});

// Fine grit: pavement concrete, terracotta tiles, crema bubbles.
await bake('speckle', {
  w: 256,
  h: 256,
  rgb: roast950,
  gain: 1,
  floor: 0.35,
  filter: `
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="13" stitchTiles="stitch" result="n"/>
    <feColorMatrix in="n" type="luminanceToAlpha" result="height"/>
    <feDiffuseLighting in="height" surfaceScale="2.4" diffuseConstant="1.1" lighting-color="#fff">
      <feDistantLight azimuth="-35" elevation="50"/>
    </feDiffuseLighting>`,
});

// Limewash: the classic "rough paper" recipe (fractal noise at baseFrequency 0.04,
// 5 octaves, lit with feDiffuseLighting at surfaceScale 2, light at elevation 60).
// The light is turned to come from the upper right, where the sun is in the scene.
await bake('limewash', {
  w: 400,
  h: 400,
  rgb: roast950,
  gain: 0.85,
  floor: 0.3,
  filter: `
    <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="5" seed="2" stitchTiles="stitch" result="n"/>
    <feColorMatrix in="n" type="luminanceToAlpha" result="height"/>
    <feDiffuseLighting in="height" surfaceScale="2" diffuseConstant="1" lighting-color="#fff">
      <feDistantLight azimuth="-45" elevation="60"/>
    </feDiffuseLighting>`,
});

// Film grain: the "grainy gradients" noise (fractalNoise, baseFrequency 0.65,
// 3 octaves, stitched), centred on mid grey for an overlay blend.
await bakeGrain('grain', {
  w: 200,
  h: 200,
  spread: 2.2,
  filter: `<feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" seed="5" stitchTiles="stitch"/>`,
});
