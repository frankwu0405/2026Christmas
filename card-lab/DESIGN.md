# Card Lab — design spec (rebuild, 2026-12-21)

Frank verdict on previous lab: cheap fix, half broken function/dimension,
nothing resembled actual experience. Cause: lab reimplemented the card
generically instead of running the real thing.

## Principle
Lab runs the ACTUAL street card: `../street/assets/invite/invite.css` +
`invite.js` + pack fonts/SVG/headshot, unmodified. Same DOM, same
dimensions, same state machine, same buttons. Candidate changes are a
thin, clearly-marked override layer so what Frank approves in lab is
exactly what ports to street. Street and sliding untouched.

## Settled design (Claude invite-pack v2, Frank-approved)
- Card 85vw, max 340px, ratio 330:520; cover tilt −1.5°, open −1°
- Cover deep red #7A161E→#96202A, gold double frame, corner scrolls 86px,
  snowflake 60px, Great Vibes foil "You're invited", Playfair names/date,
  holly bottom-right
- Inside paper #FAF3E6, red frame, 今天的約會 header, holly-red
- Timeline: slim line+dots rail only, no titles; done red check, current
  gold glow, future opaque plain not tappable; content whole area right
- Mini card 56×85 top-right; golden ! + ripples on completion pending
- Green grade card 300px, #1C4230, scallop top, Frank headshot 96px
  gold ring protruding, 4 questions → score → send-link
- Frank dialogue: paper subtitle strip, headshot left, red frame

## Candidate changes under test (Frank, 2026-12-21)
1. Shop name told, location not told: next page shows place name + task,
   no hint box, no golden-glow instruction. She wanders and finds it.
2. Cover flips ALL the way (−180°) like a real invitation card, inner
   lining visible second half, extends over viewport, card position
   unchanged. Spine thin hinge (8px visual), not book-like.
3. Tutorial signaling: Frank dialogue anchored over the element taught,
   element highlighted in sync (clue/name, dots rail, red spine, mini
   golden !). Advance on tap; no subtitle-only teaching.
4. Physical motion only: rise/settle, hinge flip slight bend, shadow
   shift, gold ink on completion. No generic transitions, transform/
   opacity only, FPS readout proves phone budget.

## Layout
- Fixed 100dvh, page never scrolls, card never scrolls/moves
- Preview buttons: horizontal-scroll rails top (states) — only rails scroll
- Card stage centred, scaled by real card CSS (85vw/340px/92dvh cap)
- Controls thumb-reachable, stable size, no jump/overlap

## Mock states (seeded real state, reload per state)
closed-rise, choice, first-stop name, mid-date (done+current+future),
pending-check golden !, revisit done page, midnight, all-done merry,
green grade, return greeting, mini, tutorial sequence.

## Acceptance
Every state/button tested 390×844, 375×667, 360×740, 844×390;
flip frames 0/45/90/135/180 measured; FPS; independent verifier;
no report to Frank until complete.
