/**
 * Minimal self-contained QR encoder (byte mode, ECC level M, fixed mask 0).
 * Used to render the DoH URL as a scannable QR on the dashboard without any
 * external service (the URL contains the secret DOH_TOKEN and must not leak
 * to a third-party QR API). Matrices verified cell-by-cell against the
 * reference `qrcode` implementation (Python) for versions 1–12.
 */

// ---- GF(256) arithmetic for Reed–Solomon ----
const GF_EXP = new Array(512);
const GF_LOG = new Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}
function gfMul(a, b) {
  return a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0;
}
function polyMul(p, q) {
  const r = new Array(p.length + q.length - 1).fill(0);
  for (let i = 0; i < p.length; i++) {
    for (let j = 0; j < q.length; j++) r[i + j] ^= gfMul(p[i], q[j]);
  }
  return r;
}
function rsGenerator(deg) {
  let g = [1];
  for (let i = 0; i < deg; i++) g = polyMul(g, [1, GF_EXP[i]]);
  return g;
}
function rsEncode(data, ecLen) {
  const gen = rsGenerator(ecLen);
  const res = new Array(ecLen).fill(0);
  for (const d of data) {
    const factor = d ^ res.shift();
    res.push(0);
    for (let i = 0; i < ecLen; i++) res[i] ^= gfMul(gen[i + 1], factor);
  }
  return res;
}

// ---- QR structure tables (ECC M), from the QR specification ----
// [blockCount, totalCodewordsPerBlock, dataCodewordsPerBlock] groups
const RS_BLOCKS_M = {
  1: [[1, 26, 16]],
  2: [[1, 44, 28]],
  3: [[1, 70, 44]],
  4: [[2, 50, 32]],
  5: [[2, 67, 43]],
  6: [[4, 43, 27]],
  7: [[4, 49, 31]],
  8: [
    [2, 60, 38],
    [2, 61, 39],
  ],
  9: [
    [3, 58, 36],
    [2, 59, 37],
  ],
  10: [
    [4, 69, 43],
    [1, 70, 44],
  ],
  11: [
    [1, 80, 50],
    [4, 81, 51],
  ],
  12: [
    [6, 58, 36],
    [2, 59, 37],
  ],
};
const ALIGNMENT_CENTERS = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
  11: [6, 30, 54],
  12: [6, 32, 58],
};

function dataCapacityCw(version) {
  return RS_BLOCKS_M[version].reduce((acc, [count, , data]) => acc + count * data, 0);
}

function buildDataCodewords(bytes, version) {
  const capacityBits = dataCapacityCw(version) * 8;
  const bits = [];
  const push = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  push(0b0100, 4); // byte mode
  push(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const terminator = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminator; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    out.push(byte);
  }
  const pads = [0xec, 0x11];
  for (let p = 0; out.length < dataCapacityCw(version); p++) out.push(pads[p % 2]);
  return out;
}

function interleaveWithEc(dataCodewords, version) {
  const blocks = [];
  let offset = 0;
  for (const [count, total, dataLen] of RS_BLOCKS_M[version]) {
    for (let i = 0; i < count; i++) {
      const data = dataCodewords.slice(offset, offset + dataLen);
      offset += dataLen;
      blocks.push({ data, ec: rsEncode(data, total - dataLen) });
    }
  }
  const out = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxData; i++) {
    for (const b of blocks) if (i < b.data.length) out.push(b.data[i]);
  }
  const maxEc = Math.max(...blocks.map((b) => b.ec.length));
  for (let i = 0; i < maxEc; i++) {
    for (const b of blocks) if (i < b.ec.length) out.push(b.ec[i]);
  }
  return out;
}

function bchDigit(v) {
  let d = 0;
  while (v !== 0) {
    d++;
    v >>>= 1;
  }
  return d;
}

function formatBits() {
  // ECC level M (indicator 00), mask 0 → 5 data bits = 00000.
  // BCH(15,5) with generator 0x537, XOR mask 0x5412 (ISO 18004).
  const data = 0;
  let d = data << 10;
  while (bchDigit(d) - bchDigit(0x537) >= 0) {
    d ^= 0x537 << (bchDigit(d) - bchDigit(0x537));
  }
  return ((data << 10) | d) ^ 0x5412;
}

function versionBits(version) {
  // BCH(18,6) with generator 0x1f25 (ISO 18004).
  let d = version << 12;
  while (bchDigit(d) - bchDigit(0x1f25) >= 0) {
    d ^= 0x1f25 << (bchDigit(d) - bchDigit(0x1f25));
  }
  return (version << 12) | d;
}

