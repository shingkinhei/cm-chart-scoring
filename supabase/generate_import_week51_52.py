#!/usr/bin/env python3
"""Generate import-week51-52.sql/.json + verify script from transcribed forum data.
Source: CM會員共和榜 Week 51 (tid=29700) & Week 52 (tid=29735), read 2026-12-27.
Entry format per chart line: ChartName|kind|title~artist;title~artist;...
Positions are order in list. Raw variants kept; canonicalised in code below.
"""
import json, re
from pathlib import Path

W51 = r"""
Daabinlo's Music Chart|regular|沉進海的星~蘇詠淳;天下無敵~陳健安;木漏日~RubberBand;JW²情歌~JW王灝兒;好好笑 咩~Pandora;葬花辭~Ivy 蘇雅琳 (Feat. 謝安琪);旁邊~泳兒;The Demo~周殷廷;SNOWMAN~林家謙;告白羊群~Alice施詩然;不在場（Are You There?）~馮允謙 (feat. Amy Lo);翻風~陳蕾;心情保養指引~Jessica Chan 陳苡臻;WINGS~VIVA;Without You~Teller
Yan's music choice|regular|專注~張蔓姿;隨處惹塵埃~Serrini;也許撐不下去~曾比特;記得不記得~Zpecial;天下無敵~陳健安;SNOWMAN~林家謙;木漏日~RubberBand;(almost) perfect girl~COLLAR;旁邊~泳兒;尾班車~freeeboyzzzz;巨人之力~黃明德;無情力~陳泳伽;Breathe In, Breathe Out~馮允謙;蔓中無一美少女~黃淑蔓;漸變色的雨~蘇詠淳;紙皮屋~鄭芷淇;JW²情歌~JW;喜歡我~麗英;靜靜的度過~張蔓姿/Zpecial;有一位懂我~張天賦
LWY Weekly Top 20|regular|就算我錯漏百出~Kiri T;翻風~陳蕾;天下無敵~陳健安;隨處惹塵埃~Serrini;旁邊~泳兒;SNOWMAN~林家謙;也許撐不下去~曾比特;漸變色的雨~蘇詠淳;還在~岑寧兒;沉進海的星~蘇詠淳
LIVESONG CHART|regular|Breathe In, Breath Out~馮允謙*;BOOM BOOM BAK~容祖兒;木漏日~RubberBand*;天下無敵~陳健安*;無情力~陳詠伽;SNOWMAN~林家謙;WINGS~VIVA;(almost) perfect girl~COLLAR;FINGERS CROSSED~Carina 李晞彤*;藏龍十二~MIRROR
QUAN's CHART|regular|專注~張蔓姿;木漏日~RubberBand;旁邊~泳兒;隨處惹塵埃~Serrini;天下無敵~陳健安;藍染~Amy Lo;要還~CONSTANCE;(almost) perfect girl~COLLAR;Breathe In, Breathe Out~馮允謙;SNOWMAN~林家謙
Billboard Plugged 10|regular|喜歡我~麗英;Steve&Jobs~Locksmiths開鎖佬;還在~岑寧兒;渡我~moon tang;蔓中無一美少女~黃淑蔓;漸變色的雨~蘇詠淳;世界在這晚變得温柔~林暐竣 / FYP;講不出的原因~Lester Lam;冬天沒有說~Gordon Flanders;有一位懂我~張天賦
SSN Chart|regular|天下無敵~陳健安;好好笑 咩~Pandora;無情力~陳泳伽;SNOWMAN~林家謙;泡~炎明熹;隨處惹塵埃~Serrini;Boom Boom Bak~容祖兒;Breathe In, Breathe Out~馮允謙;木漏日~RubberBand;葬花辭~蘇雅琳 / 謝安琪;沉進海的星~蘇詠淳;蔓中無一美少女~黃淑蔓;一場自我對話~鄭秀文;講講講~邱傲然;痛苦的詮釋~楊千嬅;記得不記得~Zpecial;喜歡我~麗英;千億個白晝~范卓賢;藏龍十二~MIRROR;我年輕過~劉德華
CKKL Music Choice|regular|有一位懂我~張天賦;離家出走~Nowhere boys;Breathe in, breathe out~馮允謙;反悔掣~Kudos Lam;一場自我對話~鄭秀文;Break-A-Way~衛蘭;(almost) perfect girl~Collar;無情力~陳泳伽;天下無敵~陳健安;WINGS~VIVA;隨處惹塵埃~Serrini;SNOWMAN~林家謙;千億個白晝~范卓賢;聲音的隱喻~徐佳瑩;就算我錯漏百出~Kiri T;喜歡我~麗英;藏龍十二~Mirror;講講講~邱傲然;BOOM BOOM BAK~容祖兒;也許撐不下去~曾比特
Nick's Music Selection|regular|Breathe In, Breathe Out~馮允謙;反悔掣~Kudos Lam;無情力~陳泳伽;淺粉紅~Gareth.T;玫瑰、狐狸與他的夢~KOWLOON K;without you~TELLER;陰天慢慢去~COPAK;Last Bite~邱彥筒;講不出的原因~藍奕持;痛苦的詮釋~楊千嬅;有一位懂我~張天賦;好歌獻給你~Kaelyn;十二月照常營業~Hedgehog;愛上你的我就像個廢物~家麗;記得不記得~ZPECIAL
Kwanie Music Picks|regular|沉進海的星~蘇詠淳;隨處惹塵埃~Serrini;天下無敵~陳健安;without you~TELLER;喜歡我~麗英;反悔掣~Kudos Lam;Whistle~李駿傑 / 邱彥筒;一場自我對話~鄭秀文;痛苦的詮釋~楊千嬅;Breathe In, Breathe Out~馮允謙;記得不記得~Zpecial;還在~岑寧兒;千億個白晝~范卓賢;木漏日~RubberBand;Cozy Winter~Cozy Syndrome;我很重但你肯牽手~FatBoy;無情力~陳泳伽;藏龍十二~MIRROR;蔓中無一美少女~黃淑蔓;十二月照常營業~Hedgehog
A Powerpick|regular|一場自我對話~鄭秀文;天下無敵~陳健安;痛苦的詮釋~楊千嬅;SNOWMAN~林家謙;木漏日~Rubberband;藏龍十二~MIRROR;隨處惹塵埃~Serrini;渡我~moon tang+陳蕾;記得不記得~Zpecial;Breathe in, breathe out~馮允謙
Cyrus Music Choice|regular|天下無敵 [1]~陳健安;就算我錯漏百出~Kiri T;TURBULENCE 漩~Honey Punch;反悔掣~Kudos Lam;隨處惹塵埃 [1]~Serrini;呀!!!~The Hertz;巨人之力~黃明德;好好笑 咩~Pandora;渡我 [1]~moon tang;喜歡我~麗英
Garacy's Music Choice|regular|用武之地~FYP;木漏日~RubberBand;旁邊~泳兒;without you~TELLER;天下無敵~陳健安;一場自我對話~鄭秀文;隨處惹塵埃~Serrini;反悔制~Kudos Lam;Breathe In, Breathe Out~馮允謙;SNOWMAN~林家謙
Jayant Replay|regular|隨處惹塵埃 (2 Weeks No.1)~Serrini;不在場~馮允謙;沉進海的星 (1 Week No.1)~Vincy 蘇詠淳;SNOWMAN (1 Week No.1)~林家謙;附屬藍圖~Kudos Lam;FINGERS CROSSED~CARINA 李晞彤;天下無敵 (1 Week No.1)~陳健安;Yes but No~王菀之;渡我 (studio version)~moon tang / 陳蕾;在搖搖板上相對的我們~Gigi 炎明熹
CC Music Collection|regular|YES BUT NO~王菀之;隨處惹塵埃~Serrini;渡我~moon tang;還在~岑寧兒;喜歡的症狀~Revery;專注~張蔓姿;天下無敵~陳健安;Breathe In, Breathe Out~馮允謙;翻風~陳蕾;木漏日~RubberBand;葬花辭 (feat. 謝安琪)~蘇雅琳;Last Bite~邱彥筒;心動一半~Gareth.T;講不出的原因~Lester Lam;有一位懂我~張天賦
Wonders Music Recommendation|regular|一場自我對話~鄭秀文;SNOWMAN~林家謙;漸變色的雨~蘇詠淳;戒糖失敗~洪嘉豪;木漏日~RubberBand;Breathe In, Breathe Out~馮允謙;聲音的隱喻~徐佳瑩;葬花辭~蘇雅琳;旁邊~泳兒;Wings~VIVA
Musicland 歌曲推介流行榜|regular|天下無敵~陳健安;翻風~陳蕾;也許撐不下去~曾比特;旁邊~泳兒;漸變色的雨~蘇詠淳;葬花辭~蘇雅琳;淺粉紅~Gareth.T;好好笑 咩~Pandora;一場自我對話~鄭秀文;戒糖失敗~洪嘉豪;離苦~林暐竣;木漏日~RubberBand;SNOWMAN~林家謙;現實太少偶像劇~Dear Jane;有一位懂我~張天賦;without you~TELLER;痛苦的詮釋~楊千嬅;蔓中無一美少女~黃淑蔓;累就回家~梁詠琪;反悔掣~Kudos Lam
CY MUSIC PICK|rotating|尚有愛的資格~陳柏宇;空想家~關立;葬花辭 (feat. 謝安琪)~蘇雅琳;痛苦的詮釋~楊千嬅;喜歡我~麗英;木漏日~RubberBand;一場自我對話~鄭秀文;有一位懂我~張天賦;淺粉紅 Pale Pink~湯令山;蔓中無一美少女~黃淑蔓;天下無敵~陳健安;SNOWMAN~林家謙;好歌獻給你~Kaelyn Chan;隨處惹塵埃~Serrini;連名字你都說錯~王家晴
Kelv's 摯愛十大|rotating|寫輪眼~JESS Law;空想家~Paul Kwan;你是來搗亂的~蔡俊彥;喜歡的症狀~REVERY;難言之隱~葉振弘;毫無代價唱我自己的歌~韋禮安;已經離我太遠~鄧麗欣;連名字你都說錯~王家晴;陽光普照~容祖兒;甲乙丙丁~李佳薇
TN Local Chart|rotating|天下無敵~陳健安;木漏日~RubberBand;一場自我對話~鄭秀文;SNOWMAN~林家謙;還在~岑寧兒;隨處惹塵埃~Serrini;旁邊~泳兒;好好笑 咩~Pandora;沉進海的星~蘇詠淳;反悔掣~Kudos Lam
"""

