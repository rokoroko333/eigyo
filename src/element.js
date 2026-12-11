// <eigyo-hours> カスタム要素。ビルドの仕組みがないサイト（WordPress のカスタムHTML など）に貼るだけで使えます。
//
//   <script type="module" src="https://cdn.jsdelivr.net/npm/eigyo@0.2.0/src/element.js"></script>
//
//   <!-- いま書いてある営業時間の文章をそのまま使う -->
//   <eigyo-hours text="平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休"></eigyo-hours>
//
//   <!-- 設定を JSON で書く（jsonld を書くと構造化データも <head> に入れます） -->
//   <eigyo-hours show="status table closed">
//     <script type="application/json">{ "weekly": { "mon": "10:00-18:00" }, "closedDays": ["wed"] }</script>
//   </eigyo-hours>
//
// 属性
// - text:   営業時間の文章（parseHoursText で読み取ります）
// - locale: "ja"（既定）| "en"
// - show:   表示する部品。"status"（営業中など）"next"（次回営業）"table"（営業時間の表）"closed"（定休日）
//           を空白区切りで。既定は "status next table closed"
// 中身はサイトの CSS で見た目を変えられるよう、Shadow DOM を使わず class 付きの要素で出します。

import { defineBusiness } from './business.js';
import { describeStatus, weeklyTable, formatClosedDays } from './format.js';
import { toJsonLdScript } from './jsonld.js';
import { parseHoursText } from './parse-text.js';

const PARTS = ['status', 'next', 'table', 'closed'];

/**
 * 要素の属性と JSON から店舗情報を作る（DOM に依存しない部分）。
 * @param {{ text?: string|null, json?: string|null }} source
 * @returns {{ business: import('../index').Business, jsonld: object|null, warnings: string[] }}
 */
export function businessFromSource({ text, json }) {
  let config = {};
  let jsonld = null;
  const warnings = [];
  if (json && json.trim()) {
    let parsed;
    try {
      parsed = JSON.parse(json);
    } catch (e) {
      throw new TypeError(`<eigyo-hours> の JSON が読めません: ${e.message}`);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new TypeError('<eigyo-hours> の JSON はオブジェクト（{ … }）で書いてください');
    }
    ({ jsonld = null, ...config } = parsed);
  }
  if (text && text.trim()) {
    const r = parseHoursText(text);
    warnings.push(...r.warnings);
    if (r.unparsed.length) warnings.push(`読み取れなかった部分: ${r.unparsed.join(' / ')}`);
    config = { ...r.config, ...config }; // JSON に書いた項目を優先
  }
  return { business: defineBusiness(config), jsonld, warnings };
}

/**
 * 表示する内容（DOM に依存しない部分）。
 * @returns {{ open: boolean, label: string, nextLabel: string|null, rows: ReturnType<typeof weeklyTable>, closedText: string }}
 */
export function viewModel(business, { locale = 'ja', at = new Date() } = {}) {
  const { label, nextLabel, status } = describeStatus(business, at, { locale });
  return {
    open: status.open,
    label,
    nextLabel,
    rows: weeklyTable(business, { locale, date: status.now.date }),
    closedText: formatClosedDays(business, { locale, date: status.now.date }),
  };
}

function parseShow(value) {
  if (value == null) return new Set(PARTS);
  return new Set(value.split(/\s+/).filter((p) => PARTS.includes(p)));
}

const Base = globalThis.HTMLElement ?? class {};

export class EigyoHoursElement extends Base {
  static get observedAttributes() { return ['text', 'locale', 'show']; }

  connectedCallback() {
    this.initialized = true;
    if (this.configJson == null && !this.hasAttribute('text')) {
      const script = this.querySelector('script[type="application/json"]');
      if (!script) {
        // 中の <script> がまだ読み込まれていない（async の読み込み・フレームワークが後から子要素を入れる）
        this.waitForConfig();
        return;
      }
    }
    this.start();
  }