/**
 * Returns the QR module matrix (array of rows of booleans, true = dark),
 * without quiet zone.
 */
export function qrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  let version = 0;
  for (let v = 1; v <= 12; v++) {
    const lenBits = v <= 9 ? 8 : 16;
    if (4 + lenBits + bytes.length * 8 <= dataCapacityCw(v) * 8) {
      version = v;
      break;
    }
  }
  if (!version) throw new Error('Text too long for QR (max version 12, ECC M)');

  const codewords = interleaveWithEc(buildDataCodewords(bytes, version), version);
  const size = version * 4 + 17;
  const m = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const setFn = (x, y, val) => {
    if (x >= 0 && y >= 0 && x < size && y < size) {
      m[y][x] = val;
      fn[y][x] = true;
    }
  };

  // Finder patterns + separators
  const finder = (cx, cy) => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const core = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        const black =
          core &&
          (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
        setFn(x, y, black);
      }
    }
  };
  finder(0, 0);
  finder(size - 7, 0);
  finder(0, size - 7);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(i, 6, i % 2 === 0);
    setFn(6, i, i % 2 === 0);
  }

  // Alignment patterns
  const centers = ALIGNMENT_CENTERS[version];
  for (const cy of centers) {
    for (const cx of centers) {
      const nearFinder =
        (cx === centers[0] && cy === centers[0]) ||
        (cx === centers[centers.length - 1] && cy === centers[0]) ||
        (cx === centers[0] && cy === centers[centers.length - 1]);
      if (centers.length > 1 && nearFinder) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const black = Math.max(Math.abs(dx), Math.abs(dy)) === 2 || (dx === 0 && dy === 0);
          setFn(cx + dx, cy + dy, black);
        }
      }
    }
  }

  // Dark module
  setFn(8, size - 8, true);

  // Reserve format-information cells (values filled after data placement)
  const reserve = (x, y) => {
    if (x >= 0 && y >= 0 && x < size && y < size) fn[y][x] = true;
  };
  for (let i = 0; i <= 5; i++) reserve(i, 8);
  reserve(7, 8);
  reserve(8, 8);
  reserve(8, 7);
  for (let i = 0; i <= 5; i++) reserve(8, i);
  for (let i = 0; i < 8; i++) reserve(size - 1 - i, 8);
  for (let i = 8; i <= 14; i++) reserve(8, size - 15 + i);

  // Version information (version >= 7)
  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >> i) & 1) === 1;
      setFn(size - 11 + (i % 3), Math.floor(i / 3), bit);
      setFn(Math.floor(i / 3), size - 11 + (i % 3), bit);
    }
  }

  // Data placement (zigzag, mask 0: flip when (row + col) is even)
  const totalBits = codewords.length * 8;
  let bitIdx = 0;
  let dirUp = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const y = dirUp ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        if (fn[y][x]) continue;
        let bit = false;
        if (bitIdx < totalBits) {
          bit = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
        }
        bitIdx++;
        if ((y + x) % 2 === 0) bit = !bit;
        m[y][x] = bit;
      }
    }
    dirUp = !dirUp;
  }

  // Format information values (placement per ISO 18004: bit i, LSB first,
  // runs down the column beside the top-left finder, wraps to the bottom
  // segment, and the second copy runs along row 8 from the right edge).
  const fbits = formatBits();
  const fbit = (i) => ((fbits >> i) & 1) === 1;
  for (let i = 0; i < 15; i++) {
    if (i < 6) m[i][8] = fbit(i);
    else if (i < 8) m[i + 1][8] = fbit(i);
    else m[size - 15 + i][8] = fbit(i);
  }
  for (let i = 0; i < 15; i++) {
    if (i < 8) m[8][size - 1 - i] = fbit(i);
    else if (i === 8) m[8][7] = fbit(i);
    else m[8][15 - i - 1] = fbit(i);
  }
  m[size - 8][8] = true; // dark module

  return m;
}

/**
 * Renders the QR as a compact inline SVG string (white background, 4-module
 * quiet zone included in the viewBox via padding).
 */
export function qrSvg(text, px = 176) {
  const matrix = qrMatrix(text);
  const size = matrix.length;
  const quiet = 4;
  const total = size + quiet * 2;
  let d = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (matrix[y][x]) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" role="img" aria-label="QR"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${d}" fill="#000000"/></svg>`;
}
