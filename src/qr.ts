// QR code en PNG, sans dépendance native : uqr calcule la matrice,
// on écrit le PNG (niveaux de gris 8 bits) et on compresse avec CompressionStream.
// Un PNG plutôt qu'un SVG : Gmail et Outlook n'affichent pas les SVG dans les e-mails.
import { encode } from 'uqr';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

async function zlib(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate'); // format zlib, celui qu'attend PNG
  const stream = new Blob([data]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** PNG noir sur blanc, `scale` pixels par module, marge de 4 modules (norme QR). */
export async function qrPng(text: string, scale = 10): Promise<Uint8Array> {
  const { data, size } = encode(text, { ecc: 'M', border: 0 });
  const margin = 4;
  const px = (size + margin * 2) * scale;
  const raw = new Uint8Array(px * (px + 1)); // 1 octet de filtre par ligne
  for (let y = 0; y < px; y++) {
    const row = y * (px + 1);
    raw[row] = 0; // filtre « None »
    const my = Math.floor(y / scale) - margin;
    for (let x = 0; x < px; x++) {
      const mx = Math.floor(x / scale) - margin;
      const dark = my >= 0 && my < size && mx >= 0 && mx < size && data[my][mx];
      raw[row + 1 + x] = dark ? 0 : 255;
    }
  }
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, px);
  v.setUint32(4, px);
  ihdr[8] = 8; // profondeur
  ihdr[9] = 0; // niveaux de gris
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', await zlib(raw)),
    chunk('IEND', new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
