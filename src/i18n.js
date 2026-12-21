// i18n: 画面の文言はすべて src/lang/<言語>.js にある（コードには直接書かない）
// 言語の決め方: URL の ?lang= → 前回選んだ言語 → 端末の言語 → 英語
import ja from './lang/ja.js';
import en from './lang/en.js';
import es from './lang/es.js';
import ptBR from './lang/pt-BR.js';
import de from './lang/de.js';
import fr from './lang/fr.js';
import it from './lang/it.js';
import ko from './lang/ko.js';
import zhTW from './lang/zh-TW.js';
import id from './lang/id.js';
import ru from './lang/ru.js';
import vi from './lang/vi.js';
import tr from './lang/tr.js';
import th from './lang/th.js';
import ar from './lang/ar.js';

const DICTS = { ja, en, es, 'pt-BR': ptBR, de, fr, it, ko, 'zh-TW': zhTW, id, ru, vi, tr, th, ar };
// 言語メニューに出す名前（その言語自身の表記）
export const LANGS = [
  ['ja', '日本語'], ['en', 'English'], ['es', 'Español'], ['pt-BR', 'Português (Brasil)'], ['de', 'Deutsch'],
  ['fr', 'Français'], ['it', 'Italiano'], ['ko', '한국어'], ['zh-TW', '繁體中文'], ['id', 'Bahasa Indonesia'],
  ['ru', 'Русский'], ['vi', 'Tiếng Việt'], ['tr', 'Türkçe'], ['th', 'ไทย'], ['ar', 'العربية'],
];
const RTL = new Set(['ar']);
const KEY = 'londonTopDeck.lang';

// "pt-PT" → pt-BR, "zh-Hant-HK" → zh-TW, "in" (old Android code for Indonesian) → id …
export function matchLang(code) {
  if (!code) return null;
  const c = String(code).trim().replace('_', '-').toLowerCase();
  const exact = Object.keys(DICTS).find(k => k.toLowerCase() === c);
  if (exact) return exact;
  const base = c.split('-')[0];
  if (base === 'pt') return 'pt-BR';
  if (base === 'zh') return 'zh-TW'; // 繁體のみ用意（簡体字の端末にも一番近い表記として）
  if (base === 'in') return 'id';
  return DICTS[base] ? base : null;
}
function initialLang() {
  try { const q = matchLang(new URLSearchParams(location.search).get('lang')); if (q) return q; } catch { }
  try { const s = matchLang(localStorage.getItem(KEY)); if (s) return s; } catch { }
  for (const l of (navigator.languages?.length ? navigator.languages : [navigator.language])) { const m = matchLang(l); if (m) return m; }
  return 'en';
}
export let lang = initialLang();
const listeners = [];
function applyDoc() { const h = document.documentElement; h.lang = lang; h.dir = RTL.has(lang) ? 'rtl' : 'ltr'; }
export function setLang(l) {
  lang = matchLang(l) || 'en';
  try { localStorage.setItem(KEY, lang); } catch { }
  applyDoc(); applyStatic(); listeners.forEach(f => f(lang));
}
export function onLang(f) { listeners.push(f); }

// touch devices / the Android app: use the ".touch" variant of a message when there is one
let touchMode = false;
export function setTouchMode(on) { touchMode = on; }
function look(key) {
  const d = DICTS[lang] || en;
  if (touchMode) { const v = d[key + '.touch'] ?? en[key + '.touch']; if (v != null) return v; }
  return d[key] ?? en[key];
}
export function has(key) { return (DICTS[lang] || en)[key] != null; }
export function t(key, vars = {}) {
  let s = look(key); if (s == null) return key;
  for (const [k, v] of Object.entries(vars)) s = s.split('{' + k + '}').join(v);
  return s;
}
// data helpers (stage / bus / landmark / stop text lives in the language files)
export const stageName = s => t(`stage.${s.id}.name`);
export const stageSub = s => t(`stage.${s.id}.subtitle`);
export const busName = b => t(`bus.${b.id}.name`);
export const busDesc = b => t(`bus.${b.id}.desc`);
export const unlockText = u => u ? (u.stage ? t('unlock.stage', { n: u.stage }) : t('unlock.stars', { n: u.stars })) : '';
export const lmName = l => t(`lm.${l.fn}.name`);
export const lmDesc = l => t(`lm.${l.fn}.desc`);
export const lmNameEn = l => en[`lm.${l.fn}.name`];
// local name of a stop shown under the (English) sign name; empty when the language reads the English sign as is
export const stopLocal = name => { const v = (DICTS[lang] || en)['stop.' + name]; return v && v !== name ? v : ''; };

export function applyStatic() {
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
}
applyDoc();
