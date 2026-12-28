-- Credits batch6: researched 2026-12-28, / separated, null=unknown/confident only
-- Many 林奕匡/陳慧琳/陳健安 titles unverifiable for named artist; omitted rather than guessed.
-- 一步一悔過 (馮允謙) and 你是我的專屬配對 (力臻/Michael C) artist mismatch; omitted.
with v(title,artist,lyricist,composer,arranger,producer) as (values
('心之科學','容祖兒','黃偉文','林家謙/Howie@Dear Jane','Dear Jane','舒文'),
('愛是懷疑','陳奕迅','陳奐仁','陳奐仁','陳奐仁','陳奐仁/凌偉文/陳奕迅'),
('分手總要在雨天','方皓玟','方皓玟','方皓玟','伍仲衡','許創基/Edmond Tsang'),
('老積','魏浚笙','黃偉文','林家謙','林家謙/黃兆銘','徐浩'),
('葬花辭','蘇雅琳','鄭敏/蘇雅琳','張繼聰','黃兆銘','舒文'),
('只要一起不守本分','張蔓姿','林詠成','Goro Wong','Goro Wong/張蔓姿','Goro Wong'),
('死因不明','蔡俊彥','陳詠謙','徐浩','黃兆銘','徐浩'),
('水裏水裏去','陳凱詠','Oscar','JACE/Patrick Yip','Patrick Yip',null),
('沒有送出的詩','Gordon Flanders','甄敏延','Gordon Flanders',null,null),
('I''m Telling You','TELLER','TELLER','Teddy Fan','Teddy Fan','李一丁'),
('低調','張天穎',null,'張天穎','張天穎/Purple Nacho','T-ma'),
('福來的日子','黃妍','Oscar','黃妍/Daniel Toh','Daniel Toh/Laurence Lo','Daniel Toh'),
('Twinkle Twinkle Little Love','林暐竣','林寶',null,null,null),
('blame it on the love','Lester Lam','Lester Lam','Lester Lam','Nic Tsui','Lester Lam/Nic Tsui'),
('一念天堂，二人結界','陳慧琳','朱琳','雷頌德','雷頌德','雷頌德/楊振邦'),
('再見有時','sica','鄭敏','周國賢','周錫漢/黃兆銘','周錫漢'),
('自然光','許廷鏗','許廷鏗','林家謙/Robynn Yip/Kendy Suen','Dick Wong','周錫漢')
) update songs s set lyricist=coalesce(v.lyricist,s.lyricist),composer=coalesce(v.composer,s.composer),arranger=coalesce(v.arranger,s.arranger),producer=coalesce(v.producer,s.producer)
from v join artists a on a.name=v.artist where s.title=v.title and s.primary_artist_id=a.id;
select count(*) filter (where lyricist is not null) lyricist_filled, count(*) total from songs;
