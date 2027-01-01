import { readFileSync, existsSync, readdirSync } from 'node:fs';

const file = process.argv[2] ?? 'docs/rapport/rapport-projet.tex';
const dir = file.slice(0, file.lastIndexOf('/'));
const src = readFileSync(file, 'utf8');

// 1. Découpage : verbatim hors analyse, commentaires retirés
const lines = src.split('\n');
const out = [];          // texte analysable (verbatim remplacé par des lignes vides)
let inVerb = false;
const stripComment = (l) => l.replace(/(^|[^\\])%.*$/, '$1');
for (let i = 0; i < lines.length; i++) {
  const l = lines[i];
  if (inVerb) { if (/\\end\{verbatim\}/.test(l)) inVerb = false; out.push(''); continue; }
  const clean = stripComment(l);          // les commentaires d'abord : un
  if (/\\begin\{verbatim\}/.test(clean)) { // \begin{verbatim} commenté n'ouvre rien
    inVerb = true; out.push(''); continue;
  }
  out.push(clean);
}
if (inVerb) console.log('ERREUR: verbatim jamais fermé');
const text = out.join('\n');
const lineNo = (idx) => text.slice(0, idx).split('\n').length;

let problems = 0;
const fail = (msg) => { console.log('✗ ' + msg); problems++; };

// 2. Balance \begin/\end
const stack = [];
const re = /\\(begin|end)\{([^}]+)\}/g;
let m;
while ((m = re.exec(text))) {
  if (m[1] === 'begin') stack.push({ env: m[2], line: lineNo(m.index) });
  else {
    const top = stack.pop();
    if (!top) fail(`\\end{${m[2]}} orphelin (ligne ${lineNo(m.index)})`);
    else if (top.env !== m[2]) fail(`imbriqué: \\begin{${top.env}} (ligne ${top.line}) fermé par \\end{${m[2]}} (ligne ${lineNo(m.index)})`);
  }
}
for (const s of stack) fail(`\\begin{${s.env}} jamais fermé (ligne ${s.line})`);

// 3. Balance des accolades
let depth = 0, minDepth = 0;
for (let i = 0; i < text.length; i++) {
  const c = text[i];
  if (c === '\\') { i++; continue; }
  if (c === '{') depth++;
  else if (c === '}') { depth--; if (depth < minDepth) minDepth = depth; }
}
if (depth !== 0) fail(`accolades déséquilibrées (excédent de ${depth})`);
if (minDepth < 0) fail(`accolade fermante en trop (profondeur ${minDepth})`);

// 4. Caractères dangereux hors verbatim / hors tableaux
const tableEnvs = ['tabularx', 'tabular', 'array'];
let inTable = 0;
const cells = text.split(/\\(begin|end)\{(tabularx|tabular|array)\}/);
// approche simple : on marque les zones de tableau
const zones = [];
const tre = /\\begin\{(tabularx|tabular|array)\}[\s\S]*?\\end\{\1\}/g;
let t;
while ((t = tre.exec(text))) zones.push([t.index, t.index + t[0].length]);
const inZone = (i) => zones.some(([a, b]) => i >= a && i < b);

const textLines = text.split('\n');
const isMacroDef = (ln) => /\\(newcommand|renewcommand|providecommand|newenvironment|renewenvironment|def)\b/.test(textLines[ln - 1] ?? '');
for (const [ch, label] of [['_', 'underscore'], ['#', 'dièse']]) {
  let idx = -1;
  while ((idx = text.indexOf(ch, idx + 1)) !== -1) {
    if (text[idx - 1] === '\\') continue;
    const ln = lineNo(idx);
    if (ch === '#' && isMacroDef(ln)) continue;   // #1 légal dans une définition
    fail(`${label} non échappé ligne ${ln}: ...${text.slice(Math.max(0, idx - 45), idx + 25).trim()}...`);
  }
}
// % non échappé
let pidx = -1;
while ((pidx = text.indexOf('%', pidx + 1)) !== -1) {
  if (text[pidx - 1] === '\\') continue;
  fail(`pourcentage non échappé ligne ${lineNo(pidx)}`);
}
// & hors tableau
let aidx = -1;
while ((aidx = text.indexOf('&', aidx + 1)) !== -1) {
  if (text[aidx - 1] === '\\') continue;
  if (!inZone(aidx)) fail(`esperluète hors tableau ligne ${lineNo(aidx)}: ...${text.slice(Math.max(0, aidx - 45), aidx + 20).trim()}...`);
}

// 5. \label / \ref cohérents
const labels = new Set([...text.matchAll(/\\label\{([^}]+)\}/g)].map((x) => x[1]));
for (const r of text.matchAll(/\\(?:ref|pageref|vref|autoref)\{([^}]+)\}/g))
  if (!labels.has(r[1])) fail(`\\ref{${r[1]}} sans \\label (ligne ${lineNo(r.index)})`);
const dup = {};
for (const l of text.matchAll(/\\label\{([^}]+)\}/g)) { dup[l[1]] = (dup[l[1]] ?? 0) + 1; }
for (const [k, v] of Object.entries(dup)) if (v > 1) fail(`label dupliqué: ${k} (${v}×)`);
const unreferenced = [...labels].filter((l) => !new RegExp(`\\\\(?:ref|pageref|vref|autoref)\\{${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`).test(text));
if (unreferenced.length) console.log('· labels jamais référencés (information): ' + unreferenced.join(', '));

// 6. Images présentes
const imgDir = dir + '/img';
for (const g of text.matchAll(/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/g)) {
  const p = `${imgDir}/${g[1]}`;
  if (!existsSync(p)) fail(`image manquante: ${p}`);
}
const used = new Set([...text.matchAll(/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/g)].map((x) => x[1]));
for (const f of existsSync(imgDir) ? readdirSync(imgDir) : [])
  if (!used.has(f)) console.log(`· image non utilisée dans le rapport: img/${f}`);

// 7. Comptage indicatif (pour la pagination 15–20 pages)
const words = text.replace(/\\[a-zA-Z]+\*?/g, ' ').replace(/[{}\\]/g, ' ').split(/\s+/).filter(Boolean).length;
console.log(`\n· mots analysables (hors verbatim/préambule de commande): ~${words}`);
console.log(`· figures: ${(text.match(/\\begin\{figure\}/g) ?? []).length}, tableaux: ${(text.match(/\\begin\{table\}/g) ?? []).length}, chapitres: ${(text.match(/\\chapter\*?\{/g) ?? []).length}`);
console.log(problems === 0 ? '\n✓ aucun problème détecté' : `\n${problems} problème(s) détecté(s)`);
process.exit(problems === 0 ? 0 : 1);
