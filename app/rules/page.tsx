export default function RulesPage() {
  const points = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3];
  return (
    <main>
      <h2>計分規則</h2>
      <p>
        每週將各會員榜（常規榜及輪流榜）合併計算。每個會員榜只計頭
        10 位，分數如下；第 11 位打後得 0 分，亦不計入「榜數」。
      </p>
      <div className="points-table">
        {points.map((pts, i) => (
          <div className="cell" key={pts}>
            <div className="pos">第 {i + 1} 位</div>
            <div className="pts">{pts} 分</div>
          </div>
        ))}
      </div>
      <p>
        一首歌嘅每週總分，係佢喺所有會員榜所得分數嘅總和。冠軍冇額外加分；
        「冠軍／亞軍／季軍」欄只係統計該歌喺各榜取得頭三位嘅次數。
      </p>

      <h2>同分排序</h2>
      <p>總分相同時，按以下次序分高下：</p>
      <ol className="tiebreak">
        <li>總分較高者先</li>
        <li>冠軍次數較多者先</li>
        <li>亞軍次數較多者先</li>
        <li>季軍次數較多者先</li>
        <li>榜數（入到頭 10 位嘅會員榜數目）較多者先</li>
        <li>最高單榜名次較高者先</li>
      </ol>

      <h2>其他</h2>
      <ul>
        <li>輪流榜與常規榜同分計算；欠交榜不扣分、不補分。</li>
        <li>同名唔同歌手嘅歌曲分開計算；歌手總分主唱全分、合唱／feat. 半分（總分可有 .5）。</li>
        <li>全年計法：只計每週聯榜Top10週數分數（官方頒獎禮計法）——歌曲嗰週聯榜排頭十先計嗰週分數；季／週範圍、歌曲累計分同歌手總分同一計法，歌手再按主唱全分、合唱半分計入。冠軍週數即聯榜冠軍週數。</li>
      </ul>
    </main>
  );
}
