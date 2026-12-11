import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHoursText } from '../src/parse-text.js';
import { defineBusiness } from '../src/business.js';

const ALL = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];
/** 曜日の一覧と営業時間から weekly を作る */
const week = (days, hours) => Object.fromEntries(days.map((d) => [d, hours]));
const allBut = (...ex) => ALL.filter((d) => !ex.includes(d));

/**
 * 変換して config を比べる。
 * validate: defineBusiness() に通るかも確かめる
 */
function check(text, expected, { warnings = 0, unparsed = [], validate = true } = {}) {
  const r = parseHoursText(text);
  assert.deepEqual(r.config, expected, `config: ${text}`);
  if (typeof warnings === 'number') assert.equal(r.warnings.length, warnings, `warnings: ${JSON.stringify(r.warnings)}`);
  else for (const re of warnings) assert.ok(r.warnings.some((w) => re.test(w)), `warning ${re} がありません: ${JSON.stringify(r.warnings)}`);
  assert.deepEqual(r.unparsed, unparsed, `unparsed: ${text}`);
  if (validate) assert.doesNotThrow(() => defineBusiness(r.config), `defineBusiness: ${text}`);
  return r;
}

// ---- 基本 -----------------------------------------------------------------

test('営業時間＋定休日（日曜・祝日）', () => {
  check('営業時間 9:00〜18:00 定休日 日曜・祝日', {
    weekly: week(allBut('sun'), '9:00-18:00'),
    closedDays: ['sun'],
    onHoliday: 'closed',
  });
});

test('平日・土日祝で時間が違う＋水曜定休 → 祝日は日曜と同じ', () => {
  check('平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休', {
    weekly: { ...week(['mon', 'tue', 'thu', 'fri'], '10:00-19:00'), ...week(['sat', 'sun'], '10:00-18:00') },
    closedDays: ['wed'],
    onHoliday: 'sunday',
  });
});

test('飲食店: 昼夜の2部制・各部のラストオーダー・振替定休', () => {
  const both = ['11:30-14:00 LO13:30', '17:00-22:00 LO21:30'];
  check('11:30〜14:00（L.O.13:30）、17:00〜22:00（L.O.21:30） 月曜定休（祝日の場合は翌日）', {
    weekly: week(ALL, both),
    closedDays: ['mon'],
    closedDayOnHoliday: 'next-day',
  }, { warnings: [/祝日で営業する日の営業時間/] });
});

test('クリニック: 午前・午後の診療と休診日', () => {
  check('月〜金 9:00〜12:00 15:00〜18:00、土 9:00〜12:00、休診日：木・日・祝', {
    weekly: { ...week(['mon', 'tue', 'wed', 'fri'], ['9:00-12:00', '15:00-18:00']), sat: '9:00-12:00' },
    closedDays: ['thu', 'sun'],
    onHoliday: 'closed',
  });
});

test('全角数字と「翌」の深夜営業', () => {
  check('１８：００〜翌２：００ 日曜定休', {
    weekly: week(allBut('sun'), '18:00-26:00'),
    closedDays: ['sun'],
  });
});

test('午前・午後の表記、最終受付、第2・第4火曜', () => {
  const r = check('午前10時〜午後7時（最終受付6時半） 第2・第4火曜日休み', {
    weekly: week(ALL, '10:00-19:00 LO18:30'),
    closedDays: ['2nd-tue', '4th-tue'],
  }, { warnings: [/最終受付/] });
  assert.equal(r.warnings.length, 1);
});

test('年中無休・24時間営業', () => {
  check('年中無休 24時間営業', { weekly: week(ALL, '0:00-24:00') });
});

test('年中無休だけでは営業時間がないので警告', () => {
  check('年中無休', {}, { warnings: [/年中無休/] });
});

test('不定休は設定できないので警告', () => {
  const r = check('不定休', {}, { warnings: [/"不定休" は自動では設定できません。special に休業日を書いてください/, /営業時間/] });
  assert.equal(r.warnings.length, 2);
});

test('空文字・意味のない文字列', () => {
  assert.deepEqual(parseHoursText(''), { config: {}, warnings: [], unparsed: [] });
  assert.deepEqual(parseHoursText('   \n '), { config: {}, warnings: [], unparsed: [] });
  check('こんにちは世界', {}, { warnings: 1, unparsed: ['こんにちは世界'] });
});

