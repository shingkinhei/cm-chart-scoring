-- Credits batch11: researched 2026-12-29, /songs lines 2200-2700 slice, / separated, null=unknown/confident only
-- Slice has ~250 missing-credit songs; only mainstream/confidently documented ones below (33), rest omitted rather than guessed.
-- Partial nulls: 風邪 (編/監 single weak source), 穿越 (編/監 only Live version found), 星期六，不見不散/星願 (編/監 unverified).
with v(title,artist,lyricist,composer,arranger,producer) as (values
('拜託','洪嘉豪','陳詠謙','Larry Wong','Larry Wong','Larry Wong'),
('為何嚴重到這樣','Dear Jane','林寶','Howie@Dear Jane','Dear Jane/黃兆銘','Dear Jane/陳考威'),
('是你治癒了我的孤單','林憶蓮','鄭楠/林憶蓮','鄭楠','鄭楠','鄭楠'),
('某某','八三夭','柳廣輝/八三夭阿璞/黃奇斌','黃奇斌','八三夭/賴暐哲','八三夭'),
('星期六，不見不散','AGA','許弘毅','AGA',null,null),
('星願','鄭欣宜','Julia Michaels/畢明/梁柏堅','Julia Michaels/Benjamin Rice/JP Saxe',null,null),
('砂之曼陀羅','林峯','黃偉文','陳可為/林寶','葉澍暉/陳可為','徐浩'),
('穿越','楊千嬅','周耀輝','謝芊彤',null,null),
('玻璃','Gareth.T','Gareth.T','Gareth.T','Gareth.T/Teddy Fan/Patrick Yip/Gab de Leon','Gareth.T/Patrick Yip'),
('苦的甜','moon tang','許媛婷','謝芊彤','Justin Yau','Justin Yau'),
('要去什麼地方','田馥甄','鄭敬儒','鄭敬儒','鄭敬儒','陳建騏'),
('要愛不愛','Zpecial','康聰@Zpecial','康聰@Zpecial','Zpecial/賴映彤','賴映彤'),
('風邪','Serrini','Serrini','Serrini/Him Hui@The Hertz',null,null),
('飛瀑而下','孫燕姿','文慧如','文慧如','Martin Tang','陳蔚甄/孫燕姿'),
('時機已到','陳凱詠','JACE/鍾說','JACE','hirsk','hirsk/JACE'),
('唯美本尊','李駿傑','梁嘉茵','陳禹丞','王雙駿','王雙駿'),
('偽映畫預告','Anson Kong','Oscar','馮允謙/江𤒹生','黃兆銘','徐浩'),
('寂寞圓舞','姜濤','小克','Y.Siu/姜濤/Edward Chan','Y.Siu@emp','Edward Chan/Y.Siu@emp'),
('從前的我們','鄭秀文','陳嘉朗','KW朱敏希','Ariel Lai','蔡德才'),
('救命稻草','張天賦','林寶','徐浩','徐浩/黃兆銘','徐浩'),
('深閨','盧瀚霆','黃偉文','徐浩','徐浩/黃兆銘','徐浩'),
('衰仔樂園','洪嘉豪','黃偉文','溫翰文','溫翰文','徐浩'),
('這樣很好','陳奕迅','呂易秋','鄭楠','鄭楠','鄭楠'),
('就算天空塌下來','古巨基','楊熙','劉易昇','Johnny Yim','舒文/古巨基'),
('就說你想說的','告五人','告五人雲安','告五人雲安','告五人','告五人'),
('惡口','魏如萱','葛大為','魏如萱/黃少雍/吳獻','黃少雍','黃少雍'),
('提前分手','方皓玟','方皓玟','方皓玟','Ariel Lai','許創基'),
('插班生甲的後畢業生活','Twins','林若寧','朱琳/馮翰銘','陳麒元','馮翰銘'),
('普通人','陳蕾','陳蕾','陳蕾','SONi Cheng','SONi Cheng'),
('殘忍告別式','連詩雅','馮曦妤','Supper Moment','Supper Moment/J1M3夕日優生','Supper Moment'),
('無理取樂','馮允謙','Oscar','馮允謙','Matt Chow','T-Ma/馮允謙'),
('無窮','麥浚龍','周耀輝','Bert','Kairos Sou/Bert','麥浚龍/Bert'),
('野舞士','ERROR','梁栢堅','T-Ma/Matt Chow/Jonathan Chan','Jonathan Chan/Matt Chow','T-Ma')
) update songs s set lyricist=coalesce(v.lyricist,s.lyricist),composer=coalesce(v.composer,s.composer),arranger=coalesce(v.arranger,s.arranger),producer=coalesce(v.producer,s.producer)
from v join artists a on a.name=v.artist where s.title=v.title and s.primary_artist_id=a.id;
select count(*) filter (where lyricist is not null) lyricist_filled, count(*) total from songs;
