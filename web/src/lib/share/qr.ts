/** A small QR encoder: bytes, error correction level M, versions 1 to 10 (up to 213 bytes). That is plenty for a family link. */

/** Per version: all codewords, error correction codewords per block, blocks, alignment pattern centres. */
const VERSIONS: [total: number, ecc: number, blocks: number, align: number[]][] = [
  [26, 10, 1, []], [44, 16, 1, [6, 18]], [70, 26, 1, [6, 22]], [100, 18, 2, [6, 26]], [134, 24, 2, [6, 30]],
  [172, 16, 4, [6, 34]], [196, 18, 4, [6, 22, 38]], [242, 22, 4, [6, 24, 42]], [292, 22, 5, [6, 26, 46]], [346, 26, 5, [6, 28, 50]],
];

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, v = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = v;
  LOG[v] = i;
  v = v < 128 ? v * 2 : (v * 2) ^ 0x11d;
}
const times = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** The Reed-Solomon check bytes of one block. */
function checkBytes(data: number[], count: number): number[] {
  let generator = [1];
  for (let i = 0; i < count; i++) {
    const next = [...generator, 0];
    generator.forEach((c, k) => { next[k + 1] ^= times(c, EXP[i]); });
    generator = next;
  }
  const rest = [...data, ...new Array<number>(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    for (let k = 1; lead && k <= count; k++) rest[i + k] ^= times(generator[k], lead);
  }
  return rest.slice(data.length);
}

/** Length header, text, padding, then the blocks woven together with their check bytes. */
function codewords(bytes: Uint8Array, version: number): number[] {
  const [total, ecc, blocks] = VERSIONS[version - 1];
  const room = total - ecc * blocks;
  const bits: number[] = [];
  const put = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < room; pad ^= 0xec ^ 0x11) data.push(pad);

  const short = Math.floor(room / blocks);
  const longer = room % blocks; // the last blocks are one byte longer
  const parts: number[][] = [];
  for (let b = 0, at = 0; b < blocks; b++) {
    const size = short + (b >= blocks - longer ? 1 : 0);
    parts.push(data.slice(at, at + size));
    at += size;
  }
  const checks = parts.map((p) => checkBytes(p, ecc));
  const out: number[] = [];
  for (let i = 0; i <= short; i++) parts.forEach((p) => { if (i < p.length) out.push(p[i]); });
  for (let i = 0; i < ecc; i++) checks.forEach((c) => out.push(c[i]));
  return out;
}

/** Appends a BCH remainder, as the format and version marks need it. */
function withRemainder(value: number, generator: number, length: number): number {
  let rest = value;
  for (let i = 0; i < length; i++) rest = (rest << 1) ^ ((rest >> (length - 1)) * generator);
  return (value << length) | rest;
}

/** Lower is easier to read for a camera: long runs, blocks, false corner marks and too much of one colour cost points. */
function penalty(m: boolean[][]): number {
  const n = m.length;
  let cost = 0;
  let dark = 0;
  const corner = /10111010000|00001011101/g;
  for (const lines of [m, m[0].map((_, x) => m.map((row) => row[x]))]) {
    for (const line of lines) {
      const s = line.map((c) => (c ? '1' : '0')).join('');
      for (const run of s.match(/0{5,}|1{5,}/g) ?? []) cost += run.length - 2;
      for (corner.lastIndex = 0; corner.exec(s); corner.lastIndex -= 10) cost += 40;
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (m[y][x]) dark++;
    if (y && x && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) cost += 3;
  }
  return cost + Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10;
}

/** The dark modules, row by row, without the empty edge. Null when the text is too long. */
export function qrMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const version = VERSIONS.findIndex(([total, ecc, blocks], i) => total - ecc * blocks >= bytes.length + (i < 9 ? 2 : 3)) + 1;
  if (!version) return null;
  const n = 17 + 4 * version;
  const m = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const fixed = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const set = (x: number, y: number, on: boolean) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = on; fixed[y][x] = true; } };
  /** A square pattern of rings around a centre: corner marks (reach 4) and alignment marks (reach 2). */
  const rings = (cx: number, cy: number, reach: number, light: number[]) => {
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) set(cx + dx, cy + dy, !light.includes(Math.max(Math.abs(dx), Math.abs(dy))));
  };

  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  rings(3, 3, 4, [2, 4]);
  rings(n - 4, 3, 4, [2, 4]);
  rings(3, n - 4, 4, [2, 4]);
  const align = VERSIONS[version - 1][3];
  const last = align.length - 1;
  align.forEach((x, i) => align.forEach((y, j) => {
    if (!((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0))) rings(x, y, 2, [1]);
  }));
  if (version >= 7) {
    const mark = withRemainder(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const on = ((mark >> i) & 1) === 1;
      set(n - 11 + (i % 3), Math.floor(i / 3), on);
      set(Math.floor(i / 3), n - 11 + (i % 3), on);
    }
  }
  /** Level M is 00, so the format value is the mask's number alone. */
  const format = (mask: number) => {
    const mark = withRemainder(mask, 0x537, 10) ^ 0x5412;
    const on = (i: number) => ((mark >> i) & 1) === 1;
    for (let i = 0; i < 15; i++) {
      const near = i < 6 ? i : i < 8 ? i + 1 : 14 - i; // skips the timing line
      if (i < 8) { set(8, near, on(i)); set(n - 1 - i, 8, on(i)); }
      else { set(i === 8 ? 7 : near, 8, on(i)); set(8, n - 15 + i, on(i)); }
    }
    set(8, n - 8, true);
  };
  format(0);

  const words = codewords(bytes, version);
  let bit = 0;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    const up = ((right + 1) & 2) === 0;
    for (let step = 0; step < n; step++) {
      const y = up ? n - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (fixed[y][x]) continue;
        m[y][x] = (((words[bit >> 3] ?? 0) >> (7 - (bit & 7))) & 1) === 1;
        bit++;
      }
    }
  }

  let best: { cost: number; mask: number } | null = null;
  const flip = (mask: number) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y][x] && MASKS[mask](x, y)) m[y][x] = !m[y][x]; };
  for (let mask = 0; mask < 8; mask++) {
    flip(mask);
    format(mask);
    const cost = penalty(m);
    if (!best || cost < best.cost) best = { cost, mask };
    flip(mask);
  }
  flip(best!.mask);
  format(best!.mask);
  return m;
}