test('文字列以外は TypeError', () => {
  assert.throws(() => parseHoursText(null), TypeError);
  assert.throws(() => parseHoursText(123), TypeError);
  assert.throws(() => parseHoursText('9:00〜18:00', 'x'), TypeError);
});

// ---- 時刻の書き方 -----------------------------------------------------------

test('「から」「まで」「時」の書き方', () => {
  check('月曜日から金曜日 9時から18時まで', { weekly: week(WEEKDAYS, '9:00-18:00') });
});

test('「時半」「時30分」', () => {
  check('9時半〜18時', { weekly: week(ALL, '9:30-18:00') });
  check('10時30分〜19時', { weekly: week(ALL, '10:30-19:00') });
});

test('AM/PM と【】の見出し', () => {
  check('【営業時間】AM9:00〜PM6:00【定休日】土日祝', {
    weekly: week(WEEKDAYS, '9:00-18:00'),
    closedDays: ['sat', 'sun'],
    onHoliday: 'closed',
  });
});

test('正午〜午後8時', () => {
  check('正午〜午後8時', { weekly: week(ALL, '12:00-20:00') });
});

test('いろいろなダッシュ・波線・全角スペース', () => {
  for (const text of ['10:00-18:00', '10:00〜18:00', '10:00～18:00', '10:00－18:00', '10:00–18:00', '10:00ー18:00', '１０：００　〜　１８：００']) {
    check(text, { weekly: week(ALL, '10:00-18:00') });
  }
});

test('「翌朝」「26:00」表記', () => {
  check('18時〜翌朝2時', { weekly: week(ALL, '18:00-26:00') });
  check('18:00〜26:00', { weekly: week(ALL, '18:00-26:00') });
  check('22:00〜0:00', { weekly: week(ALL, '22:00-24:00') });
});

test('「翌」のない日またぎは推測して警告', () => {
  check('18:00〜2:00', { weekly: week(ALL, '18:00-26:00') }, { warnings: [/日をまたぐ/] });
});

test('「9時〜6時」は午後の6時と推測して警告', () => {
  check('9時〜6時', { weekly: week(ALL, '9:00-18:00') }, { warnings: [/9:00〜18:00 と解釈しました/] });
  check('午後3時〜6時', { weekly: week(ALL, '15:00-18:00') }, { warnings: 1 });
});

test('半角カナのラベル', () => {
  check('ﾗﾝﾁ 11:30〜14:00', { weekly: week(ALL, '11:30-14:00') });
});

// ---- 曜日の書き方 -----------------------------------------------------------

test('月水金・火木のように並べた曜日', () => {
  check('月水金 10時〜17時、火木 13時〜20時、土日祝休み', {
    weekly: { ...week(['mon', 'wed', 'fri'], '10:00-17:00'), ...week(['tue', 'thu'], '13:00-20:00') },
    closedDays: ['sat', 'sun'],
    onHoliday: 'closed',
  });
});

test('週をまたぐ範囲「金〜月」', () => {
  check('金〜月 18:00〜26:00', { weekly: week(['fri', 'sat', 'sun', 'mon'], '18:00-26:00') });
});

test('月〜土と日・祝で時間が違う', () => {
  check('月～土 10:00～20:00、日・祝 10:00～19:00', {
    weekly: { ...week(allBut('sun'), '10:00-20:00'), sun: '10:00-19:00' },
    onHoliday: 'sunday',
  });
});

test('土曜と祝日が同じ → onHoliday: saturday', () => {
  check('土・祝 9:00〜12:00 平日 9:00〜18:00', {
    weekly: { ...week(WEEKDAYS, '9:00-18:00'), sat: '9:00-12:00' },
    onHoliday: 'saturday',
  });
});

test('祝日だけ別の時間', () => {
  check('月〜金 9:00-18:00 祝日は10:00〜15:00', {
    weekly: week(WEEKDAYS, '9:00-18:00'),
    onHoliday: '10:00-15:00',
  });
});

test('毎日', () => {
  check('毎日 11:00〜23:00', { weekly: week(ALL, '11:00-23:00') });
});

test('営業日だけを書いた行と営業時間の行', () => {
  check('営業日：月〜金\n営業時間：9:00〜18:00', { weekly: week(WEEKDAYS, '9:00-18:00') });
});

test('土日のみ営業', () => {
  check('土日のみ営業 10:00〜17:00', { weekly: week(['sat', 'sun'], '10:00-17:00') });
});

