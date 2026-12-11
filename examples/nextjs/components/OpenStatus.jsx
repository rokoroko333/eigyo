'use client';
// 「営業中」表示。現在時刻で変わるので、ブラウザで判定して1分ごとに更新します
import { useEffect, useState } from 'react';
import { describeStatus } from 'eigyo';
import { shop } from '../lib/shop.js';

export default function OpenStatus() {
  // サーバーと最初の描画では null（＝プレースホルダー）にして、ハイドレーションのずれを防ぐ
  const [info, setInfo] = useState(null);

  useEffect(() => {
    const update = () => {
      const { label, nextLabel, status } = describeStatus(shop);
      setInfo({ label, nextLabel, open: status.open });
    };
    update();
    // 分が変わるタイミングに合わせて、その後は1分ごとに更新
    let timer = setTimeout(function tick() {
      update();
      timer = setTimeout(tick, 60_000 - (Date.now() % 60_000));
    }, 60_000 - (Date.now() % 60_000));
    return () => clearTimeout(timer);
  }, []);

  return (
    <div aria-live="polite">
      <p style={{ fontWeight: 700, color: info ? (info.open ? '#0a7d3b' : '#b3261e') : undefined }}>
        {info ? info.label : '営業状況を確認しています…'}
      </p>
      {info?.nextLabel && <p>{info.nextLabel}</p>}
    </div>
  );
}
