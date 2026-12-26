const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });
const crc32 = bytes => { let c = -1; for (const b of bytes) c = table[(c ^ b) & 255] ^ c >>> 8; return ~c >>> 0; };
/** A .zip, uncompressed, of [path, text] pairs; a path ending in "/" is an empty folder. */
export function zip(entries, date = new Date()) {
  const utf8 = new TextEncoder(), parts = [], directory = []; let at = 0;
  const time = date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1, day = date.getFullYear() - 1980 << 9 | date.getMonth() + 1 << 5 | date.getDate();
  const record = (...fields) => { // [value, size in bytes]
    const v = new DataView(new ArrayBuffer(fields.reduce((n, f) => n + f[1], 0))); let i = 0;
    for (const [x, n] of fields) { n === 4 ? v.setUint32(i, x, true) : v.setUint16(i, x, true); i += n; }
    return new Uint8Array(v.buffer);
  };
  for (const [path, text] of entries) {
    const name = utf8.encode(path), data = utf8.encode(text ?? ""), dir = path.endsWith("/");
    // version 2.0, names in UTF-8, stored, time, day, checksum, sizes, length of the name, no extra field
    const common = [[20, 2], [0x800, 2], [0, 2], [time, 2], [day, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
    const local = record([0x04034b50, 4], ...common);
    // made by Unix, so that the permissions (rw-r--r--, or rwxr-xr-x for folders) count
    directory.push(record([0x02014b50, 4], [3 << 8 | 20, 2], ...common, [0, 2], [0, 2], [0, 2], [((dir ? 0o40755 : 0o100644) << 16 | (dir ? 16 : 0)) >>> 0, 4], [at, 4]), name);
    parts.push(local, name, data); at += local.length + name.length + data.length;
  }
  const size = directory.reduce((n, d) => n + d.length, 0);
  return new Blob([...parts, ...directory, record([0x06054b50, 4], [0, 2], [0, 2], [entries.length, 2], [entries.length, 2], [size, 4], [at, 4], [0, 2])], { type: "application/zip" });
}