W52 = r"""
Daabinlo's Music Chart|regular|翻風~陳蕾;木漏日~RubberBand;旁邊~泳兒;天下無敵~陳健安;好好笑 咩~Pandora;蔓中無一美少女~黃淑蔓;無人駕駛 (5:55pm on the bus) - Live~Kiri T;漸變色的雨~蘇詠淳;WINGS~VIVA;葬花辭~Ivy 蘇雅琳 (Feat. 謝安琪);Without You~Teller;SNOWMAN~林家謙;JW²情歌~JW王灝兒;告白羊群~Alice施詩然;The Demo~周殷廷
LWY Weekly Top 20|regular|天下無敵~陳健安;漸變色的雨~蘇詠淳;隨處惹塵埃~Serrini;SNOWMAN~林家謙;還在~岑寧兒;JW²情歌~JW;旁邊~泳兒;WINGS~VIVA;Breathe In, Breathe Out~馮允謙;木漏日~RubberBand
Billboard Plugged 10|regular|講不出的原因~Lester Lam;喜歡我~麗英;漸變色的雨~蘇詠淳;還在~岑寧兒;渡我~moon tang;Steve&Jobs~Locksmiths開鎖佬;冬天沒有說~Gordon Flanders;不無非~王菲;癲到底~江若琳 / Bliss;蔓中無一美少女~黃淑蔓
LIVESONG CHART|regular|BOOM BOOM BAK~容祖兒*;Breathe In, Breath Out~馮允謙*;木漏日~RubberBand*;無情力~陳詠伽;SNOWMAN~林家謙;藏龍十二~MIRROR;天下無敵~陳健安*;WINGS~VIVA;FINGERS CROSSED~Carina 李晞彤*;(almost) perfect girl~COLLAR
Yan's music choice|regular|隨處惹塵埃~Serrini;木漏日~RubberBand;(almost) perfect girl~COLLAR;Breathe In, Breathe Out~馮允謙;冬天沒有說~Gordon Flanders;巨人之力~黃明德;漸變色的雨~蘇詠淳;記得不記得~Zpecial;無情力~陳泳伽;紙皮屋~鄭芷淇;天下無敵~陳健安;SNOWMAN~林家謙;喜歡我~麗英;蔓中無一美少女~黃淑蔓;也許撐不下去~曾比特;有一位懂我~張天賦;痛苦的詮釋~楊千嬅;專注~張蔓姿;JW²情歌~JW;講不出的原因~藍奕持
A Powerpick|regular|天下無敵~陳健安;藏龍十二~MIRROR;一場自我對話~鄭秀文;SNOWMAN~林家謙;痛苦的詮釋~楊千嬅;不無非~王菲;Breathe in, breathe out~馮允謙;木漏日~Rubberband;冬天沒有說~Gordon Flanders;還在~岑寧兒
Kwanie Music Picks|regular|天下無敵~陳健安;反悔掣~Kudos Lam;隨處惹塵埃~Serrini;Whistle~李駿傑 / 邱彥筒;還在~岑寧兒;沉進海的星~蘇詠淳;Cozy Winter~Cozy Syndrome;痛苦的詮釋~楊千嬅;喜歡我~麗英;記得不記得~Zpecial;without you~TELLER;一場自我對話~鄭秀文;無情力~陳泳伽;Breathe In, Breathe Out~馮允謙;冬天沒有說~Gordon Flanders;藏龍十二~MIRROR;我很重但你肯牽手~FatBoy;蔓中無一美少女~黃淑蔓;靜靜的度過~張蔓姿 / Zpecial;世界在這晚變得溫柔~林暐竣 / FYP
QUAN's CHART|regular|隨處惹塵埃~Serrini;SNOWMAN~林家謙;(almost) perfect girl~COLLAR;Breathe In, Breathe Out~馮允謙;木漏日~RubberBand;天下無敵~陳健安;反悔掣~Kudos Lam;Yes but No~王菀之;還在~岑寧兒;陰天慢慢去~COPAK
CC Music Collection|regular|還在~岑寧兒;木漏日~RubberBand;天下無敵~陳健安;渡我~moon tang;葬花辭 (feat. 謝安琪)~蘇雅琳;隨處惹塵埃~Serrini;喜歡的症狀~Revery;專注~張蔓姿;YES BUT NO~王菀之;Mission To Mars~Paul Kwan;反悔掣~Kudos Lam;Last Bite~邱彥筒;冬天沒有說~Gordon Flanders;漸變色的雨~蘇詠淳;陰天慢慢去~COPAK
Cyrus Music Choice|regular|就算我錯漏百出 [1]~Kiri T;天下無敵 [1]~陳健安;沉進海的星~蘇詠淳;五時花 六時變~邱彥筒;TURBULENCE 漩~Honey Punch;呀!!!~The Hertz;好好笑 咩~Pandora;隨處惹塵埃 [1]~Serrini;SNOWMAN~林家謙;蔓中無一美少女~黃淑蔓
Garacy's Music Choice|regular|天下無敵~陳健安;without you~TELLER;反悔制~Kudos Lam;Breathe In, Breathe Out~馮允謙;SNOWMAN~林家謙;木漏日~RubberBand;隨處惹塵埃~Serrini;一場自我對話~鄭秀文;漸變色的雨~蘇詠淳;Mission To Mars~Paul Kwan
SSN Chart|regular|SNOWMAN~林家謙;無情力~陳泳伽;蔓中無一美少女~黃淑蔓;講講講~邱傲然;天下無敵~陳健安;沉進海的星~蘇詠淳;痛苦的詮釋~楊千嬅;失戀太無謂~曾比特;Breathe In, Breathe Out~馮允謙;喜歡我~麗英;泡~炎明熹;Whistle~李駿傑 / 邱彥筒;友路~曾傲棐 / Serrini;一場自我對話~鄭秀文;隨處惹塵埃~Serrini;木漏日~RubberBand;Boom Boom Bak~容祖兒;My Favourite Girl~鍾嘉欣;千億個白晝~范卓賢;有一位懂我~張天賦
CKKL Music Choice|regular|木漏日~Rubberband;WINGS~VIVA;(almost) perfect girl~Collar;也許撐不下去~曾比特;聲音的隱喻~徐佳瑩;無情力~陳泳伽;還在~岑寧兒;藏龍十二~Mirror;有一位懂我~張天賦;蔓中無一美少女~黃淑蔓;SNOWMAN~林家謙;就算我錯漏百出~Kiri T;喜歡我~麗英;講講講~邱傲然;自帶光~連詩雅;BOOM BOOM BAK~容祖兒;Last Bite~邱彥筒;銀耳~郁可唯;漸變色的雨~蘇詠淳;記得不記得~Zpecial
Nick's Music Selection|regular|淺粉紅~Gareth.T;Last Bite~邱彥筒;有一位懂我~張天賦;陰天慢慢去~COPAK;十二月照常營業~Hedgehog;玫瑰、狐狸與他的夢~KOWLOON K;講不出的原因~藍奕持;刺蝟的智慧~小肥;友路~曾傲棐/Serrini;記得不記得~ZPECIAL;野望~Fabel;還在~岑寧兒;反悔掣~Kudos Lam;忽然一吻~咖啡因公園;BOOM BOOM BAK~容祖兒
Wonders Music Recommendation|regular|漸變色的雨~蘇詠淳;SNOWMAN~林家謙;聲音的隱喻~徐佳瑩;Breathe In, Breathe Out~馮允謙;戒糖失敗~洪嘉豪;野望~Fabel;葬花辭~蘇雅琳;木漏日~RubberBand;Wings~VIVA;Last Bite~邱彥筒
LLL TOP20 Music Chart|rotating|天下無敵~陳健安;好好笑 咩~Pandora;翻風~陳蕾;世界在這晚變得溫柔~林暐竣/FYP;隨處惹塵埃~Serrini;SNOWMAN~林家謙;反悔掣~Kudos Lam;(almost) perfect girl~COLLAR;一場自我對話~鄭秀文;喜歡我~麗英;古董相機~岑寧兒;大楷人生~PER SE;也許撑不下去~曾比特;木漏日~RubberBand;漸變色的雨~蘇詠淳;Yes but No~王菀之;旁邊~泳兒;用武之地~FYP;專注~張蔓姿;泡~炎明熹
My Music Chart|rotating|SNOWMAN~林家謙;漸變色的雨~蘇詠淳;旁邊~泳兒;還在~岑寧兒;反悔掣~Kudos Lam;世界在這晚變得温柔~林暐竣 / FYP;有一位懂我~張天賦;好好笑 咩~Pandora;遺失的靈魂~徐佳瑩;喜歡我~麗英
AYCK 粵語流行榜|rotating|有一位懂我~張天賦;SNOWMAN~林家謙;(almost) perfect girl~COLLAR;也許撐不下去~曾比特;天下無敵~陳健安;你好就夠~魏浚笙 x Nancy Kwai;Breathe In, Breathe Out~馮允謙;木漏日~RubberBand;一場自我對話~鄭秀文;靜靜的度過~張蔓姿 x 康聰@Zpecial;旁邊~泳兒;隨處惹塵埃~Serrini;蔓中無一美少女~黃淑蔓;漸變色的雨~蘇詠淳;痛苦的詮釋~楊千嬅
LMC|rotating|SNOWMAN~林家謙;喜歡我~麗英;WINGS~VIVA;福來的日子~黃妍;好好笑 咩~Pandora;BOOM BOOM BAK~容祖兒;反悔掣~Kudos Lam;(almost) perfect girl~COLLAR;給我一次機會可不可~HEIBI;Mission To Mars~Paul Kwan
JL推介榜|rotating|空想家~Paul Kwan;SNOWMAN~林家謙;世界在這晚變得溫柔~林暐竣/FYP;喜歡我~麗英;無情力~陳泳伽;泡~炎明熹;隨處惹塵埃~Serrini;BOOM BOOM BAK~容祖兒;WINGS~VIVA;友路~曾傲棐/Serrini
"""

