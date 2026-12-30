# U21-satsningen

En statisk sida för U21-satsningen i fotbollslaget (team-ID **46272**) på ManagerZone.
Sidan samlar all data vi kan få ut från lagets **U21-seriematcher** och **U21-cuper**.
Datan hämtas från ManagerZones XML-flöden av en GitHub Action och sparas som JSON i `data/`.

## Det här visar sidan
- **Översikt:** senaste resultatet stort överst, ett säsongsband med målskillnaden per match,
  de senaste matcherna, form, V–O–F, mål per match, hållna nollor, publiksnitt, skytteliga och
  lagets snittstatistik (bollinnehav, skott, passningar osv.) när den finns.
  Innan första matchen visar översikten när säsongen börjar, kommande matcher och truppen.
- **Matcher:** alla U21-matcher per månad. Klicka på en match för att se laguppställningar för båda lagen,
  mål, assist, kort, byten och matchstatistik.
- **Spelare:** sorterbar tabell med ålder, matcher, vinster, mål, assist, bäst i laget, kort och värde.
  Assist och bäst i laget visas bara när matchstatistiken finns.

Alla vyer kan filtreras på *Alla U21*, *U21-serien* eller *U21-cuper*.

Designen går i klubbens färger: marinblått `#1f2f4a`, vitt och krämbeige `#f3ead8`, med Source Serif 4
för rubriker och resultat och IBM Plex Sans för text och siffror. Typsnitten ligger i `assets/fonts/`
(båda under SIL Open Font License). Logotypen ligger i `assets/logo.png` och fliken använder `assets/favicon.png`.

## Kom igång
1. **Slå på GitHub Pages:** Settings → Pages → *Deploy from a branch*. Välj grenen och mappen `/ (root)`.
2. **Ge flödet rätt att pusha:** Settings → Actions → General → *Workflow permissions* → *Read and write*.
3. **Hämta data:** Actions → *Uppdatera U21-data* → *Run workflow*.
4. **Ny säsong:** sätt `season_start` i `config.json` till säsongens första dag, så visas bara den säsongens matcher.
   Flödet hämtar automatiskt en gång per dygn kl. 02.00 (03.00 sommartid; `schedule` i `.github/workflows/update.yml`). Statistik hämtas för matcher spelade de senaste 48 timmarna.

## Taktik
Fliken **Taktik** sätter ihop tre taktiktavlor ur sparade taktiker till en taktik att klistra in i ManagerZone.
- Sparade taktiker ligger i `tactics/` som XML, en fil per taktik (filnamnet är namnet). De innehåller bara lagets inställningar och de elva positionerna, inga spelar-id.
- Ny taktik: klistra in den på sidan och tryck **Spara i repot**. GitHub öppnas med filen ifylld; tryck *Commit changes*. En ändring i `tactics/` startar datahämtningen, så taktiken syns inom några minuter.
- Sidan fyller i elva spelare ur dagens trupp (i tröjnummerordning, utan skadade; den första i mål). Byten, kapten och andra regler görs i ManagerZone.
- Väljs samma taktik för flera tavlor följer varje plats sig själv mellan tavlorna; olika taktiker paras målvakt till målvakt och sedan bakifrån och från vänster.

## Inställningar (`config.json`)
- `sport_id` (1 = fotboll), `team_id`, `username`
- `max_age`: äldsta ålder som räknas till U21-truppen (21)
- `series_types`: matchtyper som räknas som U21-serien (`u21_league`)
- `world_types`: matchtyper som räknas som U21 World League (`u21_world_league`)
- `cup_pattern`: reguljärt uttryck som cupens namn ska matcha för att räknas som U21-cup (`\bU21\b`). Gäller alla sorters cuper: officiella, pris- och kompiscuper.
- `cup_exclude_types`: matchtyper som aldrig tas med (tom lista)
- `cup_wins`: antal vunna U21-cuper, uppdateras för hand
- `stats_lookback_hours`: hur många timmar bakåt statistik hämtas för spelade matcher (48)
- `sales`: pris för sålda spelare, för hand, nyckel = spelar-id, t.ex. `"235379027": { "price": 1250000 }`. Datumet upptäcks automatiskt (den dag spelaren försvann ur truppen, sparas i `data/departures.json`) men kan rättas med `"date": "2027-01-05"`. Sålda spelare står i en egen grupp på truppsidan, och pris och datum visas när man håller över etiketten "Såld". Bara spelare som var 19 år eller äldre räknas som sålda; 18-åringar som försvinner ur truppen kan inte ha sålts och tas bort helt ur spelarstatistiken.
- `tactic_teams`: lagen man kan välja mellan på taktiksidan, med id och namn. Deras trupper hämtas varje natt till `data/tactic_squads.json`, och den färdiga taktiken fylls med elva spelare ur det valda lagets trupp.
- `season_start`: datum. Matcher före datumet visas inte. Lämna tomt för att visa allt i arkivet.

## Så hämtas datan
| Skript | Källa hos ManagerZone | Sparar |
|---|---|---|
| `scripts/fetch.mjs` | `manager_data`, `team_playerlist`, `team_matchlist` (spelade + kommande) | `data/team.json`, `data/players.json` (U21-truppen), `data/player_history.json` (ålder/värde/lön per dag), `data/matches.json` (arkivet) |
| `scripts/details.mjs` | `match_info.php` | `data/match/<id>.json`: laguppställningar, mål, självmål, kort, publik |
| `scripts/stats.mjs` | matchviewerns `getMatchFiles.php?type=stats` | `data/match/<id>-stats.json`: bollinnehav, skott, passningar, tacklingar, assist, räddningar, byten, taktikbyten, bästa spelare |
| `scripts/badges.mjs` | `dynimg/badge.php` | `data/badges/<lag-id>.png`: lagemblem för vårt lag och varje motståndare, beskurna utan genomskinlig kant |
| `scripts/bundle.mjs` | – | `data/bundle.json`, den enda fil sidan läser |

MZ:s matchlista räcker bara ett par veckor bakåt. Därför sparas matcherna i `data/matches.json` mellan körningarna,
och flödet behöver köras regelbundet under säsongen så att inga matcher missas.

Matchviewerns statistik svarar ibland tomt, och från vissa nätverk alltid tomt. Från GitHub Actions brukar den fungera.
Matcher som saknar statistik försöker hämtas igen vid nästa körning.

## Lokalt
```bash
npm install
npm run update           # hämtar allt från managerzone.com och bygger data/bundle.json
npm test                 # testar tolkningen av MZ:s XML
npx serve .              # öppna http://localhost:3000
```
`npm run fetch:fixtures` läser exempel-XML i `test/fixtures/` i stället för MZ. Observera att det skriver över `data/`.
