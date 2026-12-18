const fs = require('node:fs');

// Both web and agent ZIPs start with the uncompressed JoripSpace README.
// Recognize the content even after renaming, without excluding unrelated ZIPs.
function isProjectBackup(file, size) {
  if (size < 64) return false;
  const fd = fs.openSync(file, 'r');
  try {
    const header = Buffer.alloc(128);
    fs.readSync(fd, header, 0, header.length, 0);
    if (
      header.readUInt32LE(0) !== 0x04034b50 ||
      header.readUInt16LE(8) !== 0 ||
      header.readUInt16LE(26) !== 10 ||
      header.toString('utf8', 30, 40) !== 'README.txt'
    )
      return false;
    return /^JoripSpace (db|storage) backup\r?\nProject: /i.test(
      header.toString('utf8', 40 + header.readUInt16LE(28))
    );
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { isProjectBackup };
