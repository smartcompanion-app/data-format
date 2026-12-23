// Draws the map of the Animals example: a fictional zoo in the style of the
// app's logo, with the bear, the elephant and the lion of the guide's stations
// and more animals around them, packed into a PMTiles archive. It lies in the
// open sea of the Gulf of Guinea, so it is never mistaken for a real place.
//
//   node scripts/animals-map.mjs examples/v1.2/animals/assets/map-1.pmtiles

import { writeFileSync } from 'node:fs';
import { encodePng } from './lib/png.mjs';
import { tilesCovering, tileToLonLat, writeArchive } from './lib/pmtiles.mjs';

export const center = { latitude: 1.2, longitude: 1.8 };
export const minZoom = 16;
export const maxZoom = 19;

// metres per degree around the centre
const M_LAT = 110574;
const M_LON = 111320 * Math.cos((center.latitude * Math.PI) / 180);

const toLonLat = ([x, y]) => [center.longitude + x / M_LON, center.latitude + y / M_LAT];

// the map shows the zoo grounds (640 × 440 m) and some meadow around them
const [west, south] = toLonLat([-430, -300]);
const [east, north] = toLonLat([430, 300]);
export const bounds = { north, south, east, west };

// the main paths, east to west and from the entrance north
const mainPathY = x => 6 * Math.sin(x / 45);
const mainPathX = y => 4 * Math.sin(y / 30);

// where the stations are shown: on the path in front of the bear, the elephant
// and the lion; the other animals of the zoo have no station
export const stations = { s1: toLonLat([-245, mainPathY(-245)]), s2: toLonLat([88, mainPathY(88)]), s3: toLonLat([mainPathX(-112), -112]) };

const target = process.argv[2];

// ---- the scene, in metres east (x) and north (y) of the centre, drawn like
// the app's logo: cream paper, flat warm colours, thick dark outlines and
// friendly faces

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

const colors = {
  paper: hex('#f6eed9'),
  ink: hex('#3d2b1f'),
  grass: hex('#cfe4a6'),
  hedge: hex('#7db356'),
  path: hex('#f7dcaa'),
  plaza: hex('#f2cf92'),
  water: hex('#8ec9c6'),
  waterLight: hex('#b9e0dc'),
  tree: hex('#6ea94a'),
  treeLight: hex('#93c46a'),
  rock: hex('#b7b2a8'),
  rockLight: hex('#d3cfc6'),
  cave: hex('#5a4535'),
  bearGround: hex('#dcbf93'),
  elephantGround: hex('#ecd8ad'),
  lionGround: hex('#f3d77f'),
  bear: hex('#a8693b'),
  bearLight: hex('#e9c9a0'),
  elephant: hex('#a3a6a6'),
  lion: hex('#f3a93d'),
  mane: hex('#c9702a'),
  cream: hex('#f9edd2'),
  pink: hex('#f2a08c'),
  white: hex('#ffffff'),
  orange: hex('#f39a35'),
  red: hex('#e5604a'),
  yellow: hex('#f7cd45'),
  flowers: [hex('#f2a08c'), hex('#f7cd45'), hex('#ffffff'), hex('#b9a3e3')],
  aviary: hex('#c6dea0'),
  net: hex('#9fb98a'),
  giraffeGround: hex('#f0dfae'),
  giraffe: hex('#f4c85e'),
  giraffeSpot: hex('#b9773d'),
  giraffeMuzzle: hex('#f9e2a6'),
  swamp: hex('#bcd391'),
  crocodile: hex('#6ea94a'),
  crocodileLight: hex('#9ccc6e'),
  tigerGround: hex('#d9e6a0'),
  tiger: hex('#f39a35'),
  owl: hex('#a8693b'),
  owlLight: hex('#d9a56b'),
};

// ---- signed distances: negative inside a shape, 0 on its edge

const circle = ([cx, cy], r) => (x, y) => Math.hypot(x - cx, y - cy) - r;

const ellipse =
  ([cx, cy], rx, ry) =>
  (x, y) =>
    (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);

const roundedRect =
  ([cx, cy], hw, hh, r) =>
  (x, y) => {
    const qx = Math.abs(x - cx) - hw + r;
    const qy = Math.abs(y - cy) - hh + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };

function distanceToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

const line = (points, width) => (x, y) => {
  let d = Infinity;
  for (let i = 1; i < points.length; i++) d = Math.min(d, distanceToSegment(x, y, points[i - 1], points[i]));
  return d - width / 2;
};

function insidePolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const polygon = points => {
  const ring = [...points, points[0]];
  const edge = line(ring, 0);
  return (x, y) => (insidePolygon(x, y, points) ? -edge(x, y) : edge(x, y));
};

// rounds the corners of an outline, so enclosures look like soft blobs
function smooth(points, rounds = 3) {
  for (let r = 0; r < rounds; r++) {
    points = points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length];
      return [
        [0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]],
        [0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]],
      ];
    });
  }
  return points;
}

const sampled = (from, to, steps, f) => Array.from({ length: steps + 1 }, (_, i) => f(from + ((to - from) * i) / steps));

// ---- shapes, painted in order: each has a fill, and an outline in ink of a
// width in pixels, so it looks drawn at every zoom level

const shapes = [];

/** fill: a colour, or (x, y) => colour; outline: its width in pixels, 0 for none */
function add(sdf, box, fill, outline = 2) {
  shapes.push({ sdf, box, fill, outline });
}

const box = ([cx, cy], r) => [cx - r, cy - r, cx + r, cy + r];

// a seeded pseudo-random generator, so every run draws the same map
let seed = 7;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};


// the grounds, with a bushy hedge around them
const grounds = { center: [0, 0], hw: 320, hh: 220, r: 44 };
const groundsSdf = roundedRect(grounds.center, grounds.hw, grounds.hh, grounds.r);
add(
  (x, y) => groundsSdf(x, y) - 7 - 1.6 * Math.sin(Math.atan2(y, x * 0.7) * 130),
  [grounds.center[0] - grounds.hw - 15, grounds.center[1] - grounds.hh - 15, grounds.hw + 15, grounds.hh + 15],
  colors.hedge,
  2.5,
);
add(groundsSdf, [-grounds.hw - 2, -grounds.hh - 2, grounds.hw + 2, grounds.hh + 2], colors.grass, 2);

// the paths: the main path east to west, one from the entrance north, one
// north to south on either side, and a loop around the pond
const paths = [
  sampled(-305, 305, 90, x => [x, mainPathY(x)]),
  sampled(-235, 205, 60, y => [mainPathX(y), y]),
  sampled(-205, 205, 50, y => [-175 + 3 * Math.sin(y / 40), y]),
  sampled(-205, 205, 50, y => [178 - 3 * Math.sin(y / 38), y]),
  sampled(0, 2 * Math.PI, 56, a => [-90 + 60 * Math.cos(a), -112 + 58 * Math.sin(a)]),
];
const pathBox = (points, w) => [
  Math.min(...points.map(p => p[0])) - w,
  Math.min(...points.map(p => p[1])) - w,
  Math.max(...points.map(p => p[0])) + w,
  Math.max(...points.map(p => p[1])) + w,
];
const plaza = [0, -212];
// outlines first, then all fills, so crossings join without lines
for (const points of paths) add(line(points, 8.5), pathBox(points, 6), colors.ink, 0);
add(circle(plaza, 18.5), box(plaza, 19), colors.ink, 0);
for (const points of paths) add(line(points, 7), pathBox(points, 6), colors.path, 0);
add(circle(plaza, 17), box(plaza, 17), colors.plaza, 0);

function rock([cx, cy], r) {
  add(ellipse([cx, cy], r, 0.75 * r), box([cx, cy], r), (x, y) => (circle([cx - 0.3 * r, cy + 0.2 * r], 0.4 * r)(x, y) < 0 ? colors.rockLight : colors.rock), 2);
}
function pool([cx, cy], rx, ry) {
  add(ellipse([cx, cy], rx, ry), box([cx, cy], Math.max(rx, ry)), (x, y) => (ellipse([cx - 0.3 * rx, cy + 0.25 * ry], 0.35 * rx, 0.2 * ry)(x, y) < 0 ? colors.waterLight : colors.water), 2);
}

