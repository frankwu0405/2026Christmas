# Asset license ledger

Rule: **no row = not cleared for public hosting.** A row marked `SOURCE_URL_NEEDED`
or `NOT RECORDED` is not cleared either — it is listed so the gap is visible.
Download dates were not recorded at download time and are left blank rather than
guessed; fill them from download history when known.

Changes shorthand used below: renamed, normalised/rescaled, and where noted
welded, decimated, quantised, meshopt-compressed, recoloured, material-adjusted.
In-page credits (street/src.html) carry the CC-BY 3.0 link, the changes statement
and the no-endorsement line; this ledger is the per-file record behind them.

## CC-BY 3.0 props (street/assets/)

| File | Title | Author | Source URL | License at download | Downloaded | Changes | Redistribute? |
|---|---|---|---|---|---|---|---|
| roses-bouquet.glb | Roses Bouquet (red bunch) | Christopher F | https://poly.pizza/m/1SUvEuQWCD2 | CC-BY 3.0 | | welded/normalised, 693 KB → 156 KB, triangles kept | Yes, with attribution |
| orchid-in-white-pot.glb | Orchid in White Pot | Poly by Google | https://poly.pizza/m/59BuDmuEYIZ | CC-BY 3.0 | | normalised to 1 m, kept whole | Yes, with attribution |
| pastel-plume-flowers.glb | Pastel Plume Flowers | Danni Bittman | https://poly.pizza/m/eLVv17bTyB- | CC-BY 3.0 | | normalised to 1 m, kept whole | Yes, with attribution |
| bell-flower-purple.glb | Bell Flower (purple) | Zsky | https://poly.pizza/m/1baaAXcdzZ | CC-BY 3.0 | | dead UVs stripped, quantised 155 KB → 61 KB | Yes, with attribution |
| xmas-decorations-box.glb | Box of Christmas Decorations | Jakers_H | https://poly.pizza/m/bUypzCDIYHe | CC-BY 3.0 | | selectively decimated 42,387 → 15,038 tris, meshopt | Yes, with attribution |
| rose.glb | Single Red Rose (stem) | Erbay ÇELIK | https://poly.pizza/m/4UQ29NSK0ir | CC-BY 3.0 | | welded 24 → 2 meshes, normalised, leaves recoloured; `asset.copyright` stamped | Yes, with attribution |
| folded-t-shirts.glb | Folded T-Shirts, 2 Piles | sirkitree | https://poly.pizza/m/25zQhboZIxa | CC-BY 3.0 | | meshopt-packed 217 KB → 45 KB, triangles kept | Yes, with attribution |
| popcorn-cart.glb | Popcorn Cart | Don Carson | SOURCE_URL_NEEDED (via Poly Pizza) | CC-BY 3.0 | | meshopt-packed 911 KB → 175 KB | Not until source URL recorded |
| pos-machine.glb | POS Machine | J-Toastie | SOURCE_URL_NEEDED (via Poly Pizza) | CC-BY 3.0 | | normalised | Not until source URL recorded |
| card-reader.glb | Card Reader | J-Toastie | SOURCE_URL_NEEDED (via Poly Pizza) | CC-BY 3.0 | | normalised | Not until source URL recorded |
| sunflower.glb | Sunflower (single stem) | Poly by Google | SOURCE_URL_NEEDED (via Poly Pizza) | CC-BY 3.0 | | normalised | Not until source URL recorded |

