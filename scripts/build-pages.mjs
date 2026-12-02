#!/usr/bin/env node
// Builds the static showcase site for GitHub Pages into dist/pages/.
//   node scripts/build-pages.mjs
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist/pages');
const j = (...p) => path.join(root, ...p);

const SITE_FILES = ['index.html', 'styles.css', 'app.js'];
const CNAME_DOMAIN = 'adversary.davebarton.cc';

function copyDirContents(srcDir, destDir) {
  if (!existsSync(srcDir)) {
    throw new Error(`Missing required source directory: ${srcDir}`);
  }
  mkdirSync(destDir, { recursive: true });
  for (const entry of readdirSync(srcDir)) {
    cpSync(path.join(srcDir, entry), path.join(destDir, entry), { recursive: true });
  }
}

export async function buildPages() {
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });

  // Showcase entry files
  for (const file of SITE_FILES) {
    const src = j('site', file);
    if (!existsSync(src)) {
      throw new Error(`Missing required site file: ${src}`);
    }
    cpSync(src, path.join(dist, file));
  }

  // Narrated demo video, poster, and captions
  copyDirContents(j('site/assets/demo'), path.join(dist, 'assets/demo'));

  // Art, audio, and self-hosted fonts from web/
  copyDirContents(j('web/assets/art'), path.join(dist, 'assets/art'));
  copyDirContents(j('web/assets/audio'), path.join(dist, 'assets/audio'));
  copyDirContents(j('web/fonts'), path.join(dist, 'assets/fonts'));

  // GitHub Pages custom domain and Jekyll bypass
  writeFileSync(path.join(dist, 'CNAME'), `${CNAME_DOMAIN}\n`, 'utf8');
  writeFileSync(path.join(dist, '.nojekyll'), '', 'utf8');

  console.log(`pages built: ${dist} (CNAME: ${CNAME_DOMAIN})`);
  return { dist };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildPages();
}
