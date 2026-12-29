-- Credits batch14: researched 2026-12-29, / separated, null=unknown/confident only
-- Source slice: /songs lines 520-1040 (實物落差協會/曾傲棐 to Sorry/AGA), 261 songs, 250 missing/partial-credit rows.
-- 43 of those are already covered by credits-batch7.sql (lines 520-550) and credits-batch8.sql (lines 550-1040),
-- so they are not duplicated here; 13 newly verified rows below (incl. completing partials 水裏水裏去/沒有送出的詩/
-- 低調/Twinkle Twinkle Little Love from batch6 and 靈光一千閃 producer-only from batch2), 194 omitted rather than guessed.
-- Omitted examples: Sometimes/COPAK (no confident credits found), 5pm/GooChan, 98/The Hertz, A0.5/XiX, BACK/COPAK,
-- BANG/ZPOT, Blue Song/Serrini, Cardigan/Nancy Kwai, Charisma/盧瀚霆, Close To You/馮允謙, DNA is U/MIRROR,
-- plus ~180 other indie/obscure/2026 titles in slice not confidently verified (web search rate-limited mid-slice).
-- 1995 lyricist includes TAECYEON (official MV credits Rap詞: Taecyeon of 2PM separately from 填詞 Oscar/姜麗文).
with v(title,artist,lyricist,composer,arranger,producer) as (values
('喜歡我','麗英','Oscar/梁晞雯','麗英','Dick Wong','周錫漢'),
('靈光一千閃','Pandora','Jim Yan','Pandora','Pandora/孔奕佳','Pandora/舒文'),
('三張幾','王嘉儀','黃偉文','王嘉儀','李梓禾','王嘉儀'),
('水裏水裏去','陳凱詠','Oscar','JACE/Patrick Yip','Patrick Yip','Patrick Yip'),
('Twinkle Twinkle Little Love','林暐竣','林寶','林暐竣','林暐竣','林暐竣'),
('沒有送出的詩','Gordon Flanders','甄敏延','Gordon Flanders','Justin Yau/Gordon Flanders/PLAYGROUND','Gordon Flanders'),
('低調','張天穎','張天穎','張天穎','張天穎/Purple Nacho','T-Ma'),
('168.5','張天賦','Billy Choi','Billy Choi','葉澍暉','李一丁'),
('1206','呂爵安 / 蔡俊彥','林寶','James Wu/張澤浩','張澤浩/James Wu','Edward Chan/James Wu'),
('1995','姜麗文','Oscar/姜麗文/TAECYEON','姜麗文','賴映彤','賴映彤/姜麗文'),
('a little bit closer','張蔓莎','張蔓莎','張蔓莎','Daniel Toh/Lewsz','張蔓莎/Daniel Toh'),
('Agree to Disagree','曾若華','JUDE','JUDE/T-Ma','T-Ma','T-Ma'),
('Alright','邱傲然','Oscar','周天衡','周天衡','周天衡')
) update songs s set lyricist=coalesce(v.lyricist,s.lyricist),composer=coalesce(v.composer,s.composer),arranger=coalesce(v.arranger,s.arranger),producer=coalesce(v.producer,s.producer)
from v join artists a on a.name=v.artist where s.title=v.title and s.primary_artist_id=a.id;
select count(*) filter (where lyricist is not null) lyricist_filled, count(*) total from songs;
