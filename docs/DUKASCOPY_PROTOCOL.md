# Dukascopy-protocol — lokale UTC-quotes

Dit protocol hoort bij [issue #8](https://github.com/roelofgootjesgit/goldbump/issues/8) en het vooraf vastgelegde [werkplan](DUKASCOPY_WORKPLAN.md). Parameters worden niet aangepast na het zien van uitkomsten. Er worden geen orders geplaatst.

## Ondersteund invoerformaat

Alleen dit geteste formaat wordt geaccepteerd:

```csv
timestamp,bid,ask
2026-03-02T21:00:00.000Z,2001.00,2001.40
```

- UTF-8, optionele BOM, spaties rond velden, lege regels en CRLF.
- Tijdstempel: `JJJJ-MM-DDTHH:mm:ssZ` of `JJJJ-MM-DDTHH:mm:ss.sssZ` met één tot drie fractionele cijfers. De `Z` is verplicht.
- Bid en ask: eindig, strikt positief, decimale punt.
- `bid` mag niet groter zijn dan `ask`.
- Tijden zonder `Z`, met offset, met spatie in plaats van `T`, of als lokale kloktijd zijn dubbelzinnig en worden afgewezen.
- Andere exportkoppen, `.bi5`-bestanden en widgetformaten worden niet rechtstreeks gelezen.

De SHA-256 in het rapport is die van de oorspronkelijke bestandsbytes.

## Omzetting van een Dukascopy-export

Deze bouwstap heeft geen geverifieerd Dukascopy-bronbestand. De officiële exportwidget gaf bij controle tijdelijk geen data. De AWS Requester Pays-route is niet gestart.

Als later een lokale export beschikbaar is, met gecontroleerde gebruiksrechten:

1. Bewaar de ruwe export alleen onder `local-data/`. Zet die niet in Git.
2. Controleer in de exportinstelling of de tijdzone UTC/GMT is. Een kloktijd zonder zone is onbruikbaar tot de zone vaststaat.
3. Zet elke tick om naar `timestamp,bid,ask`. Voorbeeld: een UTC-klok `02.03.2026 21:00:00.000` wordt `2026-03-02T21:00:00.000Z`.
4. Controleer de zone: een quote `2026-03-02T23:59:59.000Z` hoort bij UTC-dag `2026-03-02`; `2026-03-03T00:00:00.000Z` hoort bij `2026-03-03`.
5. Als een `.bi5`-dagbestand later lokaal en rechtmatig beschikbaar is: de documentatie beschrijft milliseconden sinds het begin van de UTC-dag. Tel die op bij `00:00:00.000Z` van die dag. De point value voor XAU/USD moet apart worden bevestigd; deze repository decodeert geen `.bi5`.
6. Voer daarna uitsluitend de lokale CLI uit. Publiceer geen ruwe koersen.

Bronnen ter documentatie, niet als live koppeling:

- [Historische data](https://www.dukascopy.com/swiss/english/marketwatch/historical/)
- [Data-export](https://wiki.dukascopy.com/en/development/data-export/)

## Sortering, dubbele tijden en gaten

- Quotes worden deterministisch gesorteerd op tijdstempel, daarna op oorspronkelijk regelnummer.
- Identieke dubbele tijdstempels worden gerapporteerd; de eerste blijft staan.
- Conflicterende quotes op hetzelfde tijdstip worden afgewezen.
- Ontbrekende UTC-dagen tussen de eerste en laatste geselecteerde dag worden gemeld. Prijzen worden niet aangevuld. Weekenden worden niet gevuld.

## UTC-dagslot

De daggrens is een onderzoekskeuze: UTC-kalenderdag van `00:00:00.000Z` tot de volgende `00:00:00.000Z`. Het dagslot is de laatste geldige quote van die dag, dus de laatste quote vóór de volgende daggrens. Bid, ask, middenprijs `(bid + ask) / 2` en de laatste quotetijd worden vastgelegd.

Deze grens kan afwijken van de eerdere Maelumatii-snapshot, die indicatieve weekdagmetingen gebruikte.

## Bronvergelijking

- Venster: `2025-12-20` tot en met `2026-12-19`.
- Geen weekendaanvulling.
- Dagen buiten het venster tellen niet mee in de omkeertoets.
- Dit venster is al bekeken bij de eerdere snapshottoets en is geen nieuwe tijdsholdout.

## Vaste omkeerregel

Op de middenprijs van het UTC-dagslot, dezelfde regel als in [REVERSAL_PROTOCOL.md](REVERSAL_PROTOCOL.md):

- huidige prijs strikt lager dan de vorige → **Hoger**
- huidige prijs strikt hoger dan de vorige → **Lager**
- gelijke vorige prijs → geen signaal
- gelijk volgend niveau telt voor beide methoden niet mee
- de laatste rij heeft geen doel
- vergelijk met altijd hoger op dezelfde beoordeelbare dagen

## Kostenscenario

Aparte simulatie op alle signaaldagen met een volgende waarneming. Ook gelijke toekomstige slotprijzen tellen mee, om selectie achteraf te voorkomen:

- Instap: eerste geldige quote vanaf de UTC-daggrens na de signaaldag, op de eerstvolgende waargenomen dag.
- Uitstap: eerste geldige quote vanaf de UTC-daggrens na de doeldag, maximaal 72 uur later. Anders ontbreekt de uitvoerquote. Dit kan afwijken van de richtingstoets op dagsloten.
- Commissie: standaard `0` USD per ounce per zijde, instelbaar met `--commission`.
- Slippage: standaard `0` USD per ounce per zijde, instelbaar met `--slippage`.
- Long: koop ask, verkoop bid. Short: verkoop bid, koop ask.
- Vóór kosten: middenprijsverschil in de voorspelde richting.
- Na kosten: bid/ask-uitvoering plus commissie en slippage. De spread zit al in bid en ask en wordt niet nogmaals afgetrokken.
- Ontbrekende uitvoerquotes worden geteld.

De simulatie is geen bewijs van uitvoerbaarheid.

## Vooruit vastleggen

- Regelversie: `short-term-reversal-dukascopy-1`.
- Voorspellingenlog: lokale JSONL, append-only, met ketenhash.
- Een score voegt een nieuw record toe. Eerdere regels blijven ongewijzigd.
- Vooraf gepland, nog niet bekeken venster: `2026-12-20` tot en met `2027-12-19`.
- Registreer een signaal op de eerstvolgende UTC-dag, met alleen voltooide dagen in de invoer. Beoordeling wacht tot de volgende waargenomen UTC-dag volledig voorbij is en controleert de eerder vastgelegde signaalgegevens.
- De CLI gebruikt standaard de lokale klok. Een expliciete tijd is bedoeld voor lokale tests en kan worden vervalst. Een hashketen toont wijzigingen alleen ten opzichte van een apart bewaarde, vertrouwde hash. Hij bewijst zelfstandig geen registratietijd of herkomst.
- De CLI voegt regels toe onder een exclusief lokaal slot. Na een crash kan een slotbestand achterblijven. Controleer of geen proces meer schrijft voordat je het verwijdert.
- Die toekomstige evaluatie blijft open tot nieuwe lokale gegevens beschikbaar zijn. Datagaten kunnen de eerstvolgende waargenomen dag veranderen.

## Echte toets

Zonder controleerbaar lokaal bronbestand blijft de echte Dukascopy-toets open. Deze repository bevat alleen fictieve fixtures.
