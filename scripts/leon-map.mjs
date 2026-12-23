// Builds the vector map of the Leon example: the tiles around the stations of
// the tour through Bruck an der Großglocknerstraße, cut out of Protomaps' daily
// OpenStreetMap build (ODbL), with the light style of @protomaps/basemaps and
// the fonts and icons that style needs. Writes them to <guide>/assets/map-1/
// and puts the map and its files into <guide>/data.json.
//
//   node scripts/leon-map.mjs examples/v1.2/leon
//
// Raise VERSION for a changed map: its files get new urls, so apps download it again.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { FetchSource, PMTiles } from 'pmtiles';
import { layers, namedFlavor } from '@protomaps/basemaps';
import { VectorTile } from '@mapbox/vector-tile';
import Protobuf from 'pbf';
import { tilesCovering, writeArchive } from './lib/pmtiles.mjs';

const VERSION = 1;
const PUBLISHED = 'https://smartcompanion-app.github.io/data-format/leon/assets';
// fonts and icons of the style, at a fixed commit of protomaps/basemaps-assets
const ASSETS = 'https://raw.githubusercontent.com/protomaps/basemaps-assets/028c18f713baecad011301ff7a69acc39bcc2ae7';
const FONTS = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic'];
const SPRITES = ['light.json', 'light.png', 'light@2x.json', 'light@2x.png'];
// the properties the labels of the style draw: the local names, German, English and road numbers
const LANGUAGE = 'de';
const LABELS = ['name', 'name2', 'name3', `name:${LANGUAGE}`, 'name:en', 'ref'];

// the stations, about 250 m around them
export const bounds = { north: 47.291, south: 47.2745, east: 12.855, west: 12.806 };
// the build has tiles up to 15; the map draws them sharp up to 19
const minZoom = 12;
const maxZoom = 15;

const guide = process.argv[2];
if (!guide) {
  throw new Error('Usage: node scripts/leon-map.mjs <guide folder holding data.json>');
}

const folder = `map-${VERSION}`;
const target = path.join(guide, 'assets', folder);
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

const download = async url => {
  const response = await fetch(url, { headers: { 'User-Agent': 'smartcompanion-sample-data/1.0' } });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return new Uint8Array(await response.arrayBuffer());
};

// ---- tiles

const builds = await (await fetch('https://build-metadata.protomaps.dev/builds.json')).json();
const build = builds.map(b => b.key).sort().at(-1);
const source = new PMTiles(new FetchSource(`https://build.protomaps.com/${build}`));
const metadata = await source.getMetadata();
console.log(`cutting the tiles out of build ${build} (basemap tiles ${metadata.version})`);

const characters = new Set();
const tiles = [];
for (const position of tilesCovering(bounds, minZoom, maxZoom)) {
  const tile = await source.getZxy(position.z, position.x, position.y);
  if (!tile) continue;
  const data = new Uint8Array(tile.data);
  tiles.push({ ...position, data: gzipSync(data, { level: 9 }) });

  // every text a label may draw, to know the font ranges it needs
  const vectorTile = new VectorTile(new Protobuf(data));
  for (const layer of Object.values(vectorTile.layers)) {
    for (let i = 0; i < layer.length; i++) {
      for (const [key, value] of Object.entries(layer.feature(i).properties)) {
        if (LABELS.includes(key) && typeof value === 'string') for (const c of value) characters.add(c.codePointAt(0));
      }
    }
  }
}

const attribution = '<a href="https://github.com/protomaps/basemaps">Protomaps</a> &copy; <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>';
const archive = writeArchive(tiles, bounds, {
  tileType: 'mvt',
  tileCompression: 'gzip',
  metadata: { attribution, vector_layers: metadata.vector_layers, version: metadata.version },
});
writeFileSync(path.join(target, 'map.pmtiles'), archive);
console.log(`${tiles.length} tiles, ${(archive.length / 1024).toFixed(0)} KB`);

// ---- style, fonts and icons

// relative to the style: an app resolves them against the style's url
const style = {
  version: 8,
  glyphs: 'fonts/{fontstack}/{range}.pbf',
  sprite: 'sprites/light',
  sources: { basemap: { type: 'vector', url: 'pmtiles://map.pmtiles', attribution } },
  layers: layers('basemap', namedFlavor('light'), { lang: LANGUAGE }),
};
writeFileSync(path.join(target, 'style.json'), JSON.stringify(style, null, 2) + '\n');

// the 256 character ranges the labels need, and always the one of the digits and Latin letters
const ranges = [...new Set([0, ...[...characters].map(c => Math.floor(c / 256))])].sort((a, b) => a - b).map(r => `${r * 256}-${r * 256 + 255}`);
console.log(`font ranges ${ranges.join(', ')}`);

const files = [];
for (const font of FONTS) {
  mkdirSync(path.join(target, 'fonts', font), { recursive: true });
  for (const range of ranges) {
    const file = `fonts/${font}/${range}.pbf`;
    writeFileSync(path.join(target, file), await download(`${ASSETS}/${encodeURI(file)}`));
    files.push({ file, id: `map-font-${font.split(' ').at(-1).toLowerCase()}-${range}` });
  }
}
writeFileSync(path.join(target, 'fonts', 'OFL.txt'), await download(`${ASSETS}/fonts/OFL.txt`));

mkdirSync(path.join(target, 'sprites'));
for (const sprite of SPRITES) {
  writeFileSync(path.join(target, 'sprites', sprite), await download(`${ASSETS}/sprites/v4/${sprite}`));
  files.push({ file: `sprites/${sprite}`, id: `map-sprite-${sprite.replace('@', '-').replace('.', '-')}` });
}
writeFileSync(path.join(target, 'sprites', 'LICENSE.md'), await download('https://raw.githubusercontent.com/tangrams/icons/master/LICENSE.md'));

// ---- data.json: the map and its files as assets

const asset = (id, file) => ({
  id,
  filename: `map-${VERSION}-${file.replaceAll('/', '-').replaceAll(' ', '-').replace('@', '-').toLowerCase()}`,
  externalUrl: `${PUBLISHED}/${folder}/${encodeURI(file)}`,
});

const dataFile = path.join(guide, 'data.json');
const data = JSON.parse(readFileSync(dataFile, 'utf8'));
data.assets = [
  ...data.assets.filter(a => !a.id.startsWith('map')),
  asset('map', 'map.pmtiles'),
  asset('map-style', 'style.json'),
  ...files.map(({ id, file }) => asset(id, file)),
];
data.map = {
  asset: 'map',
  bounds,
  minZoom: 13,
  maxZoom: 19,
  attribution,
  style: 'map-style',
  styleFiles: files.map(({ id }) => id),
};
writeFileSync(dataFile, JSON.stringify(data, null, 2) + '\n');
console.log(`${dataFile}: map with ${files.length} style files`);
