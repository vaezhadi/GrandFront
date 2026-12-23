/**
 * The tile -> region lookup of a mod (`region-grid.bin`): one value per map
 * tile, 0 for tiles outside every region (open sea, unplayable land) and n for
 * the region at index n - 1 of `regions.json`. Rivers and lakes inside a
 * region belong to it, so regions are solid shapes with a border between any
 * two that touch.
 *
 * File layout, little endian:
 *   bytes 0-3    "GFRG"
 *   bytes 4-5    version
 *   bytes 6-7    number of regions
 *   bytes 8-11   width in tiles
 *   bytes 12-15  height in tiles
 *   rest         runs, row by row: LEB128 value, LEB128 length
 */
export interface RegionGrid {
  width: number;
  height: number;
  regionCount: number;
  cells: Uint16Array;
}

const MAGIC = [0x47, 0x46, 0x52, 0x47]; // "GFRG"
const VERSION = 1;
const HEADER_BYTES = 16;
const MAX_TILES = 1 << 28;

export function encodeRegionGrid(grid: RegionGrid): Uint8Array {
  const { width, height, regionCount, cells } = grid;
  if (cells.length !== width * height) {
    throw new Error(
      `region grid: ${cells.length} cells for ${width}x${height} tiles`,
    );
  }
  const runs: number[] = [];
  for (let i = 0; i < cells.length;) {
    const value = cells[i];
    if (value > regionCount) {
      throw new Error(`region grid: value ${value} of ${regionCount} regions`);
    }
    let end = i + 1;
    while (end < cells.length && cells[end] === value) end++;
    pushVarint(runs, value);
    pushVarint(runs, end - i);
    i = end;
  }
  const out = new Uint8Array(HEADER_BYTES + runs.length);
  const view = new DataView(out.buffer);
  out.set(MAGIC, 0);
  view.setUint16(4, VERSION, true);
  view.setUint16(6, regionCount, true);
  view.setUint32(8, width, true);
  view.setUint32(12, height, true);
  out.set(runs, HEADER_BYTES);
  return out;
}

export function decodeRegionGrid(bytes: Uint8Array): RegionGrid {
  if (
    bytes.length < HEADER_BYTES ||
    MAGIC.some((byte, i) => bytes[i] !== byte)
  ) {
    throw new Error("region grid: not a region grid file");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint16(4, true);
  if (version !== VERSION) {
    throw new Error(`region grid: unknown version ${version}`);
  }
  const regionCount = view.getUint16(6, true);
  const width = view.getUint32(8, true);
  const height = view.getUint32(12, true);
  const size = width * height;
  if (size === 0 || size > MAX_TILES) {
    throw new Error(`region grid: bad size ${width}x${height}`);
  }

  let pos = HEADER_BYTES;
  const varint = (): number => {
    let value = 0;
    // Five groups of seven bits cover every 32-bit value.
    for (let factor = 1, i = 0; i < 5; i++, factor *= 128) {
      if (pos >= bytes.length) throw new Error("region grid: cut short");
      const byte = bytes[pos++];
      value += (byte & 0x7f) * factor;
      if (byte < 0x80) return value;
    }
    throw new Error("region grid: bad number");
  };

  const cells = new Uint16Array(size);
  let at = 0;
  while (at < size) {
    const value = varint();
    const length = varint();
    if (value > regionCount) {
      throw new Error(`region grid: value ${value} of ${regionCount} regions`);
    }
    if (length === 0 || at + length > size) {
      throw new Error("region grid: bad run length");
    }
    if (value !== 0) cells.fill(value, at, at + length);
    at += length;
  }
  if (pos !== bytes.length) throw new Error("region grid: trailing bytes");
  return { width, height, regionCount, cells };
}

function pushVarint(out: number[], value: number): void {
  while (value >= 0x80) {
    out.push((value & 0x7f) | 0x80);
    value = Math.floor(value / 128);
  }
  out.push(value);
}
