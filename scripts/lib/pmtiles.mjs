// Writes raster PMTiles v3 archives: uncompressed directories, one root
// directory, no leaf directories, which suits the few hundred tiles of a
// guide's map. See https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md

const TILE_TYPES = { mvt: 1, png: 2, jpeg: 3 };
const COMPRESSIONS = { none: 1, gzip: 2 };
const HEADER_LENGTH = 127;
const COMPRESSION_NONE = 1;

/** Position of a tile on the Hilbert curve through all tiles, as PMTiles orders them */
export function zxyToTileId(z, x, y) {
  let acc = 0;
  for (let i = 0; i < z; i++) acc += 4 ** i;

  const n = 2 ** z;
  let d = 0;
  for (let s = n / 2; s >= 1; s /= 2) {
    const rx = (x & s) > 0 ? 1 : 0;
    const ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) {
        x = s - 1 - x;
        y = s - 1 - y;
      }
      [x, y] = [y, x];
    }
  }

  return acc + d;
}

export const lonToTileX = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);

export const latToTileY = (lat, z) => {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z);
};

/** Longitude and latitude of a tile's north-west corner; x and y may be fractional */
export const tileToLonLat = (x, y, z) => {
  const n = 2 ** z;
  return [(x / n) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI];
};

/** The positions of all tiles covering the bounds from minZoom to maxZoom */
export function tilesCovering(bounds, minZoom, maxZoom) {
  const tiles = [];
  for (let z = minZoom; z <= maxZoom; z++) {
    for (let x = lonToTileX(bounds.west, z); x <= lonToTileX(bounds.east, z); x++) {
      for (let y = latToTileY(bounds.north, z); y <= latToTileY(bounds.south, z); y++) {
        tiles.push({ z, x, y });
      }
    }
  }
  return tiles;
}

function varints(values) {
  const bytes = [];
  for (let value of values) {
    while (value >= 0x80) {
      bytes.push((value % 0x80) | 0x80);
      value = Math.floor(value / 0x80);
    }
    bytes.push(value);
  }
  return bytes;
}

/**
 * tiles: [{ z, x, y, data: Uint8Array }], bounds: { north, south, east, west };
 * tileCompression says how the data of the tiles is compressed, it is stored as it is.
 * Identical tile data is stored once.
 */
export function writeArchive(tiles, bounds, { tileType = 'png', tileCompression = 'none', metadata = {} } = {}) {
  const entries = tiles.map(tile => ({ tile, tileId: zxyToTileId(tile.z, tile.x, tile.y) })).sort((a, b) => a.tileId - b.tileId);

  const contents = new Map();
  const blobs = [];
  let dataLength = 0;
  for (const entry of entries) {
    const key = Buffer.from(entry.tile.data).toString('base64');
    if (!contents.has(key)) {
      contents.set(key, dataLength);
      blobs.push(entry.tile.data);
      dataLength += entry.tile.data.length;
    }
    entry.offset = contents.get(key);
  }

  // columns: tile id deltas, run lengths, lengths, offsets (written as offset + 1)
  const directory = Uint8Array.from([
    ...varints([entries.length]),
    ...varints(entries.map(({ tileId }, i) => tileId - (i === 0 ? 0 : entries[i - 1].tileId))),
    ...varints(entries.map(() => 1)),
    ...varints(entries.map(({ tile }) => tile.data.length)),
    ...varints(entries.map(({ offset }) => offset + 1)),
  ]);
  const metadataBytes = new TextEncoder().encode(JSON.stringify(metadata));

  const directoryOffset = HEADER_LENGTH;
  const metadataOffset = directoryOffset + directory.length;
  const dataOffset = metadataOffset + metadataBytes.length;
  if (metadataOffset > 16384) {
    throw new Error(`the root directory has to fit into the first 16 KiB, ${entries.length} tiles need leaf directories`);
  }

  const bytes = new Uint8Array(dataOffset + dataLength);
  const view = new DataView(bytes.buffer);
  const uint64 = (at, value) => view.setBigUint64(at, BigInt(value), true);
  const e7 = (at, value) => view.setInt32(at, Math.round(value * 1e7), true);
  const zooms = entries.map(({ tile }) => tile.z);

  bytes.set(new TextEncoder().encode('PMTiles'), 0);
  bytes[7] = 3;
  uint64(8, directoryOffset);
  uint64(16, directory.length);
  uint64(24, metadataOffset);
  uint64(32, metadataBytes.length);
  uint64(40, dataOffset);
  uint64(48, 0);
  uint64(56, dataOffset);
  uint64(64, dataLength);
  uint64(72, entries.length);
  uint64(80, entries.length);
  uint64(88, blobs.length);
  bytes[96] = 1; // clustered
  bytes[97] = COMPRESSION_NONE;
  bytes[98] = COMPRESSIONS[tileCompression];
  bytes[99] = TILE_TYPES[tileType];
  bytes[100] = Math.min(...zooms);
  bytes[101] = Math.max(...zooms);
  e7(102, bounds.west);
  e7(106, bounds.south);
  e7(110, bounds.east);
  e7(114, bounds.north);
  bytes[118] = Math.min(...zooms);
  e7(119, (bounds.west + bounds.east) / 2);
  e7(123, (bounds.south + bounds.north) / 2);

  bytes.set(directory, directoryOffset);
  bytes.set(metadataBytes, metadataOffset);
  let at = dataOffset;
  for (const blob of blobs) {
    bytes.set(blob, at);
    at += blob.length;
  }

  return bytes;
}
