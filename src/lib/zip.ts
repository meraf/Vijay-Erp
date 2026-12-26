import { crc32 } from 'node:zlib';

/**
 * A store-only ZIP (no compression: PDFs and pictures are already compressed). Names are written as UTF-8.
 * No ZIP64, so it refuses anything beyond 4 GB or 65535 files.
 */
export function zipStore(files: readonly { name: string; body: Uint8Array }[], at = new Date()): Buffer {
  if (files.length > 0xffff) throw new RangeError('zip_too_many_files');
  // MS-DOS time and date; the format starts in 1980.
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1);
  const date = ((Math.max(at.getUTCFullYear(), 1980) - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const crc = crc32(file.body);
    const size = file.body.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(size, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // made by
    local.copy(central, 6, 4, 30); // version, flags, method, time, date, crc, sizes, name and extra lengths
    central.writeUInt32LE(offset, 42);
    parts.push(local, name, Buffer.from(file.body));
    directory.push(central, name);
    offset += local.length + name.length + size;
    if (offset > 0xffffffff) throw new RangeError('zip_too_large');
  }
  const size = directory.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...directory, end]);
}