MISSING_W52 = ["Musicland 歌曲推介流行榜", "Jayant Replay", "MCMusic Selection", "蔡健雅專榜"]
# kind for missing-only charts (not in either week's published lists): regular default
EXTRA_CHARTS = {"MCMusic Selection": "regular", "蔡健雅專榜": "regular"}

TITLE_MAP = {
    "反悔制": "反悔掣",
    "Breathe In, Breath Out": "Breathe In, Breathe Out",
    "WINGS": "Wings",
    "BOOM BOOM BAK": "Boom Boom Bak",
    "YES BUT NO": "Yes but No",
    "呀!!!": "呀！！！",
    "世界在這晚變得温柔": "世界在這晚變得溫柔",
    "也許撑不下去": "也許撐不下去",
    "不在場（Are You There?）": "不在場",
    "葬花辭 (feat. 謝安琪)": "葬花辭",
}
ARTIST_MAP = {
    "陳詠伽": "陳泳伽", "JW王灝兒": "JW", "Alice施詩然": "施詩然",
    "Ivy 蘇雅琳 (Feat. 謝安琪)": "蘇雅琳 (feat. 謝安琪)",
    "蘇雅琳 / 謝安琪": "蘇雅琳 (feat. 謝安琪)",
    "蘇雅琳": None,  # resolved per-title below
    "CONSTANCE": "康堤", "藍奕持": "Lester Lam", "關立": "Paul Kwan",
    "Carina 李晞彤": "李晞彤", "CARINA 李晞彤": "李晞彤",
    "Vincy 蘇詠淳": "蘇詠淳", "Gigi 炎明熹": "炎明熹",
    "馮允謙 (feat. Amy Lo)": "馮允謙",
    "moon tang+陳蕾": "moon tang", "moon tang / 陳蕾": "moon tang",
    "Locksmiths開鎖佬": "Locksmiths 開鎖佬",
    "林暐竣/FYP": "林暐竣 / FYP",
    "張蔓姿/Zpecial": "張蔓姿 / 康聰@Zpecial",
    "張蔓姿 / Zpecial": "張蔓姿 / 康聰@Zpecial",
    "張蔓姿 x 康聰@Zpecial": "張蔓姿 / 康聰@Zpecial",
    "曾傲棐/Serrini": "曾傲棐 / Serrini",
    "魏浚笙 x Nancy Kwai": "魏浚笙 / Nancy Kwai",
    "Kaelyn Chan": "Kaelyn",
}
# case-insensitive artist canonicalisation
ARTIST_CI = {k.lower(): v for k, v in {
    "RubberBand": "RubberBand", "COLLAR": "COLLAR", "MIRROR": "MIRROR",
    "TELLER": "TELLER", "Zpecial": "Zpecial", "REVERY": "REVERY",
    "freeeboyzzzz": "Freeeboyzzzz", "Nowhere Boys": "Nowhere Boys",
}.items()}
TITLE_CI = {k.lower(): v for k, v in {
    "without you": "without you", "Breathe In, Breathe Out": "Breathe In, Breathe Out",
}.items()}

