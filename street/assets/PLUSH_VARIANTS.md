# Pochacco plush variants (Muse-built, 2026-12-17)

Own geometry (Sketchfab free model was CC-BY but download needs an account and 17.6k tris x ~380 instances is too heavy for mobile). Each: 1 mesh, 1 material, vertex colors, feet at origin, facing +Z, 2.0-3.1k tris, 76-118 KB.

| File | Variant | Suggested placement |
|---|---|---|
| plush.glb / plush-classic.glb | classic green top | default swap (current loader), window giant |
| plush-santa.glb | Santa hat, red top | giant centrepiece |
| plush-scarf.glb | red scarf, blue top | shelves mix |
| plush-heart.glb | holding heart, pink top | shelves / window heap |
| plush-star.glb | holding gold star, blue top | shelves / prizes |
| plush-sitting.glb | sitting, pink paw pads | shelves, tiered stand |
| plush-sleeping.glb | curled sleeping, nightcap | shelf feature (scale by width, not height: 1.54 wide x 1.02 tall) |
| plush-keychain.glb | big head, gold ring | keychain rack (ring included in height) |
| plush-mug.glb | plush in pink mug | mug table / counter |

Current loader only swaps plush.glb everywhere. To mix: load each variant once, assign per PLUSH entry (existing variant field 0-2 can map to a rotation of classic/scarf/heart/star/sitting; keychain entries -> plush-keychain; centrepiece scale>=1.25 -> plush-santa; counter minis -> plush-mug). Note loader normalizes by height to 1.2 m: sleeping/keychain/santa need height-aware scale factors so they don't balloon/shrink vs classic.
