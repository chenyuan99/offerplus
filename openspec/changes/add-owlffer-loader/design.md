## Context

The dashboard already uses the local waiting owl. Other routes can reuse its presentation while choosing an appropriate pose.

## Goals / Non-Goals

Preserve visible, accessible feedback during quick requests. Do not delay data delivery or introduce remote GIFs.

## Decisions

Reserve a 32, 64 or 96 pixel slot for inline, section or full-page use. Mount the SVG after 250 ms, with extra time for debounced inputs. Use its existing single CSS pass and reduced-motion still. Each React root keeps track of visible loaders. During a handoff and for 500 ms after the last visible loader closes, new loaders and passive greetings or empty states stay still. Explicit user-triggered feedback and gallery replay remain independent.

## Risks / Trade-offs

Two unrelated requests close together can share a motion window. Each still has its own visible status. Timer cleanup keeps a completed fast request from suppressing later feedback.