  /** 設定の <script> が入るのを待つ */
  waitForConfig() {
    if (this.observer || typeof MutationObserver === 'undefined') {
      if (!this.observer) this.start(); // 待てない環境ではそのまま（設定なし）で描く
      return;
    }
    this.observer = new MutationObserver(() => {
      if (!this.querySelector('script[type="application/json"]')) return;
      this.observer.disconnect();
      this.observer = undefined;
      if (this.isConnected) this.start();
    });
    this.observer.observe(this, { childList: true, subtree: true, characterData: true });
  }

  start() {
    const script = this.querySelector('script[type="application/json"]');
    this.configJson ??= script?.textContent ?? null;
    this.load();
    this.render();
    // 1分ごとに表示を更新（分の変わり目に合わせる）
    clearTimeout(this.timer);
    const delay = () => 60_000 - (Date.now() % 60_000) + 50;
    const tick = () => {
      this.render();
      this.timer = setTimeout(tick, delay());
    };
    this.timer = setTimeout(tick, delay());
  }

  disconnectedCallback() {
    this.initialized = false;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.observer?.disconnect();
    this.observer = undefined;
    this.jsonLdNode?.remove();
    this.jsonLdNode = undefined;
  }

  attributeChangedCallback(name, oldValue, newValue) {
    // 要素がページに入る前（アップグレード時）の呼び出しは無視する。connectedCallback で読み込む
    if (!this.initialized || !this.isConnected || oldValue === newValue || this.business === undefined) return;
    if (name === 'text') this.load();
    this.render();
  }

  load() {
    try {
      const { business, jsonld, warnings } = businessFromSource({ text: this.getAttribute('text'), json: this.configJson });
      this.business = business;
      this.error = null;
      for (const w of warnings) console.warn(`[eigyo] ${w}`);
      this.updateJsonLd(jsonld);
    } catch (e) {
      this.business = null;
      this.error = e;
      console.error(e);
    }
  }

  updateJsonLd(options) {
    this.jsonLdNode?.remove();
    this.jsonLdNode = undefined;
    if (!options || typeof document === 'undefined') return;
    const html = toJsonLdScript(this.business, options);
    const node = document.createElement('script');
    node.type = 'application/ld+json';
    // toJsonLdScript は <script> タグごと返すので中身だけ取り出す
    node.textContent = html.slice(html.indexOf('>') + 1, html.lastIndexOf('<'));
    document.head.appendChild(node);
    this.jsonLdNode = node;
  }

  render() {
    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      return node;
    };
    if (!this.business) {
      this.replaceChildren(el('p', 'eigyo-error', this.getAttribute('locale') === 'en'
        ? 'Could not read the business hours.'
        : '営業時間を読み込めませんでした。'));
      return;
    }
    const locale = this.getAttribute('locale') === 'en' ? 'en' : 'ja';
    const show = parseShow(this.getAttribute('show'));
    const vm = viewModel(this.business, { locale });
    const children = [];
    if (show.has('status')) {
      const p = el('p', 'eigyo-status', vm.label);
      p.dataset.open = String(vm.open);
      p.setAttribute('role', 'status');
      children.push(p);
    }
    if (show.has('next') && vm.nextLabel) children.push(el('p', 'eigyo-next', vm.nextLabel));
    if (show.has('table')) {
      const table = el('table', 'eigyo-table');
      const tbody = el('tbody');
      for (const row of vm.rows) {
        const tr = el('tr');
        tr.dataset.open = String(row.open);
        const th = el('th', null, row.label);
        th.setAttribute('scope', 'row');
        const td = el('td', null, row.text);
        if (row.note) td.appendChild(el('small', 'eigyo-note', `（${row.note}）`));
        tr.append(th, td);
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      children.push(table);
    }
    if (show.has('closed')) {
      children.push(el('p', 'eigyo-closed', `${locale === 'en' ? 'Closed: ' : '定休日：'}${vm.closedText}`));
    }
    this.replaceChildren(...children);
  }
}

/** カスタム要素を登録する（読み込むだけで <eigyo-hours> として登録されます） */
export function defineElement(tagName = 'eigyo-hours') {
  const registry = globalThis.customElements;
  if (!registry || registry.get(tagName)) return;
  registry.define(tagName, tagName === 'eigyo-hours' ? EigyoHoursElement : class extends EigyoHoursElement {});
}

defineElement();