// trees: round crowns with a highlight, like lollipops from above
const trees = [];
function tree([cx, cy], r) {
  trees.push([[cx, cy], r]);
  add(circle([cx, cy], r), box([cx, cy], r), (x, y) => (circle([cx - 0.3 * r, cy + 0.3 * r], 0.38 * r)(x, y) < 0 ? colors.treeLight : colors.tree), 2);
}

function duck([cx, cy], s) {
  add(ellipse([cx, cy], 1.4 * s, s), box([cx, cy], 1.5 * s), colors.yellow, 1.5);
  add(circle([cx + 1.1 * s, cy + 0.6 * s], 0.65 * s), box([cx + 1.1 * s, cy + 0.6 * s], 0.7 * s), colors.yellow, 1.5);
  add(ellipse([cx + 1.85 * s, cy + 0.5 * s], 0.4 * s, 0.22 * s), box([cx + 1.85 * s, cy + 0.5 * s], 0.5 * s), colors.orange, 1);
  add(circle([cx + 1.25 * s, cy + 0.75 * s], 0.12 * s), box([cx + 1.25 * s, cy + 0.75 * s], 0.15 * s), colors.ink, 0);
}

// the pond in the south-west, with ducks and a café
add(ellipse([-90, -112], 40, 38), box([-90, -112], 41), (x, y) => (ellipse([-102, -98], 14, 8)(x, y) < 0 ? colors.waterLight : colors.water), 2.5);
duck([-80, -122], 3.2);
duck([-104, -110], 2.6);
add(roundedRect([-128, -190], 14, 9, 2.5), box([-128, -190], 15), colors.orange, 2.5);
for (const [px, py] of [[-104, -184], [-104, -200], [-150, -170]]) {
  add(circle([px, py], 3.4), box([px, py], 3.4), (x, y) => (Math.floor(((Math.atan2(y - py, x - px) + Math.PI) / Math.PI) * 4) % 2 === 0 ? colors.red : colors.cream), 1.5);
}

// enclosures: soft blobs with a fence, between the paths
const blob = (west, south, east, north) =>
  smooth([
    [west, south + 8],
    [(west + east) / 2, south],
    [east, south + 6],
    [east + 4, (south + north) / 2],
    [east, north - 6],
    [(west + east) / 2, north + 3],
    [west, north - 8],
    [west - 3, (south + north) / 2],
  ]);
function enclosure(points, ground) {
  add(polygon(points), pathBox(points, 1), ground, 3);
}

const area = {
  bear: blob(-300, 22, -190, 200),
  owl: blob(-160, 22, -20, 200),
  elephant: blob(20, 22, 162, 200),
  giraffe: blob(194, 22, 302, 200),
  crocodile: blob(-300, -200, -190, -22),
  lion: blob(20, -200, 162, -22),
  tiger: blob(194, -200, 302, -22),
};

enclosure(area.bear, colors.bearGround);
enclosure(area.owl, (x, y) => ((((x % 7) + 7) % 7 < 0.45 || (((y % 7) + 7) % 7) < 0.45) ? colors.net : colors.aviary));
enclosure(area.elephant, colors.elephantGround);
enclosure(area.giraffe, colors.giraffeGround);
enclosure(area.crocodile, colors.swamp);
enclosure(area.lion, colors.lionGround);
enclosure(area.tiger, colors.tigerGround);

// bear: a cave, rocks and a pool
add(ellipse([-270, 180], 14, 9), box([-270, 180], 14), colors.cave, 2.5);
rock([-210, 45], 8);
rock([-278, 50], 6);
pool([-215, 175], 13, 8);
bear([-245, 110], 32);

// owl: a big tree in the aviary, and the owl on it
tree([-125, 165], 13);
tree([-50, 50], 9);
owl([-90, 110], 34);

// elephant: a large pool and shade trees
pool([132, 175], 22, 12);
tree([45, 175], 7);
tree([145, 45], 6);
elephant([88, 105], 29);

// giraffe: tall trees to eat from
tree([215, 180], 8);
tree([285, 45], 7);
giraffe([248, 108], 38);