| gacha-pochacco.glb | Pochacco (Sanrio) 3D | kyriacougiorgos21 | https://sketchfab.com/3d-models/pochacco-sanrio-3d-4739a4130ed742bfa9884f35db553d2f | CC BY | 2026-12-21 | skin baked static, normalised height 1, texture 2048→512 JPEG, quantised 805 KB → 258 KB, 17,616 tris kept | Yes, with attribution (fan-model rights only; Sanrio IP see below) |
| gacha-pompompurin.glb | Pompompurin (Sanrio) 3D | kyriacougiorgos21 | https://sketchfab.com/3d-models/pompompurin-sanrio-3d-f4885f95d4e347089d89534a2deaf32b | CC BY | 2026-12-21 | stray 320-tri broken-skinning cube removed, skin baked, normalised, texture 2048→512, quantised 826 KB → 257 KB, 18,289 tris | Yes, with attribution (fan-model rights only) |
| gacha-keroppi.glb | Keroppi | Miaru3d | https://sketchfab.com/3d-models/keroppi-afff770655bd4556b7819cf114858637 | CC BY (NoAI tag: no generative tools used) | 2026-12-21 | flags + blue water base removed, both complementary body meshes kept (neither alone complete), units rescaled/normalised, texture 2048→512, quantised 1.1 MB → 151 KB, 7,460 tris | Yes, with attribution (fan-model rights only) |
| gacha-badtz-maru.glb | Badtz-Maru | DonaldDucc | https://sketchfab.com/3d-models/badtz-maru-f29849629e704711a67cbdf3b7193d5a | CC BY | 2026-12-21 | sitting pose kept, specular texture dropped, skin baked, normalised, quantised 175 KB → 44 KB, 1,870 tris | Yes, with attribution (fan-model rights only; Wii U rip IP caveat noted at selection) |
| gacha-cinnamoroll.glb | Sanrio Cinnamoroll | woomie | https://sketchfab.com/3d-models/sanrio-cinnamoroll-4c203349efb6419a937067c30be858b6 | CC BY (NoAI tag: no generative tools used) | 2026-12-21 | outline-duplicate mesh removed (6,292→3,146 tris), skin baked, normalised, texture 1024→512, quantised 312 KB → 48 KB | Yes, with attribution (fan-model rights only) |

Sushi gacha prize credits also ship in-page and in `street/assets/gacha-credits.md`.

On the next asset rebuild, stamp `asset.copyright` into each CC-BY GLB
(rose.glb pattern). Do not hand-edit binaries for this.

## CC0 props and merch bases (street/assets/)

CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/

| File | Title | Author | Source URL | License at download | Downloaded | Changes | Redistribute? |
|---|---|---|---|---|---|---|---|
| flower-group.glb | Pink lily group | Quaternius | via Poly Pizza (exact URL not recorded) | CC0 1.0 | | atlases cropped/resized 1.2 MB → 120 KB | Yes |
| stove-oven.glb | Stove-oven | MilkAndBanana | via Poly Pizza (exact URL not recorded) | CC0 1.0 | | normalised | Yes |
| wine-glass.glb | Wine glass | MilkAndBanana | via Poly Pizza (exact URL not recorded) | CC0 1.0 | | normalised | Yes |
| candlestick.glb | Candlestick | CreativeTrio | via Poly Pizza (exact URL not recorded) | CC0 1.0 | | normalised | Yes |
| cinema-seat-row.glb | Cinema Seat Row of 4 | Innerscene | https://www.innerscene.com/tools/library/3d-parts/cinema-seat-row-of-4-with-cup-holders-c5a3a043 | CC0 1.0 | | textures folded to colours, meshopt 228 KB → 35 KB | Yes |
| merch-tee-s3.glb, merch-tee-s5.glb, merch-hoodie-s3.glb, merch-hoodie-s5.glb, merch-tote-s3.glb, merch-tote-s5.glb, merch-cap-s3.glb, merch-cap-s5.glb | Apparel/bag base models | Mint | https://mint.gg (exact model URLs not recorded) | CC0 1.0 (base models only) | | decimated; S3/S5 fan-art prints baked into front texture | Base models yes; baked prints NO (see fan art) |
| rope-barrier-post.glb | Red velvet rope barrier post | 3DAssets.dev | https://3dassets.dev (exact URL not recorded) | CC0 1.0 | | normalised | Yes |
| poster-light-box.glb | Poster light box | 3DAssets.dev | https://3dassets.dev (exact URL not recorded) | CC0 1.0 | | normalised | Yes |
| popcorn-kettle.glb | Popcorn kettle machine | 3DAssets.dev | https://3dassets.dev (exact URL not recorded) | CC0 1.0 | | normalised | Yes |
| pot-of-stew.glb | Pot of Stew | Kenney | https://poly.pizza/m/LdMz9bs08D | CC0 1.0 | | kept whole | Yes |

