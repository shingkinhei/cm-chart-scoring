-- Credits batch18: researched 2026-12-29 (KKBOX/JOOX/official YouTube MV descriptions/Wikipedia), / separated, null=unknown/confident only
-- Source slice: /songs lines 2600-3142 (最後旅程/Forward to 鹽瓦/Esther Wu), 272 missing-credit rows; 33 new verified below (not in batch11/12 or earlier), rest omitted rather than guessed.
-- Omitted examples: 最後旅程/Forward, 善良之歌/Pandora, 單程線/李浩軒, 喵喵厭世學/黃健怡, 掌心的女孩/Serrini, 無心傷人/Serrini, 超前告別/吳若希, 鹽瓦/Esther Wu, plus indie/Live/2026 titles with no confident source found before search rate limit.
-- Note: 跌在地上的怪獸 arranger per official MV (吳林峰/王雙駿); KKBOX lists 周耀輝, treated as error. 萬年 filled for both artist-name variants on page.
with v(title,artist,lyricist,composer,arranger,producer) as (values
('提防小手','葉巧琳','黃偉文','林奕匡','Anson Chan@emp','Edward Chan'),
('無名氏','張天賦','黃偉文','陳可為/齊樂平','Dick Wong/周錫漢','周錫漢'),
('無名指','陳卓賢','陳卓賢','陳卓賢','黃兆銘','陳考威/陳卓賢'),
('無垢','陳卓賢','陳卓賢','陳卓賢','Jason Kui','陳卓賢'),
('無時無刻','鄧小巧','鄧小巧/陳銘洋','Minski','Lee Ching/劉志遠/T-Ma','T-Ma'),
('跌在地上的怪獸','柳應廷','周耀輝','吳林峰','吳林峰/王雙駿','王雙駿'),
('黑蛇傳','李駿傑','梁嘉茵','陳蕾','王雙駿','王雙駿'),
('傷口上灑辣椒醬','陳卓賢','黃偉文','陳卓賢','黃兆銘','陳考威/陳卓賢'),
('傷心萬里通','江熚生','黃偉文','AP潘宇謙','黃兆銘','陳考威'),
('愛失去以後','菊梓喬','楊熙','DC','Johnny Yim','何哲圖/韋景雲'),
('愛情不是我強項','吳林峰','梁栢堅','趙浩權/吳林峰','趙浩權/孔奕佳','趙浩權'),
('新人一樣','康堤','黃偉文','Constance Chan/陳易行','陳易行','陳易行'),
('獅虎流','姜濤 / Fatboy','T-Rexx','Y.Siu/Oscar Tong','Y.Siu/Oscar Tong','Edward Chan/Y.Siu'),
('萬年','HANA菊梓喬','楊熙','DC','Johnny Yim','何哲圖/韋景雲'),
('萬年','菊梓喬','楊熙','DC','Johnny Yim','何哲圖/韋景雲'),
('遠花火','吳業坤','Oscar','溫翰文','溫翰文','Goro Wong'),
('廢活量','Dear Jane','曾樂彤','Howie@Dear Jane/Tim@Dear Jane','Dear Jane & Friends','Dear Jane & Friends'),
('撲克','陳蕾','陳蕾','陳蕾','周錫漢','周錫漢'),
('數到十','Lolly Talk','黃偉文','吳林峰','Goro Wong','Goro Wong'),
('樂活道','張馳豪','T-Rexx/張馳豪','張馳豪/T-Ma/JONO','JONO','T-Ma'),
('誰能避開戀愛這事情','張天賦','林若寧','Larry Wong','Larry Wong','舒文'),
('請勿打擾','許靖韻','張楚翹','雷深如','Justin Yau','徐浩'),
('輪流轉','蔡健雅','小寒','蔡健雅','Adam Lee','蔡健雅'),
('墨菲定律','安俊豪','T-Rexx','安俊豪/陳考威','黃兆銘','陳考威'),
('遲眠劑','陳卓賢','陳卓賢','陳卓賢','黃兆銘','陳卓賢'),
('講講講','邱傲然','朱凱鋒','天衡','天衡','天衡'),
('還在拉扯的伏線','PER SE','亞木','PER SE','PER SE','PER SE/Mike Orange'),
('繞路','A-Lin','葛大為','阿蘭 AC','Derrick Sepnio/Fergus Chow/阿蘭 AC','Derrick Sepnio/Fergus Chow'),
('藏龍十二','MIRROR','梁嘉茵','王雙駿','王雙駿','王雙駿'),
('蟠','陳凱詠','Oscar','章尾而','Kiri T','Kiri T'),
('鎖','江熚生','Oscar','徐浩','Patrick Yip','徐浩'),
('魔笛','柳應廷','梁栢堅','陳蕾','王雙駿','王雙駿'),
('攬緊處理','江熚生','甄敏延','陳考威/江熚生','SeaTravel/陳考威','陳考威')
) update songs s set lyricist=coalesce(v.lyricist,s.lyricist),composer=coalesce(v.composer,s.composer),arranger=coalesce(v.arranger,s.arranger),producer=coalesce(v.producer,s.producer)
from v join artists a on a.name=v.artist where s.title=v.title and s.primary_artist_id=a.id;
select count(*) filter (where lyricist is not null) lyricist_filled, count(*) total from songs;
