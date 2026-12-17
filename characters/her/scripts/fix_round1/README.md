# Fix round 1 (Dec 17): hands, her ear, sleeves and shoes

Makes `characters/her/her_hands_fixed.glb` and `characters/frank/frank_hands_fixed.glb` from the hand-transplant
outfits in `outfits/modeled/` (those files are untouched).

- Hands: `HandSkin` colour matched to each face as it renders (Frank 242,209,190; her 251,210,185 sRGB). The old
  colours were much darker and more orange than the faces, so the hands read as gloves.
- Her ear: `strand2.py` finds the painted hair strand on her left ear (seeded from a UV-id render), `earfix.py`
  refills it from the surrounding skin in 3D, so the fill crosses UV seams without a smear and the bangs edge stays crisp.
- Her sleeves: the extra ribbed `CuffL`/`CuffR` tubes are removed so the sweater's own sleeve and cuff show, and
  each hand slides 14 mm up its forearm so the wrist tucks into the cuff (`build2.mjs --nocuff 1 --hshift 0.014`).
- Her shoes: `shoeproc.py` repaints them per texel from 3D position in the same design as Frank's (cream sole,
  thin black side stripe, toe cap, black canvas, white criss-cross laces), anti-aliased. No ankle patch or brand marks.
- Face options: `her_face_options/her_texture_{lower,big}_fixed.jpg` are the fixed texture with only the eye area
  taken from the matching option.

`texmap.py` and `dump.mjs` build the texel to 3D map the other scripts use. Paths inside the scripts point at a
scratch folder; they are kept as a record of how the files were made.