## Fan art / personal / not recorded — do not redistribute

Pochacco and related character names/designs are trademarks and copyrighted
works of Sanrio. This project is an unofficial, non-commercial fan-made
personal gift, not affiliated with or endorsed by Sanrio. A disclaimer is not
a license; the flip-private-after-the-gift plan stands.

| File | Title | Author | Source URL | License at download | Downloaded | Changes | Redistribute? |
|---|---|---|---|---|---|---|---|
| plush-Q1.glb, plush-Q1-lo.glb | Hero red-shirt plush | coolbeanslollol | DeviantArt (exact URL not recorded) | No license terms stated at download | | texture-baked, meshopt, LOD derived | NO |
| plush-1.glb, plush-5.glb, plush-9.glb, plush-33.glb, plush-S1.glb, plush-S1-lo.glb, plush-S2.glb, plush-S2-lo.glb | Plush variants | NOT RECORDED | SOURCE_URL_NEEDED | NOT RECORDED | | normalised/meshopt | NO |
| S3/S5 print art (baked into merch-*.glb textures) | Halloween pumpkin / susu prints | NOT RECORDED | SOURCE_URL_NEEDED | NOT RECORDED | | baked into fabric texture | NO |
| pochacco-house-banner.jpg | Pochacco House banner | Frank-supplied | — | Personal gift art; Sanrio IP in subject | | downsized | NO |
| qingxin-qiquan-banner.jpg | 清心齊全 shop banner | Frank-supplied | — | Personal gift art | | downsized 1024x256, EXIF stripped | NO |
| bags/*.png (6 textures) | MAISON boutique pack: sign fascia, marble, niche panel, boucle, floor lattice, price card | Claude (pack 2026-12-21), lettering jf openhuninn 2.1 (OFL, pack fonts/) | — | Original pack art; original wordmark only, no brand logo/monogram | 2026-12-21 | as supplied, PNG | NO |
| tea/*.png (9 textures) | 清心齊全 counter pack (back-menu header + fascia relettered 半糖少冰→清心齊全 2026-12-22; 半糖少冰 in menu rows/lightbox is her drink spec): fascia, SINCE band, counter front, lightboxes, window strips, standing board, back menu | Claude (pack 2026-12-21), lettering jf openhuninn 2.1 (OFL, pack fonts/) | — | Original pack art; brand-avoidance redesign, no real-brand marks | 2026-12-21 | as supplied, PNG | NO |
| poster-graduation.jpg | "The Graduation" poster | Frank Wu (own artwork, logos/billing included) | — | Own work | | downsized | Owner's call |
| poster-syd-land.jpg | "雪梨來愛你 / Syd Syd Land" poster | Frank Wu (own artwork, logos/billing included) | — | Own work | | downsized 896x1344, EXIF stripped | Owner's call |
| street/chars/crowd/face.jpg | Crowd face texture | NOT RECORDED | SOURCE_URL_NEEDED | NOT RECORDED | | — | NO |
| street/chars/*.glb, street/chars/crowd/*.glb | Frank/Sydney/staff/crowd characters | Project-built from Frank/Sydney likenesses | — | Personal | | rigged/animated/meshopt | NO |

MakerWorld: zero evidence in this repo. Record a per-SKU source page before
ever naming MakerWorld (or any marketplace) in credits or this ledger.

## Music (street/assets/)

| File | Title | Author / performer | Source URL | License / status | Downloaded | Changes | Redistribute? |
|---|---|---|---|---|---|---|---|
| music-1-waltz-flowers.mp3 | Waltz of the Flowers (Tchaikovsky, The Nutcracker) | U.S. Army Band | SOURCE_URL_NEEDED (arranger/source page) | U.S. federal work, public domain in the United States | | loudness-adjusted, crossfaded | Yes (US); arrangement rights not separately cleared |
| music-2-deck-halls.mp3 | Deck the Halls | USAF Band and Singing Sergeants | SOURCE_URL_NEEDED (arranger/source page) | U.S. federal work, public domain in the United States | | loudness-adjusted, crossfaded | Yes (US); arrangement rights not separately cleared |
| music-3-carol-bells.mp3 | Carol of the Bells (Mykola Leontovych) | USAF Band of the Rockies | SOURCE_URL_NEEDED (arranger/source page) | U.S. federal work, public domain in the United States | | loudness-adjusted, crossfaded | Yes (US); arrangement rights not separately cleared |
| music-4-miniature-overture.mp3 | Miniature Overture (Tchaikovsky, The Nutcracker) | National Symphony Orchestra of London / Stanford Robinson, Decca K 1142 (AR 9056), recorded 18 Jan 1945, released Sep 1945 | Public Domain Project Switzerland / Wikimedia Commons (exact URL not recorded) | Treated as public domain in Switzerland/EU (70-year term). **U.S. public-domain status is NOT claimed**: the US Classics schedule for 1923–1946 recordings runs 100 years, so not US PD until ~1 Jan 2046 on that schedule | | excerpt, loudness-adjusted | Jurisdiction-dependent; safest patch is replacing track 4 with a U.S. military-band Nutcracker overture or documented CC0 recording (playlist code unchanged, file swap + credit line) |

Use of the U.S. military-band recordings does not imply endorsement by the
U.S. Army, U.S. Air Force, or Department of Defense.

## Environment, fonts, libraries, packs

| File / component | Title | Author | Source URL | License at download | Downloaded | Changes | Redistribute? |
|---|---|---|---|---|---|---|---|
| HDRI inlined in street/index.html (`__HDRI__` in src.html) | "Dikhololo Night" HDRI | Poly Haven, via pmndrs/assets | https://polyhaven.com | CC0 1.0 | | inlined as data URI | Yes |
| Nunito (webfont) | Nunito | Vernon Adams et al. | Google Fonts | SIL Open Font License 1.1 | | — | Yes, under OFL |
| opening-title-{mobile,desktop}-{letters,ornament,stars,subtitle}.png (8 layers) | Christmas Town series title v2 | Claude pack 2026-12-22; lettering Great Vibes + Playfair Display outlined to PNG (no runtime font) | — | SIL Open Font License 1.1 (both fonts); original pack art/flourishes | 2026-12-22 | as supplied, PNG layers 1080/1960 wide | Yes, under OFL for letterforms |
| three.js (street/lib/) | three.js | three.js authors | https://threejs.org | MIT | | — | Yes, with notice |
| meshopt decoder (street/lib/) | meshoptimizer | Arseny Kapoulkine | https://github.com/zeux/meshoptimizer | MIT | | — | Yes, with notice |
| fflate / EXR loader (street/lib/, if present) | fflate; three.js EXRLoader | respective authors | — | MIT | | — | Yes, with notice |
| cozy/models/ (Kenney cozy packs) | Kenney Fantasy Town / Holiday kits | Kenney | https://kenney.nl | CC0 1.0; license files kept at cozy/LICENSE-kenney-fantasy-town.txt and cozy/LICENSE-kenney-holiday.txt | | — | Yes |
| multiplayer/ relay | PartyServer / Wrangler | Cloudflare | https://developers.cloudflare.com | MIT / Apache-2.0 (per package) | | — | Yes, with notices |
