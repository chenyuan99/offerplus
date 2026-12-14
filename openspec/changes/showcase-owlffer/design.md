## Context

The shared renderer draws each expression locally. A single page can show the whole collection without authenticating or triggering real tracker events.

## Goals / Non-Goals

Support keyboard and touch selection, a large preview and a motion-free view. Keep the existing tracker and app icon unchanged.

## Decisions

- Mount a public route outside both auth wrappers. Use the lowercase page filename recognized by the existing sitemap scanner.
- Read only known pose names from the `pose` query parameter. Unknown values select H7. Replace the current history entry on selection so Back leaves the gallery.
- Lead with the latest poses. Offer previous and next controls on phones and a native group of radio choices for keyboard navigation.
- Play the featured pose once. Replaying remounts only that artwork. Static thumbnails remain still, and the system motion preference takes priority over playback.
- Keep captions and controls readable independently of the artwork.

## Risks / Trade-offs

The gallery depends on the new expressions. Exercise the preview with every known pose, narrow screens and runtime changes to reduced motion. The gallery renders illustrative captions only, with no access to real job data.
