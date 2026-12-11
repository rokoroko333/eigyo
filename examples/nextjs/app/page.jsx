// サーバーコンポーネント：JSON-LD・営業時間の表・定休日をサーバーで出力します
import { toJsonLd, weeklyTable, formatClosedDays } from 'eigyo';
import { shop, jsonLdOptions } from '../lib/shop.js';
import OpenStatus from '../components/OpenStatus.jsx';

// JSON-LD の特別な日（祝日・臨時休業など）は生成した日から60日分だけ入るため、1日1回作り直す
export const revalidate = 86400;

export default function Page() {
  // < を < にエスケープして、店名などに </script> が入っても壊れないようにする
  const jsonLd = JSON.stringify(toJsonLd(shop, jsonLdOptions)).replace(/</g, '\\u003c');

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      <h1>サンプル工務店</h1>
      <OpenStatus />

      <table>
        <caption>営業時間</caption>
        <tbody>
          {weeklyTable(shop).map((r) => (
            <tr key={r.weekday}>
              <th scope="row">{r.label}</th>
              <td>
                {r.text}
                {r.note && <small>（{r.note}）</small>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>定休日：{formatClosedDays(shop)}</p>
    </main>
  );
}
