// ไฟล์ ZIP แบบไม่บีบอัด ใช้รวมรูป JPG ซึ่งบีบอัดมาแล้ว files = [[ชื่อ, Buffer, เวลา]]
const { crc32 } = require('zlib');
function zip(files) {
  const out = [], dir = []; let at = 0;
  for (const [name, data, time] of files) {
    const n = Buffer.from(name), d = new Date(time), h = Buffer.alloc(26); h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); // ชื่อไฟล์เป็น UTF-8
    h.writeUInt16LE(d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, 6); h.writeUInt16LE(d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate(), 8); h.writeUInt32LE(crc32(data), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(n.length, 22);
    const c = Buffer.alloc(14); c.writeUInt32LE(at, 10); dir.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), h, c, n); out.push(Buffer.from([0x50, 0x4b, 3, 4]), h, n, data); at += 30 + n.length + data.length;
  }
  const D = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(D.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...out, D, e]);
}
module.exports = { zip };
