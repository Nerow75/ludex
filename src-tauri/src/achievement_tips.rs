//! Astuces de succès écrites par Ludex : un fichier par appid Steam (6 pour GTA VI), embarqué dans l'app.
//! La partie qui dévoile le jeu reste à part, et un succès caché ne donne rien avant d'être révélé.

use crate::achievement_guides::api_name_ok;
use crate::achievement_lists::source_of;
use crate::library::Achievement;
use crate::{blocking, AppState};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const FILES: &[(u32, &str)] = &[
    (6, include_str!("achievement_tips/6.json")),
    (400, include_str!("achievement_tips/400.json")),
    (620, include_str!("achievement_tips/620.json")),
    (8_190, include_str!("achievement_tips/8190.json")),
    (8_870, include_str!("achievement_tips/8870.json")),
    (12_210, include_str!("achievement_tips/12210.json")),
    (21_690, include_str!("achievement_tips/21690.json")),
    (22_380, include_str!("achievement_tips/22380.json")),
    (28_000, include_str!("achievement_tips/28000.json")),
    (35_140, include_str!("achievement_tips/35140.json")),
    (39_140, include_str!("achievement_tips/39140.json")),
    (42_680, include_str!("achievement_tips/42680.json")),
    (42_700, include_str!("achievement_tips/42700.json")),
    (105_600, include_str!("achievement_tips/105600.json")),
    (108_710, include_str!("achievement_tips/108710.json")),
    (110_800, include_str!("achievement_tips/110800.json")),
    (201_810, include_str!("achievement_tips/201810.json")),
    (203_160, include_str!("achievement_tips/203160.json")),
    (206_420, include_str!("achievement_tips/206420.json")),
    (209_000, include_str!("achievement_tips/209000.json")),
    (221_260, include_str!("achievement_tips/221260.json")),
    (224_060, include_str!("achievement_tips/224060.json")),
    (228_380, include_str!("achievement_tips/228380.json")),
    (233_270, include_str!("achievement_tips/233270.json")),
    (234_080, include_str!("achievement_tips/234080.json")),
    (235_600, include_str!("achievement_tips/235600.json")),
    (238_320, include_str!("achievement_tips/238320.json")),
    (239_140, include_str!("achievement_tips/239140.json")),
    (239_160, include_str!("achievement_tips/239160.json")),
    (243_470, include_str!("achievement_tips/243470.json")),
    (268_050, include_str!("achievement_tips/268050.json")),
    (268_910, include_str!("achievement_tips/268910.json")),
    (271_590, include_str!("achievement_tips/271590.json")),
    (275_850, include_str!("achievement_tips/275850.json")),
    (289_650, include_str!("achievement_tips/289650.json")),
    (292_030, include_str!("achievement_tips/292030.json")),
    (292_120, include_str!("achievement_tips/292120.json")),
    (294_040, include_str!("achievement_tips/294040.json")),
    (298_110, include_str!("achievement_tips/298110.json")),
    (307_190, include_str!("achievement_tips/307190.json")),
    (312_670, include_str!("achievement_tips/312670.json")),
    (316_790, include_str!("achievement_tips/316790.json")),
    (356_190, include_str!("achievement_tips/356190.json")),
    (359_870, include_str!("achievement_tips/359870.json")),
    (367_520, include_str!("achievement_tips/367520.json")),
    (368_260, include_str!("achievement_tips/368260.json")),
    (371_660, include_str!("achievement_tips/371660.json")),
    (377_160, include_str!("achievement_tips/377160.json")),
    (377_840, include_str!("achievement_tips/377840.json")),
    (379_430, include_str!("achievement_tips/379430.json")),
    (379_720, include_str!("achievement_tips/379720.json")),
    (391_220, include_str!("achievement_tips/391220.json")),
    (395_170, include_str!("achievement_tips/395170.json")),
    (397_540, include_str!("achievement_tips/397540.json")),
    (409_710, include_str!("achievement_tips/409710.json")),
    (409_720, include_str!("achievement_tips/409720.json")),
    (412_020, include_str!("achievement_tips/412020.json")),
    (413_150, include_str!("achievement_tips/413150.json")),
    (414_340, include_str!("achievement_tips/414340.json")),
    (418_370, include_str!("achievement_tips/418370.json")),
    (421_790, include_str!("achievement_tips/421790.json")),
    (424_280, include_str!("achievement_tips/424280.json")),
    (424_840, include_str!("achievement_tips/424840.json")),
    (427_290, include_str!("achievement_tips/427290.json")),
    (428_660, include_str!("achievement_tips/428660.json")),
    (430_410, include_str!("achievement_tips/430410.json")),
    (433_380, include_str!("achievement_tips/433380.json")),
    (435_120, include_str!("achievement_tips/435120.json")),
    (448_510, include_str!("achievement_tips/448510.json")),
    (463_510, include_str!("achievement_tips/463510.json")),
    (466_630, include_str!("achievement_tips/466630.json")),
    (476_600, include_str!("achievement_tips/476600.json")),
    (489_830, include_str!("achievement_tips/489830.json")),
    (490_110, include_str!("achievement_tips/490110.json")),
    (493_340, include_str!("achievement_tips/493340.json")),
    (501_590, include_str!("achievement_tips/501590.json")),
    (524_220, include_str!("achievement_tips/524220.json")),
    (524_910, include_str!("achievement_tips/524910.json")),
    (526_870, include_str!("achievement_tips/526870.json")),
    (532_790, include_str!("achievement_tips/532790.json")),
    (534_380, include_str!("achievement_tips/534380.json")),
    (545_540, include_str!("achievement_tips/545540.json")),
    (548_430, include_str!("achievement_tips/548430.json")),
    (552_520, include_str!("achievement_tips/552520.json")),
    (553_850, include_str!("achievement_tips/553850.json")),
    (554_620, include_str!("achievement_tips/554620.json")),
    (556_960, include_str!("achievement_tips/556960.json")),
    (557_600, include_str!("achievement_tips/557600.json")),
    (560_300, include_str!("achievement_tips/560300.json")),
    (569_860, include_str!("achievement_tips/569860.json")),
    (573_110, include_str!("achievement_tips/573110.json")),
    (578_650, include_str!("achievement_tips/578650.json")),
    (582_010, include_str!("achievement_tips/582010.json")),
    (589_360, include_str!("achievement_tips/589360.json")),
    (595_520, include_str!("achievement_tips/595520.json")),
    (597_820, include_str!("achievement_tips/597820.json")),
    (598_730, include_str!("achievement_tips/598730.json")),
    (600_990, include_str!("achievement_tips/600990.json")),
    (601_150, include_str!("achievement_tips/601150.json")),
    (601_430, include_str!("achievement_tips/601430.json")),
    (606_280, include_str!("achievement_tips/606280.json")),
    (606_880, include_str!("achievement_tips/606880.json")),
    (607_080, include_str!("achievement_tips/607080.json")),
    (612_880, include_str!("achievement_tips/612880.json")),
    (618_950, include_str!("achievement_tips/618950.json")),
    (619_390, include_str!("achievement_tips/619390.json")),
    (629_820, include_str!("achievement_tips/629820.json")),
    (632_360, include_str!("achievement_tips/632360.json")),
    (637_650, include_str!("achievement_tips/637650.json")),
    (638_970, include_str!("achievement_tips/638970.json")),
    (653_530, include_str!("achievement_tips/653530.json")),
    (657_290, include_str!("achievement_tips/657290.json")),
    (668_580, include_str!("achievement_tips/668580.json")),
    (677_280, include_str!("achievement_tips/677280.json")),
    (678_960, include_str!("achievement_tips/678960.json")),
    (680_420, include_str!("achievement_tips/680420.json")),
    (694_280, include_str!("achievement_tips/694280.json")),
    (698_590, include_str!("achievement_tips/698590.json")),
    (698_670, include_str!("achievement_tips/698670.json")),
    (710_600, include_str!("achievement_tips/710600.json")),
    (719_040, include_str!("achievement_tips/719040.json")),
    (729_040, include_str!("achievement_tips/729040.json")),
    (733_300, include_str!("achievement_tips/733300.json")),
    (735_500, include_str!("achievement_tips/735500.json")),
    (739_630, include_str!("achievement_tips/739630.json")),
    (740_130, include_str!("achievement_tips/740130.json")),
    (742_120, include_str!("achievement_tips/742120.json")),
    (742_420, include_str!("achievement_tips/742420.json")),
    (747_660, include_str!("achievement_tips/747660.json")),
    (750_920, include_str!("achievement_tips/750920.json")),
    (752_590, include_str!("achievement_tips/752590.json")),
    (770_390, include_str!("achievement_tips/770390.json")),
    (774_361, include_str!("achievement_tips/774361.json")),
    (775_500, include_str!("achievement_tips/775500.json")),
    (782_330, include_str!("achievement_tips/782330.json")),
    (785_100, include_str!("achievement_tips/785100.json")),
    (801_480, include_str!("achievement_tips/801480.json")),
    (801_800, include_str!("achievement_tips/801800.json")),
    (803_330, include_str!("achievement_tips/803330.json")),
    (812_140, include_str!("achievement_tips/812140.json")),
    (814_000, include_str!("achievement_tips/814000.json")),
    (814_380, include_str!("achievement_tips/814380.json")),
    (834_530, include_str!("achievement_tips/834530.json")),
    (837_470, include_str!("achievement_tips/837470.json")),
    (848_060, include_str!("achievement_tips/848060.json")),
    (851_850, include_str!("achievement_tips/851850.json")),
    (853_040, include_str!("achievement_tips/853040.json")),
    (860_510, include_str!("achievement_tips/860510.json")),
    (864_100, include_str!("achievement_tips/864100.json")),
    (866_800, include_str!("achievement_tips/866800.json")),
    (870_780, include_str!("achievement_tips/870780.json")),
    (872_750, include_str!("achievement_tips/872750.json")),
    (881_020, include_str!("achievement_tips/881020.json")),
    (881_750, include_str!("achievement_tips/881750.json")),
    (883_710, include_str!("achievement_tips/883710.json")),
    (892_970, include_str!("achievement_tips/892970.json")),
    (893_030, include_str!("achievement_tips/893030.json")),
    (894_020, include_str!("achievement_tips/894020.json")),
    (897_450, include_str!("achievement_tips/897450.json")),
    (898_650, include_str!("achievement_tips/898650.json")),
    (907_470, include_str!("achievement_tips/907470.json")),
    (914_710, include_str!("achievement_tips/914710.json")),
    (914_800, include_str!("achievement_tips/914800.json")),
    (916_030, include_str!("achievement_tips/916030.json")),
    (920_210, include_str!("achievement_tips/920210.json")),
    (921_570, include_str!("achievement_tips/921570.json")),
    (924_970, include_str!("achievement_tips/924970.json")),
    (924_980, include_str!("achievement_tips/924980.json")),
    (925_340, include_str!("achievement_tips/925340.json")),
    (934_700, include_str!("achievement_tips/934700.json")),
    (936_790, include_str!("achievement_tips/936790.json")),
    (939_850, include_str!("achievement_tips/939850.json")),
    (952_060, include_str!("achievement_tips/952060.json")),
    (956_030, include_str!("achievement_tips/956030.json")),
    (960_910, include_str!("achievement_tips/960910.json")),
    (964_990, include_str!("achievement_tips/964990.json")),
    (969_990, include_str!("achievement_tips/969990.json")),
    (975_470, include_str!("achievement_tips/975470.json")),
    (975_950, include_str!("achievement_tips/975950.json")),
    (976_310, include_str!("achievement_tips/976310.json")),
    (976_730, include_str!("achievement_tips/976730.json")),
    (978_300, include_str!("achievement_tips/978300.json")),
    (990_080, include_str!("achievement_tips/990080.json")),
    (1_025_410, include_str!("achievement_tips/1025410.json")),
    (1_025_430, include_str!("achievement_tips/1025430.json")),
    (1_026_680, include_str!("achievement_tips/1026680.json")),
    (1_029_690, include_str!("achievement_tips/1029690.json")),
    (1_030_300, include_str!("achievement_tips/1030300.json")),
    (1_030_830, include_str!("achievement_tips/1030830.json")),
    (1_030_840, include_str!("achievement_tips/1030840.json")),
    (1_038_300, include_str!("achievement_tips/1038300.json")),
    (1_049_320, include_str!("achievement_tips/1049320.json")),
    (1_055_170, include_str!("achievement_tips/1055170.json")),
    (1_055_540, include_str!("achievement_tips/1055540.json")),
    (1_059_880, include_str!("achievement_tips/1059880.json")),
    (1_059_890, include_str!("achievement_tips/1059890.json")),
    (1_071_130, include_str!("achievement_tips/1071130.json")),
    (1_077_090, include_str!("achievement_tips/1077090.json")),
    (1_079_560, include_str!("achievement_tips/1079560.json")),
    (1_081_510, include_str!("achievement_tips/1081510.json")),
    (1_086_940, include_str!("achievement_tips/1086940.json")),
    (1_088_850, include_str!("achievement_tips/1088850.json")),
    (1_091_500, include_str!("achievement_tips/1091500.json")),
    (1_092_790, include_str!("achievement_tips/1092790.json")),
    (1_094_680, include_str!("achievement_tips/1094680.json")),
    (1_097_200, include_str!("achievement_tips/1097200.json")),
    (1_097_840, include_str!("achievement_tips/1097840.json")),
    (1_110_910, include_str!("achievement_tips/1110910.json")),
    (1_113_000, include_str!("achievement_tips/1113000.json")),
    (1_113_560, include_str!("achievement_tips/1113560.json")),
    (1_133_760, include_str!("achievement_tips/1133760.json")),
    (1_135_690, include_str!("achievement_tips/1135690.json")),
    (1_145_360, include_str!("achievement_tips/1145360.json")),
    (1_150_690, include_str!("achievement_tips/1150690.json")),
    (1_151_340, include_str!("achievement_tips/1151340.json")),
    (1_151_640, include_str!("achievement_tips/1151640.json")),
    (1_153_540, include_str!("achievement_tips/1153540.json")),
    (1_158_160, include_str!("achievement_tips/1158160.json")),
    (1_161_170, include_str!("achievement_tips/1161170.json")),
    (1_172_380, include_str!("achievement_tips/1172380.json")),
    (1_172_620, include_str!("achievement_tips/1172620.json")),
    (1_173_770, include_str!("achievement_tips/1173770.json")),
    (1_173_780, include_str!("achievement_tips/1173780.json")),
    (1_173_790, include_str!("achievement_tips/1173790.json")),
    (1_173_800, include_str!("achievement_tips/1173800.json")),
    (1_173_810, include_str!("achievement_tips/1173810.json")),
    (1_173_820, include_str!("achievement_tips/1173820.json")),
    (1_174_180, include_str!("achievement_tips/1174180.json")),
    (1_175_430, include_str!("achievement_tips/1175430.json")),
    (1_180_660, include_str!("achievement_tips/1180660.json")),
    (1_182_900, include_str!("achievement_tips/1182900.json")),
    (1_186_640, include_str!("achievement_tips/1186640.json")),
    (1_190_970, include_str!("achievement_tips/1190970.json")),
    (1_194_630, include_str!("achievement_tips/1194630.json")),
    (1_196_590, include_str!("achievement_tips/1196590.json")),
    (1_201_550, include_str!("achievement_tips/1201550.json")),
    (1_203_620, include_str!("achievement_tips/1203620.json")),
    (1_210_250, include_str!("achievement_tips/1210250.json")),
    (1_222_140, include_str!("achievement_tips/1222140.json")),
    (1_222_700, include_str!("achievement_tips/1222700.json")),
    (1_224_020, include_str!("achievement_tips/1224020.json")),
    (1_229_240, include_str!("achievement_tips/1229240.json")),
    (1_233_350, include_str!("achievement_tips/1233350.json")),
    (1_235_140, include_str!("achievement_tips/1235140.json")),
    (1_237_320, include_str!("achievement_tips/1237320.json")),
    (1_237_970, include_str!("achievement_tips/1237970.json")),
    (1_238_000, include_str!("achievement_tips/1238000.json")),
    (1_238_060, include_str!("achievement_tips/1238060.json")),
    (1_238_860, include_str!("achievement_tips/1238860.json")),
    (1_238_880, include_str!("achievement_tips/1238880.json")),
    (1_240_440, include_str!("achievement_tips/1240440.json")),
    (1_243_830, include_str!("achievement_tips/1243830.json")),
    (1_244_090, include_str!("achievement_tips/1244090.json")),
    (1_245_620, include_str!("achievement_tips/1245620.json")),
    (1_252_330, include_str!("achievement_tips/1252330.json")),
    (1_259_420, include_str!("achievement_tips/1259420.json")),
    (1_262_920, include_str!("achievement_tips/1262920.json")),
    (1_265_930, include_str!("achievement_tips/1265930.json")),
    (1_277_400, include_str!("achievement_tips/1277400.json")),
    (1_281_490, include_str!("achievement_tips/1281490.json")),
    (1_281_590, include_str!("achievement_tips/1281590.json")),
    (1_281_800, include_str!("achievement_tips/1281800.json")),
    (1_282_100, include_str!("achievement_tips/1282100.json")),
    (1_282_150, include_str!("achievement_tips/1282150.json")),
    (1_283_400, include_str!("achievement_tips/1283400.json")),
    (1_283_410, include_str!("achievement_tips/1283410.json")),
    (1_284_850, include_str!("achievement_tips/1284850.json")),
    (1_285_190, include_str!("achievement_tips/1285190.json")),
    (1_286_680, include_str!("achievement_tips/1286680.json")),
    (1_290_000, include_str!("achievement_tips/1290000.json")),
    (1_293_160, include_str!("achievement_tips/1293160.json")),
    (1_294_420, include_str!("achievement_tips/1294420.json")),
    (1_295_510, include_str!("achievement_tips/1295510.json")),
    (1_295_920, include_str!("achievement_tips/1295920.json")),
    (1_297_900, include_str!("achievement_tips/1297900.json")),
    (1_298_670, include_str!("achievement_tips/1298670.json")),
    (1_299_510, include_str!("achievement_tips/1299510.json")),
    (1_310_410, include_str!("achievement_tips/1310410.json")),
    (1_313_140, include_str!("achievement_tips/1313140.json")),
    (1_325_200, include_str!("achievement_tips/1325200.json")),
    (1_326_470, include_str!("achievement_tips/1326470.json")),
    (1_328_670, include_str!("achievement_tips/1328670.json")),
    (1_332_010, include_str!("achievement_tips/1332010.json")),
    (1_337_520, include_str!("achievement_tips/1337520.json")),
    (1_337_760, include_str!("achievement_tips/1337760.json")),
    (1_338_100, include_str!("achievement_tips/1338100.json")),
    (1_340_990, include_str!("achievement_tips/1340990.json")),
    (1_341_820, include_str!("achievement_tips/1341820.json")),
    (1_343_240, include_str!("achievement_tips/1343240.json")),
    (1_345_890, include_str!("achievement_tips/1345890.json")),
    (1_353_270, include_str!("achievement_tips/1353270.json")),
    (1_364_780, include_str!("achievement_tips/1364780.json")),
    (1_370_050, include_str!("achievement_tips/1370050.json")),
    (1_370_140, include_str!("achievement_tips/1370140.json")),
    (1_374_490, include_str!("achievement_tips/1374490.json")),
    (1_378_990, include_str!("achievement_tips/1378990.json")),
    (1_382_330, include_str!("achievement_tips/1382330.json")),
    (1_388_590, include_str!("achievement_tips/1388590.json")),
    (1_388_880, include_str!("achievement_tips/1388880.json")),
    (1_390_410, include_str!("achievement_tips/1390410.json")),
    (1_392_860, include_str!("achievement_tips/1392860.json")),
    (1_401_590, include_str!("achievement_tips/1401590.json")),
    (1_414_850, include_str!("achievement_tips/1414850.json")),
    (1_433_140, include_str!("achievement_tips/1433140.json")),
    (1_437_400, include_str!("achievement_tips/1437400.json")),
    (1_440_440, include_str!("achievement_tips/1440440.json")),
    (1_442_520, include_str!("achievement_tips/1442520.json")),
    (1_446_650, include_str!("achievement_tips/1446650.json")),
    (1_446_780, include_str!("achievement_tips/1446780.json")),
    (1_448_440, include_str!("achievement_tips/1448440.json")),
    (1_449_110, include_str!("achievement_tips/1449110.json")),
    (1_449_200, include_str!("achievement_tips/1449200.json")),
    (1_454_970, include_str!("achievement_tips/1454970.json")),
    (1_462_040, include_str!("achievement_tips/1462040.json")),
    (1_462_570, include_str!("achievement_tips/1462570.json")),
    (1_475_810, include_str!("achievement_tips/1475810.json")),
    (1_491_410, include_str!("achievement_tips/1491410.json")),
    (1_493_640, include_str!("achievement_tips/1493640.json")),
    (1_496_590, include_str!("achievement_tips/1496590.json")),
    (1_496_790, include_str!("achievement_tips/1496790.json")),
    (1_501_750, include_str!("achievement_tips/1501750.json")),
    (1_515_210, include_str!("achievement_tips/1515210.json")),
    (1_517_290, include_str!("achievement_tips/1517290.json")),
    (1_544_020, include_str!("achievement_tips/1544020.json")),
    (1_546_970, include_str!("achievement_tips/1546970.json")),
    (1_546_990, include_str!("achievement_tips/1546990.json")),
    (1_547_000, include_str!("achievement_tips/1547000.json")),
    (1_551_360, include_str!("achievement_tips/1551360.json")),
    (1_551_980, include_str!("achievement_tips/1551980.json")),
    (1_556_790, include_str!("achievement_tips/1556790.json")),
    (1_557_700, include_str!("achievement_tips/1557700.json")),
    (1_562_430, include_str!("achievement_tips/1562430.json")),
    (1_564_790, include_str!("achievement_tips/1564790.json")),
    (1_567_020, include_str!("achievement_tips/1567020.json")),
    (1_569_580, include_str!("achievement_tips/1569580.json")),
    (1_577_120, include_str!("achievement_tips/1577120.json")),
    (1_583_230, include_str!("achievement_tips/1583230.json")),
    (1_586_800, include_str!("achievement_tips/1586800.json")),
    (1_593_500, include_str!("achievement_tips/1593500.json")),
    (1_601_580, include_str!("achievement_tips/1601580.json")),
    (1_604_030, include_str!("achievement_tips/1604030.json")),
    (1_608_070, include_str!("achievement_tips/1608070.json")),
    (1_620_730, include_str!("achievement_tips/1620730.json")),
    (1_621_690, include_str!("achievement_tips/1621690.json")),
    (1_623_730, include_str!("achievement_tips/1623730.json")),
    (1_627_570, include_str!("achievement_tips/1627570.json")),
    (1_627_720, include_str!("achievement_tips/1627720.json")),
    (1_636_440, include_str!("achievement_tips/1636440.json")),
    (1_643_320, include_str!("achievement_tips/1643320.json")),
    (1_649_240, include_str!("achievement_tips/1649240.json")),
    (1_658_280, include_str!("achievement_tips/1658280.json")),
    (1_659_040, include_str!("achievement_tips/1659040.json")),
    (1_659_420, include_str!("achievement_tips/1659420.json")),
    (1_670_870, include_str!("achievement_tips/1670870.json")),
    (1_672_970, include_str!("achievement_tips/1672970.json")),
    (1_676_550, include_str!("achievement_tips/1676550.json")),
    (1_680_880, include_str!("achievement_tips/1680880.json")),
    (1_681_430, include_str!("achievement_tips/1681430.json")),
    (1_687_950, include_str!("achievement_tips/1687950.json")),
    (1_693_980, include_str!("achievement_tips/1693980.json")),
    (1_702_330, include_str!("achievement_tips/1702330.json")),
    (1_716_740, include_str!("achievement_tips/1716740.json")),
    (1_732_750, include_str!("achievement_tips/1732750.json")),
    (1_771_300, include_str!("achievement_tips/1771300.json")),
    (1_774_580, include_str!("achievement_tips/1774580.json")),
    (1_777_620, include_str!("achievement_tips/1777620.json")),
    (1_794_680, include_str!("achievement_tips/1794680.json")),
    (1_805_480, include_str!("achievement_tips/1805480.json")),
    (1_808_500, include_str!("achievement_tips/1808500.json")),
    (1_817_070, include_str!("achievement_tips/1817070.json")),
    (1_817_190, include_str!("achievement_tips/1817190.json")),
    (1_817_230, include_str!("achievement_tips/1817230.json")),
    (1_845_910, include_str!("achievement_tips/1845910.json")),
    (1_846_380, include_str!("achievement_tips/1846380.json")),
    (1_850_510, include_str!("achievement_tips/1850510.json")),
    (1_850_570, include_str!("achievement_tips/1850570.json")),
    (1_868_140, include_str!("achievement_tips/1868140.json")),
    (1_874_000, include_str!("achievement_tips/1874000.json")),
    (1_875_830, include_str!("achievement_tips/1875830.json")),
    (1_888_160, include_str!("achievement_tips/1888160.json")),
    (1_888_930, include_str!("achievement_tips/1888930.json")),
    (1_895_880, include_str!("achievement_tips/1895880.json")),
    (1_895_900, include_str!("achievement_tips/1895900.json")),
    (1_898_290, include_str!("achievement_tips/1898290.json")),
    (1_903_340, include_str!("achievement_tips/1903340.json")),
    (1_912_410, include_str!("achievement_tips/1912410.json")),
    (1_928_870, include_str!("achievement_tips/1928870.json")),
    (1_938_090, include_str!("achievement_tips/1938090.json")),
    (1_941_540, include_str!("achievement_tips/1941540.json")),
    (1_946_070, include_str!("achievement_tips/1946070.json")),
    (1_954_200, include_str!("achievement_tips/1954200.json")),
    (1_966_410, include_str!("achievement_tips/1966410.json")),
    (1_971_650, include_str!("achievement_tips/1971650.json")),
    (1_971_870, include_str!("achievement_tips/1971870.json")),
    (1_977_170, include_str!("achievement_tips/1977170.json")),
    (2_001_120, include_str!("achievement_tips/2001120.json")),
    (2_001_760, include_str!("achievement_tips/2001760.json")),
    (2_014_380, include_str!("achievement_tips/2014380.json")),
    (2_050_650, include_str!("achievement_tips/2050650.json")),
    (2_054_970, include_str!("achievement_tips/2054970.json")),
    (2_060_130, include_str!("achievement_tips/2060130.json")),
    (2_069_250, include_str!("achievement_tips/2069250.json")),
    (2_072_450, include_str!("achievement_tips/2072450.json")),
    (2_075_800, include_str!("achievement_tips/2075800.json")),
    (2_084_050, include_str!("achievement_tips/2084050.json")),
    (2_096_600, include_str!("achievement_tips/2096600.json")),
    (2_101_960, include_str!("achievement_tips/2101960.json")),
    (2_114_740, include_str!("achievement_tips/2114740.json")),
    (2_124_490, include_str!("achievement_tips/2124490.json")),
    (2_129_530, include_str!("achievement_tips/2129530.json")),
    (2_138_710, include_str!("achievement_tips/2138710.json")),
    (2_150_490, include_str!("achievement_tips/2150490.json")),
    (2_157_830, include_str!("achievement_tips/2157830.json")),
    (2_161_700, include_str!("achievement_tips/2161700.json")),
    (2_169_200, include_str!("achievement_tips/2169200.json")),
    (2_172_010, include_str!("achievement_tips/2172010.json")),
    (2_174_380, include_str!("achievement_tips/2174380.json")),
    (2_183_900, include_str!("achievement_tips/2183900.json")),
    (2_194_660, include_str!("achievement_tips/2194660.json")),
    (2_208_920, include_str!("achievement_tips/2208920.json")),
    (2_215_200, include_str!("achievement_tips/2215200.json")),
    (2_215_260, include_str!("achievement_tips/2215260.json")),
    (2_215_390, include_str!("achievement_tips/2215390.json")),
    (2_215_430, include_str!("achievement_tips/2215430.json")),
    (2_221_920, include_str!("achievement_tips/2221920.json")),
    (2_233_120, include_str!("achievement_tips/2233120.json")),
    (2_238_900, include_str!("achievement_tips/2238900.json")),
    (2_239_550, include_str!("achievement_tips/2239550.json")),
    (2_244_210, include_str!("achievement_tips/2244210.json")),
    (2_246_340, include_str!("achievement_tips/2246340.json")),
    (2_255_370, include_str!("achievement_tips/2255370.json")),
    (2_277_560, include_str!("achievement_tips/2277560.json")),
    (2_280_430, include_str!("achievement_tips/2280430.json")),
    (2_288_340, include_str!("achievement_tips/2288340.json")),
    (2_291_850, include_str!("achievement_tips/2291850.json")),
    (2_304_640, include_str!("achievement_tips/2304640.json")),
    (2_305_840, include_str!("achievement_tips/2305840.json")),
    (2_322_010, include_str!("achievement_tips/2322010.json")),
    (2_344_520, include_str!("achievement_tips/2344520.json")),
    (2_357_910, include_str!("achievement_tips/2357910.json")),
    (2_358_720, include_str!("achievement_tips/2358720.json")),
    (2_362_060, include_str!("achievement_tips/2362060.json")),
    (2_369_390, include_str!("achievement_tips/2369390.json")),
    (2_379_780, include_str!("achievement_tips/2379780.json")),
    (2_384_580, include_str!("achievement_tips/2384580.json")),
    (2_395_210, include_str!("achievement_tips/2395210.json")),
    (2_416_450, include_str!("achievement_tips/2416450.json")),
    (2_417_610, include_str!("achievement_tips/2417610.json")),
    (2_420_110, include_str!("achievement_tips/2420110.json")),
    (2_428_810, include_str!("achievement_tips/2428810.json")),
    (2_448_020, include_str!("achievement_tips/2448020.json")),
    (2_453_160, include_str!("achievement_tips/2453160.json")),
    (2_457_220, include_str!("achievement_tips/2457220.json")),
    (2_464_280, include_str!("achievement_tips/2464280.json")),
    (2_473_480, include_str!("achievement_tips/2473480.json")),
    (2_479_650, include_str!("achievement_tips/2479650.json")),
    (2_483_190, include_str!("achievement_tips/2483190.json")),
    (2_515_020, include_str!("achievement_tips/2515020.json")),
    (2_527_390, include_str!("achievement_tips/2527390.json")),
    (2_531_310, include_str!("achievement_tips/2531310.json")),
    (2_545_710, include_str!("achievement_tips/2545710.json")),
    (2_552_450, include_str!("achievement_tips/2552450.json")),
    (2_564_520, include_str!("achievement_tips/2564520.json")),
    (2_582_320, include_str!("achievement_tips/2582320.json")),
    (2_584_270, include_str!("achievement_tips/2584270.json")),
    (2_592_160, include_str!("achievement_tips/2592160.json")),
    (2_622_380, include_str!("achievement_tips/2622380.json")),
    (2_623_190, include_str!("achievement_tips/2623190.json")),
    (2_627_260, include_str!("achievement_tips/2627260.json")),
    (2_638_890, include_str!("achievement_tips/2638890.json")),
    (2_651_280, include_str!("achievement_tips/2651280.json")),
    (2_668_510, include_str!("achievement_tips/2668510.json")),
    (2_677_660, include_str!("achievement_tips/2677660.json")),
    (2_679_460, include_str!("achievement_tips/2679460.json")),
    (2_680_010, include_str!("achievement_tips/2680010.json")),
    (2_693_960, include_str!("achievement_tips/2693960.json")),
    (2_694_490, include_str!("achievement_tips/2694490.json")),
    (2_701_660, include_str!("achievement_tips/2701660.json")),
    (2_713_000, include_str!("achievement_tips/2713000.json")),
    (2_751_000, include_str!("achievement_tips/2751000.json")),
    (2_753_970, include_str!("achievement_tips/2753970.json")),
    (2_806_050, include_str!("achievement_tips/2806050.json")),
    (2_807_960, include_str!("achievement_tips/2807960.json")),
    (2_825_860, include_str!("achievement_tips/2825860.json")),
    (2_828_710, include_str!("achievement_tips/2828710.json")),
    (2_840_770, include_str!("achievement_tips/2840770.json")),
    (2_842_040, include_str!("achievement_tips/2842040.json")),
    (2_852_190, include_str!("achievement_tips/2852190.json")),
    (2_893_570, include_str!("achievement_tips/2893570.json")),
    (2_909_400, include_str!("achievement_tips/2909400.json")),
    (2_947_440, include_str!("achievement_tips/2947440.json")),
    (2_958_130, include_str!("achievement_tips/2958130.json")),
    (2_988_580, include_str!("achievement_tips/2988580.json")),
    (2_993_780, include_str!("achievement_tips/2993780.json")),
    (2_997_230, include_str!("achievement_tips/2997230.json")),
    (3_008_130, include_str!("achievement_tips/3008130.json")),
    (3_010_850, include_str!("achievement_tips/3010850.json")),
    (3_014_320, include_str!("achievement_tips/3014320.json")),
    (3_017_860, include_str!("achievement_tips/3017860.json")),
    (3_035_570, include_str!("achievement_tips/3035570.json")),
    (3_061_810, include_str!("achievement_tips/3061810.json")),
    (3_079_210, include_str!("achievement_tips/3079210.json")),
    (3_115_160, include_str!("achievement_tips/3115160.json")),
    (3_159_330, include_str!("achievement_tips/3159330.json")),
    (3_164_500, include_str!("achievement_tips/3164500.json")),
    (3_199_650, include_str!("achievement_tips/3199650.json")),
    (3_219_630, include_str!("achievement_tips/3219630.json")),
    (3_259_780, include_str!("achievement_tips/3259780.json")),
    (3_280_350, include_str!("achievement_tips/3280350.json")),
    (3_290_690, include_str!("achievement_tips/3290690.json")),
    (3_321_460, include_str!("achievement_tips/3321460.json")),
    (3_357_650, include_str!("achievement_tips/3357650.json")),
    (3_483_510, include_str!("achievement_tips/3483510.json")),
    (3_489_700, include_str!("achievement_tips/3489700.json")),
    (3_527_290, include_str!("achievement_tips/3527290.json")),
    (3_564_740, include_str!("achievement_tips/3564740.json")),
    (3_636_770, include_str!("achievement_tips/3636770.json")),
    (3_669_870, include_str!("achievement_tips/3669870.json")),
    (3_681_010, include_str!("achievement_tips/3681010.json")),
    (3_717_330, include_str!("achievement_tips/3717330.json")),
    (3_734_220, include_str!("achievement_tips/3734220.json")),
    (3_751_260, include_str!("achievement_tips/3751260.json")),
    (3_751_950, include_str!("achievement_tips/3751950.json")),
    (3_764_200, include_str!("achievement_tips/3764200.json")),
    (3_768_760, include_str!("achievement_tips/3768760.json")),
    (3_787_240, include_str!("achievement_tips/3787240.json")),
    (3_837_340, include_str!("achievement_tips/3837340.json")),
    (3_946_740, include_str!("achievement_tips/3946740.json")),
    (4_078_430, include_str!("achievement_tips/4078430.json")),
    (4_115_450, include_str!("achievement_tips/4115450.json")),
    (4_231_820, include_str!("achievement_tips/4231820.json")),
];

