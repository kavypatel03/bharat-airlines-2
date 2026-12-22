import fs from 'fs';
import path from 'path';

const FORBIDDEN = /\b(demo|sample|test|mock|showcase)\b/i;
const srcDir = path.resolve(process.cwd(), 'src');

const hits = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx|css|html)$/.test(entry.name)) {
      const lines = fs.readFileSync(full, 'utf-8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (FORBIDDEN.test(line)) {
          hits.push(`${path.relative(process.cwd(), full)}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
  }
}

walk(srcDir);
if (hits.length > 0) {
  console.error('Forbidden customer-facing copy detected:\n' + hits.join('\n'));
  process.exit(1);
}
console.log('OK: Zero forbidden words (demo/sample/test/mock/showcase) found in customer-web/src.');
