#!/usr/bin/env node
'use strict';
// Inspect the shipped .NET bundle, not the build flags. Layout follows dotnet/runtime Bundle/Manifest.cs and FileEntry.cs.
const fs = require('node:fs');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');
function inspectBundle(file) {
  const data = fs.readFileSync(file);
  assert.equal(data.toString('ascii', 0, 2), 'MZ', 'not a Windows executable');
  const pe = data.readUInt32LE(0x3c);
  assert.equal(data.readUInt32LE(pe), 0x4550, 'missing PE signature');
  assert.equal(data.readUInt16LE(pe + 4), 0x8664, 'expected x64 executable');
  assert.equal(data.readUInt16LE(pe + 24 + 68), 2, 'expected Windows GUI executable');
  const marker = Buffer.from('8b1202b96a612038727b930214d7a03213f5b9e6efae3318ee3b2dce24b36aae', 'hex');
  const signature = data.indexOf(marker);
  assert.ok(signature >= 8, 'missing .NET single-file bundle signature');
  let cursor = Number(data.readBigInt64LE(signature - 8));
  assert.ok(cursor > signature && cursor < data.length - 12, 'missing bundle header');
  const major = data.readUInt32LE(cursor); cursor += 4;
  const minor = data.readUInt32LE(cursor); cursor += 4;
  const count = data.readInt32LE(cursor); cursor += 4;
  assert.ok(major >= 6 && major <= 6 && minor === 0 && count > 0 && count < 2000, 'unsupported bundle layout');
  function string() {
    let length = 0, shift = 0, byte;
    do { assert.ok(shift < 35); byte = data[cursor++]; length |= (byte & 127) << shift; shift += 7; } while (byte & 128);
    assert.ok(length >= 0 && cursor + length <= data.length);
    const value = data.toString('utf8', cursor, cursor + length); cursor += length; return value;
  }
  const bundleId = string(); cursor += 40;
  const files = new Map();
  for (let i = 0; i < count; i++) {
    const offset = Number(data.readBigInt64LE(cursor)); cursor += 8;
    const size = Number(data.readBigInt64LE(cursor)); cursor += 8;
    const compressedSize = Number(data.readBigInt64LE(cursor)); cursor += 8;
    const type = data[cursor++]; const name = string();
    assert.ok(offset > 0 && size > 0 && offset + (compressedSize || size) <= data.length, `invalid bundle entry ${name}`);
    files.set(name, { offset, size, compressedSize, type });
  }
  function read(name) {
    const entry = files.get(name); assert.ok(entry, `missing bundled file: ${name}`);
    const content = data.subarray(entry.offset, entry.offset + (entry.compressedSize || entry.size));
    const decoded = entry.compressedSize ? zlib.inflateRawSync(content) : content;
    assert.equal(decoded.length, entry.size); return decoded;
  }
  // .NET 10's singlefilehost links CoreCLR into the EXE rather than carrying coreclr.dll.
  const opt = pe + 24, sections = opt + data.readUInt16LE(pe + 20);
  const exportRva = data.readUInt32LE(opt + 112);
  assert.ok(exportRva > 0, 'missing PE export table (framework-dependent apphost without integrated CoreCLR)');
  function fileOffset(rva) {
    for (let i = 0; i < data.readUInt16LE(pe + 6); i++) {
      const at = sections + i * 40, address = data.readUInt32LE(at + 12);
      const length = Math.max(data.readUInt32LE(at + 8), data.readUInt32LE(at + 16));
      if (rva >= address && rva < address + length) return data.readUInt32LE(at + 20) + rva - address;
    }
    throw new Error('invalid PE export address');
  }
  const exports = fileOffset(exportRva), names = fileOffset(data.readUInt32LE(exports + 32));
  const exported = new Set();
  for (let i = 0; i < data.readUInt32LE(exports + 24); i++) {
    const at = fileOffset(data.readUInt32LE(names + i * 4));
    exported.add(data.toString('ascii', at, data.indexOf(0, at)));
  }
  for (const name of ['g_CLREngineMetrics', 'DotNetRuntimeInfo', 'MetaDataGetDispenser'])
    assert.ok(exported.has(name), `missing integrated CoreCLR export: ${name}`);
  for (const name of ['System.Private.CoreLib.dll', 'Microsoft.AspNetCore.Server.Kestrel.Core.dll', 'XianBaoAutoButler.dll']) read(name);
  const config = JSON.parse(read('XianBaoAutoButler.runtimeconfig.json'));
  const options = config.runtimeOptions;
  assert.ok(!options.framework && !options.frameworks, 'bundle still depends on a globally installed .NET runtime');
  for (const name of ['Microsoft.NETCore.App', 'Microsoft.AspNetCore.App'])
    assert.ok(options.includedFrameworks?.some(f => f.name === name), `missing self-contained framework: ${name}`);
  return { architecture: 'win-x64', selfContained: true, runtimeLinkage: 'integrated CoreCLR', bundleId, embeddedFiles: files.size,
    includedFrameworks: options.includedFrameworks, sizeBytes: data.length };
}
function inspectInstaller(file) {
  const data = fs.readFileSync(file);
  assert.equal(data.toString('ascii', 0, 2), 'MZ', 'installer is not a Windows executable');
  const pe = data.readUInt32LE(0x3c);
  assert.equal(data.readUInt32LE(pe), 0x4550, 'installer missing PE signature');
  assert.equal(data.readUInt16LE(pe + 24 + 68), 2, 'installer must be a Windows GUI executable');
  assert.ok(data.includes(Buffer.from('NullsoftInst')) && data.includes(Buffer.from('Nullsoft.NSIS.exehead')),
    'Setup.exe is not an NSIS installer');
  assert.ok(data.length > 10 * 1024 * 1024, 'Setup.exe is too small to contain the self-contained .NET runtime');
  return { installer: 'NSIS', sizeBytes: data.length };
}
module.exports = { inspectBundle, inspectInstaller };
if (require.main === module) {
  const result = inspectBundle(process.argv[2]);
  if (process.argv[3]) result.setup = inspectInstaller(process.argv[3]);
  console.log(JSON.stringify(result, null, 2));
}
