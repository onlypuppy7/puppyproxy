import fs from 'node:fs';
import path from 'node:path';

const SRC_DIR = './src';
const OUT_FILE = './store/out.js';

const fileOrder = []; // will collect all files in dependency order
const seen = new Set();

/**
 * Recursively crawl /src and add files to fileOrder
 * Assumes relative imports are in same directory tree
 */
function crawlDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      crawlDir(fullPath);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      if (!seen.has(fullPath)) {
        seen.add(fullPath);
        fileOrder.push(fullPath);
      }
    }
  }
}

/**
 * Simple minify: remove comments and extra whitespace
 */
function minify(code) {
  return code
    .replace(/\/\/.*$/gm, '')           // remove single-line comments
    .replace(/\/\*[\s\S]*?\*\//g, '')  // remove block comments
    .replace(/\n\s*/g, ' ')            // remove newlines & leading whitespace
    .replace(/\s{2,}/g, ' ')           // collapse multiple spaces
    .trim();
}

// Crawl src
crawlDir(SRC_DIR);

// Read, minify, and append all files
let bundle = '';
for (const file of fileOrder) {
  const code = fs.readFileSync(file, 'utf8');
  bundle += `// --- ${path.relative(SRC_DIR, file)} ---\n`;
  bundle += minify(code) + '\n\n';
}

// Ensure dist folder exists
fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });

// Write final bundle
fs.writeFileSync(OUT_FILE, bundle, 'utf8');
console.log(`✅ Bundle created: ${OUT_FILE}`);