// Web 版とアプリ（Android）に使うファイルを www/ にまとめる。アプリ用は --app を付ける
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'www');
fs.rmSync(out, { recursive: true, force: true });
for (const item of ['index.html', 'style.css', 'src', 'lib', 'audio', 'icon.svg', '.nojekyll']) {
  const src = path.join(root, item);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(out, item), { recursive: true });
}
// Google Play 用のビルドでは本番の広告を使う
const mode = process.env.ADMOB_MODE === 'production' ? 'production' : 'test';
fs.writeFileSync(path.join(out, 'src', 'ads-config.js'), `// ビルド時に生成\nwindow.AD_MODE = '${mode}';\n`);
// タイトル画面に出すバージョン（CI では VERSION_NAME / VERSION_CODE を使う）
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = process.env.VERSION_CODE ? `v${process.env.VERSION_NAME || pkg.version} (build ${process.env.VERSION_CODE})` : 'dev';
fs.writeFileSync(path.join(out, 'src', 'build-info.js'), `// ビルド時に生成\nwindow.APP_VERSION = '${version}';\n`);
// アプリに入れるときは、Web 版だけの要素（撮影・テスト用の window.__game など）をファイルから取り除く。
// 非表示にするだけだと「審査で見えない機能」が入ったままになるため
const app = process.argv.includes('--app');
if (app) {
  const strip = (file, marker) => {
    const f = path.join(out, file);
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    const kept = lines.filter(l => !l.includes(marker));
    if (kept.length === lines.length) throw new Error(`${marker} not found in ${file}`);
    fs.writeFileSync(f, kept.join('\n'));
  };
  strip('src/main.js', '@web-only');
  strip('index.html', '@web-only'); // Google Play へのリンク（アプリ内には入れない）
}
console.log(`built web assets into www/ (${app ? 'app' : 'web'}, ads: ${mode}, version: ${version})`);