def canon(title, artist):
    title = title.strip(); artist = artist.strip().rstrip("*").strip()
    title = re.sub(r"\s*\[\d+\]\s*$", "", title)
    title = re.sub(r"\s*\(\d+ Weeks? No\.1\)\s*$", "", title)
    title = re.sub(r"\s*\(studio version\)\s*$", "", title)
    title = TITLE_MAP.get(title, TITLE_CI.get(title.lower(), title))
    if title == "葬花辭" and artist == "蘇雅琳":
        artist = "蘇雅琳 (feat. 謝安琪)"
    elif artist in ARTIST_MAP and ARTIST_MAP[artist]:
        artist = ARTIST_MAP[artist]
    else:
        artist = ARTIST_CI.get(artist.lower(), artist)
    return title, artist

def parse(raw):
    charts = []
    for line in raw.strip().splitlines():
        name, kind, entries = line.split("|", 2)
        ents = []
        for i, e in enumerate(entries.split(";"), 1):
            t, a = e.split("~", 1)
            t, a = canon(t, a)
            ents.append({"position": i, "title": t, "artist": a})
        charts.append({"name": name, "kind": kind, "entries": ents})
    return charts

def build():
    data = {"weeks": [
        {"year": 2026, "week": 51, "charts": parse(W51), "missing": []},
        {"year": 2026, "week": 52, "charts": parse(W52), "missing": MISSING_W52},
    ], "extra_charts": EXTRA_CHARTS}
    return data

