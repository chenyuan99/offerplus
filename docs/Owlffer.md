# Owl’ffer for OfferPlus

The browser tab, installed web app and Chrome extension use a static Owl’ffer portrait. Keep the OfferPlus wordmark unchanged. Within the app, Owl’ffer accompanies a short, visible message. The owl carries no information that a screen reader would miss.

The tab, regular launcher, Chrome toolbar and extension manager use `frontend/public/icons/owlffer.svg`. The full-bleed `owlffer-maskable.svg` leaves room for launcher masks and iOS corners. Vite builds five PNGs including a 32-pixel tab fallback. After changing the artwork, inspect the rendered files at small sizes and update their exact hashes in `scripts/privacy/guard.py`.

| Pose | When to use it |
| --- | --- |
| Calm | Empty tracker |
| Curious | Generating a response |
| Wink | Application saved |
| Discovery | New analysis or interview |
| Hello | Welcome |
| Celebration | Confirmed transition into Offer |
| Saved | Chrome side panel confirms a save with a nod |
| Searching · H7 | A lens scans the results |
| Waiting · H8 | An hourglass marks an active cooldown |
| Mail · H9 | A wing releases an envelope after a sign-in link is sent |
| Encouragement · H10 | A quiet nod and raised wing acknowledge a setback |
| Accepted · H11 | A graduation cap toss marks an accepted offer |

## Usage

React uses `<Owlffer mood="hello" size={72} />`. The Chrome side panel consumes the same component. SwiftUI uses `OwlfferView(mood: .hello, size: 72)`. The extra saved-job nod is specific to React. In a widget, pass `playOnce: false`. Use the static option on any surface where movement could distract from an action.

The React SVG and native Canvas use the same 1,000-unit drawing coordinates, burgundy (#861F41), cream (#FFF1CE), mint (#A9D6C5) lavender (#B5BAE4), peach (#FFD6BE) and gold (#FFD775). The vector adaptations preserve the six original silhouettes and poses with small differences in shading and timing between renderers. Native playback samples 25 frames per second. CSS interpolates continuously. Both stop after 3.2 seconds and default to a representative still for reduced motion.

## Product checks

- Confirm the message and next action remain usable on a small screen with large text.
- Check the static pose on both platforms. Avoid looping and keep the application list free of repeated mascots.
- Show a success pose only after a confirmed write. Refresh, failure, rejection and cancellation must never replay an offer.
- Keep the artwork local. Do not pass application details into the renderer.
