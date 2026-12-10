export function encode(body) {
  if (!(body instanceof Uint8Array) || body.length < 1 || body.length > 4096) throw Error('Invalid message length');
  const n = body.length;
  return Uint8Array.of(0x48, 0x50, 0x2b, ...(n <= 255 ? [1,n] : [2,n & 255,n >> 8]), ...body);
}
export class Decoder {
  buffer = new Uint8Array();
  push(chunk) {
    if (chunk.length + this.buffer.length > 65536) throw Error('Receive buffer limit');
    this.buffer = Uint8Array.of(...this.buffer, ...chunk);
    const out = [];
    while (this.buffer.length >= 4) {
      const b = this.buffer;
      if (b[0] !== 0x48 || b[1] !== 0x50 || b[2] !== 0x2b || ![1,2].includes(b[3])) throw Error('Unexpected frame header');
      const h = b[3] === 1 ? 5 : 6;
      if (b.length < h) break;
      const n = b[4] + (h === 6 ? 256*b[5] : 0);
      if (n < 1 || n > 4096) throw Error('Invalid incoming length');
      if (b.length < h+n) break;
      out.push(b.slice(h,h+n)); this.buffer = b.slice(h+n);
    }
    return out;
  }
}
export function battery(body) {
  if (body.length !== 3 || body[0] !== 9 || body[1] !== 3 || body[2] > 100) throw Error('Unexpected battery response');
  return body[2];
}
export function limit(body) {
  if (![3,4].includes(body.length) || body[0] !== 0x25) throw Error('Unexpected setup response');
  const n=body[1]+256*body[2];
  if (n < 3) throw Error('Invalid target limit');
  return n;
}