def scores(week):
    agg = {}
    for ch in week["charts"]:
        for e in ch["entries"]:
            if e["position"] > 10: continue
            k = (e["title"], e["artist"])
            s = agg.setdefault(k, {"title": e["title"], "artist": e["artist"],
                "total": 0, "chart_count": 0, "champions": 0, "runners_up": 0,
                "thirds": 0, "best": 99})
            s["total"] += 13 - e["position"]; s["chart_count"] += 1
            s["champions"] += e["position"] == 1
            s["runners_up"] += e["position"] == 2
            s["thirds"] += e["position"] == 3
            s["best"] = min(s["best"], e["position"])
    return sorted(agg.values(), key=lambda s: (-s["total"], -s["champions"],
        -s["runners_up"], -s["thirds"], -s["chart_count"], s["best"]))

EXPECTED_TOP10 = {
 51: [("天下無敵","陳健安",139),("隨處惹塵埃","Serrini",97),("木漏日","RubberBand",89),
      ("SNOWMAN","林家謙",78),("Breathe In, Breathe Out","馮允謙",65),("一場自我對話","鄭秀文",64),
      ("旁邊","泳兒",57),("反悔掣","Kudos Lam",44),("沉進海的星","蘇詠淳",41),("好好笑 咩","Pandora",34)],
 52: [("SNOWMAN","林家謙",125),("天下無敵","陳健安",119),("木漏日","RubberBand",88),
      ("隨處惹塵埃","Serrini",76),("Breathe In, Breathe Out","馮允謙",67),("漸變色的雨","蘇詠淳",59),
      ("還在","岑寧兒",59),("（almost) perfect girl".replace("（","("),"COLLAR",53),
      ("反悔掣","Kudos Lam",47),("喜歡我","麗英",44)],
}
# Full forum tables: (title, artist, chart_count, champions, runners_up, thirds, total)
FULL51 = """天下無敵~陳健安~15/4/2/2/139;隨處惹塵埃~Serrini~11/1/3/0/97;木漏日~RubberBand~11/0/3/2/89;SNOWMAN~林家謙~11/0/1/0/78;Breathe In, Breathe Out~馮允謙~10/2/0/1/65;一場自我對話~鄭秀文~8/2/0/1/64;旁邊~泳兒~8/0/0/2/57;反悔掣~Kudos Lam~6/0/1/0/44;沉進海的星~蘇詠淳~5/2/0/1/41;好好笑 咩~Pandora~5/0/1/0/34;無情力~陳泳伽~4/0/0/2/33;渡我~moon tang~5/0/0/1/32;葬花辭~蘇雅琳 (feat. 謝安琪)~5/0/0/1/32;專注~張蔓姿~3/2/0/0/31;喜歡我~麗英~4/1/0/0/31;還在~岑寧兒~4/0/0/1/31;漸變色的雨~蘇詠淳~4/0/0/1/30;翻風~陳蕾~3/0/2/0/26;也許撐不下去~曾比特~3/0/0/2/26;痛苦的詮釋~楊千嬅~4/0/0/1/26;without you~TELLER~3/0/0/0/25;就算我錯漏百出~Kiri T~2/1/1/0/23;空想家~Paul Kwan~2/0/2/0/22;(almost) perfect girl~COLLAR~4/0/0/0/21;有一位懂我~張天賦~3/1/0/0/20;Yes but No~王菀之~2/1/0/0/17;Boom Boom Bak~容祖兒~2/0/1/0/17;喜歡的症狀~REVERY~2/0/0/0/17;淺粉紅~Gareth.T~2/0/0/0/15;記得不記得~Zpecial~2/0/0/0/13;寫輪眼~JESS Law~1/1/0/0/12;尚有愛的資格~陳柏宇~1/1/0/0/12;用武之地~FYP~1/1/0/0/12;戒糖失敗~洪嘉豪~2/0/0/0/12;Wings~VIVA~3/0/0/0/12;Steve&Jobs~Locksmiths 開鎖佬~1/0/1/0/11;離家出走~Nowhere Boys~1/0/1/0/11;不在場~馮允謙~1/0/1/0/11;蔓中無一美少女~黃淑蔓~2/0/0/0/11;FINGERS CROSSED~李晞彤~2/0/0/0/11;TURBULENCE 漩~Honey Punch~1/0/0/1/10;你是來搗亂的~蔡俊彥~1/0/0/1/10;藏龍十二~MIRROR~2/0/0/0/10;JW²情歌~JW~1/0/0/0/9;講不出的原因~Lester Lam~2/0/0/0/9;難言之隱~葉振弘~1/0/0/0/8;附屬藍圖~Kudos Lam~1/0/0/0/8;玫瑰、狐狸與他的夢~KOWLOON K~1/0/0/0/8;泡~炎明熹~1/0/0/0/8;Break-A-Way~衛蘭~1/0/0/0/7;藍染~Amy Lo~1/0/0/0/7;毫無代價唱我自己的歌~韋禮安~1/0/0/0/7;呀！！！~The Hertz~1/0/0/0/7;Whistle~李駿傑 / 邱彥筒~1/0/0/0/6;聲音的隱喻~徐佳瑩~1/0/0/0/6;陰天慢慢去~COPAK~1/0/0/0/6;要還~康堤~1/0/0/0/6;巨人之力~黃明德~1/0/0/0/6;世界在這晚變得溫柔~林暐竣 / FYP~1/0/0/0/6;已經離我太遠~鄧麗欣~1/0/0/0/6;The Demo~周殷廷~1/0/0/0/5;Last Bite~邱彥筒~1/0/0/0/5;連名字你都說錯~王家晴~1/0/0/0/5;陽光普照~容祖兒~1/0/0/0/4;淺粉紅 Pale Pink~湯令山~1/0/0/0/4;冬天沒有說~Gordon Flanders~1/0/0/0/4;尾班車~Freeeboyzzzz~1/0/0/0/3;告白羊群~施詩然~1/0/0/0/3;在搖搖板上相對的我們~炎明熹~1/0/0/0/3;甲乙丙丁~李佳薇~1/0/0/0/3"""
FULL52 = """SNOWMAN~林家謙~13/3/4/0/125;天下無敵~陳健安~12/5/1/1/119;木漏日~RubberBand~11/1/3/1/88;隨處惹塵埃~Serrini~9/2/0/2/76;Breathe In, Breathe Out~馮允謙~9/0/1/0/67;漸變色的雨~蘇詠淳~7/1/2/1/59;還在~岑寧兒~8/1/0/0/59;(almost) perfect girl~COLLAR~7/0/0/4/53;反悔掣~Kudos Lam~6/0/1/1/47;喜歡我~麗英~7/0/2/0/44;Wings~VIVA~7/0/1/1/43;無情力~陳泳伽~5/0/1/0/39;好好笑 咩~Pandora~5/0/1/0/38;有一位懂我~張天賦~4/1/0/1/32;旁邊~泳兒~3/0/0/2/26;世界在這晚變得溫柔~林暐竣 / FYP~3/0/0/1/26;蔓中無一美少女~黃淑蔓~5/0/0/1/26;Boom Boom Bak~容祖兒~3/1/0/0/24;沉進海的星~蘇詠淳~3/0/0/1/24;藏龍十二~MIRROR~3/0/1/0/23;一場自我對話~鄭秀文~4/0/0/1/23;翻風~陳蕾~2/1/0/1/22;痛苦的詮釋~楊千嬅~3/0/0/0/19;講不出的原因~Lester Lam~2/1/0/0/18;聲音的隱喻~徐佳瑩~2/0/0/1/18;也許撐不下去~曾比特~2/0/0/0/18;冬天沒有說~Gordon Flanders~3/0/0/0/18;渡我~moon tang~2/0/0/0/17;葬花辭~蘇雅琳 (feat. 謝安琪)~3/0/0/0/17;Last Bite~邱彥筒~2/0/1/0/14;就算我錯漏百出~Kiri T~1/1/0/0/12;淺粉紅~Gareth.T~1/1/0/0/12;空想家~Paul Kwan~1/1/0/0/12;陰天慢慢去~COPAK~2/0/0/0/12;不無非~王菲~2/0/0/0/12;without you~TELLER~1/0/1/0/11;記得不記得~Zpecial~3/0/0/0/11;Whistle~李駿傑 / 邱彥筒~1/0/0/0/9;講講講~邱傲然~1/0/0/0/9;福來的日子~黃妍~1/0/0/0/9;五時花 六時變~邱彥筒~1/0/0/0/9;Yes but No~王菀之~2/0/0/0/9;Mission To Mars~Paul Kwan~3/0/0/0/9;TURBULENCE 漩~Honey Punch~1/0/0/0/8;戒糖失敗~洪嘉豪~1/0/0/0/8;十二月照常營業~Hedgehog~1/0/0/0/8;Steve&Jobs~Locksmiths 開鎖佬~1/0/0/0/7;JW²情歌~JW~1/0/0/0/7;野望~Fabel~1/0/0/0/7;玫瑰、狐狸與他的夢~KOWLOON K~1/0/0/0/7;泡~炎明熹~1/0/0/0/7;呀！！！~The Hertz~1/0/0/0/7;你好就夠~魏浚笙 / Nancy Kwai~1/0/0/0/7;巨人之力~黃明德~1/0/0/0/7;友路~曾傲棐 / Serrini~2/0/0/0/7;Cozy Winter~Cozy Syndrome~1/0/0/0/6;無人駕駛 (5:55pm on the bus) - Live~Kiri T~1/0/0/0/6;喜歡的症狀~REVERY~1/0/0/0/6;專注~張蔓姿~1/0/0/0/5;刺蝟的智慧~小肥~1/0/0/0/5;失戀太無謂~曾比特~1/0/0/0/5;FINGERS CROSSED~李晞彤~1/0/0/0/4;癲到底~江若琳 / Bliss~1/0/0/0/4;遺失的靈魂~徐佳瑩~1/0/0/0/4;給我一次機會可不可~HEIBI~1/0/0/0/4;紙皮屋~鄭芷淇~1/0/0/0/3;靜靜的度過~張蔓姿 / 康聰@Zpecial~1/0/0/0/3"""
FULL = {51: FULL51, 52: FULL52}

