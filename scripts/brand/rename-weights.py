#!/usr/bin/env python3
"""
Yankı — gömülü font aile adlarını eşitle (tek seferlik marka adımı).

Neden: Manrope'nin beş ağırlığı da iç adında "Manrope" ailesini taşıyor.
Dosyalar app.json'daki expo-font plugin ile APK'ya gömüldüğünde Android,
font ailesini iç addan okur; o zaman `fontFamily: 'Manrope_800ExtraBold'`
eşleşmez ve yazı sistem fontuna düşer.

Bu betik her ağırlığın name tablosunu kendi RN anahtarına çevirir:

    Manrope_800ExtraBold.ttf  →  aile adı "Manrope_800ExtraBold"

Böylece iki yol da AYNI aileyi görür:
  • APK'ya gömülü font (plugin, çevrimdışı, ilk açılışta hazır)
  • Çalışma zamanında `useFonts` (yedek)

Kullanım (yalnızca font dosyaları değişince):
    python3 scripts/brand/rename-weights.py
Gerekli: pip install fonttools
"""
from fontTools.ttLib import TTFont
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FONTS = ROOT / "assets" / "fonts"

WEIGHTS = [
    "Manrope_400Regular",
    "Manrope_500Medium",
    "Manrope_600SemiBold",
    "Manrope_700Bold",
    "Manrope_800ExtraBold",
]


def set_name(font: TTFont, name_id: int, value: str) -> None:
    for record in font["name"].names:
        if record.nameID == name_id:
            record.string = value


def main() -> None:
    for family in WEIGHTS:
        path = FONTS / f"{family}.ttf"
        font = TTFont(path)
        set_name(font, 1, family)   # Family
        set_name(font, 2, "Regular")  # Subfamily (tek stil → Regular)
        set_name(font, 4, family)   # Full name
        set_name(font, 6, family)   # PostScript name
        set_name(font, 16, family)  # Typographic family
        set_name(font, 17, "Regular")  # Typographic subfamily
        font.save(path)
        print(f"✓ {path.name} → aile adı: {family}")


if __name__ == "__main__":
    main()