// crocodile: a river through the swamp
// a river through the swamp, inside the fence
const river = sampled(-185, -315, 24, x => [x, -150 + 20 * Math.sin((x + 185) / 22)]);
const riverSdf = line(river, 24);
const swampSdf = polygon(area.crocodile);
add((x, y) => Math.max(riverSdf(x, y), swampSdf(x, y)), pathBox(river, 16), colors.water, 2.5);
crocodile([-245, -90], 34);

// lion: a lookout rock and acacias
rock([140, -185], 10);
tree([40, -45], 6);
tree([150, -45], 7);
lion([95, -112], 30);

// tiger: long grass and a pool
pool([280, -185], 14, 8);
tree([210, -45], 7);
tiger([248, -110], 30);

// the entrance, with a striped awning
add(
  roundedRect([0, -228], 24, 6, 2),
  [-26, -236, 26, -220],
  x => (Math.floor((x + 24) / 4) % 2 === 0 ? colors.red : colors.cream),
  2.5,
);

// ---- the animals: faces as in the logo, as big as their enclosures

function eyes([cx, cy], dx, r) {
  for (const side of [-1, 1]) {
    add(circle([cx + side * dx, cy], r), box([cx + side * dx, cy], r), colors.ink, 0);
    add(circle([cx + side * dx - 0.3 * r, cy + 0.35 * r], 0.35 * r), box([cx + side * dx, cy], r), colors.white, 0);
  }
}
function cheeks([cx, cy], dx, r) {
  for (const side of [-1, 1]) add(circle([cx + side * dx, cy], r), box([cx + side * dx, cy], r), colors.pink, 0);
}
function smile([cx, cy], w) {
  const left = sampled(Math.PI, 2 * Math.PI, 10, a => [cx - w / 2 + (w / 4) * Math.cos(a) + w / 4, cy + (w / 4) * Math.sin(a)]);
  const right = sampled(Math.PI, 2 * Math.PI, 10, a => [cx + (w / 4) * Math.cos(a) + w / 4, cy + (w / 4) * Math.sin(a)]);
  add(line(left, 0.12 * w), pathBox(left, w), colors.ink, 0);
  add(line(right, 0.12 * w), pathBox(right, w), colors.ink, 0);
}

function bear([cx, cy], s) {
  for (const side of [-1, 1]) {
    add(circle([cx + side * 0.72 * s, cy + 0.72 * s], 0.36 * s), box([cx + side * 0.72 * s, cy + 0.72 * s], 0.37 * s), colors.bear, 2.5);
    add(circle([cx + side * 0.72 * s, cy + 0.72 * s], 0.18 * s), box([cx + side * 0.72 * s, cy + 0.72 * s], 0.19 * s), colors.pink, 0);
  }
  add(circle([cx, cy], s), box([cx, cy], s), colors.bear, 3);
  add(ellipse([cx, cy - 0.32 * s], 0.46 * s, 0.34 * s), box([cx, cy - 0.32 * s], 0.47 * s), colors.bearLight, 2);
  add(ellipse([cx, cy - 0.2 * s], 0.16 * s, 0.11 * s), box([cx, cy - 0.2 * s], 0.17 * s), colors.ink, 0);
  smile([cx, cy - 0.42 * s], 0.36 * s);
  eyes([cx, cy + 0.2 * s], 0.38 * s, 0.1 * s);
}

function elephant([cx, cy], s) {
  for (const side of [-1, 1]) {
    add(ellipse([cx + side * 1.0 * s, cy + 0.1 * s], 0.62 * s, 0.78 * s), box([cx + side * s, cy + 0.1 * s], 0.8 * s), colors.elephant, 2.5);
    add(ellipse([cx + side * 1.05 * s, cy + 0.1 * s], 0.36 * s, 0.5 * s), box([cx + side * 1.05 * s, cy + 0.1 * s], 0.5 * s), colors.pink, 0);
  }
  add(circle([cx, cy], 0.9 * s), box([cx, cy], 0.9 * s), colors.elephant, 3);
  const trunk = sampled(0, 1, 12, t => [cx + 0.18 * s * Math.sin(t * 3.5), cy - 0.25 * s - 1.0 * s * t]);
  add(line(trunk, 0.34 * s), pathBox(trunk, 0.3 * s), colors.elephant, 2.5);
  cheeks([cx, cy - 0.15 * s], 0.5 * s, 0.14 * s);
  eyes([cx, cy + 0.2 * s], 0.36 * s, 0.1 * s);
}

