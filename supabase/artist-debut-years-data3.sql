-- Fill artists.debut_year, batch 3 (final 144 NULL after batches 1-2: 460/604 filled).
-- Researched 2026-12-29 via web search. Conventions decided for this batch:
--  * Solo/group: formal singer debut; obscure indie: first released song/EP year.
--  * Actors / feat-only / non-singers: first released song year (e.g. 黃秋生 1991,
--    宣萱 1995, 林超英 2024, 陳家樂 2026). 汪明荃 1969 = entered singing/records
--    (1966 was acting training); 尹光 1970 = active from (HK singing 1973).
--  * JFFT/POMATO/小薯茄: first group song year (2021/2020/2020), not channel founding.
--  * Collab-combo rows (X / Y, feat.): earliest debut among named performers incl.
--    feat. (e.g. 蘇雅琳 (feat. 謝安琪)=2005). Provisional until combo rows are
--    merged into primary+featured links (see artist-cleanup-candidates.sql F).
--  * Variant rows inherit canonical year (KOWLOON K=2019, SOPHY=2017, REVERY=2022,
--    Andy is Typing x3=2017, $$alty Chic=2021, Yellow!=2012 野佬, 6號@RubberBand=2008).
-- Left NULL (truly unknown, do not guess): 米雪 / 趙雅芝, 高嘉瑜, CATRINA, FLAT 550, HLau, Timberlake Nowhere, Timberlakenothere, Tune In, TUT, YUTA, b e c k y 碧琪
-- Exact-name updates only; absent names are no-ops. Idempotent / re-runnable.
-- Names in this file: 133. Run after artist-debut-years-data2.sql.
begin;
update public.artists set debut_year=1969 where name='汪明荃';
update public.artists set debut_year=1970 where name='尹光';
update public.artists set debut_year=1990 where name='鄭秀文 feat. 尖東夜王';
update public.artists set debut_year=1991 where name='黃秋生';
update public.artists set debut_year=1995 where name='宣萱';
update public.artists set debut_year=2000 where name='古天樂 / 林峯 / 宣萱 / 郭羨妮 / 朱鑑然';
update public.artists set debut_year=2002 where name='麥浚龍 / 陳蕾';
update public.artists set debut_year=2004 where name='Bliss';
update public.artists set debut_year=2004 where name='江若琳 / Bliss';
update public.artists set debut_year=2005 where name='CY Leo ft. 王菀之';
update public.artists set debut_year=2005 where name='ERROR / 謝安琪';
update public.artists set debut_year=2005 where name='咖啡因公園';
update public.artists set debut_year=2005 where name='蘇雅琳 (feat. 謝安琪)';
update public.artists set debut_year=2006 where name='李卓庭 / 謝文雅';
update public.artists set debut_year=2007 where name='陳柏宇 / 馮允謙';
update public.artists set debut_year=2008 where name='6號@RubberBand';
update public.artists set debut_year=2009 where name='ASH 盧信宥';
update public.artists set debut_year=2009 where name='劉威煌';
update public.artists set debut_year=2009 where name='吳崇銘';
update public.artists set debut_year=2010 where name='姜麗文';
update public.artists set debut_year=2012 where name='Yellow!';
update public.artists set debut_year=2012 where name='曾傲棐 / Serrini';
update public.artists set debut_year=2012 where name='馮允謙(feat. Serrini)';
update public.artists set debut_year=2013 where name='黃衍仁';
update public.artists set debut_year=2014 where name='FIESTER';
update public.artists set debut_year=2014 where name='林奕匡、蔡俊彥';
update public.artists set debut_year=2015 where name='周殷廷 / JFFT';
update public.artists set debut_year=2015 where name='米爺 / 黃淑蔓';
update public.artists set debut_year=2016 where name='Cassette';
update public.artists set debut_year=2016 where name='周華欣';
update public.artists set debut_year=2016 where name='施匡翹、JC';
update public.artists set debut_year=2016 where name='楊智遠';
update public.artists set debut_year=2016 where name='駱胤鳴';
update public.artists set debut_year=2016 where name='黃瑋中';
update public.artists set debut_year=2017 where name='Andy is Typing...';
update public.artists set debut_year=2017 where name='Andy is Typing…';
update public.artists set debut_year=2017 where name='Andy is typing';
update public.artists set debut_year=2017 where name='GTB';
update public.artists set debut_year=2017 where name='SADJAY';
update public.artists set debut_year=2017 where name='SOPHY';
update public.artists set debut_year=2017 where name='Young Hysan';
update public.artists set debut_year=2017 where name='Yusobeit';
update public.artists set debut_year=2017 where name='張蔓姿 / 康聰@Zpecial';
update public.artists set debut_year=2017 where name='王嘉儀 / PLAYGROUND';
update public.artists set debut_year=2018 where name='Novel Fergus / Tyson Yoshi';
update public.artists set debut_year=2018 where name='Room307';
update public.artists set debut_year=2018 where name='林靜翬';
update public.artists set debut_year=2018 where name='薛德勇';
update public.artists set debut_year=2019 where name='KOWLOON K';
update public.artists set debut_year=2019 where name='Kowloon K (feat. 梁子)';
update public.artists set debut_year=2019 where name='LydiaBaoBao';
update public.artists set debut_year=2019 where name='Matt Force';
update public.artists set debut_year=2019 where name='姜濤 / Fatboy';
update public.artists set debut_year=2019 where name='張天賦 (feat. Novel Fergus)';
update public.artists set debut_year=2019 where name='張蔓姿 (feat. 4BOUT)';
update public.artists set debut_year=2020 where name='Arches';
update public.artists set debut_year=2020 where name='CHOR';
update public.artists set debut_year=2020 where name='Charming Way';
update public.artists set debut_year=2020 where name='Michael C / Sinnie Ng';
update public.artists set debut_year=2020 where name='POMATO';
update public.artists set debut_year=2020 where name='何家銘';
update public.artists set debut_year=2020 where name='小薯茄';
update public.artists set debut_year=2020 where name='李駿傑 / 邱彥筒';
update public.artists set debut_year=2020 where name='趙展彤';
update public.artists set debut_year=2020 where name='邱士縉 / THAIMAY';
update public.artists set debut_year=2021 where name='$$alty Chic';
update public.artists set debut_year=2021 where name='Chinky Eyes';
update public.artists set debut_year=2021 where name='DAWN';
update public.artists set debut_year=2021 where name='Daniel Toh';
update public.artists set debut_year=2021 where name='Dessy';
update public.artists set debut_year=2021 where name='Eagle Chan';
update public.artists set debut_year=2021 where name='Freeeboyzzzz (feat. sica)';
update public.artists set debut_year=2021 where name='Gareth.T / 張天賦';
update public.artists set debut_year=2021 where name='Gordon Flanders (feat. 張天賦)';
update public.artists set debut_year=2021 where name='Gwenji';
update public.artists set debut_year=2021 where name='JFFT';
update public.artists set debut_year=2021 where name='RAM';
update public.artists set debut_year=2021 where name='Virgin Vacation';
update public.artists set debut_year=2021 where name='初久';
update public.artists set debut_year=2021 where name='呂爵安 / Tr33';
update public.artists set debut_year=2021 where name='呂爵安 / 蔡俊彥';
update public.artists set debut_year=2021 where name='梁子';
update public.artists set debut_year=2021 where name='鄧百亨';
update public.artists set debut_year=2022 where name='Anniina';
update public.artists set debut_year=2022 where name='CY Leo ft. Bernard Chan';
update public.artists set debut_year=2022 where name='REVERY';
update public.artists set debut_year=2022 where name='Revery';
update public.artists set debut_year=2022 where name='可頣';
update public.artists set debut_year=2022 where name='周卓盈 / 黃明德';
update public.artists set debut_year=2022 where name='土風舞冬菇';
update public.artists set debut_year=2022 where name='張蔓莎 / 張天穎';
update public.artists set debut_year=2023 where name='Midnight Wander';
update public.artists set debut_year=2023 where name='N9';
update public.artists set debut_year=2023 where name='Wantamnam 我地希望★';
update public.artists set debut_year=2023 where name='Y5/MEHZ';
update public.artists set debut_year=2023 where name='rosemances';
update public.artists set debut_year=2023 where name='大金';
update public.artists set debut_year=2023 where name='東涌事發';
update public.artists set debut_year=2023 where name='楊雅文';
update public.artists set debut_year=2023 where name='汪子龍';
update public.artists set debut_year=2023 where name='鍾說';
update public.artists set debut_year=2023 where name='魏浚笙 / Nancy Kwai';
update public.artists set debut_year=2024 where name='Hazie the weirdo';
update public.artists set debut_year=2024 where name='Hei-Z 希晉';
update public.artists set debut_year=2024 where name='JFFT 良少';
update public.artists set debut_year=2024 where name='Kwinghei';
update public.artists set debut_year=2024 where name='T.MAX 海淦清';
update public.artists set debut_year=2024 where name='Teddy Fan / 床哥';
update public.artists set debut_year=2024 where name='Teddy Fan / 米爺';
update public.artists set debut_year=2024 where name='Teddy Fan / 良少';
update public.artists set debut_year=2024 where name='TigerFoo';
update public.artists set debut_year=2024 where name='dai''zy';
update public.artists set debut_year=2024 where name='周家怡';
update public.artists set debut_year=2024 where name='床哥';
update public.artists set debut_year=2024 where name='文炎君';
update public.artists set debut_year=2024 where name='李姬雪';
update public.artists set debut_year=2024 where name='林子超';
update public.artists set debut_year=2024 where name='林超英';
update public.artists set debut_year=2024 where name='極美樂團';
update public.artists set debut_year=2024 where name='熱血躺平族';
update public.artists set debut_year=2024 where name='米爺';
update public.artists set debut_year=2024 where name='良少';
update public.artists set debut_year=2024 where name='鄧卓林';
update public.artists set debut_year=2025 where name='HEDDI';
update public.artists set debut_year=2025 where name='The Masters';
update public.artists set debut_year=2025 where name='Turbulent';
update public.artists set debut_year=2025 where name='林暐竣 / FYP';
update public.artists set debut_year=2025 where name='林暐竣 Feat. 孫詠嵐';
update public.artists set debut_year=2025 where name='童童';
update public.artists set debut_year=2026 where name='K 瘋暴';
update public.artists set debut_year=2026 where name='Kew蕎';
update public.artists set debut_year=2026 where name='Mellow Sun';
update public.artists set debut_year=2026 where name='陳家樂';
commit;

-- verify: expect filled=460+133=593, unknown=11, total=604
select count(*) filter (where debut_year is not null) as filled,
       count(*) filter (where debut_year is null) as unknown,
       count(*) as total
from public.artists;
