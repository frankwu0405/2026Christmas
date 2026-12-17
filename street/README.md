# Christmas Town (street environment, v2)

A mobile-first three.js free-roam scene, laid out after the VieShow pedestrian street in Taipei's Xinyi district and dressed as a cozy Christmas town. Sydney is the player, Frank walks beside her, and Frank's working replicas staff the shops.

- `index.html` is the page to open (built from `src.html`, with the night HDRI inlined).
- `src.html` is the editable source; `__HDRI__` is replaced at build time with the data URI from `@pmndrs/assets` `hdri/night.exr.js`.
- `chars/` holds the people: `sydney.glb` (from `outfits/modeled/her_with_hands`), `frank.glb` (from `frank_with_hands`) and the eight staff roles. They are meshopt-compressed copies of the `outfits/modeled` files (`gltfpack -cc -kn`). Nothing is simplified, except Frank's jacket and jeans in `frank.glb` (about 54k fewer triangles): every vertex weighted to his neck, head or hands is locked, so his face, hair and hands are untouched. The hero `frank.glb` and `her.glb` are untouched.
- Dec 17 fixes: `sydney.glb` is now a copy of `characters/her/her_hands_fixed.glb` (skin-toned hands, extra wrist tubes removed, ear strand and shoes repainted), and `frank.glb` has its hands recoloured to match his face. The people's soft night self-light now also reaches untextured parts like the hands. See `characters/her/scripts/fix_round1/README.md`.

## Controls

- Phone: the left half of the screen is a joystick; drag anywhere else to look around.
- Computer: WASD or the arrow keys to walk, drag to look.
- **Tour** (top button): a guided route with Next; it jumps from stop to stop and ends at the tree. Captions are placeholders. Free roam keeps working the whole time.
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

Every shop, film, cinema and sign name is made up, and the cinema films are placeholders. No real logos or map imagery are used.

- Pochacco shop hero SKU `assets/plush-Q1.glb` (red-shirt, texture-baked) and Q1 tee/hoodie prints: model by coolbeanslollol (DeviantArt free download, no license terms stated; personal use, credit retained here).
