/**
 * Generates Android launcher icons from android/icon.png.
 *
 * Sizes per density (launcher icon spec):
 *   mdpi    48x48
 *   hdpi    72x72
 *   xhdpi   96x96
 *   xxhdpi  144x144
 *   xxxhdpi 192x192
 *
 * Adaptive icon foreground/background/monochrome use a 108x108dp canvas
 * (but exported at the icon size so the system can apply masking).
 * Standard practice: foreground at full size with padding ~18% on each side.
 */

const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const src = path.join(root, 'android', 'icon.png');

if (!fs.existsSync(src)) {
  console.error('Source not found:', src);
  process.exit(1);
}

const BG_COLOR = { r: 7, g: 17, b: 27, alpha: 1 }; // #07111B

// Mipmap launcher icon sizes
const mipmapSizes = [
  { dir: 'mipmap-mdpi',    size: 48  },
  { dir: 'mipmap-hdpi',    size: 72  },
  { dir: 'mipmap-xhdpi',   size: 96  },
  { dir: 'mipmap-xxhdpi',  size: 144 },
  { dir: 'mipmap-xxxhdpi', size: 192 },
];

// Adaptive icon foreground sizes (108dp canvas equivalent per density)
const foregroundSizes = [
  { dir: 'mipmap-mdpi',    size: 108 },
  { dir: 'mipmap-hdpi',    size: 162 },
  { dir: 'mipmap-xhdpi',   size: 216 },
  { dir: 'mipmap-xxhdpi',  size: 324 },
  { dir: 'mipmap-xxxhdpi', size: 432 },
];

const resDir = path.join(root, 'android', 'app', 'src', 'main', 'res');

async function generateIcon(destPath, size, withRoundedCorners = false) {
  let pipeline = sharp(src).resize(size, size, { fit: 'contain', background: BG_COLOR });

  if (withRoundedCorners) {
    const r = Math.round(size * 0.2);
    const mask = Buffer.from(
      `<svg><rect x="0" y="0" width="${size}" height="${size}" rx="${r}" ry="${r}"/></svg>`
    );
    pipeline = pipeline.composite([{ input: mask, blend: 'dest-in' }]);
  }

  await pipeline.webp({ quality: 90 }).toFile(destPath);
  console.log('  wrote', path.relative(root, destPath));
}

async function generateForeground(destPath, canvasSize) {
  // Foreground: icon padded to ~66% of canvas (18% padding each side)
  const iconSize = Math.round(canvasSize * 0.66);
  const offset = Math.round((canvasSize - iconSize) / 2);

  const resized = await sharp(src).resize(iconSize, iconSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer();

  await sharp({ create: { width: canvasSize, height: canvasSize, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: resized, left: offset, top: offset }])
    .webp({ quality: 90 })
    .toFile(destPath);
  console.log('  wrote', path.relative(root, destPath));
}

async function generateBackground(destPath, size) {
  await sharp({ create: { width: size, height: size, channels: 3, background: BG_COLOR } })
    .webp({ quality: 90 })
    .toFile(destPath);
  console.log('  wrote', path.relative(root, destPath));
}

(async () => {
  console.log('\n▶ Launcher icons (ic_launcher, ic_launcher_round)');
  for (const { dir, size } of mipmapSizes) {
    const dest = path.join(resDir, dir);
    await generateIcon(path.join(dest, 'ic_launcher.webp'), size);
    await generateIcon(path.join(dest, 'ic_launcher_round.webp'), size, true);
  }

  console.log('\n▶ Adaptive foreground (ic_launcher_foreground, ic_launcher_monochrome)');
  for (const { dir, size } of foregroundSizes) {
    const dest = path.join(resDir, dir);
    await generateForeground(path.join(dest, 'ic_launcher_foreground.webp'), size);
    await generateForeground(path.join(dest, 'ic_launcher_monochrome.webp'), size);
  }

  console.log('\n▶ Adaptive background (ic_launcher_background)');
  for (const { dir, size } of foregroundSizes) {
    const dest = path.join(resDir, dir);
    await generateBackground(path.join(dest, 'ic_launcher_background.webp'), size);
  }

  console.log('\n✓ Done\n');
})();
