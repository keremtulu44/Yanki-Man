import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

const cliRoot = path.resolve(__dirname, '../node_modules/@expo/cli');
const tarEntry = require.resolve('tar', { paths: [cliRoot] });
const tar = require(tarEntry);
const tarVersion = require(require.resolve('tar/package.json', { paths: [cliRoot] })).version;
const { extractNpmTarballAsync } = require('../node_modules/@expo/cli/build/src/utils/npm');
const metroAssets = require('../node_modules/metro/src/Assets');

async function main() {
  assert.equal(tarVersion, '8.1.5');
  assert.equal(typeof tar.extract, 'function', 'tar v8 named extract export exists');

  // Metro 0.81.5 expects image-size v1's callable CommonJS export and file
  // path support. The postinstall adapter preserves both with patched v2.
  const splashPath = path.resolve(__dirname, '../assets/splash.png');
  const splashBytes = await fs.readFile(splashPath);
  const directSize = metroAssets.getAssetSize('png', splashBytes, splashPath);
  const assetData = await metroAssets.getAssetData(splashPath, 'splash.png', [], 'android', '/assets');
  assert.ok(directSize.width > 0 && directSize.height > 0);
  assert.equal(assetData.width, directSize.width);
  assert.equal(assetData.height, directSize.height);

  const root = await fs.mkdtemp(path.join(tmpdir(), 'yanki-expo-tar-'));
  try {
    const source = path.join(root, 'source');
    const output = path.join(root, 'output');
    const archive = path.join(root, 'template.tgz');
    await fs.mkdir(path.join(source, 'package'), { recursive: true });
    await fs.mkdir(output);
    await fs.writeFile(path.join(source, 'package', 'HelloWorld.txt'), 'renamed by Expo');
    await fs.writeFile(path.join(source, 'package', 'gitignore'), 'ignore generated files');

    await tar.create({ file: archive, cwd: source, gzip: true }, ['package/HelloWorld.txt', 'package/gitignore']);
    const localFallback = path.join(root, 'local-fallback');
    await fs.mkdir(localFallback);
    await tar.extract({ file: archive, cwd: localFallback });
    assert.equal(
      await fs.readFile(path.join(localFallback, 'package', 'HelloWorld.txt'), 'utf8'),
      'renamed by Expo',
      'tar v8 file-based extraction API works for Expo CLI fallback'
    );
    const archiveBytes = await fs.readFile(archive);
    const expectedHash = createHash('md5').update(archiveBytes).digest('hex');
    const actualHash = await extractNpmTarballAsync(Readable.from([archiveBytes]), {
      cwd: output,
      strip: 1,
      name: 'TestApp',
    });

    assert.equal(actualHash, expectedHash, 'Expo CLI still hashes the original npm archive bytes');
    assert.equal(await fs.readFile(path.join(output, 'TestApp.txt'), 'utf8'), 'renamed by Expo');
    assert.equal(await fs.readFile(path.join(output, '.gitignore'), 'utf8'), 'ignore generated files');
    console.log('✓ Expo tar v8 extraction/hash/name rewrite and Metro image-size v2 compatibility');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
