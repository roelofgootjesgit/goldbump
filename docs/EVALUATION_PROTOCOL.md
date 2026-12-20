# Evaluatieprotocol — Goudkompas v0.2

Dit protocol is vooraf vastgelegd. Parameters worden niet afgestemd op de holdout. De regel wordt niet getraind. De uitkomst is een beschrijvende vergelijking, geen onafhankelijk winstbewijs.

## Doel

Evalueer dezelfde vijfwaarnemingenregel als de browserdemo op één lokaal CSV-bestand. Splits de reeks vast in een eerste deel en een latere holdout. Rapporteer per deel de richtingsscore naast altijd hoger op exact dezelfde beoordeelbare dagen.

Deze sprint gebruikt alleen fictieve testdata. Een gebruiker kan later zelf een historische XAU/USD-reeks aanleveren. Daarvoor kiest de eigenaar vooraf bron, tijdzone, dagdefinitie en gebruiksrechten.

## Invoer

- UTF-8 CSV met kop `date,close`, dezelfde parser als de browserdemo (`js/parser.js`).
- Geldige rijen worden oplopend op datum gesorteerd. Datumgaten blijven staan. De volgende rij is de volgende waargenomen handelsdag.
- De SHA-256 in het rapport is die van de oorspronkelijke bestandsbytes, vóór sorteren of herschrijven.
- Het rapport bevat geen bestandspad en geen ruwe koersrijen.

## Vaste regel

Vanaf de vijfde waarneming, op index `i` (nulgebaseerd):

1. Neem het gemiddelde van het slot op `i` en de vier voorgaande slotkoersen.
2. Alleen als het huidige slot **strikt boven** dat gemiddelde ligt, is de voorspelling **Hoger**. Anders **Lager**.
3. Afronden gebeurt niet in de berekening.
4. Het signaal gebruikt alleen waarnemingen tot en met index `i`. Toekomstige rijen mogen het signaal niet beïnvloeden.
5. Het doel is het slot op index `i+1`.

Altijd hoger voorspelt op dezelfde dagen altijd Hoger.

## Vaste splitsing

- `splitIndex = floor(0.70 * aantalRijen)` is de nulgebaseerde index van de eerste holdout-rij.
- De 70/30-verdeling is vast. Er is geen gerandomiseerde splitsing en geen aanpassing op basis van uitkomsten.
- Toewijzing gebeurt op de **doeldatum** van de vergelijking: doelindex kleiner dan `splitIndex` hoort bij het eerste deel, anders bij de holdout.
- Voorafgaande waarnemingen van een signaal mogen over de splitgrens lopen, omdat die op het signaalmoment al bekend zijn.
- Er is geen herberekening met toekomstige rijen.

Bij minder dan negen geldige rijen is deze vaste tweedeling niet bruikbaar. De CLI meldt dan dat er onvoldoende rijen zijn.

## Evaluatie

- Vergelijk Goudkompas en altijd hoger op identieke dagen.
- Een gelijk volgend slot telt voor geen van beide methoden mee.
- Het laatste signaal heeft geen doel en telt niet mee.
- Per deel: vergelijkingen, uitgesloten gelijke volgende slotkoersen, beoordeelde dagen, treffers, scores en verschil in procentpunten.
- Score is treffers gedeeld door beoordeelde dagen. Bij nul beoordeelbare dagen zijn scores en verschil `null`.
- Bij negen of meer rijen kunnen gelijke slotkoersen alsnog tot nul beoordeelbare dagen leiden.
- Toon per deel de datumbereiken van signalen en doelen.
- Waarschuw per deel bij minder dan 30 beoordeelde dagen.

## Uitvoer

De CLI `node scripts/evaluate.js <csv-bestand>` leest uitsluitend lokaal en schrijft JSON naar stdout. Ongeldige invoer gaat naar stderr met een niet-nul exitcode. Fouten van de parser noemen het regelnummer waar mogelijk.

Het JSON-rapport bevat minstens:

- schemaversie
- SHA-256 van de oorspronkelijke bestandsbytes
- vaste regel en split
- per deel aantallen, uitsluitingen, treffers, scores, verschil, datumbereiken en steekproefwaarschuwing

## Beperkingen

- Geen live koers, externe API, automatische download, ML, broker of order.
- Twee kolommen bewijzen niet dat een bestand XAU/USD is.
- De vergelijking meet richting, geen rendement of uitvoerbaarheid.
- Een korte steekproef zegt weinig over latere dagen.
- Deze sprint voert geen echte markttest uit.
