## Why

The iOS list has no onboarding or filter recovery, destructive changes can be accidental and web sign-in options are missing.

## What Changes

- The iOS tracker SHALL confirm deletion, support undo after rejection and distinguish empty lists from filtered results.
- The iOS login screen SHALL support passwordless email and GitHub alongside password and Google.

## Capabilities

### New Capabilities

- `improve-ios-tracker` covers improve ios tracker.

## Impact

mobile/OffersPlus/Views/Dashboard/DashboardView.swift, mobile/OffersPlus/Views/Auth/LoginView.swift
