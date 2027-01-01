import { readFileSync } from 'node:fs';
const file = process.argv[2];
let s = readFileSync(file, 'utf8');
s = s.slice(s.indexOf('\\begin{document}'), s.indexOf('\\appendix'));
const tables = s.match(/\\begin\{table\}[\s\S]*?\\end\{table\}/g) ?? [];
const figures = s.match(/\\begin\{figure\}[\s\S]*?\\end\{figure\}/g) ?? [];
let prose = s.replace(/\\begin\{(table|figure)\}[\s\S]*?\\end\{\1\}/g, ' ');
prose = prose.split('\n').map((l) => l.replace(/(^|[^\\])%.*$/, '$1')).join('\n');
const words = prose.replace(/\\[a-zA-Z]+\*?/g, ' ').replace(/[{}$[\]&\\~^_]/g, ' ').split(/\s+/).filter(Boolean).length;
const tWords = tables.join(' ').replace(/\\[a-zA-Z]+\*?/g, ' ').replace(/[{}$[\]&\\~^_]/g, ' ').split(/\s+/).filter(Boolean).length;
const rows = tables.reduce((n, t) => n + (t.match(/\\\\\s*\n?/g) ?? []).length, 0);
console.log('tableaux:', tables.length, '| lignes de tableau:', rows, '| mots en tableau:', tWords);
console.log('figures:', figures.length);
console.log('mots de prose:', words, '→ ~', (words / 400).toFixed(1), 'pages');
console.log('tables → ~', (rows / 34 + tWords / 900).toFixed(1), 'pages');
for (const f of figures) {
  const g = f.match(/\\includegraphics\[([^\]]*)\]\{([^}]*)\}/);
  console.log('  fig', g?.[2], '|', g?.[1]);
}
