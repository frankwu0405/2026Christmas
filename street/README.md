# Christmas Town (street environment, v2)

A mobile-first three.js free-roam scene, laid out after the VieShow pedestrian street in Taipei's Xinyi district and dressed as a cozy Christmas town. Sydney is the player, Frank walks beside her, and Frank's working replicas staff the shops.

- `index.html` is the page to open (built from `src.html`, with the night HDRI inlined).
- `src.html` is the editable source; `__HDRI__` is replaced at build time with the data URI from `@pmndrs/assets` `hdri/night.exr.js`.
- `chars/` holds the people: `sydney.glb` (from `outfits/modeled/her_with_hands`), `frank.glb` (from `frank_with_hands`) and the eight staff roles. They are meshopt-compressed copies of the `outfits/modeled` files (`gltfpack -cc -kn`). Nothing is simplified, except Frank's jacket and jeans in `frank.glb` (about 54k fewer triangles): every vertex weighted to his neck, head or hands is locked, so his face, hair and hands are untouched. The hero `frank.glb` and `her.glb` are untouched.
- `EMOTES.md` documents the hero emote libraries in `chars/frank.glb` / `chars/sydney.glb` (clip lists, scale-0 props, seat heights, area wiring). Preview clips at `../outfits/?outfit=frankhands` / `?outfit=herhands`.
- Dec 17 fixes: `sydney.glb` is now a copy of `characters/her/her_hands_fixed.glb` (skin-toned hands, extra wrist tubes removed, ear strand and shoes repainted), and `frank.glb` has its hands recoloured to match his face. The people's soft night self-light now also reaches untextured parts like the hands. See `characters/her/scripts/fix_round1/README.md`.

## Controls

- Phone: the left half of the screen is a joystick (push further to run, up to 3.2 m/s); drag anywhere else to look around.
- Computer: WASD or the arrow keys to walk, Shift to run, drag to look.
- **約會導覽 / Tour** (top button): the Christmas Eve walk in eleven stops, with Frank's captions: across the road, the arch, the pistachio café, the plush shop, the carousel, dinner at Étoile, the tree, their corner on the steps (leaving it runs midnight), the red bridge and Taipei 101, the midnight show and late-night hotpot. Each stop frames itself (own zoom and Frank mark, fade between stops); Prev/restart/resume work, the last Next finishes instead of wrapping, and free roam plus interaction buttons keep working the whole time.
- **Memories** (`memories/`): `memories.js` asks for their anniversary at the arch and decrypts `vault.json` in the browser (PBKDF2 + AES-GCM); the words and photos are only in the vault, never in plain text here. It shows the memory cards (plush shop, café, dinner, the steps photo, midnight, hotpot), the café and Étoile menus, and runs the midnight moment. The vault is built outside the repo from Frank's private content file.
- Walk near a shop worker, Santa or the caroler and they greet you. Reach the tree and Frank says Merry Christmas.
- Add `?fps` to the address to show the frame counter (hidden by default).

## Files you can swap in

Put these in `street/assets/`. The page looks for them on load and keeps its built-in version when a file is missing.