function lion([cx, cy], s) {
  add((x, y) => Math.hypot(x - cx, y - cy) - 1.3 * s - 0.08 * s * Math.sin(Math.atan2(y - cy, x - cx) * 12), box([cx, cy], 1.4 * s), colors.mane, 3);
  for (const side of [-1, 1]) add(circle([cx + side * 0.62 * s, cy + 0.62 * s], 0.24 * s), box([cx + side * 0.62 * s, cy + 0.62 * s], 0.25 * s), colors.lion, 2);
  add(circle([cx, cy], 0.88 * s), box([cx, cy], 0.88 * s), colors.lion, 3);
  add(ellipse([cx, cy - 0.32 * s], 0.42 * s, 0.3 * s), box([cx, cy - 0.32 * s], 0.43 * s), colors.cream, 2);
  add(ellipse([cx, cy - 0.18 * s], 0.15 * s, 0.1 * s), box([cx, cy - 0.18 * s], 0.16 * s), colors.ink, 0);
  smile([cx, cy - 0.4 * s], 0.32 * s);
  cheeks([cx, cy - 0.2 * s], 0.52 * s, 0.11 * s);
  eyes([cx, cy + 0.18 * s], 0.34 * s, 0.09 * s);
}


function tiger([cx, cy], s) {
  for (const side of [-1, 1]) {
    add(circle([cx + side * 0.7 * s, cy + 0.7 * s], 0.32 * s), box([cx + side * 0.7 * s, cy + 0.7 * s], 0.33 * s), colors.tiger, 2.5);
    add(circle([cx + side * 0.7 * s, cy + 0.7 * s], 0.15 * s), box([cx + side * 0.7 * s, cy + 0.7 * s], 0.16 * s), colors.pink, 0);
  }
  const stripes = (x, y) => {
    const dx = (x - cx) / s;
    const dy = (y - cy) / s;
    // three stripes on the forehead, three on either cheek
    const forehead = dy > 0.45 && Math.abs(dx) < 0.32 && Math.abs(((dx + 0.32) % 0.22) - 0.11) < 0.04;
    const cheeks = Math.abs(dx) > 0.62 && dy > -0.45 && dy < 0.3 && Math.abs(((dy + 0.45) % 0.25) - 0.12) < 0.045;
    return forehead || cheeks ? colors.ink : colors.tiger;
  };
  add(circle([cx, cy], s), box([cx, cy], s), stripes, 3);
  add(ellipse([cx, cy - 0.32 * s], 0.48 * s, 0.34 * s), box([cx, cy - 0.32 * s], 0.49 * s), colors.cream, 2);
  add(ellipse([cx, cy - 0.2 * s], 0.15 * s, 0.1 * s), box([cx, cy - 0.2 * s], 0.16 * s), colors.pink, 1.5);
  smile([cx, cy - 0.42 * s], 0.36 * s);
  eyes([cx, cy + 0.2 * s], 0.36 * s, 0.1 * s);
}

function giraffe([cx, cy], s) {
  // horns and ears behind the head
  for (const side of [-1, 1]) {
    const horn = [
      [cx + side * 0.25 * s, cy + 0.6 * s],
      [cx + side * 0.32 * s, cy + 1.05 * s],
    ];
    add(line(horn, 0.14 * s), pathBox(horn, 0.2 * s), colors.giraffe, 2);
    add(circle(horn[1], 0.14 * s), box(horn[1], 0.15 * s), colors.giraffeSpot, 2);
    add(ellipse([cx + side * 0.78 * s, cy + 0.45 * s], 0.32 * s, 0.16 * s), box([cx + side * 0.78 * s, cy + 0.45 * s], 0.33 * s), colors.giraffe, 2);
  }
  const spots = [
    [-0.42, 0.42, 0.13],
    [0.45, 0.35, 0.11],
    [-0.55, -0.05, 0.1],
    [0.58, 0.02, 0.12],
    [0.0, 0.62, 0.1],
  ];
  add(
    ellipse([cx, cy], 0.75 * s, 0.85 * s),
    box([cx, cy], 0.86 * s),
    (x, y) => (spots.some(([dx, dy, r]) => Math.hypot(x - cx - dx * s, y - cy - dy * s) < r * s) ? colors.giraffeSpot : colors.giraffe),
    3,
  );
  add(ellipse([cx, cy - 0.45 * s], 0.5 * s, 0.38 * s), box([cx, cy - 0.45 * s], 0.51 * s), colors.giraffeMuzzle, 2);
  for (const side of [-1, 1]) add(circle([cx + side * 0.17 * s, cy - 0.38 * s], 0.06 * s), box([cx + side * 0.17 * s, cy - 0.38 * s], 0.07 * s), colors.ink, 0);
  smile([cx, cy - 0.58 * s], 0.3 * s);
  cheeks([cx, cy - 0.12 * s], 0.5 * s, 0.11 * s);
  eyes([cx, cy + 0.22 * s], 0.32 * s, 0.1 * s);
}

