/**
 * Offline checks for the artwork that actually ships in the public source.
 * The optional local pack is never required here.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assetDir = path.join(root, 'src', 'assets', 'default');
const catalogue = fs.readFileSync(path.join(root, 'src', 'data', 'defaultWallpapers.ts'), 'utf8');
const entries = catalogue.split(/\n  \{\n/).slice(1);

assert.equal(entries.length, 3, 'three original default scenes are described');
assert.deepEqual(
  fs.readdirSync(assetDir).sort(),
  ['amber-afterglow.svg', 'jade-tide.svg', 'night-tide.svg'],
  'only original vector defaults live in the public artwork folder',
);

function rgbFromString(text) {
  if (text.startsWith('#')) {
    return [1, 3, 5].map((offset) => Number.parseInt(text.slice(offset, offset + 2), 16));
  }
  return text.split(',').map((part) => Number(part.trim()));
}
function luminance(text) {
  const rgb = rgbFromString(text).map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrast(first, second) {
  const [high, low] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}
function field(entry, key) {
  const match = entry.match(new RegExp(`\\b${key}: '([^']+)'`));
  assert.ok(match, `theme field ${key} is present`);
  return match[1];
}

let lowestAccent = Infinity;
let lowestButton = Infinity;
for (const entry of entries) {
  const file = field(entry, 'file');
  const id = field(entry, 'id');
  const data = fs.readFileSync(path.join(assetDir, file));
  assert.equal(data.length, Number(entry.match(/bytes: (\d+),/)?.[1]), `${id} byte count`);
  assert.equal(
    crypto.createHash('sha256').update(data).digest('hex'),
    field(entry, 'sha256'),
    `${id} checksum`,
  );
  assert.match(data.toString('utf8'), /^<svg\s+xmlns=/, `${id} is an SVG`);
  assert.match(catalogue, new RegExp(`import .* from '\\.\\./assets/default/${file.replace('.', '\\.')}'`));

  const accent = contrast(field(entry, 'accentRgb'), field(entry, 'panelRgb'));
  const muted = contrast(field(entry, 'mist3Rgb'), field(entry, 'panelRgb'));
  const button = contrast(field(entry, 'accentInk'), field(entry, 'accentBrightRgb'));
  assert.ok(accent >= 4.5, `${id}: accent on panel ${accent.toFixed(2)}:1`);
  assert.ok(muted >= 4.5, `${id}: muted text on panel ${muted.toFixed(2)}:1`);
  assert.ok(button >= 7, `${id}: primary button ink ${button.toFixed(2)}:1`);
  assert.ok(contrast(field(entry, 'goldRgb'), field(entry, 'panelRgb')) >= 4.5, `${id}: gold accent`);
  assert.ok(contrast(field(entry, 'coralRgb'), field(entry, 'panelRgb')) >= 4.5, `${id}: coral accent`);
  lowestAccent = Math.min(lowestAccent, accent);
  lowestButton = Math.min(lowestButton, button);
}

const brand = path.join(root, 'src-tauri', 'icons', 'icon.png');
assert.ok(fs.existsSync(brand), 'original app icon exists');
assert.equal(fs.statSync(brand).size > 100_000, true, 'brand asset is a real rendered icon');
console.log(
  `PASS: 3 original SVG scenes verified; minimum accent/panel ${lowestAccent.toFixed(2)}:1, ` +
  `primary button ${lowestButton.toFixed(2)}:1.`,
);