def parse_full(s):
    out = {}
    for row in s.split(";"):
        t, a, nums = row.split("~")
        cc, ch, ru, th, tot = map(int, nums.split("/"))
        out[(t, a)] = (cc, ch, ru, th, tot)
    return out

def verify(data):
    ok = True
    for week in data["weeks"]:
        wk = week["week"]; ranked = scores(week)
        print(f"== Week {wk}: {len(week['charts'])} submitted charts, "
              f"{sum(len(c['entries']) for c in week['charts'])} entries, "
              f"{len(ranked)} scoring songs ==")
        top10 = [(s["title"], s["artist"], s["total"]) for s in ranked[:10]]
        exp = EXPECTED_TOP10[wk]
        for i, (got, e) in enumerate(zip(top10, exp), 1):
            mark = "OK " if got == e else "MISMATCH"
            if got != e: ok = False
            print(f"  {i:2d} [{mark}] {got[0]} — {got[1]} {got[2]}"
                  + ("" if got == e else f"  (expected {e[0]} — {e[1]} {e[2]})"))
        full = parse_full(FULL[wk])
        got_map = {(s["title"], s["artist"]): (s["chart_count"], s["champions"],
                   s["runners_up"], s["thirds"], s["total"]) for s in ranked}
        diffs = []
        for k in sorted(set(full) | set(got_map)):
            if full.get(k) != got_map.get(k):
                diffs.append((k, got_map.get(k), full.get(k)))
        if diffs:
            ok = False
            print(f"  Full-table diffs ({len(diffs)}):")
            for k, g, e in diffs:
                print(f"    {k[0]} — {k[1]}: got {g} expected {e}")
        else:
            print(f"  Full table: all {len(full)} songs match forum "
                  f"(chart_count/champions/runners_up/thirds/total).")
    print("VERIFY:", "PASS" if ok else "FAIL")
    return ok

