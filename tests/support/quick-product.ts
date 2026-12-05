import { randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
// A valid, visibly patterned test image; no network assets or production media.
function fixturePng() {
  const width = 480, height = 320, raw = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const inside = x > 55 && x < 425 && y > 30 && y < 290;
    const border = inside && (x < 70 || x > 410 || y < 45 || y > 275);
    const diamond = Math.abs((x % 60) - 30) + Math.abs((y % 60) - 30) < 16;
    const rgb = !inside ? [233, 227, 215] : border ? [182, 132, 77] : diamond ? [201, 172, 125] : [37, 91, 72];
    const position = y * (width * 3 + 1) + 1 + x * 3;
    rgb.forEach((value, index) => { raw[position + index] = value; });
  }
  function chunk(type: string, data: Buffer) {
    const payload = Buffer.concat([Buffer.from(type), data]); let crc = 0xffffffff;
    for (const byte of payload) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
    const length = Buffer.alloc(4), checksum = Buffer.alloc(4); length.writeUInt32BE(data.length); checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([length, payload, checksum]);
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export const QUICK_PNG = fixturePng();
export function quickMultipart(product: unknown, images = [QUICK_PNG]) {
  const boundary = `quick-${randomUUID()}`;
  const pieces = [Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="product"\r\n\r\n${JSON.stringify(product)}\r\n`)];
  images.forEach((image, index) => pieces.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="images"; filename="photo-${index}.png"\r\nContent-Type: image/png\r\n\r\n`), image, Buffer.from('\r\n')));
  pieces.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(pieces), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}
