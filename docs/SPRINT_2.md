# Sprintplan — Sprint 2 · Goudkompas v0.2

## Doel

Maak van de bestaande CSV-demo een lokaal reproduceerbare evaluatie van dezelfde vijfwaarnemingenregel. Splits de reeks vooraf vast in een eerste deel en een latere holdout. Rapporteer per deel de richtingsscore naast altijd hoger op exact dezelfde beoordeelbare dagen. Deze sprint gebruikt alleen fictieve testdata en levert geen bewijs van een winstgevende strategie.

## Gebruikersverhaal

Als onderzoeker wil ik één lokaal CSV-bestand via een herhaalbaar commando evalueren en een controleerbaar JSON-rapport krijgen, zodat ik dezelfde uitkomst opnieuw kan berekenen en kan zien waar de holdout begint.

## Werkpakketten

1. **S2-01 · Protocol.** Leg in `docs/EVALUATION_PROTOCOL.md` de vaste regel, splitsing, evaluatie en beperkingen vast. Geen afstemming van parameters op de holdout.
2. **S2-02 · Evaluatie.** Hergebruik `js/parser.js` en `js/analysis.js`. Voeg een losse testbare evaluatiefunctie en een CLI toe. Lees uitsluitend lokaal en schrijf JSON naar stdout. Ongeldige invoer geeft een duidelijke fout naar stderr en een niet-nul exitcode.
3. **S2-03 · Rapport.** Neem schemaversie, SHA-256 van de oorspronkelijke bestandsbytes, vaste regel en split, aantallen, uitgesloten gelijke volgende slotkoersen, beoordeelde dagen, treffers, scores en verschil in procentpunten per deel op. Toon datumbereiken en een waarschuwing bij minder dan 30 beoordeelde dagen. Gebruik `null` voor niet-beschikbare scores. Geen bestandspaden of ruwe koersrijen.
4. **S2-04 · Tests en uitleg.** Node-tests voor de vaste fictieve reeks, omgekeerde volgorde, grensgevallen, gelijke slotkoersen, ongeldige invoer en determinisme. README beschrijft uitvoering, Node-versie, JSON-velden en beperkingen.
5. **S2-05 · Oplevering.** Eén PR naar main met uitgevoerde tests en volledige head-SHA. Geen merge of deploy.

## Vast protocol

Zie `docs/EVALUATION_PROTOCOL.md`. Kernpunten: sorteren zoals de parser, `splitIndex = floor(0.70 * aantalRijen)`, toewijzing op doeldatum, signaal alleen uit huidige en vier voorgaande slotkoersen, gelijke volgende slotkoersen uitsluiten, laatste signaal overslaan, minimaal negen rijen.

## Vaste fictieve acceptatie

De bestaande demo van tien rijen heeft splitindex 7. Het eerste deel heeft twee vergelijkingen met één treffer voor beide methoden. De holdout heeft drie vergelijkingen, één gelijk slot, twee beoordeelde dagen, Goudkompas 0/2, altijd hoger 1/2, verschil −50 procentpunt. Omgekeerde invoer geeft dezelfde scores en datums; de bytes-hash kan verschillen.

## Grenzen

Geen externe API's, nieuwe afhankelijkheden, live data, automatische datadownload, ML, brokers, orders of deployment. Alleen fictieve fixtures. Behoud de bestaande browserdemo en tests. Wijzig QuantMetrics en Agentensemble niet.

## Na de sprint

Voor een echte markttest kiest de eigenaar zelf een consistente historische XAU/USD-reeks met bron, tijdzone, dagdefinitie en gebruiksrechten. Die herkomst en evaluatiekeuze worden vooraf vastgelegd. Deze sprint voert geen echte markttest uit.
