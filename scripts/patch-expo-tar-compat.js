/**
 * Expo SDK 52's CLI consumes the node-tar v6 stream/default-export API.
 * tar v8 is the first audited release for the current findings, so adapt the
 * two CLI extraction call sites to tar v8's named exports + AsyncIterable API.
 * Fail loudly if an Expo CLI upgrade changes these exact integration points.
 */
const fs = require('node:fs');
const path = require('node:path');

const cliRoot = path.resolve(__dirname, '../node_modules/@expo/cli');
const cliPackage = require(path.join(cliRoot, 'package.json'));
if (cliPackage.version !== '0.22.28') {
  throw new Error(
    `Expo tar compatibility patch expects @expo/cli 0.22.28; found ${cliPackage.version}. ` +
      'Review the CLI tar integration before changing this version.'
  );
}
const tarEntry = require.resolve('tar', { paths: [cliRoot] });
const tarPackage = require(require.resolve('tar/package.json', { paths: [cliRoot] }));
if (tarPackage.version !== '8.1.5') {
  throw new Error(`Expo tar compatibility patch expects tar 8.1.5; found ${tarPackage.version}.`);
}

function replaceExactlyOnce(file, before, after) {
  const source = fs.readFileSync(file, 'utf8');
  if (source.includes(after)) return; // npm install/postinstall may be rerun.
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error(`Expected one Expo CLI compatibility target in ${path.relative(process.cwd(), file)}`);
  }
  fs.writeFileSync(file, source.slice(0, first) + after + source.slice(first + before.length));
}

replaceExactlyOnce(
  path.join(cliRoot, 'build/src/utils/tar.js'),
  'await _tar().default.extract({',
  'await _tar().extract({'
);

replaceExactlyOnce(
  path.join(cliRoot, 'build/src/utils/npm.js'),
  `    const transformStream = new (_stream()).PassThrough();\n    transformStream.on("data", (chunk)=>{\n        hash.update(chunk);\n    });\n    await pipeline(stream, transformStream, _tar().default.extract({\n        cwd,\n        filter,\n        onentry: (0, _createFileTransform.createEntryResolver)(name),\n        strip: strip ?? 1\n    }, fileList));`,
  `    await _tar().extract({\n        input: (async function*() {\n            for await (const chunk of stream) {\n                hash.update(chunk);\n                yield chunk;\n            }\n        })(),\n        cwd,\n        filter,\n        onEntry: (0, _createFileTransform.createEntryResolver)(name),\n        strip: strip ?? 1\n    }, fileList);`
);

const metroRoot = path.resolve(__dirname, '../node_modules/metro');
const metroPackage = require(path.join(metroRoot, 'package.json'));
if (metroPackage.version !== '0.81.5') {
  throw new Error(
    `image-size compatibility patch expects Metro 0.81.5; found ${metroPackage.version}. ` +
      'Review Metro’s image-size API before changing this version.'
  );
}
replaceExactlyOnce(
  path.join(metroRoot, 'src/Assets.js'),
  'const getImageSize = require("image-size");',
  `const imageSizeModule = require("image-size");\nconst getImageSizeFromBuffer = typeof imageSizeModule === "function"\n  ? imageSizeModule\n  : imageSizeModule.imageSize || imageSizeModule.default;\nconst getImageSize = (input) =>\n  getImageSizeFromBuffer(typeof input === "string" ? fs.readFileSync(input) : input);`
);

console.log('[postinstall] Expo CLI tar v8 and Metro image-size v2 compatibility applied');
