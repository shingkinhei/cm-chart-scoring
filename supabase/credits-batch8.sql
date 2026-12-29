-- Credits batch8: researched 2026-12-29, lines 550-1100 of /songs, / separated, null=unknown/confident only
-- Sources: Wikipedia/KKBOX/Apple Music/official YouTube descriptions/HK music sites.
-- Range had ~276 songs, almost all missing credits; only confident mainstream credits included, rest omitted rather than guessed.
-- Omitted examples: 自然(iii), 喜歡我(麗英), 靈光一千閃(Pandora, only producer known), 三張幾(王嘉儀), Sometimes(COPAK),
--   Close To You(馮允謙, single weak source), Blue Song(Serrini, arranger/producer unverified), 3分鐘日記(梁釗峰, title variant unverified),
--   plus partial-missing 水裏水裏去/沒有送出的詩/低調/Twinkle Twinkle Little Love and ~240 other indie/2026 titles not confidently verified.
-- Note: TIPSY composer per KKBOX (album wiki adds 周錫漢); Hey Hey OK! composer Christoffer Semelius per official MV.
with v(title,artist,lyricist,composer,arranger,producer) as (values
('空城記','陳奕迅','馮松興','林家謙','林家謙','陳奕迅/林家謙'),
('瑪莉晚安了','林宥嘉','陳銘洋','林家謙','林家謙','林家謙/林宥嘉'),
('二十還好','KOLOR','MJ Tam','謝日昇','KOLOR/J1M3','Alvin Leong/KOLOR'),
('五人遊','The Hertz','The Hertz','The Hertz','The Hertz/Yu Hagiwara','The Hertz'),
('3 分鐘未來日記','梁釗峰','林寶','吳林峰','Matt Chow/賴映彤','賴映彤'),
('3分鐘未來日記','梁釗峰','林寶','吳林峰','Matt Chow/賴映彤','賴映彤'),
('12號','周柏豪','陳詠謙','周柏豪','黃兆銘','周錫漢/周柏豪'),
('Atypical','COLLAR','林寶','J-Lin/B-rock/harukajay','J-Lin/B-rock/Jonathan Chan','T-Ma/謝國維'),
('Boom Boom Bak','容祖兒','黃偉文','David Anson','Kimjiseob','舒文'),
('Boulder','姜濤','林寶/小克','Y.Siu/紀佳松/洪偉翊','Y.Siu/Edward Chan','Edward Chan'),
('Bro!','MIRROR','Oscar','AP潘宇謙/陳考威','SeaTravel','陳考威'),
('CALL BACK IN 20','COLLAR','鍾說/COLLAR','Jerald','Jerald','Jerald'),
('Cheat Day','陳柏宇','黃偉文','Daniel Toh','Daniel Toh','Edward Chan'),
('Day 0','MIRROR','Jovany Barreto/唐達/Damian Lillard','Stereo 14/Woong Kim/Kieran Davis','Stereo 14/Woong Kim','Edward Chan/Cousin Fung/Ronald Tsui'),
('Dizzy','雲浩影','林寶/Antti Hynninen/Wilma Virintie','Antti Hynninen/Wilma Virintie','Antti Hynninen','T-Ma'),
('Every Single Time','姜濤','陳詠謙','張繼聰','Ariel Lai','Edward Chan'),
('FING!','MIRROR','Oscar/楊樂文/王智德','王雙駿','王雙駿','王雙駿'),
('Hey Hey OK!','盧瀚霆','T-Rexx/盧瀚霆','Andreas Öhrn/Simon Gribbe/Christoffer Semelius','Christoffer Semelius/Simon Gribbe','Edward Chan'),
('Home Run','COLLAR','Jan Curious','AVENUE 52/SQVARE/Rouno','Mike Orange/Rouno','謝國維/Mike Orange'),
('Hunt You Down','MIRROR','周耀輝','T-Ma/Jonathan Chan','Jonathan Chan','T-Ma'),
('free fallin''','林家謙','馮松興/林家謙','林家謙','林家謙/Vigilant Nation Ent.','林家謙'),
('Juntos','RubberBand','Tim Lui','RubberBand/雷柏熹/Jason Kui','RubberBand/雷柏熹/Jason Kui','RubberBand/雷柏熹/Jason Kui'),
('Rocketstars','MIRROR','T-Rexx','Y.Siu','Y.Siu','Edward Chan'),
('Sorry','AGA','陳詠謙','AGA','T-Ma','舒文'),
('The Lovers','AGA','AGA','AGA','Adrian Chan','舒文'),
('Fight Club','MIRROR','梁栢堅','王雙駿','王雙駿','王雙駿'),
('Too Good To Be','雲浩影','陳詠謙','葉澍暉/Braddon Williams/Arielle Ackford','葉澍暉','T-Ma'),
('Truth or Dare','洪嘉豪','林寶','葉澍暉','葉澍暉','周錫漢'),
('TIPSY','張天賦','林寶','SeaTravel/Chai Shing Di/Syamil/陳考威','SeaTravel','陳考威'),
('Shattered','王菀之','王菀之','王菀之','王菀之','王菀之'),
('Out of the Loop','陳柏宇','林寶','Daniel Toh','Daniel Toh','Edward Chan'),
('Bread and Better','Gareth.T','Gareth.T/Gentle Bones/甄敏延','Y.Siu/Gareth.T/Gentle Bones','Y.Siu','Edward Chan'),
('would you be mine?','Tyson Yoshi','Tyson Yoshi/Gareth.T/Isaac Chan','Tyson Yoshi/Gareth.T/Isaac Chan','Gareth.T','Tyson Yoshi/Gareth.T/Isaac Chan'),
('favourite jeans','moon tang','moon tang','moon tang/Nic Tsui/Sam Ock','Sam Ock','moon tang/Nic Tsui/Sam Ock/Nicholas Cheung'),
('Butterfly','張天賦','張天賦/Hei-Z 希晉/Kwan.T','張天賦/Hei-Z 希晉/Kwan.T','Kwan.T','張天賦/Hei-Z 希晉/Kwan.T')
) update songs s set lyricist=coalesce(v.lyricist,s.lyricist),composer=coalesce(v.composer,s.composer),arranger=coalesce(v.arranger,s.arranger),producer=coalesce(v.producer,s.producer)
from v join artists a on a.name=v.artist where s.title=v.title and s.primary_artist_id=a.id;
select count(*) filter (where lyricist is not null) lyricist_filled, count(*) total from songs;
