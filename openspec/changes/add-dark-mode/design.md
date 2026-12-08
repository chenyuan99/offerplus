## Decisions

The root HTML element carries the resolved `data-theme` (light or dark); the stored preference is system, light or dark. A small early script resolves the preference before the application renders, avoiding an initial light flash. React's theme control synchronizes system changes, browser storage events and explicit selections. If storage is unavailable, current-session choices still work.

Use a central dark palette to adapt legacy Tailwind utility classes without modifying every route or duplicating UI. Preserve intentional dark code panels and contrast on brand buttons; distinguish colored status backgrounds, foregrounds and borders. Set native browser color-scheme and form styling. Respect explicit Light even when the OS is Dark. The mobile/desktop navbar shares a single theme control.

The theme does not change user data or authentication, and is local to the current browser.
