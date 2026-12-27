"""Doplní do písma Fredoka česká písmena, která v originále chybí.

Fredoka má háček i kroužek jen jako samostatná znaménka, hotová písmena
č ď ě ň ř ť ů v ní nejsou. Skript je z těch znamének složí a písmo zmenší
na latinku. Licence (SIL OFL 1.1, bez vyhrazeného názvu) úpravu dovoluje.

Použití:  pip install fonttools brotli
          python dopln-cestinu-fredoka.py Fredoka[wdth,wght].ttf vystup.woff2 600
"""

import io
import sys

from fontTools import subset
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HACEK, KROUZEK, APOSTROF = 0x2C7, 0x2DA, 0x2019
S_HACKEM = dict(zip('čěňřČĎĚŇŘŤ', 'cenrCDENRT'))
S_KROUZKEM = {'ů': 'u', 'Ů': 'U'}
# Malé ď a ť mají místo háčku čárku vpravo: základ a odsazení od něj.
S_CARKOU = {'ď': ('d', 18), 'ť': ('t', -10)}
MERITKO_CARKY = 0.8
MEZERA_ZA_CARKOU = 20
ZNAKY = [*range(0x20, 0x180), 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E, 0x2026, 0x20AC]


class Dopisovac:
    def __init__(self, pismo):
        self.pismo = pismo
        self.glyfy = pismo.getGlyphSet()
        self.mapa = pismo.getBestCmap()

    def obrys(self, kod):
        pero = BoundsPen(self.glyfy)
        self.glyfy[self.mapa[kod]].draw(pero)
        return pero.bounds

    def pridej(self, znak, zaklad, znamenko, meritko, x, y, sirka):
        pero = TTGlyphPen(None)
        for kod, posun in ((zaklad, (1, 0, 0, 1, 0, 0)), (znamenko, (meritko, 0, 0, meritko, x, y))):
            zaznam = DecomposingRecordingPen(self.glyfy)
            self.glyfy[self.mapa[kod]].draw(zaznam)
            zaznam.replay(TransformPen(pero, posun))

        jmeno = f'cz{ord(znak):04X}'
        glyf = pero.glyph()
        self.pismo.setGlyphOrder([*self.pismo.getGlyphOrder(), jmeno])
        self.pismo['glyf'][jmeno] = glyf
        glyf.recalcBounds(self.pismo['glyf'])
        self.pismo['hmtx'][jmeno] = (sirka, glyf.xMin)
        for tabulka in self.pismo['cmap'].tables:
            if tabulka.isUnicode():
                tabulka.cmap[ord(znak)] = jmeno

    def sirka(self, zaklad):
        return self.pismo['hmtx'][self.mapa[ord(zaklad)]][0]

    def nahoru(self, znak, zaklad, znamenko):
        """Znaménko na střed nad písmeno, ve výšce jako u hotového š a Š."""
        pismeno, znam, hacek = self.obrys(ord(zaklad)), self.obrys(znamenko), self.obrys(HACEK)
        vzor = self.obrys(ord('Š' if zaklad.isupper() else 'š'))
        spodek = vzor[3] - (hacek[3] - hacek[1])
        x = round((pismeno[0] + pismeno[2] - znam[0] - znam[2]) / 2)
        self.pridej(znak, ord(zaklad), znamenko, 1, x, round(spodek - znam[1]), self.sirka(zaklad))

    def vpravo(self, znak, zaklad, odsazeni):
        pismeno, carka, vrch = self.obrys(ord(zaklad)), self.obrys(APOSTROF), self.obrys(ord('d'))[3]
        x = round(pismeno[2] + odsazeni - MERITKO_CARKY * carka[0])
        y = round(vrch - MERITKO_CARKY * carka[3])
        sirka = max(self.sirka(zaklad), round(x + MERITKO_CARKY * carka[2] + MEZERA_ZA_CARKOU))
        self.pridej(znak, ord(zaklad), APOSTROF, MERITKO_CARKY, x, y, sirka)


def main(zdroj, vystup, tloustka):
    pismo = instancer.instantiateVariableFont(TTFont(zdroj), {'wght': float(tloustka), 'wdth': 100})
    dopisovac = Dopisovac(pismo)
    for znak, zaklad in S_HACKEM.items():
        dopisovac.nahoru(znak, zaklad, HACEK)
    for znak, zaklad in S_KROUZKEM.items():
        dopisovac.nahoru(znak, zaklad, KROUZEK)
    for znak, (zaklad, odsazeni) in S_CARKOU.items():
        dopisovac.vpravo(znak, zaklad, odsazeni)

    # Ořez potřebuje písmo načtené znovu, jinak nezná čísla nových glyfů.
    pamet = io.BytesIO()
    pismo.save(pamet)
    pamet.seek(0)
    pismo = TTFont(pamet)
    volby = subset.Options()
    volby.layout_features = ['kern', 'liga', 'mark', 'ccmp']
    orez = subset.Subsetter(volby)
    orez.populate(unicodes=ZNAKY)
    orez.subset(pismo)
    pismo.flavor = 'woff2'
    pismo.save(vystup)


if __name__ == '__main__':
    main(*sys.argv[1:4])