/// Le même jeu vendu sous un autre appid, avec les mêmes clés de succès : ses astuces sont celles du second.
const SAME: &[(u32, u32)] = &[
    (8_980, 729_040),
    (50_130, 1_030_830),
    (55_230, 978_300),
    (72_850, 489_830),
    (499_450, 292_030),
    (611_660, 377_160),
    (611_670, 489_830),
    (747_350, 414_340),
    (1_449_560, 412_020),
    (1_190_460, 1_850_570),
    (3_240_220, 271_590),
];
const MAX_REVEALED: usize = 1000;

#[derive(Deserialize)]
struct Text {
    fr: String,
    en: String,
}

impl Text {
    fn read(&self) -> String {
        if crate::i18n::french() { self.fr.clone() } else { self.en.clone() }
    }
}

#[derive(Deserialize)]
struct Source {
    name: String,
    url: String,
}

#[derive(Deserialize)]
struct Tip {
    achievement: String,
    #[serde(default)]
    missable: bool,
    tip: Text,
    #[serde(default)]
    spoiler: Option<Text>,
    sources: Vec<Source>,
}

#[derive(Deserialize)]
struct File {
    checked: String,
    tips: Vec<Tip>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct TipView {
    tip: Option<String>,
    spoiler: Option<String>,
    missable: bool,
    sources: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct TipsView {
    checked: String,
    tips: BTreeMap<String, TipView>,
}

fn file_of(appid: u32) -> Option<File> {
    let appid = SAME.iter().find(|(other, _)| *other == appid).map_or(appid, |(_, id)| *id);
    FILES.iter().find(|(id, _)| *id == appid).and_then(|(_, raw)| serde_json::from_str(raw).ok())
}

/// Un succès caché, ni débloqué ni révélé, dit seulement s'il peut se rater.
fn view(file: File, list: &[Achievement], revealed: &HashSet<String>) -> TipsView {
    let tips = file.tips.into_iter().filter_map(|t| {
        let a = list.iter().find(|a| a.api_name == t.achievement)?;
        let secret = a.hidden && !a.unlocked && !revealed.contains(&a.api_name);
        let shown = if secret {
            t.missable.then_some(TipView { tip: None, spoiler: None, missable: true, sources: Vec::new() })?
        } else {
            TipView {
                tip: Some(t.tip.read()),
                spoiler: t.spoiler.as_ref().map(Text::read),
                missable: t.missable,
                sources: t.sources.into_iter().map(|s| s.name).collect(),
            }
        };
        Some((t.achievement, shown))
    });
    TipsView { tips: tips.collect(), checked: file.checked }
}

#[tauri::command]
pub async fn achievement_tips(app: AppHandle, id: String, revealed: Vec<String>) -> Result<Option<TipsView>, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let game = crate::find_game(&state, &id)?;
        let Some(file) = source_of(&game).and_then(file_of) else { return Ok(None) };
        let list = crate::achievement_marks::list_of(&state, &game)?;
        let revealed = revealed.into_iter().take(MAX_REVEALED).filter(|a| api_name_ok(a)).collect();
        Ok(Some(view(file, &list, &revealed)))
    })
    .await
}