def q(s): return "'" + s.replace("'", "''") + "'"

def to_sql(data):
    charts = {}
    for week in data["weeks"]:
        for c in week["charts"]: charts[c["name"]] = c["kind"]
    for n, k in data["extra_charts"].items(): charts.setdefault(n, k)
    artists, songs = set(), set()
    for week in data["weeks"]:
        for c in week["charts"]:
            for e in c["entries"]:
                artists.add(e["artist"]); songs.add((e["title"], e["artist"]))
    L = []
    L.append("-- CM會員共和榜 Week 51 & 52 import (idempotent; safe to re-run).")
    L.append("-- Source: cmusichart tid=29700 (W51), tid=29735 (W52), read 2026-12-27.")
    L.append("-- Scoring: Top 10 per chart = 12..3 points (generated column).")
    L.append("begin;")
    L.append("insert into public.weeks (year, week) values (2026,51),(2026,52)")
    L.append("  on conflict (year, week) do nothing;")
    L.append("insert into public.charts (name, kind) values")
    L.append(",\n".join(f"  ({q(n)},{q(k)})" for n, k in sorted(charts.items())))
    L.append("  on conflict (name) do update set kind = excluded.kind;")
    L.append("insert into public.artists (name) values")
    L.append(",\n".join(f"  ({q(a)})" for a in sorted(artists)))
    L.append("  on conflict (name) do nothing;")
    L.append("insert into public.songs (title, normalized_title, primary_artist_id)")
    L.append("select v.title, lower(trim(v.title)), a.id from (values")
    L.append(",\n".join(f"  ({q(t)},{q(a)})" for t, a in sorted(songs)))
    L.append(") as v(title, artist) join public.artists a on a.name = v.artist")
    L.append("  on conflict (normalized_title, primary_artist_id) do nothing;")
    L.append("insert into public.song_artists (song_id, artist_id, role, share)")
    L.append("select s.id, s.primary_artist_id, 'primary', 1 from public.songs s")
    L.append("  on conflict (song_id, artist_id) do nothing;")
    L.append("-- Replace entries/week_charts for these two weeks (idempotency).")
    L.append("delete from public.chart_entries where week_id in")
    L.append("  (select id from public.weeks where year=2026 and week in (51,52));")
    L.append("delete from public.week_charts where week_id in")
    L.append("  (select id from public.weeks where year=2026 and week in (51,52));")
    rows, wc = [], []
    for week in data["weeks"]:
        for c in week["charts"]:
            wc.append((week["week"], c["name"], "true"))
            for e in c["entries"]:
                rows.append((week["week"], c["name"], e["position"], e["title"], e["artist"]))
        for name in week["missing"]:
            wc.append((week["week"], name, "false"))
    L.append("insert into public.week_charts (week_id, chart_id, submitted)")
    L.append("select w.id, c.id, v.submitted from (values")
    L.append(",\n".join(f"  ({wk},{q(n)},{s})" for wk, n, s in wc))
    L.append(") as v(week, chart, submitted)")
    L.append("join public.weeks w on w.year=2026 and w.week=v.week")
    L.append("join public.charts c on c.name=v.chart")
    L.append("  on conflict (week_id, chart_id) do update set submitted=excluded.submitted;")
    L.append("insert into public.chart_entries (week_id, chart_id, song_id, position)")
    L.append("select w.id, c.id, s.id, v.position from (values")
    L.append(",\n".join(f"  ({wk},{q(cn)},{pos},{q(t)},{q(a)})" for wk, cn, pos, t, a in rows))
    L.append(") as v(week, chart, position, title, artist)")
    L.append("join public.weeks w on w.year=2026 and w.week=v.week")
    L.append("join public.charts c on c.name=v.chart")
    L.append("join public.artists a on a.name=v.artist")
    L.append("join public.songs s on s.normalized_title=lower(trim(v.title))")
    L.append("  and s.primary_artist_id=a.id")
    L.append("  on conflict (week_id, chart_id, position) do nothing;")
    L.append("commit;")
    return "\n".join(L) + "\n"

VERIFY_SCRIPT = '''#!/usr/bin/env python3
"""Verify import-week51-52.json scoring vs forum Top 10 + full tables."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from generate_import_week51_52 import verify
data = json.loads((Path(__file__).parent / "import-week51-52.json").read_text())
raise SystemExit(0 if verify(data) else 1)
'''

if __name__ == "__main__":
    here = Path(__file__).parent
    data = build()
    (here / "import-week51-52.json").write_text(
        json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    (here / "import-week51-52.sql").write_text(to_sql(data))
    (here / "verify_import_week51_52.py").write_text(VERIFY_SCRIPT)
    ok = verify(data)
    raise SystemExit(0 if ok else 1)
