## Context
The extension and web app share the side panel mascot component. The PWA also supplies a static portrait suitable for small icons.

## Goals / Non-Goals
Match the browser tab at toolbar size. Keep the connected pilot and offline preview consistent. Do not publish to the store or change account access.

## Decisions
Rasterize the existing local SVG during the extension build with the same pinned renderer as the frontend. Declare identical size maps for the toolbar and extension. Test the unpacked ZIP and connected build against the source artwork.

## Risks / Trade-offs
The build needs the shared asset in the checkout. Trigger the extension workflow when that file changes. No frontend installation or runtime network access is needed to draw the icons.