test('知らない語の中の「月」「金」は曜日とみなさない', () => {
  check('月極駐車場 料金 1000円 10:00〜18:00', {
    weekly: week(ALL, '10:00-18:00'),
  }, { unparsed: ['月極駐車場 料金 1000円'] });
});

// ---- 一部の曜日だけ違う ---------------------------------------------------

test('（土日は18:00まで）→ 終了時刻だけ変える', () => {
  check('10:00〜19:00（土日は18:00まで）', {
    weekly: { ...week(WEEKDAYS, '10:00-19:00'), ...week(['sat', 'sun'], '10:00-18:00') },
  });
});

test('（土曜は12:00まで）＋日・祝休診', () => {
  check('9:30〜17:30（土曜は12:00まで）日・祝休診', {
    weekly: { ...week(WEEKDAYS, '9:30-17:30'), sat: '9:30-12:00' },
    closedDays: ['sun'],
    onHoliday: 'closed',
  });
});

test('（土日祝は18:00まで）→ 祝日も日曜と同じ', () => {
  check('10:00〜19:00（土日祝は18:00まで）', {
    weekly: { ...week(WEEKDAYS, '10:00-19:00'), ...week(['sat', 'sun'], '10:00-18:00') },
    onHoliday: 'sunday',
  });
});

test('日曜だけ別の時間（後から書いた曜日が優先）', () => {
  check('営業時間 10:00〜20:00 日曜 10:00〜18:00', {
    weekly: { ...week(allBut('sun'), '10:00-20:00'), sun: '10:00-18:00' },
  });
});

test('休憩時間で営業時間を分ける', () => {
  check('9:00〜18:00（休憩 12:00〜13:00）水曜定休', {
    weekly: week(allBut('wed'), ['9:00-12:00', '13:00-18:00']),
    closedDays: ['wed'],
  });
});

// ---- ランチ・ディナー -------------------------------------------------------

test('ランチ・ディナーのラベル', () => {
  check('ランチ 11:30〜14:00 / ディナー 17:00〜22:00', {
    weekly: week(ALL, ['11:30-14:00', '17:00-22:00']),
  });
});

test('ラベル付きの時間は直前の曜日に続く', () => {
  check('火〜日 ランチ 11:30〜14:00 / ディナー 17:00〜22:00 月曜定休', {
    weekly: week(allBut('mon'), ['11:30-14:00', '17:00-22:00']),
    closedDays: ['mon'],
  });
});

test('表のような改行区切り（クリニック）', () => {
  check('月〜金\n9:00〜12:00\n15:00〜18:00\n土\n9:00〜12:00\n休診日\n木曜・日曜・祝日', {
    weekly: { ...week(['mon', 'tue', 'wed', 'fri'], ['9:00-12:00', '15:00-18:00']), sat: '9:00-12:00' },
    closedDays: ['thu', 'sun'],
    onHoliday: 'closed',
  });
});

test('見出しと値が別の行', () => {
  check('営業時間\n10:00〜18:00\n定休日\n水曜日', {
    weekly: week(allBut('wed'), '10:00-18:00'),
    closedDays: ['wed'],
  });
});

// ---- ラストオーダー ---------------------------------------------------------

test('ラストオーダーは閉店の30分前 → lastOrder: 30', () => {
  check('営業時間：10:00〜20:00 ラストオーダーは閉店の30分前', {
    weekly: week(ALL, '10:00-20:00'),
    lastOrder: 30,
  });
});

test('L.O.は各30分前', () => {
  check('毎日 11:00〜23:00 ※L.O.は各30分前', { weekly: week(ALL, '11:00-23:00'), lastOrder: 30 });
});

test('L.O. をまとめて書く（13:30/21:30）', () => {
  check('11:30〜14:00 17:30〜22:00 L.O.13:30/21:30 火曜定休', {
    weekly: week(allBut('tue'), ['11:30-14:00 LO13:30', '17:30-22:00 LO21:30']),
    closedDays: ['tue'],
  });
});

test('営業時間より前に書いたラストオーダー（全角）', () => {
  check('ＬＯ２１：３０　１７：００～２２：００', { weekly: week(ALL, '17:00-22:00 LO21:30') });
  check('ラストオーダー 21:30\n営業時間 17:00〜22:00', { weekly: week(ALL, '17:00-22:00 LO21:30') });
});

