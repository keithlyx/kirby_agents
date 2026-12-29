#!/usr/bin/env python3
"""Declarative specifications for all 39 canonical Kirby cast sprites.

Slots:
  00      Coordinator: kirby (Kirby)
  01-08   Tier 1 — Core Dream Land Icons
  09-16   Tier 2 — All-Stars & Distinct Headgear
  17-24   Tier 3 — Extended Dream Land Cast
  25-30   Tier 4 — Canonical Spray Paint Kirbys
  31-38   Extended Overflow — 8 Additional Spray Paint Kirbys
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple
from pixel_art import hex_rgb, shade, tint

RGB = Tuple[int, int, int]


def triad(hex_color: str, hi_amt: float = 0.34, sh_fac: float = 0.78) -> Tuple[RGB, RGB, RGB]:
    """Return (base, highlight, shadow) RGB tuples from a hex color."""
    base = hex_rgb(hex_color)
    return base, tint(base, hi_amt), shade(base, sh_fac)


@dataclass(frozen=True)
class CastSpec:
    slot: int
    id: str
    name: str
    tier: str
    archetype: str
    body: RGB
    body_hi: RGB
    body_sh: RGB
    shoe: RGB
    shoe_sh: RGB
    cheek: RGB
    eye: RGB = (38, 28, 58)
    eye_accent: RGB = (76, 128, 232)
    accent1: RGB = (255, 214, 78)
    accent1_sh: RGB = (212, 152, 34)
    accent2: RGB = (255, 248, 236)
    accent2_sh: RGB = (214, 202, 184)
    accent3: RGB = (232, 82, 108)
    accent3_sh: RGB = (176, 46, 72)
    badge: Optional[str] = None
    badge_color: RGB = (255, 214, 78)
    badge_hi: RGB = (255, 246, 186)
    eye_glow: bool = False
    extra: Dict[str, RGB] = field(default_factory=dict)


def _puff_variant(
    slot: int,
    cast_id: str,
    name: str,
    tier: str,
    body_hex: str,
    shoe_hex: str,
    cheek_hex: str,
    badge: str,
    badge_hex: str,
    eye_hex: str = "#261C3A",
    eye_accent_hex: str = "#4C80E8",
    eye_glow: bool = False,
) -> CastSpec:
    b, bhi, bsh = triad(body_hex, hi_amt=0.38, sh_fac=0.80)
    s = hex_rgb(shoe_hex)
    ssh = shade(s, 0.72)
    bc = hex_rgb(badge_hex)
    return CastSpec(
        slot=slot,
        id=cast_id,
        name=name,
        tier=tier,
        archetype="puff_variant",
        body=b,
        body_hi=bhi,
        body_sh=bsh,
        shoe=s,
        shoe_sh=ssh,
        cheek=hex_rgb(cheek_hex),
        eye=hex_rgb(eye_hex),
        eye_accent=hex_rgb(eye_accent_hex),
        accent1=bc,
        accent1_sh=shade(bc, 0.74),
        badge=badge,
        badge_color=bc,
        badge_hi=tint(bc, 0.55),
        eye_glow=eye_glow,
    )


def _build_cast_specs() -> List[CastSpec]:
    specs: List[CastSpec] = []

    # ----------------------------------------------------------------- 00 Coordinator
    b, bhi, bsh = triad("#FF9EC4", hi_amt=0.40, sh_fac=0.80)
    s = hex_rgb("#D93B6E")
    specs.append(CastSpec(
        slot=0,
        id="kirby",
        name="Kirby",
        tier="coordinator",
        archetype="star_puff",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#FF6699"),
        eye=hex_rgb("#261C3A"),
        eye_accent=hex_rgb("#3C84F0"),
        accent1=hex_rgb("#FFD54F"), accent1_sh=hex_rgb("#D69422"),
        badge="star",
        badge_color=hex_rgb("#FFD54F"),
        badge_hi=hex_rgb("#FFF6BA"),
    ))

    # ----------------------------------------------------------------- 01-08 Tier 1
    # 01 bandana-waddle-dee (Bandana Waddle Dee)
    b, bhi, bsh = triad("#F5A462", hi_amt=0.36, sh_fac=0.78)
    s = hex_rgb("#E8862E")
    a1, _, a1s = triad("#2D6CDF", hi_amt=0.25, sh_fac=0.72)
    specs.append(CastSpec(
        slot=1, id="bandana-waddle-dee", name="Bandana Waddle Dee", tier="tier1", archetype="spear_scout",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#F2798F"),
        accent1=a1, accent1_sh=a1s,            # cobalt bandana
        accent2=hex_rgb("#FCE6C4"), accent2_sh=hex_rgb("#DFB888"),  # cream face mask
        accent3=hex_rgb("#A66838"), accent3_sh=hex_rgb("#784824"),  # wooden spear shaft
        extra={"tip": hex_rgb("#DDE6F2"), "tip_sh": hex_rgb("#9AA8BE"), "band_hi": hex_rgb("#68A2FF")},
    ))

    # 02 meta-knight (Meta Knight)
    b, bhi, bsh = triad("#28306E", hi_amt=0.28, sh_fac=0.70)
    s = hex_rgb("#5A3488")
    specs.append(CastSpec(
        slot=2, id="meta-knight", name="Meta Knight", tier="tier1", archetype="masked_blade",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.70),
        cheek=hex_rgb("#28306E"),
        eye=hex_rgb("#FFE548"), eye_accent=hex_rgb("#FFF8B0"), eye_glow=True,
        accent1=hex_rgb("#E5ECF6"), accent1_sh=hex_rgb("#A8B6CC"),  # silver mask
        accent2=hex_rgb("#6E3FA8"), accent2_sh=hex_rgb("#482474"),  # violet cape
        accent3=hex_rgb("#F5C445"), accent3_sh=hex_rgb("#B8841E"),  # gold pauldron trim
        extra={"pauldron": hex_rgb("#C9D6E8"), "visor_bg": hex_rgb("#1C1628")},
    ))

    # 03 king-dedede (King Dedede)
    b, bhi, bsh = triad("#3D7BE0", hi_amt=0.34, sh_fac=0.76)
    s = hex_rgb("#F0A830")
    specs.append(CastSpec(
        slot=3, id="king-dedede", name="King Dedede", tier="tier1", archetype="hammer_king",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.74),
        cheek=hex_rgb("#FF88A8"),
        accent1=hex_rgb("#D93244"), accent1_sh=hex_rgb("#9E1E2E"),  # crimson coat & crown
        accent2=hex_rgb("#FFF8EE"), accent2_sh=hex_rgb("#D6CCBE"),  # white fur trim
        accent3=hex_rgb("#FFD24C"), accent3_sh=hex_rgb("#C98E1E"),  # gold beak & sash
        extra={"pom": hex_rgb("#FFF8EE"), "belly": hex_rgb("#FFE47A")},
    ))

    # 04 waddle-dee (Waddle Dee)
    b, bhi, bsh = triad("#F2995E", hi_amt=0.36, sh_fac=0.78)
    s = hex_rgb("#F5B83D")
    specs.append(CastSpec(
        slot=4, id="waddle-dee", name="Waddle Dee", tier="tier1", archetype="meadow_helper",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.74),
        cheek=hex_rgb("#F47A92"),
        accent1=hex_rgb("#FCE6C4"), accent1_sh=hex_rgb("#DFB888"),  # cream face patch
        accent2=hex_rgb("#70C86B"), accent2_sh=hex_rgb("#469448"),  # little meadow sprout charm
        accent3=hex_rgb("#FFE066"), accent3_sh=hex_rgb("#C99622"),
    ))

    # 05 magolor (Magolor)
    b, bhi, bsh = triad("#2E57B8", hi_amt=0.32, sh_fac=0.72)
    s = hex_rgb("#243A82")
    specs.append(CastSpec(
        slot=5, id="magolor", name="Magolor", tier="tier1", archetype="cape_mystic",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#221C38"),
        eye=hex_rgb("#FFE048"), eye_accent=hex_rgb("#FFF8B0"), eye_glow=True,
        accent1=hex_rgb("#F5C445"), accent1_sh=hex_rgb("#BC881C"),  # gold trim & scarf stripe
        accent2=hex_rgb("#E04848"), accent2_sh=hex_rgb("#A4282E"),  # red scarf stripe
        accent3=hex_rgb("#FFF6E8"), accent3_sh=hex_rgb("#CFC4B6"),  # floating white mittens
        extra={"hood_dark": hex_rgb("#221B36"), "inner_cape": hex_rgb("#4B7AE0")},
    ))

    # 06 gooey (Gooey)
    b, bhi, bsh = triad("#2D67D6", hi_amt=0.38, sh_fac=0.74)
    s = hex_rgb("#224EA8")
    specs.append(CastSpec(
        slot=6, id="gooey", name="Gooey", tier="tier1", archetype="blob_buddy",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#FF7EA8"),
        accent1=hex_rgb("#FF6E96"), accent1_sh=hex_rgb("#D4446E"),  # playful pink tongue
        accent2=hex_rgb("#FFFFFF"), accent2_sh=hex_rgb("#D2DCF0"),  # big goofy white sclera
        accent3=hex_rgb("#68B0FF"), accent3_sh=hex_rgb("#3C7EE0"),  # glossy droplet shine
    ))

    # 07 elfilin (Elfilin)
    b, bhi, bsh = triad("#5FD3C8", hi_amt=0.38, sh_fac=0.78)
    s = hex_rgb("#3EA69E")
    specs.append(CastSpec(
        slot=7, id="elfilin", name="Elfilin", tier="tier1", archetype="sky_sprite",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.74),
        cheek=hex_rgb("#FF88AC"),
        eye_accent=hex_rgb("#3288C8"),
        accent1=hex_rgb("#FFA2C2"), accent1_sh=hex_rgb("#E06E96"),  # pink inner ears
        accent2=hex_rgb("#F4FFF8"), accent2_sh=hex_rgb("#C4E8E0"),  # fluffy tail & belly cream
        accent3=hex_rgb("#FFE066"), accent3_sh=hex_rgb("#D6A028"),
    ))

    # 08 rick (Rick)
    b, bhi, bsh = triad("#E09C48", hi_amt=0.36, sh_fac=0.78)
    s = hex_rgb("#C67C32")
    specs.append(CastSpec(
        slot=8, id="rick", name="Rick", tier="tier1", archetype="meadow_hamster",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.74),
        cheek=hex_rgb("#F58498"),
        accent1=hex_rgb("#FFF4D8"), accent1_sh=hex_rgb("#E2CFA8"),  # cream belly & cheeks
        accent2=hex_rgb("#F4A4B4"), accent2_sh=hex_rgb("#CC7488"),  # inner ears & nose
        accent3=hex_rgb("#8C5424"), accent3_sh=hex_rgb("#623816"),  # back stripe
    ))

    # ----------------------------------------------------------------- 09-16 Tier 2
    # 09 susie (Susie)
    b, bhi, bsh = triad("#FFF4FA", hi_amt=0.20, sh_fac=0.84)
    s = hex_rgb("#E078B8")
    specs.append(CastSpec(
        slot=9, id="susie", name="Susie", tier="tier2", archetype="tech_exec",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.74),
        cheek=hex_rgb("#FFA0C4"),
        eye=hex_rgb("#3650A8"), eye_accent=hex_rgb("#78C8FF"),
        accent1=hex_rgb("#D59AF2"), accent1_sh=hex_rgb("#A264C8"),  # lavender bob hair
        accent2=hex_rgb("#5CE6F5"), accent2_sh=hex_rgb("#2CA4C4"),  # cyan side-visor
        accent3=hex_rgb("#F582C0"), accent3_sh=hex_rgb("#C45294"),  # pink coat collar/trim
        extra={"skin": hex_rgb("#FFEAD8"), "skin_sh": hex_rgb("#E4C4AC")},
    ))

    # 10 marx (Marx)
    b, bhi, bsh = triad("#B990E8", hi_amt=0.36, sh_fac=0.78)
    s = hex_rgb("#9A5B32")
    specs.append(CastSpec(
        slot=10, id="marx", name="Marx", tier="tier2", archetype="jester_trickster",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#F4789C"),
        accent1=hex_rgb("#8E44AD"), accent1_sh=hex_rgb("#622A7C"),  # purple hat side
        accent2=hex_rgb("#E74C3C"), accent2_sh=hex_rgb("#B02D22"),  # crimson hat side & bowtie
        accent3=hex_rgb("#FFD84D"), accent3_sh=hex_rgb("#CC961E"),  # gold bells
        extra={"dot": hex_rgb("#FFF8F0"), "pom": hex_rgb("#FFE878")},
    ))

    # 11 daroach (Daroach)
    b, bhi, bsh = triad("#F0ECF2", hi_amt=0.22, sh_fac=0.80)
    s = hex_rgb("#7C2232")
    specs.append(CastSpec(
        slot=11, id="daroach", name="Daroach", tier="tier2", archetype="bandit_mouse",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#F4A4B4"),
        accent1=hex_rgb("#C9303E"), accent1_sh=hex_rgb("#8E1C28"),  # crimson fedora & cape
        accent2=hex_rgb("#FFD54F"), accent2_sh=hex_rgb("#C8921E"),  # yellow star band
        accent3=hex_rgb("#D8E6F8"), accent3_sh=hex_rgb("#8EA2BE"),  # silver monocle
        extra={"inner_cape": hex_rgb("#482038"), "ear_pink": hex_rgb("#F49CB0")},
    ))

    # 12 taranza (Taranza)
    b, bhi, bsh = triad("#3AA69B", hi_amt=0.34, sh_fac=0.76)
    s = hex_rgb("#5A3256")
    specs.append(CastSpec(
        slot=12, id="taranza", name="Taranza", tier="tier2", archetype="silk_weaver",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#F09488"),
        eye=hex_rgb("#261C3A"), eye_accent=hex_rgb("#F5C445"),
        accent1=hex_rgb("#FFF8F0"), accent1_sh=hex_rgb("#D2CCC4"),  # shaggy white hair tuft
        accent2=hex_rgb("#F5C84C"), accent2_sh=hex_rgb("#BA8A1E"),  # twin golden horns & trim
        accent3=hex_rgb("#883C5C"), accent3_sh=hex_rgb("#5E243E"),  # maroon royal collar
        extra={"leaf": hex_rgb("#58C478"), "mitten": hex_rgb("#FFF2E0")},
    ))

    # 13 chef-kawasaki (Chef Kawasaki)
    b, bhi, bsh = triad("#F49048", hi_amt=0.36, sh_fac=0.78)
    s = hex_rgb("#D46A28")
    specs.append(CastSpec(
        slot=13, id="chef-kawasaki", name="Chef Kawasaki", tier="tier2", archetype="chef_fry",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#F46E84"),
        accent1=hex_rgb("#FFFDF7"), accent1_sh=hex_rgb("#D8D2C8"),  # white chef toque & apron
        accent2=hex_rgb("#E85258"), accent2_sh=hex_rgb("#B23238"),  # chef neck scarf
        accent3=hex_rgb("#C4D0DE"), accent3_sh=hex_rgb("#8290A4"),  # steel spatula
        extra={"handle": hex_rgb("#9E6234")},
    ))

    # 14 waddle-doo (Waddle Doo)
    b, bhi, bsh = triad("#F26D3D", hi_amt=0.36, sh_fac=0.76)
    s = hex_rgb("#E8A438")
    specs.append(CastSpec(
        slot=14, id="waddle-doo", name="Waddle Doo", tier="tier2", archetype="cyclops_scout",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.74),
        cheek=hex_rgb("#FF889A"),
        eye=hex_rgb("#261C3A"), eye_accent=hex_rgb("#4894F0"),
        accent1=hex_rgb("#FFFFFF"), accent1_sh=hex_rgb("#D6DFEC"),  # huge single eye sclera
        accent2=hex_rgb("#C44424"), accent2_sh=hex_rgb("#902C14"),  # wispy hair sprouts
        accent3=hex_rgb("#FFE066"), accent3_sh=hex_rgb("#C89620"),
    ))

    # 15 cappy (Cappy)
    b, bhi, bsh = triad("#FCE8C8", hi_amt=0.30, sh_fac=0.82)
    s = hex_rgb("#D69E68")
    specs.append(CastSpec(
        slot=15, id="cappy", name="Cappy", tier="tier2", archetype="cap_shroom",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.74),
        cheek=hex_rgb("#F58894"),
        accent1=hex_rgb("#FFF4DC"), accent1_sh=hex_rgb("#DFC8A0"),  # dome mushroom cap cream
        accent2=hex_rgb("#E8635A"), accent2_sh=hex_rgb("#B83E38"),  # coral mushroom spots
        accent3=hex_rgb("#C98A56"), accent3_sh=hex_rgb("#986234"),  # cap gills
    ))

    # 16 rocky (Rocky)
    b, bhi, bsh = triad("#7D8894", hi_amt=0.34, sh_fac=0.72)
    s = hex_rgb("#5A626E")
    specs.append(CastSpec(
        slot=16, id="rocky", name="Rocky", tier="tier2", archetype="boulder_buddy",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#9CA4AE"),
        accent1=hex_rgb("#58A85B"), accent1_sh=hex_rgb("#38763C"),  # mossy green headband
        accent2=hex_rgb("#B8C4D0"), accent2_sh=hex_rgb("#5E6874"),  # bright stone facet highlights
        accent3=hex_rgb("#F5D860"), accent3_sh=hex_rgb("#BE9824"),  # headband emblem
    ))

    # ----------------------------------------------------------------- 17-24 Tier 3
    # 17 knuckle-joe (Knuckle Joe)
    b, bhi, bsh = triad("#FFDCBE", hi_amt=0.28, sh_fac=0.82)
    s = hex_rgb("#D93848")
    specs.append(CastSpec(
        slot=17, id="knuckle-joe", name="Knuckle Joe", tier="tier3", archetype="fighter_joe",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#F58A94"),
        accent1=hex_rgb("#F7DC6F"), accent1_sh=hex_rgb("#D4A832"),  # spiky pale-gold hair
        accent2=hex_rgb("#D93848"), accent2_sh=hex_rgb("#9E1E2C"),  # crimson headband & cuffs
        accent3=hex_rgb("#3468D4"), accent3_sh=hex_rgb("#22469A"),  # royal-blue martial vest
    ))

    # 18 starman (Starman)
    b, bhi, bsh = triad("#F5F8FF", hi_amt=0.20, sh_fac=0.84)
    s = hex_rgb("#E53935")
    specs.append(CastSpec(
        slot=18, id="starman", name="Starman", tier="tier3", archetype="star_hero",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#FFD54F"),
        eye=hex_rgb("#52F2FF"), eye_accent=hex_rgb("#C4FFFF"), eye_glow=True,
        accent1=hex_rgb("#FFD54F"), accent1_sh=hex_rgb("#D69620"),  # golden five-pointed star mask
        accent2=hex_rgb("#E53935"), accent2_sh=hex_rgb("#A61E1E"),  # bright scarlet cape
        accent3=hex_rgb("#241C34"), accent3_sh=hex_rgb("#161022"),  # dark visor slit
    ))

    # 19 scarfy (Scarfy)
    b, bhi, bsh = triad("#EB8242", hi_amt=0.36, sh_fac=0.76)
    s = hex_rgb("#C45E26")
    specs.append(CastSpec(
        slot=19, id="scarfy", name="Scarfy", tier="tier3", archetype="fox_sprite",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#FF92A4"),
        accent1=hex_rgb("#FFF4DE"), accent1_sh=hex_rgb("#DFCAA4"),  # cream muzzle & ear insides
        accent2=hex_rgb("#7A381E"), accent2_sh=hex_rgb("#522210"),  # dark ear tips & whiskers
        accent3=hex_rgb("#FFB86C"), accent3_sh=hex_rgb("#D4843E"),  # tail highlight
    ))

    # 20 coo (Coo)
    b, bhi, bsh = triad("#7F62B5", hi_amt=0.34, sh_fac=0.74)
    s = hex_rgb("#E8A838")
    specs.append(CastSpec(
        slot=20, id="coo", name="Coo", tier="tier3", archetype="night_owl",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.74),
        cheek=hex_rgb("#B49AE0"),
        accent1=hex_rgb("#FFF2D8"), accent1_sh=hex_rgb("#DCC6A2"),  # cream chest feathers
        accent2=hex_rgb("#F5BE3E"), accent2_sh=hex_rgb("#BE841A"),  # golden beak & brows
        accent3=hex_rgb("#5A4088"), accent3_sh=hex_rgb("#3C2862"),  # darker wing feathers
    ))

    # 21 kine (Kine)
    b, bhi, bsh = triad("#58B8F0", hi_amt=0.38, sh_fac=0.76)
    s = hex_rgb("#3484C8")
    specs.append(CastSpec(
        slot=21, id="kine", name="Kine", tier="tier3", archetype="ocean_sunfish",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#FF92B2"),
        accent1=hex_rgb("#FF7A9C"), accent1_sh=hex_rgb("#D64E74"),  # coral-pink lips
        accent2=hex_rgb("#D8F4FF"), accent2_sh=hex_rgb("#96D8F8"),  # floating water bubble & belly
        accent3=hex_rgb("#2C78C4"), accent3_sh=hex_rgb("#1C5292"),  # dorsal/tail fin shade
    ))

    # 22 adeleine (Adeleine)
    b, bhi, bsh = triad("#388E56", hi_amt=0.32, sh_fac=0.74)
    s = hex_rgb("#C94848")
    specs.append(CastSpec(
        slot=22, id="adeleine", name="Adeleine", tier="tier3", archetype="canvas_painter",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#F5889A"),
        accent1=hex_rgb("#5C3C2A"), accent1_sh=hex_rgb("#3C2418"),  # brunette bob hair
        accent2=hex_rgb("#FFE2C8"), accent2_sh=hex_rgb("#DFB898"),  # peach face & hands
        accent3=hex_rgb("#E84A58"), accent3_sh=hex_rgb("#B02C38"),  # red smock ribbon & paint tip
        extra={"beret": hex_rgb("#42A464"), "beret_sh": hex_rgb("#286E40"), "brush": hex_rgb("#C48A4C")},
    ))

    # 23 ribbon (Ribbon)
    b, bhi, bsh = triad("#FFE8EE", hi_amt=0.22, sh_fac=0.84)
    s = hex_rgb("#E53955")
    specs.append(CastSpec(
        slot=23, id="ribbon", name="Ribbon", tier="tier3", archetype="ruby_fairy",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.72),
        cheek=hex_rgb("#FF88AA"),
        eye=hex_rgb("#261C3A"), eye_accent=hex_rgb("#4896E8"),
        accent1=hex_rgb("#E53955"), accent1_sh=hex_rgb("#AA1E36"),  # oversized crimson bow & dress
        accent2=hex_rgb("#F472A8"), accent2_sh=hex_rgb("#C4487C"),  # berry-pink hair
        accent3=hex_rgb("#E6F4FF"), accent3_sh=hex_rgb("#B4D4EE"),  # translucent-look pearly fairy wings
        extra={"skin": hex_rgb("#FFE6D4"), "skin_sh": hex_rgb("#E2BFA6")},
    ))

    # 24 chilly (Chilly)
    b, bhi, bsh = triad("#F2F8FF", hi_amt=0.25, sh_fac=0.84)
    s = hex_rgb("#88C0E8")
    specs.append(CastSpec(
        slot=24, id="chilly", name="Chilly", tier="tier3", archetype="frost_buddy",
        body=b, body_hi=bhi, body_sh=bsh,
        shoe=s, shoe_sh=shade(s, 0.76),
        cheek=hex_rgb("#FF92AE"),
        accent1=hex_rgb("#E04050"), accent1_sh=hex_rgb("#A62232"),  # red winter bucket hat
        accent2=hex_rgb("#FF8C28"), accent2_sh=hex_rgb("#CC6014"),  # bright orange carrot nose
        accent3=hex_rgb("#52A8E8"), accent3_sh=hex_rgb("#3078B8"),  # frosty sky scarf/buttons
        extra={"ice_sh": hex_rgb("#C4DCF4")},
    ))

    # ----------------------------------------------------------------- 25-30 Tier 4 (Canonical Spray Paint Kirbys)
    specs.extend([
        _puff_variant(25, "kirby-keeby", "Keeby", "tier4", "#FFE055", "#E67E22", "#FF8C66", "star", "#FF9A28"),
        _puff_variant(26, "kirby-ocean", "Ocean Kirby", "tier4", "#5AC8FA", "#1F6FD6", "#FF88B8", "wave", "#1E88E5"),
        _puff_variant(27, "kirby-emerald", "Emerald Kirby", "tier4", "#6CE0A8", "#F39C12", "#FF8EA8", "leaf", "#2ECC71"),
        _puff_variant(28, "kirby-grape", "Grape Kirby", "tier4", "#C78BFF", "#7D3C98", "#FF88C4", "moon", "#FFD54F"),
        _puff_variant(29, "kirby-cherry", "Cherry Kirby", "tier4", "#FF5E6C", "#B8293D", "#FF98A8", "heart", "#FFE066"),
        _puff_variant(
            30, "kirby-shadow", "Shadow Kirby", "tier4", "#4A5266", "#232733", "#6C7894",
            "silver_star", "#DCE6F8", eye_hex="#4CF2FF", eye_accent_hex="#D0FFFF", eye_glow=True,
        ),
    ])

    # ----------------------------------------------------------------- 31-38 Extended Overflow Spray Paint Kirbys
    specs.extend([
        _puff_variant(31, "kirby-snow", "Snow Kirby", "overflow", "#F6FBFF", "#2E90EA", "#FFA0C4", "snow", "#4EC0FF"),
        _puff_variant(32, "kirby-orange", "Orange Kirby", "overflow", "#FFA048", "#C84B20", "#FF6E78", "sun", "#FFE055"),
        _puff_variant(33, "kirby-chocolate", "Chocolate Kirby", "overflow", "#B07852", "#5E361E", "#E67C8A", "swirl", "#FFE6C2"),
        _puff_variant(34, "kirby-chalk", "Chalk Kirby", "overflow", "#C4BED2", "#625078", "#EC7CA8", "sparkle", "#A676F0"),
        _puff_variant(35, "kirby-citrus", "Citrus Kirby", "overflow", "#C8F058", "#4DA638", "#FF9078", "citrus", "#48B848"),
        _puff_variant(36, "kirby-sapphire", "Sapphire Kirby", "overflow", "#4878E8", "#1C3488", "#FF82B0", "gem", "#76E4FF"),
        _puff_variant(37, "kirby-ivory", "Ivory Kirby", "overflow", "#F2D4B8", "#9E4C3E", "#F07888", "crown", "#E0A428"),
        _puff_variant(38, "kirby-berry", "Berry Kirby", "overflow", "#FF78A8", "#2EB886", "#FF4C80", "cherry", "#38D49A"),
    ])

    return specs


CAST_SPECS: List[CastSpec] = _build_cast_specs()
CAST_BY_ID: Dict[str, CastSpec] = {s.id: s for s in CAST_SPECS}

FRAME_NAMES: Tuple[str, ...] = (
    "idle_front",
    "sit_work_a",
    "sit_work_b",
    "walk_side_a",
    "walk_side_b",
    "deliver_carry",
    "celebrate_hop",
    "rest_sleep",
    "fail_slump",
)

assert len(CAST_SPECS) == 39, f"Expected 39 cast specs, got {len(CAST_SPECS)}"
assert len(CAST_BY_ID) == 39, "Duplicate cast IDs found"