fn source_url(appid: u32, achievement: &str, source: usize) -> Option<String> {
    let tip = file_of(appid)?.tips.into_iter().find(|t| t.achievement == achievement)?;
    tip.sources.into_iter().nth(source).map(|s| s.url)
}

#[tauri::command]
pub async fn open_tip_source(app: AppHandle, id: String, achievement: String, source: usize) -> Result<(), String> {
    blocking(move || {
        let game = crate::find_game(&app.state::<AppState>(), &id)?;
        let url = source_of(&game)
            .and_then(|appid| source_url(appid, &achievement, source))
            .ok_or_else(|| tr!("Cette source n'existe pas.", "This source doesn't exist."))?;
        app.opener().open_url(url, None::<&str>).map_err(|e| tr!("Impossible d'ouvrir le navigateur : {e}", "Couldn't open the browser: {e}"))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::AchievementStore;

    const HOLLOW: u32 = 367_520;

    fn achievement(api: &str, hidden: bool, unlocked: bool) -> Achievement {
        Achievement {
            api_name: api.into(),
            name: String::new(),
            description: None,
            icon: None,
            icon_gray: None,
            hidden,
            unlocked,
            unlocked_at: None,
            global_percent: None,
            store: AchievementStore::Steam,
        }
    }

    /// Règles d'écriture d'un fichier, pour tous les jeux.
    #[test]
    fn fichiers_bien_ecrits() {
        for (appid, raw) in FILES {
            let file: File = serde_json::from_str(raw).unwrap_or_else(|e| panic!("{appid} : {e}"));
            assert_eq!(file.checked.len(), 10, "{appid} : date AAAA-MM-JJ");
            let mut seen = HashSet::new();
            for t in &file.tips {
                let at = format!("{appid} {}", t.achievement);
                assert!(api_name_ok(&t.achievement) && seen.insert(t.achievement.as_str()), "{at} : en double");
                for text in [Some(&t.tip), t.spoiler.as_ref()].into_iter().flatten() {
                    for s in [&text.fr, &text.en] {
                        assert!(!s.trim().is_empty() && s.chars().count() <= 400 && !s.contains('\u{2014}'), "{at} : {s}");
                    }
                }
                let hosts: HashSet<String> = t
                    .sources
                    .iter()
                    .map(|s| {
                        let url = url::Url::parse(&s.url).unwrap_or_else(|e| panic!("{at} : {e}"));
                        assert!(url.scheme() == "https" && !s.name.is_empty(), "{at} : {}", s.url);
                        url.host_str().unwrap_or_default().to_string()
                    })
                    .collect();
                assert!(hosts.len() >= 2, "{at} : deux sites différents au moins");
            }
        }
    }

    /// Le nom d'un succès caché ne sort ni d'une ligne lisible d'emblée, ni de l'astuce d'un succès visible.
    #[test]
    fn aucun_nom_de_succes_cache() {
        #[derive(Deserialize)]
        struct Hidden {
            hidden: BTreeMap<String, Text>,
        }
        for (appid, raw) in FILES {
            let hidden = serde_json::from_str::<Hidden>(raw).unwrap_or_else(|e| panic!("{appid} : {e}")).hidden;
            for t in file_of(*appid).unwrap().tips {
                let spoiler = t.spoiler.as_ref().filter(|_| !hidden.contains_key(&t.achievement));
                for text in [Some(&t.tip), spoiler].into_iter().flatten() {
                    for (api, name) in hidden.iter().filter(|(api, _)| **api != t.achievement) {
                        assert!(!text.fr.contains(&name.fr) && !text.en.contains(&name.en), "{appid} {} cite {api}", t.achievement);
                    }
                }
            }
        }
    }

    #[test]
    fn succes_cache_ne_dit_que_ratable() {
        let list = [achievement("BANISHMENT", true, false), achievement("MR_MUSHROOM", true, false), achievement("NEGLECT", false, false)];
        let v = view(file_of(HOLLOW).unwrap(), &list, &HashSet::new());
        assert_eq!(v.tips["BANISHMENT"], TipView { tip: None, spoiler: None, missable: true, sources: Vec::new() });
        assert!(!v.tips.contains_key("MR_MUSHROOM"), "rien à dire sans dévoiler");
        assert!(v.tips["NEGLECT"].tip.is_some() && v.tips["NEGLECT"].spoiler.is_some());
        assert_eq!(v.tips.len(), 2, "seulement les succès de la liste du jeu");
    }

    #[test]
    fn succes_revele_ou_debloque_donne_son_astuce() {
        let list = [achievement("BANISHMENT", true, false), achievement("MR_MUSHROOM", true, true)];
        let v = view(file_of(HOLLOW).unwrap(), &list, &HashSet::from(["BANISHMENT".to_string()]));
        assert!(v.tips["BANISHMENT"].tip.is_some());
        assert!(v.tips["MR_MUSHROOM"].tip.is_some());
    }

    #[test]
    fn gta_vi_a_une_astuce_par_trophee() {
        let keys: Vec<String> = crate::achievement_lists::known(crate::achievement_lists::GTA_VI).into_iter().map(|i| i.key).collect();
        let tips: Vec<String> = file_of(crate::achievement_lists::GTA_VI).unwrap().tips.into_iter().map(|t| t.achievement).collect();
        assert_eq!(tips, keys);
    }

    #[test]
    fn autre_edition_reprend_les_astuces() {
        for (other, id) in SAME {
            assert!(!FILES.iter().any(|(own, _)| own == other), "{other} a déjà son fichier");
            assert!(file_of(*other).unwrap().tips.len() == file_of(*id).unwrap().tips.len(), "{other}");
        }
        assert!(source_url(3_240_220, "ACH01", 0).is_some());
    }

    #[test]
    fn source_prise_dans_le_fichier() {
        assert!(source_url(HOLLOW, "NEGLECT", 0).unwrap().starts_with("https://"));
        assert_eq!(source_url(HOLLOW, "NEGLECT", 99), None);
        assert_eq!(source_url(HOLLOW, "INCONNU", 0), None);
        assert_eq!(source_url(1, "NEGLECT", 0), None);
    }
}
