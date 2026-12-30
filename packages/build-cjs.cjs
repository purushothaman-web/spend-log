// Run from each package after its ESM build. Both formats share declarations.
const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');

execFileSync(process.execPath, [
  require.resolve('typescript/bin/tsc'), '-p', 'tsconfig.json',
  '--module', 'CommonJS', '--moduleResolution', 'node',
  '--outDir', 'dist/cjs', '--declaration', 'false', '--declarationMap', 'false',
], { stdio: 'inherit' });

// Override the parent package's type for all generated .js files.
writeFileSync('dist/cjs/package.json', '{"type":"commonjs"}\n');
