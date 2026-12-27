-- Artist type for songs filtering: male / female / group / mixed / unknown
alter table public.artists
  add column if not exists artist_type text
  check (artist_type in ('male','female','group','mixed','unknown'))
  default 'unknown';

update public.artists set artist_type = 'male' where name in (
  'FatBoy','Gareth.T','Gordon Flanders','JESS Law','Kudos Lam','Lester Lam',
  'Paul Kwan','劉德華','周殷廷','小肥','張天賦','曾比特','林家謙','林暐竣',
  '洪嘉豪','湯令山','范卓賢','葉振弘','蔡俊彥','邱傲然','陳健安','陳柏宇',
  '韋禮安','馮允謙','黃明德'
);
update public.artists set artist_type = 'female' where name in (
  'Amy Lo','JW','Jessica Chan 陳苡臻','Kiri T','Serrini','moon tang','家麗',
  '容祖兒','岑寧兒','康堤','張蔓姿','徐佳瑩','施詩然','李佳薇','李晞彤',
  '梁詠琪','楊千嬅','泳兒','炎明熹','王家晴','王菀之','王菲','蘇詠淳',
  '衛蘭','連詩雅','邱彥筒','郁可唯','鄧麗欣','鄭秀文','鄭芷淇','鍾嘉欣',
  '陳泳伽','陳蕾','麗英','黃妍','黃淑蔓'
);
update public.artists set artist_type = 'group' where name in (
  'COLLAR','Cozy Syndrome','Dear Jane','Fabel','Hedgehog','Honey Punch',
  'Locksmiths 開鎖佬','MIRROR','Nowhere Boys','PER SE','Pandora',
  'RubberBand','The Hertz','VIVA','Zpecial','咖啡因公園'
);
update public.artists set artist_type = 'mixed' where name in (
  '張蔓姿 / 康聰@Zpecial','曾傲棐 / Serrini','李駿傑 / 邱彥筒',
  '林暐竣 / FYP','江若琳 / Bliss','蘇雅琳 (feat. 謝安琪)',
  '魏浚笙 / Nancy Kwai'
);
-- Remaining artists stay 'unknown' (COPAK, FYP, Freeeboyzzzz, HEIBI,
-- KOWLOON K, Kaelyn, REVERY, TELLER, etc.) until classified in admin.