| File | What it replaces | Format |
|---|---|---|
| `arch-front.png` | The arch sign seen walking in ("Christmas Town / For Sydney and Frank") | PNG, 2048 × 640 (3.2 : 1). Transparent background works; keep text away from the outer 64 px. |
| `arch-back.png` | The back of the arch (now 聖誕快樂) | Same as above. Optional. |
| `plush-1/5/9/33/S1/S2.glb` | Approved Pochacco SKUs (classic, chibi, Santa, mochi, Halloween, susu) in shop/booths, deterministic facing blocks | glTF binary, one mesh/material, feet origin, +Z, normalised to 1.2 m. Missing SKU falls back to chibi. |
| `shirt-s3.png` / `shirt-s5.png` | Flat art printed on tees, hoodies and tote bags in the plush shop | PNG with transparency, alternating. |
| `merch-tee/hoodie/tote/cap.glb` | One-piece apparel/bag models on the shop rail, caps wall and tote stand (CC0, Mint; decimated) | glTF binary, feet origin, normalised to 1 m. |
| `rope-barrier-post.glb` | Red velvet rope barrier post (CC0, 3DAssets.dev), chained post-to-post as the box-office queue lane and the red-carpet lines across the red bridge. If the file is missing, the ropes and their collision are skipped. | glTF binary, post-base origin, rope along +X, 1 m tall, 1.55 m span to the next post. |
| `roses-bouquet.glb` | “Roses Bouquet (red bunch)” by Christopher F ([Poly Pizza](https://poly.pizza/m/1SUvEuQWCD2), CC-BY 3.0) in a cream vase on the flower-shop counter by the till. Welded/normalised from the 693 KB download to 156 KB with every triangle kept. If the file is missing, the vase stands empty. | glTF binary, stem-base origin, 1 m tall, heads lean toward local −X. |
| `poster-light-box.glb` | Poster light box on a stand (CC0, 3DAssets.dev), flanking the box-office counter in the ticket lobby and one on the street beside the cinema corridor opening. If the file is missing, the boxes and their collision are skipped. | glTF binary, feet origin, lit face toward +Z, 1.02 m wide, 1.92 m tall. |
| `orchid-in-white-pot.glb` | “Orchid in White Pot” by Poly by Google ([Poly Pizza](https://poly.pizza/m/59BuDmuEYIZ), CC-BY 3.0), as the flower-shop work-table centerpiece and on the fine-dining host stand. 4,926 tris / 159 KB as downloaded, so kept whole. If the file is missing, those spots stay empty. | glTF binary, pot-base origin, normalised to 1 m tall, blooms toward local +Z. |
| `flower-group.glb` | Pink lily group (CC0, Quaternius via poly.pizza), clustered in galvanised display buckets either side of the flower-shop door. Source atlases cropped to the used UV rects and resized (1.2 MB → 120 KB). If the file is missing, the buckets stay empty. | glTF binary, base origin, normalised to 1 m tall, alpha-mask, double-sided. |
| `pastel-plume-flowers.glb` | “Pastel Plume Flowers” by Danni Bittman ([Poly Pizza](https://poly.pizza/m/eLVv17bTyB-), CC-BY 3.0), in a tall cream floor vase in the café's back corner. 568 tris / 42 KB as downloaded, so kept whole. If the file is missing, the vase stands empty. | glTF binary, base origin, normalised to 1 m tall, double-sided. |
| `bell-flower-purple.glb` | “Bell Flower (purple)” by Zsky ([Poly Pizza](https://poly.pizza/m/1baaAXcdzZ), CC-BY 3.0), in cream bowl vases on three cafe tables. Dead UVs stripped, quantised 155 KB → 61 KB, no simplification. If the file is missing, the bowl vases stay empty. | glTF binary, stem-base origin, normalised to 1 m tall, double-sided. |
| `xmas-decorations-box.glb` | “Box of Christmas Decorations” by Jakers_H ([Poly Pizza](https://poly.pizza/m/bUypzCDIYHe), CC-BY 3.0), beside the south window fir in the ornament shop, lettered face toward the door. Selectively decimated from 42,387 tris / 2.9 MB to 15,038 tris / 180 KB (meshopt): tangled wire, star and baubles simplified, lettering, box and nutcracker kept whole. If the file is missing, that corner stays empty. | glTF binary, base origin, centred, normalised to 1 m tall, lettered face toward local +X. |
| `rose.glb` | Single red rose stems ([“Single Red Rose (stem)” by Erbay ÇELIK](https://poly.pizza/m/4UQ29NSK0ir), CC-BY 3.0), fanned in a tall galvanised bucket by the flower-shop work table. Welded from 24 meshes to 2 and normalised from the 184 KB download to 84 KB with every triangle kept (1,624); petals double-sided, leaves deepened toward the scene greens. If the file is missing, the bucket stands with its greenery. | glTF binary, stem-base origin, 0.5 m tall. |
| `popcorn-cart.glb` | “Popcorn Cart” by Don Carson (CC-BY 3.0 via Poly Pizza) on the carnival edge between the ball booth and the chestnut cart, vendor Frank beside it. Meshopt-packed 911 KB → 175 KB. | glTF binary (meshopt), normalised to 1 m tall in code, front +Z. |
| `baseball-cap.glb` | “Baseball Cap” by Poly by Google (CC-BY 3.0 via Poly Pizza), colour-variant carousel by the Pochacco shop counter. | Same. |
| `popcorn-kettle.glb` | Popcorn kettle machine by 3DAssets.dev (CC0) behind the cinema concessions counter, glass front to the lobby. | Same. |
| `stove-oven.glb` / `candlestick.glb` / `wine-glass.glb` | CC0 via Poly Pizza (MilkAndBanana / CreativeTrio / MilkAndBanana): stainless range in the fine-dining open kitchen; red taper candlestick + wine glass at every dining place setting. | Same. |
| `pot-of-stew.glb` | “Pot of Stew” by Kenney ([Poly Pizza](https://poly.pizza/m/LdMz9bs08D), CC0 1.0), simmering on the front burner of the open-kitchen range, in front of the chef. 448 tris / 32 KB as downloaded, so kept whole. If the file is missing, the burner stands empty. | Same. |
| `pos-machine.glb` / `card-reader.glb` | By J-Toastie (CC-BY 3.0 via Poly Pizza): POS + contactless reader on the Pochacco checkout counter; second card reader at cinema concessions. | Same. |
| `cinema-seat-row.glb` | “Cinema Seat Row of 4 (red rocker, cup holders)” by Innerscene ([source](https://www.innerscene.com/tools/library/3d-parts/cinema-seat-row-of-4-with-cup-holders-c5a3a043), CC0 1.0): both auditoriums, one row-of-4 per section on all 6 stepped rows (24 instances, 8 seats per row split by the centre aisle), replacing the procedural seats; crowd and hero sitters sit in its real bays (0.56 m pitch, cushion top +0.47 m). 4,820 tris kept whole; solid-colour textures folded into material colours and meshopt-packed 228 KB → 35 KB. If the file is missing, the tiers stand empty. | glTF binary (meshopt), centred, base at y, front +Z, 2.33 m wide × 1.085 m tall at scale 1.085. |
| `sunflower.glb` | “Sunflower (single stem)” by Poly by Google (CC-BY 3.0 via Poly Pizza), tall bucket by the flower-shop door. | Same. |

Every shop, film, cinema and sign name is made up, and the cinema films are placeholders. No real logos or map imagery are used.

- Pochacco shop hero SKU `assets/plush-Q1.glb` (red-shirt, texture-baked) and Q1 tee/hoodie prints: model by coolbeanslollol (DeviantArt free download, no license terms stated; personal use, credit retained here).
