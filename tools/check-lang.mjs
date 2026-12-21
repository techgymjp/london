// 言語ファイルの点検: node tools/check-lang.mjs [code...]
// en.js と同じキーがあるか、{n} などの差し込みと HTML タグの数がそろっているかを調べる
import fs from 'fs';
const dir = new URL('../src/lang/', import.meta.url);
const en = (await import(new URL('en.js', dir))).default;
const codes = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(dir).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)).filter(c => c !== 'en');
const vars = s => (s.match(/\{\w+\}/g) || []).sort().join(',');
const tags = s => (s.match(/<\/?[a-z]+/g) || []).sort().join(',');
let bad = 0;
for (const c of codes) {
  const L = (await import(new URL(c + '.js', dir))).default; const errs = [];
  for (const k of Object.keys(en)) {
    if (!(k in L)) { errs.push('missing ' + k); continue; }
    if (vars(L[k]) !== vars(en[k])) errs.push(`placeholders differ in ${k}`);
    if (tags(L[k]) !== tags(en[k])) errs.push(`html tags differ in ${k}`);
  }
  for (const k of Object.keys(L)) if (!(k in en) && !k.startsWith('stop.')) errs.push('extra ' + k);
  console.log(c, errs.length ? `${errs.length} problems\n  ` + errs.join('\n  ') : 'ok');
  bad += errs.length;
}
process.exit(bad ? 1 : 0);
