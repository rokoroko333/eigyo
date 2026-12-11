// <eigyo-hours> カスタム要素。ブラウザがなくても試せるよう、必要な分だけの小さな DOM を用意する
import { test } from 'node:test';
import assert from 'node:assert/strict';

class FakeNode {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attrs = new Map();
    this.dataset = {};
    this.textContent = '';
    this.className = '';
    this.parent = null;
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(c)); }
  replaceChildren(...cs) { this.children = []; this.append(...cs); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  querySelector(sel) {
    const m = /^script\[type="(.+)"\]$/.exec(sel);
    return this.children.find((c) => c.tagName === 'SCRIPT' && c.type === m?.[1]) ?? null;
  }
  get text() {
    return this.textContent + this.children.map((c) => c.text).join('');
  }
  find(cls) {
    if (this.className === cls) return this;
    for (const c of this.children) { const r = c.find(cls); if (r) return r; }
    return null;
  }
}

const registry = new Map();
globalThis.HTMLElement = class extends FakeNode { constructor() { super('eigyo-hours'); this.isConnected = false; } };
globalThis.customElements = { get: (n) => registry.get(n), define: (n, c) => registry.set(n, c) };
globalThis.document = { createElement: (t) => new FakeNode(t), head: new FakeNode('head') };
// 子要素が後から入るのを知らせる、最小限の MutationObserver
const observers = new Set();
globalThis.MutationObserver = class {
  constructor(cb) { this.cb = cb; }
  observe() { observers.add(this); }
  disconnect() { observers.delete(this); }
};
const notifyMutations = () => [...observers].forEach((o) => o.cb([]));

const { businessFromSource, viewModel, EigyoHoursElement } = await import('../src/element.js');
const jst = (s) => new Date(`${s}+09:00`);

function jsonScript(json) {
  const s = new FakeNode('script');
  s.type = 'application/json';
  s.textContent = json;
  return s;
}

/** ブラウザがアップグレードするときと同じ順（属性ごとに attributeChangedCallback → connectedCallback）で置く */
function mount({ attrs = {}, json } = {}) {
  const el = new (registry.get('eigyo-hours'))();
  if (json) el.appendChild(jsonScript(json));
  el.isConnected = true;
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
    if (EigyoHoursElement.observedAttributes.includes(k)) el.attributeChangedCallback(k, null, v);
  }
  el.connectedCallback();
  return el;
}

test('読み込むと <eigyo-hours> が登録される', () => {
  assert.equal(registry.get('eigyo-hours'), EigyoHoursElement);
});

test('文章からでも JSON からでも店舗情報を作れる（JSON を優先）', () => {
  const a = businessFromSource({ text: '平日 10:00〜19:00 水曜定休' });
  assert.equal(a.business.weekly.mon[0].start, 600);
  assert.equal(a.business.closedDays[0].raw, 'wed');
  const b = businessFromSource({ text: '平日 10:00〜19:00', json: '{"weekly":{"sat":"9:00-12:00"},"jsonld":{"type":"Store"}}' });
  assert.equal(b.business.weekly.mon.length, 0); // JSON の weekly が勝つ
  assert.equal(b.business.weekly.sat[0].start, 540);
  assert.deepEqual(b.jsonld, { type: 'Store' });
  assert.match(businessFromSource({ text: '10:00〜18:00 TEL 04-0000-0000' }).warnings.at(-1), /読み取れなかった部分/);
  assert.throws(() => businessFromSource({ json: '{' }), /JSON が読めません/);
  assert.throws(() => businessFromSource({ json: '[1]' }), /オブジェクト/);
});

test('表示内容は日本語と英語で作れる', () => {
  const { business } = businessFromSource({ text: '11:00〜20:00 火曜定休' });
  const ja = viewModel(business, { at: jst('2026-12-01T12:00:00') });
  assert.equal(ja.label, '本日は定休日です');
  assert.equal(ja.nextLabel, '次回営業：12月2日(水) 11:00〜');
  assert.equal(ja.rows[1].text, '定休日');
  assert.equal(ja.closedText, '火曜日');
  const en = viewModel(business, { at: jst('2026-12-02T12:00:00'), locale: 'en' });
  assert.equal(en.label, 'Open until 20:00');
  assert.equal(en.closedText, 'Tuesdays');
});