function owl([cx, cy], s) {
  // ear tufts
  for (const side of [-1, 1]) {
    add(polygon([[cx + side * 0.35 * s, cy + 0.6 * s], [cx + side * 0.75 * s, cy + 1.0 * s], [cx + side * 0.72 * s, cy + 0.45 * s]]), box([cx + side * 0.6 * s, cy + 0.7 * s], 0.45 * s), colors.owl, 2.5);
  }
  add(ellipse([cx, cy - 0.05 * s], 0.85 * s, s), box([cx, cy], 1.05 * s), colors.owl, 3);
  add(ellipse([cx, cy - 0.5 * s], 0.5 * s, 0.45 * s), box([cx, cy - 0.5 * s], 0.51 * s), (x, y) => (Math.abs((((x - cx) / s + 3) % 0.2) - 0.1) < 0.02 && y < cy - 0.4 * s ? colors.owl : colors.owlLight), 2);
  for (const side of [-1, 1]) {
    add(circle([cx + side * 0.36 * s, cy + 0.28 * s], 0.3 * s), box([cx + side * 0.36 * s, cy + 0.28 * s], 0.31 * s), colors.cream, 2.5);
  }
  eyes([cx, cy + 0.28 * s], 0.36 * s, 0.14 * s);
  add(polygon([[cx - 0.1 * s, cy + 0.05 * s], [cx + 0.1 * s, cy + 0.05 * s], [cx, cy - 0.15 * s]]), box([cx, cy], 0.2 * s), colors.orange, 2);
}

function crocodile([cx, cy], s) {
  // the snout, with teeth, pointing south
  add(roundedRect([cx, cy - 0.75 * s], 0.42 * s, 0.7 * s, 0.35 * s), box([cx, cy - 0.75 * s], 0.8 * s), colors.crocodile, 3);
  for (const side of [-1, 1]) {
    for (const t of [0.35, 0.7, 1.05]) {
      const tooth = [cx + side * 0.44 * s, cy - 0.35 * s - t * s];
      add(polygon([[tooth[0], tooth[1] + 0.07 * s], [tooth[0], tooth[1] - 0.07 * s], [tooth[0] + side * 0.12 * s, tooth[1]]]), box(tooth, 0.15 * s), colors.white, 1.5);
    }
    add(circle([cx + side * 0.15 * s, cy - 1.25 * s], 0.06 * s), box([cx + side * 0.15 * s, cy - 1.25 * s], 0.07 * s), colors.ink, 0);
  }
  add(ellipse([cx, cy + 0.05 * s], 0.75 * s, 0.6 * s), box([cx, cy], 0.76 * s), colors.crocodile, 3);
  add(ellipse([cx, cy - 0.15 * s], 0.45 * s, 0.3 * s), box([cx, cy - 0.15 * s], 0.46 * s), colors.crocodileLight, 0);
  // big eyes on top of the head, as in the logo
  for (const side of [-1, 1]) {
    add(circle([cx + side * 0.35 * s, cy + 0.6 * s], 0.32 * s), box([cx + side * 0.35 * s, cy + 0.6 * s], 0.33 * s), colors.white, 2.5);
  }
  eyes([cx, cy + 0.55 * s], 0.32 * s, 0.13 * s);
  cheeks([cx, cy - 0.05 * s], 0.5 * s, 0.1 * s);
}

