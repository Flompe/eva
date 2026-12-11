// Deterministiska primitiver: SHA-256, seedad slump och 1 000-bitars signaturer.
// Allt härleds från versionerade strängnycklar så att varje körning kan återspelas.
import { createHash } from "node:crypto";

export function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

// Seedad PRNG i SHA-256-räknarläge. Samma seed ger alltid samma sekvens.
export function makeRng(seed) {
  let counter = 0;
  let block = Buffer.alloc(0);
  let pos = 0;
  const nextUint32 = () => {
    if (pos + 4 > block.length) {
      block = createHash("sha256").update(`${seed}:${counter}`).digest();
      counter += 1;
      pos = 0;
    }
    const value = block.readUInt32BE(pos);
    pos += 4;
    return value;
  };
  const next = () => nextUint32() / 2 ** 32;
  const int = (n) => Math.floor(next() * n);
  return {
    next,
    int,
    pick: (items) => items[int(items.length)],
    shuffle: (items) => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

// Deterministisk bitvektor (0/1) av längd dims, härledd från en nyckel.
export function seededBits(key, dims) {
  const bits = new Uint8Array(dims);
  let i = 0;
  let counter = 0;
  while (i < dims) {
    const digest = createHash("sha256").update(`${key}#${counter}`).digest();
    counter += 1;
    for (const byte of digest) {
      for (let b = 7; b >= 0 && i < dims; b--) {
        bits[i] = (byte >> b) & 1;
        i += 1;
      }
    }
  }
  return bits;
}

// Packar 0/1-bitar till bytes: 1 000 bitar -> 125 byte.
export function packBits(bits) {
  const out = new Uint8Array(Math.ceil(bits.length / 8));
  for (let i = 0; i < bits.length; i++) {
    if (bits[i]) {
      out[i >> 3] |= 0x80 >> (i & 7);
    }
  }
  return out;
}

const POPCOUNT = Uint8Array.from({ length: 256 }, (_, n) => {
  let count = 0;
  for (let x = n; x; x >>= 1) {
    count += x & 1;
  }
  return count;
});

// dH(a,b) = popcount(a XOR b) på packade signaturer.
export function hammingDistance(a, b) {
  let distance = 0;
  for (let i = 0; i < a.length; i++) {
    distance += POPCOUNT[a[i] ^ b[i]];
  }
  return distance;
}
