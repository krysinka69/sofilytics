/**
 * Football clubs by country and division (2026/27), used only when a bookmaker doesn't name the league.
 * `any` lists clubs whose division isn't certain or is below the ones named: they give a country, never a league.
 * Names are written the way `clubKey` leaves them: no accents, no FC/CF/SK and the like, no years.
 */
export const CLUBS: Record<string, { 1?: string; 2?: string; any?: string }> = {
  England: {
    1: "arsenal, bournemouth, aston villa, brentford, brighton and hove albion, brighton, chelsea, coventry city, coventry, crystal palace, everton, fulham, hull city, hull, ipswich town, ipswich, leeds united, leeds, liverpool, manchester city, man city, manchester united, man united, newcastle united, newcastle, nottingham forest, nottingham, sunderland, tottenham hotspur, tottenham",
    2: "west ham united, west ham, burnley, wolverhampton wanderers, wolverhampton, birmingham city, birmingham, blackburn rovers, blackburn, bristol city, charlton athletic, charlton, derby county, derby, lincoln city, lincoln, middlesbrough, millwall, norwich city, norwich, portsmouth, preston north end, preston, qpr, queens park rangers, sheffield united, southampton, stoke city, stoke, swansea city, swansea, watford, west bromwich albion, west brom, wrexham",
    any: "oxford utd, oxford united, leicester city, leicester, sheffield wednesday, cardiff city, bolton wanderers, reading, wycombe, wycombe wanderers, notts county, blackpool, bradford city, wimborne town, york city, carlisle united, weston-super-mare, walton & hersham, whitehawk, enfield town, hornchurch, harrogate, harrogate town, huddersfield town, barnsley, rotherham united, peterborough united, luton town, plymouth argyle, exeter city, stockport county, wigan athletic, leyton orient, mansfield town, stevenage, burton albion, northampton town, port vale, doncaster rovers, wimbledon, milton keynes dons, chesterfield, gillingham, salford city, swindon town, walsall, grimsby town, crewe alexandra, colchester united, tranmere rovers, barnet, oldham athletic, newport county, accrington stanley, fleetwood town, shrewsbury town, cheltenham town, bromley, barrow, crawley town, cambridge united, southend united, rochdale, hartlepool united",
  },
  Spain: {
    1: "barcelona, real madrid, atletico madrid, atl madrid, athletic bilbao, athletic, real betis balompie, real betis, betis, celta de vigo, celta vigo, getafe, deportivo alaves, alaves, espanyol, osasuna, rayo vallecano, real sociedad, sevilla, valencia, villarreal, elche, levante, racing santander, santander",
    2: "girona, mallorca, real oviedo, oviedo, albacete balompie, albacete, andorra, burgos, cadiz, castellon, ceuta, cordoba, eibar, granada, las palmas, leganes, real sociedad b, sporting gijon, sabadell, celta de vigo b, tenerife, almeria, real valladolid, valladolid",
    any: "deportivo la coruna, malaga, real zaragoza, zaragoza, huesca, cultural leonesa, mirandes, real aviles, alcorcon, trival valderas alcorcon, torrejon, galapagar, colonia moscardo, mexico, basconia, gernika, erandio, durango, derio, cartagena, cotillas, alcantarilla, atletico pinatarense, beniel, zafra, gevora, marchamalo, noblejas, quintanar del rey, almansa, europa, gimnastic de tarragona, pobla de mafumet, montanesa, l'hospitalet, vilanova i la geltru, san cristobal, cerdanyola del valles, terrassa, celtiga, antela, conil, tomares, levante b, hercules, torrent, torrevieja, atzeneta, jove espanol san vicente, cornella, sevilla c, victoria valladolid, veguellina, merida, toledo, marbella, utrera, san felix, atletico monzon, oberena, ef mareo logrono, danok bat, logrones, gimnastic manresa, valle de aranguren, marina, calavera, penya arrabal, ural, eldense, linares, algeciras, ponferradina, lugo, racing de ferrol, pontevedra, villarreal b, murcia, ibiza, antequera, sestao river, amorebieta, unionistas de salamanca, numancia",
  },
  Italy: {
    1: "atalanta, bologna, cagliari calcio, cagliari, como, fiorentina, janov, genoa, inter milan, inter, juventus, lazio, lecce, milan, neapol, napoli, parma, rim, roma, sassuolo calcio, sassuolo, turin, torino, udinese calcio, udinese, frosinone",
    2: "palermo, cesena, carrarese calcio, carrarese, catanzaro, virtus entella, mantova, vicenza, cremonese, pisa, hellas verona, verona, modena, juve stabia, avellino, sudtirol, padova, empoli, sampdoria",
    any: "venezia, monza, bari, spezia, pescara, reggiana, tivoli, rieti, brescia, salernitana, perugia, ternana, livorno, arezzo, ascoli, cosenza, cittadella",
  },
  Germany: {
    1: "bayern mnichov, bayern munchen, bayern, borussia dortmund, dortmund, bayer leverkusen, leverkusen, leipzig, stuttgart, eintracht frankfurt, frankfurt, freiburg, mainz, augsburg, hoffenheim, borussia monchengladbach, monchengladbach, werder bremen, werder, union berlin, koln, hamburger, hamburg, paderborn, schalke",
    2: "hertha berlin, hertha, darmstadt, hannover, nurnberg, kaiserslautern, karlsruher, bochum, holstein kiel, dynamo dresden, arminia bielefeld, magdeburg",
    any: "heidenheim, st pauli, wolfsburg, elversberg, greuther furth, preussen munster, eintracht braunschweig, fortuna dusseldorf, bonner, rodinghausen, energie cottbus, hansa rostock, saarbrucken, osnabruck, duisburg, rot-weiss essen, verl",
  },
  France: {
    1: "paris saint-germain, psg, olympique marseille, marseille, monako, monaco, lille, lyon, olympique lyon, nice, lens, rennes, strasburk, strasbourg, brest, lorient, toulouse, angers, auxerre, le havre, paris",
    any: "saint etienne, villefranche, stade reims, reims, ocpam, nantes, metz, troyes, le mans, dijon, sochaux, saint-die kellermann, chateaubriant, guingamp, caen, bastia, amiens, grenoble, montpellier, laval, pau, red star, rodez, annecy, clermont, dunkerque, boulogne, nancy",
  },
  Netherlands: {
    1: "ajax, psv eindhoven, psv, feyenoord rotterdam, feyenoord, twente enschede, twente, az alkmaar, az, utrecht, nec nijmegen, nijmegen, heerenveen, groningen, go ahead eagles, sparta rotterdam, fortuna sittard, zwolle",
    2: "vitesse arnhem, vitesse, helmond, vvv venlo, rkc waalwijk, almere city, eindhoven, den bosch, dordrecht, mvv maastricht, roda, top oss, emmen",
    any: "ado den haag, excelsior rotterdam, excelsior, vvsb, telstar, heracles almelo, heracles, nac breda, volendam, cambuur, willem ii",
  },
  Portugal: {
    1: "benfica, porto, sporting, braga, vitoria guimaraes, famalicao, gil vicente, rio ave, casa pia, estoril, moreirense, arouca, santa clara, nacional, alverca, estrela amadora",
    any: "tondela, uniao leiria, portimonense, lusitania de lourosa, chaves, maria da fonte, varzim, trofense, ovarense, sanjoanense, desportivo celoricense, brito, estrela calheta, alpendorada, atletico, maritimo, vizela, torreense, feirense, penafiel, academico de viseu, felgueiras, oliveirense, farense, belenenses, benfica b, porto b",
  },
  Scotland: { 1: "celtic, rangers, hearts, hibernian, aberdeen, dundee, dundee utd, dundee united, motherwell, kilmarnock, st mirren, falkirk", any: "spartans, dumbarton, livingston, st johnstone, partick thistle, ross county, ayr united, dunfermline, raith rovers, airdrieonians, queen's park" },
  Turkey: {
    1: "galatasaray, fenerbahce, fenerbahce istanbul, besiktas, trabzonspor, basaksehir, goztepe, samsunspor, rizespor, konyaspor, alanyaspor, gaziantep, kasimpasa, genclerbirligi, kocaelispor, eyupspor, bb erzurumspor, erzurumspor",
    2: "boluspor, istanbulspor, bandirmaspor, kayserispor, sivasspor, antalyaspor, umraniyespor, pendikspor, manisa",
    any: "orduspor, mke ankaragucu, ankaragucu, adana, iskenderun, aliaga bld spor, hatayspor, ankaraspor, arnavutkoy belediye spor, corluspor, sebat genclik spor, karabuk idmanyurdu spor, erzincanspor, sultanbeyli gucu, adana demirspor, sakaryaspor, igdir, amed",
  },
  Denmark: {
    1: "kodan, kobenhavn, midtjylland, brøndby, brondby, nordsjaelland, nordsjælland, aarhus gf, agf, randers, silkeborg, viborg, odense, sonderjyske, lyngby",
    2: "gladsaxe, vejle, aarhus fremad, hillerød fodbold, hillerod, hb koge, vendsyssel, aalborg",
    any: "horsens, fredericia, esbjerg, hvidovre, kolding, middelfart",
  },
  Poland: {
    1: "legia warszawa, lech poznan, jagiellonia bialystok, rakow czestochowa, pogon szczecin, widzew lodz, gornik zabrze, cracovia, korona kielce, motor lublin, radomiak radom, zaglebie lubin, piast gliwice, katowice, wisla plock, wieczysta krakow, wisla krakow, slask wroclaw",
    any: "lechia gdansk, chrobry glogow, carina gubin, warta gorzow wielkopolski, chemik bydgoszcz, tychy, chojniczanka chojnice, mks chojniczanka chojnice, sandecja nowy sacz, polonia sroda wielkopolska, sokol kleczew, victoria wrzesnia, kts weszlo, lomza, lks lomza, siarka tarnobrzeg, zks stal rzeszow, stal rzeszow, podhale nowy targ, sleza wroclaw, stal brzeg, wigry suwalki, zawisza bydgoszcz, gks tychy, arka gdynia, nieciecza, stal mielec, ruch chorzow, polonia warszawa",
  },
  Czechia: { 1: "sparta praha, slavia praha, viktoria plzen, banik ostrava, slovan liberec, sigma olomouc, jablonec, mlada boleslav, hradec kralove, bohemians, bohemians praha, teplice, zlin, karvina, pardubice, slovacko", any: "dukla praha, zbrojovka brno, ceske budejovice, viktoria zizkov, opava, vlasim, taborsko, chrudim, pribram, lisen, artis brno" },
  Slovakia: { 1: "slovan bratislava, zilina, dunajska streda, dac dunajska streda, spartak trnava, trencin, ruzomberok, podbrezova, kosice, michalovce, zeleziarne podbrezova, skalica, komarno", any: "banska bystrica, presov, tatran presov, lokomotiva kosice, petrzalka" },
  Belgium: { 1: "club brugge, anderlecht, genk, gent, antwerp, standard liege, union saint-gilloise, charleroi, westerlo, mechelen, sint-truiden, oh leuven, raal la louviere, zulte waregem", any: "waasland beveren, rs waasland beveren, sporting hasselt, mandel united, royal mandel united, heist, white star woluwe, cercle brugge, dender, beerschot, lommel" },
  Austria: { 1: "salzburg, red bull salzburg, rapid wien, austria wien, sturm graz, linzer ask, lask, wolfsberger, hartberg, altach, ried, wsg tirol", any: "austria lustenau, blau-weiss linz, admira, grazer ak, st polten" },
  Switzerland: { 1: "thun, lugano, basel, young boys, zurich, st gallen, luzern, servette, sion, lausanne-sport, grasshoppers", any: "winterthur, vaduz, aarau" },
  Norway: { 1: "viking, brann, bodo/glimt, rosenborg, molde, tromso, valerenga, sarpsborg, fredrikstad, hamkam, sandefjord, kristiansund, start, lillestrom, aalesund", any: "stromsgodset, haugesund, bryne" },
  Sweden: { 1: "mjallby, hammarby, malmo, aik, djurgarden, goteborg, elfsborg, hacken, gais, sirius, brommapojkarna, degerfors, kalmar", any: "norrkoping, halmstad, osters, varnamo" },
  Finland: { any: "kuopion ps, kups, hjk, ilves, inter turku, sjk, lahti, lahden reipas, vps, haka" },
  Iceland: { any: "fram reykjavik, fjolnir reykjavik, valur reykjavik, breidablik, vikingur reykjavik, kr reykjavik" },
  Greece: { 1: "olympiakos, panathinaikos, paok, aek ateny, aris, asteras tripolis, volos nfc, volos, atromitos, ofi, panetolikos, levadiakos, kifisia", any: "asteras tripolis b, niki volos" },
  Cyprus: { 1: "omonia nicosia, pafos, apoel, apollon limassol, aris limassol, aek larnaca, anorthosis" },
  Croatia: { 1: "dinamo zagreb, hajduk split, rijeka, osijek, slaven belupo, istra, lokomotiva zagreb, varazdin, gorica, vukovar", any: "dugopolje, orijent, sesvete, trnje zagreb, uskok klis" },
  Serbia: { 1: "crvena zvezda, partizan beograd, partizan, vojvodina, cukaricki, backa topola" },
  Romania: { any: "steaua bukurest, fcsb, rapid bucuresti, cfr cluj, universitatea craiova, universitatea cluj, dinamo bucuresti, farul constanta, sepsi, arges, petrolul ploiesti, uta arad, otelul galati, botosani, hermannstadt, csikszereda, concordia chiajna, viitorul corbeanca, urban titu, academia de fotbal viitorul cluj, minaur baia mare, bihor oradea, lotus baile felix, sanatatea cluj, politehnica timisoara, corvinul hunedoara, voluntari, oxigen buc, suceava, vulpitele galbene roman" },
  Bulgaria: { any: "cska sofia, ludogorets, levski sofia, slavia sofia, lokomotiv sofia, lokomotiv plovdiv, botev plovdiv, cherno more" },
  Ukraine: { any: "shakhtar donetsk, dynamo kyiv, dnipro, polissya zhytomyr, kryvbas" },
  Hungary: { any: "ferencvaros, puskas akademia, vasas budapest, ujpest, debrecen, mtk budapest, paks" },
  Andorra: { any: "esperanca d'andorra, rangers andorra, sant julia, santa coloma, inter club d'escaldes" },
  Wales: { any: "cambrian united, trefelin, the new saints, connah's quay, penybont" },
  Mexico: { 1: "leon, club leon, cruz azul, deportivo toluca, toluca, guadalajara chivas, guadalajara, monterrey, america, club america, tigres, pumas, pachuca, santos laguna, atlas, necaxa, queretaro, puebla, tijuana, juarez, mazatlan" },
  Chile: { 1: "colo colo, cobresal, o'higgins, universidad de chile, universidad catolica, palestino, coquimbo unido", any: "deportes rengo, provincial ovalle" },
  Bolivia: { 1: "academia del balompie boliviano, academia de balompie boliviano, nac potosi, always ready, blooming santa cruz, bolivar la paz, club aurora, aurora, the strongest, guabira, universitario de vinto, oriente petrolero, real tomayapo, club san jose, independiente" },
  Brazil: { 1: "palmeiras sp, chapecoense, coritiba pr, flamengo rj, fluminense rj, gremio rs, santos sp, rb bragantino, corinthians sp, sao paulo sp, internacional rs, botafogo rj, cruzeiro mg, atletico mg, vasco da gama rj, bahia ba, vitoria ba, mirassol sp, remo pa, athletico pr", any: "sport recife pe, alianca go" },
  "United States": { 1: "new england revolution, charlotte, inter miami, los angeles, la galaxy, atlanta united, new york city, new york red bulls, seattle sounders, columbus crew, cincinnati, philadelphia union, orlando city, portland timbers, houston dynamo, austin, san diego" },
  "Costa Rica": { any: "cartagines, municipal perez zeledon, jicaral, pitbulls santa barbara, saprissa, alajuelense, herediano" },
  Vietnam: { any: "ha noi, nam dinh, hai phong, bac ninh, viettel, hoang anh gia lai, dong nai, song lam nghe an, dak lak, xm fico tay ninh" },
  Indonesia: { any: "persib bandung, dewa united, persikad depok, garudayaksa, adhyaksa bekasi city, semen padang, psgc ciamis, psn ngada, pasuruan united, persika karanganyar, putra sang fajar, persikota tangerang, persekat kabupaten tegal" },
  India: { any: "garhwal united, east bengal, gokulam kerala, nita football academy, kickstart, royal rangers, shastri, small town, senior pros" },
  Singapore: { any: "lion city, lion city sailors, balestier khalsa, hougang united, geylang international, tanjong pagar united" },
  Myanmar: { any: "ayeyawady united, yangon royals, yangon united, myawady, yarmanya united, rakhine united" },
  Algeria: { any: "js saoura, js kabylie, saoura, kabylie, jsm skikda, js djijel, usm annaba, usm alger, aso chlef, msp batna, nrb beni oulbene, nc magra, rc kouba, kouba, es mostaganem, olympique msila, batna" },
  Japan: { any: "machida zelvia, kashiwa, kashiwa reysol, thespa gunma, matsumoto yamaga, kokushikan university, niigata university h&w, ryutsu keizai university, nippon sport science university, urawa reds, vissel kobe, yokohama f marinos" },
  Israel: { any: "hapoel nof hagalil, hapoel bnei musmus, tzofi haifa, mashad, maccabi tel aviv, hapoel tel aviv, maccabi haifa, hapoel beer sheva" },
};
