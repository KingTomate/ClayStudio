// Builds the Windows installer and portable exe.
// The app's version is "clayVersion" in package.json; it can have 3 or 4 parts
// (1.0.2 or 1.0.2.1). "version" must stay a normal 3-part version for the
// installer and is set from the first 3 parts automatically.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const file = path.join(__dirname, '..', 'package.json');
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
const v = String(pkg.clayVersion || pkg.version);
if (!/^\d+\.\d+\.\d+(\.\d+)?$/.test(v)) {
  console.error(`clayVersion "${v}" must look like 1.0.2 or 1.0.2.1`);
  process.exit(1);
}
const base = v.split('.').slice(0, 3).join('.');
if (pkg.version !== base) {
  pkg.version = base;
  fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
  console.log(`version set to ${base}`);
}
console.log(`Building ClayStudio ${v} …`);
const r = spawnSync('npx electron-builder --win', { stdio: 'inherit', shell: true, env: { ...process.env, CLAY_VERSION: v } });
process.exit(r.status == null ? 1 : r.status);