test('要素を置くと、営業状況・表・定休日が中に描かれる', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: jst('2026-12-02T12:00:00').getTime() });
  const el = mount({ attrs: { text: '11:00〜20:00 火曜定休' } });
  const status = el.find('eigyo-status');
  assert.equal(status.textContent, '営業中（20:00まで）');
  assert.equal(status.dataset.open, 'true');
  assert.equal(el.find('eigyo-table').children[0].children.length, 7);
  assert.equal(el.find('eigyo-closed').textContent, '定休日：火曜日');
  // 時間が進むと表示も変わる
  t.mock.timers.tick(9 * 3600_000);
  assert.equal(el.find('eigyo-status').textContent, '本日の営業は終了しました');
  el.disconnectedCallback();
});

test('show で表示する部品を選べる・locale="en"', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: jst('2026-12-01T12:00:00').getTime() });
  const el = mount({ attrs: { text: '11:00〜20:00 火曜定休', show: 'status next', locale: 'en' } });
  assert.deepEqual(el.children.map((c) => c.className), ['eigyo-status', 'eigyo-next']);
  assert.equal(el.children[1].textContent, 'Next open: Wed, Dec 2, 11:00');
  el.disconnectedCallback();
});

test('jsonld を書くと <head> に構造化データを入れ、外すと消す', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: jst('2026-12-01T12:00:00').getTime() });
  const json = JSON.stringify({
    name: 'サンプル</script>電気', weekly: { mon: '9:00-18:00' },
    jsonld: { type: 'Electrician', address: '埼玉県入間市', days: 1 },
  });
  const el = mount({ json });
  const node = document.head.children.at(-1);
  assert.equal(node.type, 'application/ld+json');
  const ld = JSON.parse(node.textContent);
  assert.equal(ld['@type'], 'Electrician');
  assert.equal(ld.name, 'サンプル</script>電気');
  assert.equal(node.textContent.includes('</script>'), false);
  el.disconnectedCallback();
  assert.equal(document.head.children.includes(node), false);
});

test('設定が読めないときは、エラーの文言を出す', (t) => {
  t.mock.method(console, 'error', () => {});
  const el = mount({ json: '{ weekly: ' });
  assert.equal(el.children[0].className, 'eigyo-error');
  el.disconnectedCallback();
});

test('JSON と show / locale を一緒に書いても、アップグレード時に設定が消えない', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: jst('2026-12-01T12:00:00').getTime() });
  const el = mount({
    attrs: { show: 'status next', locale: 'en' },
    json: '{ "weekly": { "tue": "10:00-18:00" } }',
  });
  assert.equal(el.find('eigyo-status').textContent, 'Open until 18:00');
  // あとから属性を変えると描き直す
  el.setAttribute('locale', 'ja');
  el.attributeChangedCallback('locale', 'en', 'ja');
  assert.equal(el.find('eigyo-status').textContent, '営業中（18:00まで）');
  el.disconnectedCallback();
});

test('中の <script> が後から入っても読み込む', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: jst('2026-12-01T12:00:00').getTime() });
  const el = mount();
  assert.equal(el.children.length, 0); // まだ何も描かない
  el.appendChild(jsonScript('{ "weekly": { "tue": "10:00-18:00" } }'));
  notifyMutations();
  assert.equal(el.find('eigyo-status').textContent, '営業中（18:00まで）');
  assert.equal(observers.size, 0);
  el.disconnectedCallback();
});

test('付け外ししても構造化データは1つだけ', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: jst('2026-12-01T12:00:00').getTime() });
  const before = document.head.children.length;
  const el = mount({ json: '{ "weekly": { "tue": "10:00-18:00" }, "jsonld": { "name": "x", "address": "y", "days": 1 } }' });
  el.disconnectedCallback();
  el.connectedCallback();
  assert.equal(document.head.children.length, before + 1);
  assert.equal(el.find('eigyo-status').textContent, '営業中（18:00まで）');
  el.disconnectedCallback();
  assert.equal(document.head.children.length, before);
});

test('text 属性の注意は1回だけ出す', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: jst('2026-12-01T12:00:00').getTime() });
  const warn = t.mock.method(console, 'warn', () => {});
  const el = mount({ attrs: { text: '10:00〜18:00 駐車場あり' } });
  assert.equal(warn.mock.callCount(), 1);
  el.disconnectedCallback();
});