test('受付は17:30まで → LO として扱い警告', () => {
  check('受付時間 9:00〜18:00（受付は17:30まで） 日祝休み', {
    weekly: week(allBut('sun'), '9:00-18:00 LO17:30'),
    closedDays: ['sun'],
    onHoliday: 'closed',
  }, { warnings: [/受付終了の時刻とみなし/] });
});

test('2つ目のラストオーダーは当てはまる時間帯がなければ unparsed', () => {
  check('17:00〜22:00 フードL.O.21:00 ドリンクL.O.21:30', {
    weekly: week(ALL, '17:00-22:00 LO21:00'),
  }, { warnings: 1, unparsed: ['ドリンクL.O.21:30'] });
});

// ---- 定休日 -----------------------------------------------------------------

test('毎週火曜日・第1月曜日休み', () => {
  check('10:00ー18:00 毎週火曜日・第1月曜日休み', {
    weekly: week(allBut('tue'), '10:00-18:00'),
    closedDays: ['tue', '1st-mon'],
  });
});

test('第一・三水曜（漢数字と省略）', () => {
  check('第一・三水曜定休 9:00-17:00', {
    weekly: week(ALL, '9:00-17:00'),
    closedDays: ['1st-wed', '3rd-wed'],
  });
});

test('最終月曜日', () => {
  check('9:00〜18:00 最終月曜日定休', { weekly: week(ALL, '9:00-18:00'), closedDays: ['last-mon'] });
});

test('毎月15日・月末', () => {
  check('9:00〜18:00 定休日：毎月15日・月末', {
    weekly: week(ALL, '9:00-18:00'),
    closedDays: ['day-15', 'day-last'],
  });
  check('8:30〜17:00 毎月末日休業', { weekly: week(ALL, '8:30-17:00'), closedDays: ['day-last'] });
});

test('定休日：水曜（祝日の場合は営業）、第3火曜日', () => {
  check('10:00〜19:00 定休日：水曜日（祝日の場合は営業）、第3火曜日', {
    weekly: week(ALL, '10:00-19:00'),
    closedDays: ['wed', '3rd-tue'],
    closedDayOnHoliday: 'open',
  }, { warnings: [/水曜.*10:00-19:00/] });
});

test('祝日の場合は翌平日', () => {
  check('9:00〜17:00 木曜定休（祝日の場合は翌平日）', {
    weekly: week(ALL, '9:00-17:00'),
    closedDays: ['thu'],
    closedDayOnHoliday: 'next-day',
  }, { warnings: [/木曜/] });
});

test('見出し直後の曜日は時刻が続いても定休日', () => {
  check('定休日 水曜 10:00〜18:00', { weekly: week(allBut('wed'), '10:00-18:00'), closedDays: ['wed'] });
});

test('「水曜日は定休日です」のような文', () => {
  check('営業時間は10時から19時まで。水曜日は定休日です。', {
    weekly: week(allBut('wed'), '10:00-19:00'),
    closedDays: ['wed'],
  });
});

test('（土日祝除く）', () => {
  check('9:00〜18:00（土日祝除く）', {
    weekly: week(WEEKDAYS, '9:00-18:00'),
    closedDays: ['sat', 'sun'],
    onHoliday: 'closed',
  });
});

test('祝日休みと振替定休は同時に指定できないので警告', () => {
  check('9:00〜18:00 水曜・日曜・祝日定休（祝日の場合は翌日）', {
    weekly: week(['mon', 'tue', 'thu', 'fri', 'sat'], '9:00-18:00'),
    closedDays: ['wed', 'sun'],
    onHoliday: 'closed',
  }, { warnings: [/同時|設定できません/] });
});

test('定休日がないのに「祝日の場合は翌日」→ 警告して設定しない', () => {
  check('10:00〜18:00（祝日の場合は翌日）', { weekly: week(ALL, '10:00-18:00') }, { warnings: [/定休日が見つからない/] });
});

// ---- 設定できないもの -------------------------------------------------------

test('年末年始・お盆・夏季休暇は special を案内', () => {
  const r = check('平日：10:00～18:00 土曜：10:00～15:00 定休日：日曜・祝日 夏季休暇・年末年始休暇あり', {
    weekly: { ...week(WEEKDAYS, '10:00-18:00'), sat: '10:00-15:00' },
    closedDays: ['sun'],
    onHoliday: 'closed',
  }, { warnings: [/夏季休暇.*special/, /年末年始休暇.*special/] });
  assert.equal(r.warnings.length, 2);
});