// ---- trees and flowers wherever there is room

const occupied = (x, y, r) =>
  shapes.slice(2).some(shape => x + r > shape.box[0] && x - r < shape.box[2] && y + r > shape.box[1] && y - r < shape.box[3] && shape.sdf(x, y) < r + 2) ||
  trees.some(([[tx, ty], tr]) => Math.hypot(x - tx, y - ty) < r + tr + 1);

for (let gx = -420; gx <= 420; gx += 13) {
  for (let gy = -290; gy <= 290; gy += 13) {
    const x = gx + (random() - 0.5) * 10;
    const y = gy + (random() - 0.5) * 10;
    const r = 3.5 + random() * 3;
    const g = groundsSdf(x, y);
    // trees inside along the hedge and between the paths, in clumps outside, none on the hedge
    const chance = g < -r - 3 ? 0.45 : g > r + 12 ? 0.2 : 0;
    if (random() < chance && !occupied(x, y, r)) {
      tree([x, y], r);
    } else if (g > 14 && random() < 0.25) {
      // a little patch of flowers on the meadow outside
      const color = colors.flowers[Math.floor(random() * colors.flowers.length)];
      for (let i = 0; i < 3; i++) {
        const fx = x + (random() - 0.5) * 4;
        const fy = y + (random() - 0.5) * 4;
        add(circle([fx, fy], 1.1), box([fx, fy], 1.1), color, 0);
      }
    }
  }
}

// ---- what lies near each 20 m cell, so a pixel checks only the shapes around it

const CELL = 20;
const near = new Map();
shapes.forEach((shape, index) => {
  for (let cx = Math.floor(shape.box[0] / CELL); cx <= Math.floor(shape.box[2] / CELL); cx++) {
    for (let cy = Math.floor(shape.box[1] / CELL); cy <= Math.floor(shape.box[3] / CELL); cy++) {
      const key = `${cx},${cy}`;
      if (!near.has(key)) near.set(key, []);
      near.get(key).push(index);
    }
  }
});

/** the colour at a point; px is the size of a pixel in metres, for the outlines */
function colorAt(x, y, px) {
  let color = colors.paper;
  for (const index of near.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? []) {
    const { sdf, fill, outline } = shapes[index];
    const d = sdf(x, y);
    if (d <= 0) {
      color = outline > 0 && d > -outline * px ? colors.ink : typeof fill === 'function' ? fill(x, y) : fill;
    }
  }
  return color;
}

// ---- tiles

const SIZE = 256;
const SAMPLES = 3; // per axis, for smooth edges

function drawTile({ z, x: tx, y: ty }) {
  const rgb = new Uint8Array(SIZE * SIZE * 3);
  // the size of a pixel in metres at this zoom level
  const px = (40075016.7 * Math.cos((center.latitude * Math.PI) / 180)) / 2 ** z / SIZE;
  for (let py = 0; py < SIZE; py++) {
    for (let pxi = 0; pxi < SIZE; pxi++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const [lon, lat] = tileToLonLat(tx + (pxi + (sx + 0.5) / SAMPLES) / SIZE, ty + (py + (sy + 0.5) / SAMPLES) / SIZE, z);
          const c = colorAt((lon - center.longitude) * M_LON, (lat - center.latitude) * M_LAT, px);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const i = (py * SIZE + pxi) * 3;
      const n = SAMPLES * SAMPLES;
      rgb[i] = Math.round(r / n);
      rgb[i + 1] = Math.round(g / n);
      rgb[i + 2] = Math.round(b / n);
    }
  }
  return encodePng(SIZE, SIZE, rgb);
}

if (target) {
  const positions = tilesCovering(bounds, minZoom, maxZoom);
  const tiles = positions.map(position => ({ ...position, data: drawTile(position) }));
  const archive = writeArchive(tiles, bounds, { tileType: 'png', metadata: { attribution: 'Fictional map, SmartCompanion' } });
  writeFileSync(target, archive);
  console.log(`${tiles.length} tiles, ${(archive.length / 1024).toFixed(0)} KB written to ${target}`);
} else {
  console.log(JSON.stringify({ bounds, stations }, null, 2));
}
