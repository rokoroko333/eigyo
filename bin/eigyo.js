#!/usr/bin/env node
// eigyo コマンド。設定ファイル（JSON か、設定を export default する .js/.mjs）から
// 構造化データ・営業状況・営業カレンダーを出力します。

import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  defineBusiness, describeStatus, weeklyTable, formatClosedDays, toJsonLd, toJsonLdScript, calendarWeeks,
  getHolidays, parseHoursText, HOLIDAY_NAMES_EN,
} from '../src/index.js';

const HELP = `使い方: eigyo <コマンド> [引数] [オプション]

コマンド
  parse "<営業時間の文章>"        文章を設定（JSON）に変換する。注意は標準エラーに出ます
  check <設定ファイル>            設定を確かめ、営業時間の表と定休日を表示する
  status <設定ファイル>           いまの営業状況（--at で日時を指定）
  jsonld <設定ファイル>           構造化データ（JSON-LD）を出力する（--script で <script> タグ）
  calendar <設定ファイル> [YYYY-MM]  営業カレンダー（既定は今月）
  holidays [年]                   祝日の一覧

オプション
  --locale ja|en       表示の言語（既定 ja）
  --at <日時>          status の日時。例: 2026-12-01T10:30+09:00（オフセット必須）
  --from YYYY-MM-DD    jsonld で特別な日を出し始める日（既定は今日）
  --days <日数>        jsonld で特別な日を何日分出すか（既定 60）
  --script             jsonld を <script type="application/ld+json"> タグで出力
  -h, --help           この説明

設定ファイルは defineBusiness() に渡す設定です。"jsonld" キーに toJsonLd() のオプション
（type, url, telephone, address など）を書けます。

  { "name": "サンプルカフェ", "weekly": { "mon": "10:00-18:00" }, "closedDays": ["wed"],
    "jsonld": { "type": "CafeOrCoffeeShop", "url": "https://example.com", "address": "埼玉県入間市" } }
`;

class UsageError extends Error {}

async function loadConfig(file) {
  if (!file) throw new UsageError('設定ファイルを指定してください');
  const path = resolve(file);
  let raw;
  if (/\.(m?js|cjs)$/.test(path)) {
    const mod = await import(pathToFileURL(path).href);
    raw = mod.default ?? mod.config;
  } else {
    try {
      raw = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')); // Windows のメモ帳などの BOM を外す
    } catch (e) {
      throw new UsageError(`設定ファイルが読めません（${file}）: ${e.message}`);
    }
  }
  if (!raw || typeof raw !== 'object') throw new UsageError(`設定ファイルの中身が正しくありません: ${file}`);
  const { jsonld = {}, ...config } = raw;
  return { business: defineBusiness(config), jsonld };
}

function parseAt(value) {
  if (value == null) return new Date();
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(value)) {
    throw new UsageError(`--at にはオフセットを付けてください（例: 2026-12-01T10:30+09:00）: ${value}`);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new UsageError(`--at の日時が正しくありません: ${value}`);
  return d;
}

function todayIn(timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function printCalendar(business, ym, locale, out) {
  const [y, m] = (ym ?? todayIn(business.timeZone).slice(0, 7)).split('-').map(Number);
  if (!y || !m) throw new UsageError(`年月は YYYY-MM で指定してください: ${ym}`);
  const en = locale === 'en';
  out(en ? `${y}-${String(m).padStart(2, '0')}` : `${y}年${m}月`);
  // 1マス4桁（曜日は全角なので "  日"、日付は "x 2 " のように記号＋2桁＋空白）
  out((en ? ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] : ['日', '月', '火', '水', '木', '金', '土']).map((w) => `  ${w}`).join(''));
  const marks = [];
  for (const week of calendarWeeks(business, y, m)) {
    out(week.map((d) => {
      if (!d) return '    ';
      if (!d.open || d.reason === 'special' || d.holidayName) marks.push(d);
      const mark = !d.open ? 'x' : d.reason === 'special' ? '*' : ' ';
      return ` ${mark}${String(d.day).padStart(2)}`;
    }).join(''));
  }
  out(en ? 'x = closed, * = special hours' : 'x = 休業、* = いつもと違う営業時間');
  out('');
  for (const d of marks) {
    const what = en
      ? [d.holidayName && (HOLIDAY_NAMES_EN[d.holidayName] ?? d.holidayName), d.open ? null : 'closed', d.noteEn].filter(Boolean).join(' / ')
      : [d.holidayName, d.open ? null : '休業', d.note].filter(Boolean).join(' / ');
    out(`  ${d.date}  ${what}`);
  }
}

export async function main(argv, { out = console.log, err = console.error } = {}) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      locale: { type: 'string', default: 'ja' },
      at: { type: 'string' },
      from: { type: 'string' },
      days: { type: 'string' },
      script: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const [command, ...args] = positionals;
  const locale = values.locale;
  if (!['ja', 'en'].includes(locale)) throw new UsageError(`--locale は ja か en です: ${locale}`);
  if (values.help || !command) { out(HELP); return 0; }

  switch (command) {
    case 'parse': {
      const text = args.join(' ');
      if (!text.trim()) throw new UsageError('変換する文章を指定してください（例: eigyo parse "平日 9:00〜18:00 土日祝休み"）');
      const { config, warnings, unparsed } = parseHoursText(text);
      out(JSON.stringify(config, null, 2));
      for (const w of warnings) err(`注意: ${w}`);
      if (unparsed.length) err(`読み取れなかった部分: ${unparsed.join(' / ')}`);
      return unparsed.length ? 2 : 0;
    }
    case 'check': {
      const { business } = await loadConfig(args[0]);
      for (const row of weeklyTable(business, { locale })) {
        out(`${row.label.padEnd(4)}${row.text}${row.note ? `（${row.note}）` : ''}`);
      }
      out(`${locale === 'en' ? 'Closed: ' : '定休日：'}${formatClosedDays(business, { locale })}`);
      return 0;
    }
    case 'status': {
      const { business } = await loadConfig(args[0]);
      const { label, nextLabel } = describeStatus(business, parseAt(values.at), { locale });
      out(label);
      if (nextLabel) out(nextLabel);
      return 0;
    }
    case 'jsonld': {
      const { business, jsonld } = await loadConfig(args[0]);
      const days = values.days == null ? undefined : Number(values.days);
      if (days !== undefined && (!Number.isInteger(days) || days < 0)) throw new UsageError(`--days は0以上の整数です: ${values.days}`);
      const options = { ...jsonld, ...(values.from ? { from: values.from } : {}), ...(days !== undefined ? { days } : {}) };
      out(values.script
        ? toJsonLdScript(business, { ...options, pretty: true })
        : JSON.stringify(toJsonLd(business, options), null, 2));
      return 0;
    }
    case 'calendar': {
      const { business } = await loadConfig(args[0]);
      printCalendar(business, args[1], locale, out);
      return 0;
    }
    case 'holidays': {
      const year = args[0] ? Number(args[0]) : Number(todayIn('Asia/Tokyo').slice(0, 4));
      for (const h of getHolidays(year, { locale })) out(`${h.date}  ${h.name}`);
      return 0;
    }
    default:
      throw new UsageError(`知らないコマンドです: ${command}（eigyo --help で一覧）`);
  }
}

// npx や npm の bin はシンボリックリンク経由で実行されるので、実体のパスで比べる
function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}
const isMain = isMainModule();
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (e) => {
      console.error(e instanceof UsageError || e instanceof TypeError || e instanceof RangeError ? `eigyo: ${e.message}` : e);
      process.exitCode = 1;
    },
  );
}