test('日付の休業は special を案内', () => {
  check('10:00〜18:00 (12/29〜1/3は休業)', { weekly: week(ALL, '10:00-18:00') }, { warnings: [/12\/29〜1\/3.*special/] });
  check('9:00〜17:00 12月29日〜1月3日休み', { weekly: week(ALL, '9:00-17:00') }, { warnings: [/12月29日〜1月3日/] });
});

test('隔週の休みは設定せず unparsed に残す', () => {
  check('隔週水曜休み 10:00〜18:00', { weekly: week(ALL, '10:00-18:00') }, { warnings: [/隔週/], unparsed: ['隔週水曜休み'] });
});

test('第n曜日だけの営業時間は設定せず unparsed に残す', () => {
  check('第2土曜は9:00〜12:00 平日9:00〜18:00', {
    weekly: week(WEEKDAYS, '9:00-18:00'),
  }, { warnings: [/第n曜日/], unparsed: ['第2土曜は9:00〜12:00'] });
});

test('終了時刻のない営業時間は unparsed', () => {
  check('17:00〜 日曜定休', { closedDays: ['sun'] }, { warnings: [/終了時刻がない/, /営業時間/], unparsed: ['17:00〜'] });
});

test('祝前日は設定できないので警告', () => {
  check('17:00〜24:00（金・土・祝前日は26:00まで）', {
    weekly: { ...week(['mon', 'tue', 'wed', 'thu', 'sun'], '17:00-24:00'), ...week(['fri', 'sat'], '17:00-26:00') },
  }, { warnings: [/祝前日/] });
  check('17:00〜23:00 祝前日 17:00〜25:00', { weekly: week(ALL, '17:00-23:00') }, {
    warnings: [/祝前日/], unparsed: ['祝前日 17:00〜25:00'],
  });
});

// ---- 実際のサイトにありそうな文章 ------------------------------------------

test('電気屋: 説明文が混ざっていても営業時間だけ取り出す', () => {
  check('電気工事・エアコン取付 承ります 営業時間 8:30〜17:30 日祝休み', {
    weekly: week(allBut('sun'), '8:30-17:30'),
    closedDays: ['sun'],
    onHoliday: 'closed',
  }, { unparsed: ['電気工事', 'エアコン取付 承ります'] });
});

test('工務店: 定休日／第2・4水曜日、日曜日', () => {
  check('営業時間／9:00～19:00\n定休日／第2・4水曜日、日曜日', {
    weekly: week(allBut('sun'), '9:00-19:00'),
    closedDays: ['sun', '2nd-wed', '4th-wed'],
  });
});

test('居酒屋: 深夜営業と日曜だけ早じまい', () => {
  check('17:00〜翌朝5:00(日曜は24:00まで) 無休', {
    weekly: { ...week(allBut('sun'), '17:00-29:00'), sun: '17:00-24:00' },
  });
});

test('美容室: 箇条書き', () => {
  check('■営業時間\n平日 10:00〜20:00\n土日祝 9:00〜19:00\n■定休日\n毎週火曜日・第3月曜日\n※祝日の場合は営業', {
    weekly: { ...week(['mon', 'wed', 'thu', 'fri'], '10:00-20:00'), ...week(['sat', 'sun'], '9:00-19:00') },
    closedDays: ['tue', '3rd-mon'],
    onHoliday: 'sunday',
    closedDayOnHoliday: 'open',
  });
});

test('電話番号などは unparsed に1つの断片として残す', () => {
  check('TEL 04-2900-1234 / 10:00〜18:00 水曜定休', {
    weekly: week(allBut('wed'), '10:00-18:00'),
    closedDays: ['wed'],
  }, { unparsed: ['TEL 04-2900-1234'] });
});

test('同じ入力からは同じ結果（純粋関数）', () => {
  const text = '平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休（祝日の場合は翌日）';
  assert.deepEqual(parseHoursText(text), parseHoursText(text));
});

test('長い入力でも時間がかからない', () => {
  const start = Date.now();
  parseHoursText('平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休\n'.repeat(500));
  parseHoursText('祝日の場合は営業し、'.repeat(2000));
  parseHoursText('1:'.repeat(10000));
  assert.ok(Date.now() - start < 2000);
});
