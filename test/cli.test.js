// eigyo コマンド
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/eigyo.js', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8' });

const dir = mkdtempSync(join(tmpdir(), 'eigyo-cli-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const config = join(dir, 'shop.json');
writeFileSync(config, JSON.stringify({
  name: 'サンプル食堂',
  weekly: { tue: '11:00-20:00', wed: '11:00-20:00', thu: '11:00-20:00', fri: '11:00-20:00', sat: '11:00-20:00', sun: '11:00-20:00' },
  closedDays: ['mon'],
  special: [{ date: '2026-12-31', closed: true, note: '大晦日' }],
  jsonld: { type: 'Restaurant', url: 'https://example.com', address: '埼玉県入間市' },
}));
const mjs = join(dir, 'shop.mjs');
writeFileSync(mjs, "export default { weekly: { mon: '9:00-12:00' } };");

test('--help', () => {
  const r = run('--help');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /使い方: eigyo/);
});

test('parse: 文章を設定にする。読めない部分があれば終了コード2', () => {
  const ok = run('parse', '平日 9:00〜18:00 土日祝休み');
  assert.equal(ok.status, 0);
  assert.deepEqual(JSON.parse(ok.stdout).closedDays, ['sat', 'sun']);
  const ng = run('parse', '9:00〜18:00 駐車場あり');
  assert.equal(ng.status, 2);
  assert.match(ng.stderr, /読み取れなかった部分: 駐車場あり/);
});

test('check: 営業時間の表と定休日', () => {
  const r = run('check', config);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^月 {3}定休日$/m);
  assert.match(r.stdout, /定休日：月曜日/);
  assert.match(run('check', config, '--locale', 'en').stdout, /Closed: Mondays/);
});

test('status: --at の日時で判定（オフセット必須）', () => {
  assert.equal(run('status', config, '--at', '2026-12-01T12:00+09:00').stdout, '営業中（20:00まで）\n');
  assert.equal(run('status', config, '--at', '2026-12-31T03:00:00Z').stdout,
    '本日は休業（大晦日）です\n次回営業：1月1日(金) 11:00〜\n');
  const bad = run('status', config, '--at', '2026-12-01T12:00');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /オフセット/);
});

test('jsonld: 設定ファイルの jsonld キーと --from / --days', () => {
  const ld = JSON.parse(run('jsonld', config, '--from', '2026-12-28', '--days', '7').stdout);
  assert.equal(ld['@type'], 'Restaurant');
  assert.equal(ld.address, '埼玉県入間市');
  assert.ok(ld.openingHoursSpecification.some((s) => s.validFrom === '2026-12-31'));
  assert.equal('jsonld' in ld, false);
  const tag = run('jsonld', config, '--script', '--days', '1').stdout;
  assert.match(tag, /^<script type="application\/ld\+json">/);
  assert.equal(run('jsonld', config, '--days', '-1').status, 1);
});

test('calendar: 休業日に x', () => {
  const out = run('calendar', config, '2026-12').stdout;
  assert.match(out, /^2026年12月$/m);
  assert.match(out, /x31/);
  assert.match(out, /2026-12-31 {2}休業 \/ 大晦日/);
});

test('.mjs の設定ファイルも読める', () => {
  assert.match(execFileSync(process.execPath, [BIN, 'check', mjs], { encoding: 'utf8' }), /月 {3}9:00〜12:00/);
});

test('holidays', () => {
  const out = run('holidays', '2027').stdout.trim().split('\n');
  assert.equal(out[0], '2027-01-01  元日');
  assert.equal(run('holidays', '2027', '--locale', 'en').stdout.split('\n')[0], "2027-01-01  New Year's Day");
});

test('間違った使い方は終了コード1と説明', () => {
  assert.equal(run('nope').status, 1);
  assert.match(run('nope').stderr, /知らないコマンド/);
  assert.match(run('status').stderr, /設定ファイルを指定/);
  assert.match(run('status', join(dir, 'missing.json')).stderr, /設定ファイルが読めません/);
});

test('npm の bin と同じくシンボリックリンク経由でも動く', () => {
  const link = join(dir, 'eigyo-link');
  symlinkSync(BIN, link);
  const r = spawnSync(process.execPath, [link, 'holidays', '2027'], { encoding: 'utf8' });
  assert.match(r.stdout, /^2027-01-01 {2}元日/);
});

test('BOM 付きの JSON も読める', () => {
  const bom = join(dir, 'bom.json');
  writeFileSync(bom, `\uFEFF${JSON.stringify({ weekly: { mon: '9:00-12:00' } })}`);
  assert.equal(run('check', bom).status, 0);
});

test('calendar --locale en は英語の祝日名と noteEn', () => {
  const en = join(dir, 'en.json');
  writeFileSync(en, JSON.stringify({ weekly: { tue: '9:00-17:00' }, special: [{ date: '2026-11-10', note: '棚卸し', noteEn: 'stocktaking' }] }));
  const out = run('calendar', en, '2026-11', '--locale', 'en').stdout;
  assert.match(out, /2026-11-03 {2}Culture Day$/m);
  assert.match(out, /2026-11-10 {2}closed \/ stocktaking/);
  assert.equal(/[\u3040-\u30ff\u4e00-\u9fff]/.test(out), false);
});
