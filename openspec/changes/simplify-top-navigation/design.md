## Context

Use the second draft of issue 411 and the existing 64px offset. Keep the native mobile dialog and shared theme and installation behavior.

## Goals / Non-Goals

Keep all page links visible at 1024px and account details private. Dashboard actions and data are out of scope.

## Decisions

Use the same destination groups and React Router matching in both layouts. Use a disclosure with native links, buttons and radios so Tab and arrow keys retain browser behavior. Show Theme in the signed-in menu as proposed. Eligible visitors retain the existing install action.

## Risks / Trade-offs

Unmounting a menu can lose a deferred install prompt or stop theme synchronization. Keep both subscriptions mounted in the navigation. Wrap long email addresses and scroll short menus. Test breakpoint changes and keyboard dismissal in a browser.
