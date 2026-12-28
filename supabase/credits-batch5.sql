-- Credits batch5: researched 2026-12-29 (Wikipedia/KKBOX/Apple/YouTube), / separated, null=unknown/confident only
-- Unknown (no confident source): 我和我的大時代/陳健安,講故事的人/張天賦,你的心靈是曠野/林奕匡,我們的故事未完…待續/林家謙,風中草/陳泳伽,約齊靈魂在墳墓開生日派對/柳應廷,Colors of the Wind/炎明熹,我是你的垃圾/吳林峰,我們沒有在一起/李駿傑,難道有愛就可以/吳林峰,夢想的顏色/炎明熹,海邊紀念碑/泳兒,你等我一下/炎明熹,月月/陳健安,花之生命/馮允謙,一場微雨一場夢/炎明熹,月光族/陳健安
with v(title,artist,lyricist,composer,arranger,producer) as (values
('別來無恙','陳柏宇','陳詠謙','林奕匡','黃兆銘','Edward Chan'),
('我們什麼都不是','馬天佑','馮穎琪/mue','馮穎琪',null,null),
('Baby Savage','VIVA','T-Rexx','T-Ma/JONO','JONO','T-Ma'),
('趁你旅行時搬走','moon tang','黃偉文','Gordon Flanders','Justin Yau','Gordon Flanders'),
('那些不愛我的人','林奕匡','黃偉文','林奕匡','Edward Chan/Anson Chan','Edward Chan/Anson Chan'),
('One Last Time','容祖兒','陳詠謙','AGA','Jhen F','舒文'),
('旋轉木馬','ICHIBAN GIRLS','黃淑蔓/米爺/Chick Chan/李一丁','黃淑蔓/Chick Chan','Chick Chan','李一丁'),
('自我反省','黃明德','亞木','徐繼宗','Ariel Lai','徐浩'),
('旁若無人','陳柏宇','黃偉文','鄺梓喬','鄺梓喬','Edward Chan/鄺梓喬'),
('愛與(不)被愛','曾傲棐','黃偉文','Eagle Chan','黃兆銘','徐浩'),
('派對後派對','黃妍','王樂儀','Edwin Tong/黃妍','Edwin Tong','Edwin Tong/Edward Chan'),
('可以不可以','Gordon Flanders','小克','Gordon Flanders/張天賦/Peter Wallevik/Daniel Davidsen','Justin Yau/Peter Wallevik/Daniel Davidsen','Gordon Flanders'),
('心好細 <3','Marf 邱彥筒','周耀輝/馮允謙','馮允謙','Nic Tsui','Nic Tsui/謝國維'),
('Life is the Answer','馮允謙','梁栢堅','馮允謙','雷柏熹','雷柏熹'),
('反悔掣','Kudos Lam','黃偉文','Kudos Lam','Kudos Lam','Kudos Lam/James Wu'),
('我們只有一往直前','sica','Oscar','林家謙','黃兆銘','周錫漢'),
('穿波鞋的惡魔','洪嘉豪','陳詠謙','Hans','Hans','Hans/Larry Wong'),
('物無類聚','Kendy Suen',null,null,'J1M3',null)
) update songs s set lyricist=coalesce(v.lyricist,s.lyricist),composer=coalesce(v.composer,s.composer),arranger=coalesce(v.arranger,s.arranger),producer=coalesce(v.producer,s.producer)
from v join artists a on a.name=v.artist where s.title=v.title and s.primary_artist_id=a.id;
select count(*) filter (where lyricist is not null) lyricist_filled, count(*) total from songs;
