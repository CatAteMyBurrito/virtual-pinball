// Builds a portable folder: copy it to the cabinet or the shared folder.
import fs from 'node:fs';
import path from 'node:path';
import { packager } from '@electron/packager';

const [dir] = await packager({
  dir: '.', name: 'Bootsektor', platform: 'win32', arch: 'x64', out: 'release',
  overwrite: true, asar: true, prune: true, quiet: true,
  // Ship only the built pages and the main process.
  ignore: (p) => p !== '' && !/^\/(dist|electron|package\.json)(\/|$)/.test(p),
  win32metadata: { ProductName: 'Bootsektor', FileDescription: 'Bootsektor' },
});
fs.copyFileSync('ASSETS.md', path.join(dir, 'ASSETS.md'));

// Ready to copy to the shared folder. Electron does not start from a network
// drive, so start.bat copies the program to the PC first and brings the report back.
const share = path.join('release', 'share');
fs.rmSync(share, { recursive: true, force: true });
fs.mkdirSync(share);
fs.renameSync(dir, path.join(share, 'Bootsektor'));
fs.copyFileSync('docs/start.bat', path.join(share, 'Bootsektor starten.bat'));
fs.copyFileSync('docs/ANLEITUNG.txt', path.join(share, 'ANLEITUNG.txt'));
console.log(share);
