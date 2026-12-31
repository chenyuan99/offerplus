# OfferPlus Frontend Design System

## Overview

OfferPlus is a modern job application tracking system built with React, TypeScript, and Tailwind CSS. This document outlines the design system, component library, and design patterns used throughout the frontend.

## Design Principles

1. **Clarity** - Clear visual hierarchy and intuitive navigation
2. **Consistency** - Unified design language across all components
3. **Accessibility** - Target WCAG 2.1 AA and use semantic HTML
4. **Responsiveness** - Mobile-first design that works on all devices
5. **Performance** - Optimized for fast load times and smooth interactions

## Color Palette

### Primary Colors
- **Brand Red**: `#861F41` - Primary action buttons and brand identity
- **Brand Dark Red**: `#621531` - Hover/active states

### Semantic Colors
- **Success Green**: `#10B981` (`text-green-600`, `bg-green-100`)
- **Warning Yellow**: `#F59E0B` (`text-yellow-600`, `bg-yellow-100`)
- **Error Red**: `#EF4444` (`text-red-600`, `bg-red-100`)
- **Info Blue**: `#3B82F6` (`text-blue-600`, `bg-blue-100`)

### Neutral Colors
- **White**: `#FFFFFF`
- **Gray 50**: `#F9FAFB` - Light backgrounds
- **Gray 100**: `#F3F4F6` - Subtle backgrounds
- **Gray 200**: `#E5E7EB` - Borders
- **Gray 300**: `#D1D5DB` - Borders (secondary)
- **Gray 500**: `#6B7280` - Secondary text
- **Gray 600**: `#4B5563` - Body text
- **Gray 700**: `#374151` - Body text (darker)
- **Gray 900**: `#111827` - Headings

## Typography

### Font Family
- Primary: System fonts (tailwindcss default stack)
- Code: `Courier New`, monospace

### Font Sizes & Weights
| Size | Usage | Weight |
|------|-------|--------|
| 12px (text-xs) | Helper text, captions | Regular (400) |
| 14px (text-sm) | Labels, secondary text | Regular (400) / Medium (500) |
| 16px (text-base) | Body text | Regular (400) |
| 18px (text-lg) | Card titles, section headers | Medium (500) |
| 20px (text-xl) | Page titles | Bold (700) |
| 30px (text-3xl) | Large headings | Bold (700) |
| 36px (text-4xl) | Hero sections | Bold (700) |

### Line Height
- Headings: 1.2 (tight)
- Body text: 1.5 (normal)
- List items: 1.6 (relaxed)

## Component Library

### Core Components

#### Button
- **Variants**: Primary, Secondary, Outline, Ghost
- **Sizes**: Small, Medium, Large
- **States**: Default, Hover, Active, Disabled
- **Usage**: All interactive actions

```tsx
// Primary button
<button className="bg-[#861F41] text-white hover:bg-[#621531] px-3 py-2 rounded-md text-sm font-medium">
  Action
</button>
```

#### Provider buttons

When available, Continue with Apple leads the provider choices. Match LinkedIn's full width, 44px minimum height and focus treatment. Use a black surface with white lettering in light mode and reverse them in dark mode. Wrap labels on narrow screens. Keep the chosen button focused and aria-disabled with one live progress message. Disable every alternative, including email, until the attempt finishes. Restore focus on cancellation, timeout or error.

#### Card
- **Base**: `bg-white rounded-lg shadow`
- **Elevated**: `shadow-lg` for important content
- **Borders**: `border border-gray-200` for subtle definition

```tsx
<div className="bg-white rounded-lg shadow p-6">
  <h3 className="text-lg font-medium text-gray-900">Card Title</h3>
  <p className="text-gray-600">Card content</p>
</div>
```

#### Input Fields
- **Base**: `block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41]`
- **States**: Default, Focus, Disabled, Error
- **Label**: `block text-sm font-medium text-gray-700 mb-1`

#### Loading feedback
- Use `LoadingSpinner` for a compact SVG indicator with an accessible label.
- The dashboard uses `OwlfferLoader`. The shared `OwlfferLoadingBoundary` coordinates motion across consecutive loads.

#### Feature Card
- Used in hero/landing sections
- Icon + Title + Description layout
- Hover effect with shadow transition

#### Company Logo
- `CompanyLogo` reserves a square at the requested size (40 pixels by default).
- If the image is missing or fails to load, initials fill the same circle.

#### Search Bar
- Icon-prefixed input field
- Consistent placeholder text
- Focus states match brand colors

#### Navbar
- Keep the bar fixed at 64px high (z-50). From 1024px, show signed-in destinations in one row. Group Dashboard, Saved Jobs, Referrals and Reapply, then leave a wider gap before JobGPT, ResumeGPT and InterviewGPT. Use text only. Keep counts and Add Application off both menus.
- Mark only the current destination with bold text, a 2px brand underline and `aria-current="page"`. Use the light accent in dark mode. Keep keyboard focus visible independently.
- Show an initial and chevron for the account button. Only the open menu reveals the email. Let long addresses wrap. Follow with Profile, Install OfferPlus when eligible, Theme and Sign out. Enter or Space opens the disclosure. Escape closes it and restores button focus. An outside press dismisses it.
- Signed-out visitors get InterviewGPT, Login, Register and the theme switch. Keep the existing install action when the browser offers installation or supports iOS instructions. Hide it after installation and in standalone mode.
- Below 1024px use a full-width modal menu with the same two groups followed by account controls, or the three public links for visitors. Keep Tab inside and return focus to the trigger on Escape.

#### Footer

[App.tsx](src/App.tsx) renders the shared [footer](src/components/Footer.tsx) after the main content. Keep page-specific actions inside the page.

### H-1B employer data

The [H-1B page](src/pages/H1B.tsx) uses [EmployerExplorer](src/components/h1b/EmployerExplorer.tsx). The [viewer guide](src/components/h1b/README.md) covers the separate table, filters, statistics and export components.

## Layout Patterns

### Page Layout
```
┌─────────────────────────────┐
│      Fixed Navbar (z-50)    │
├─────────────────────────────┤
│                             │
│   Main Content Area         │
│   max-w-7xl mx-auto         │
│   px-4 sm:px-6 lg:px-8      │
│                             │
├─────────────────────────────┤
│      Shared footer          │
└─────────────────────────────┘
```

### Content Grid
- **Desktop**: 3-4 columns for dashboards
- **Tablet**: 2 columns
- **Mobile**: 1 column (full width)

```tsx
<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
  {/* Grid items */}
</div>
```

### Cards Grid
- **Gap**: 6 units (24px)
- **Max Width**: 7xl (80rem)
- **Padding**: Horizontal padding adjusts for screen size

## Spacing System

Uses Tailwind's spacing scale (4px base unit):

| Tailwind | Pixels | Usage |
|----------|--------|-------|
| p-2 | 8px | Small padding |
| p-4 | 16px | Default padding |
| p-6 | 24px | Card padding |
| p-8 | 32px | Section padding |
| gap-4 | 16px | Component gap |
| gap-6 | 24px | Default gap |
| gap-8 | 32px | Large gap |

## Responsive Design

### Breakpoints (Tailwind CSS)
- **Mobile**: < 640px (default styles)
- **Tablet**: sm (640px+)
- **Desktop**: md (768px+)
- **Large Desktop**: lg (1024px+)
- **Extra Large**: xl (1280px+)

### Mobile-First Approach
- Default styles apply to mobile
- Use `sm:`, `md:`, `lg:` prefixes for larger screens
- Hide elements on mobile with `hidden sm:flex`

```tsx
<div className="hidden sm:flex items-center space-x-4">
  {/* Desktop-only content */}
</div>
```

## States & Interactions

### Button States
- **Default**: Base styling
- **Hover**: Darker background, subtle shadow
- **Active**: Darker background, inset appearance
- **Disabled**: Gray, reduced opacity, cursor-not-allowed

### Form States
- **Default**: Gray border, white background
- **Focus**: Brand ring and border (`focus:ring-[#861F41] focus:border-[#861F41]`), which switch to the light accent in dark mode
- **Filled**: Populated value
- **Error**: Red border, error message
- **Success**: Green accent, checkmark

### Loading States
- Choose a loader based on the context and give it a descriptive label
- Apply to buttons: add spinner icon + disable button
- Show skeleton loaders for content
- Indicate with progress bars where applicable

## Accessibility

### WCAG 2.1 AA Goals
- Minimum color contrast ratio: 4.5:1 for text
- Focus indicators visible on all interactive elements
- Semantic HTML (`<button>`, `<input>`, `<label>`)
- ARIA labels for icons and custom components

### Keyboard Navigation
- Tab through all interactive elements
- Enter/Space to activate buttons
- Escape to close modals/dropdowns
- Arrow keys for menu navigation

### Screen Readers
- Use `aria-label` for icon-only buttons
- Use `aria-hidden="true"` for decorative icons
- Proper heading hierarchy (h1 → h2 → h3)
- List items in `<ul>` or `<ol>`

## Icons

### Icon Library
- **Provider**: lucide-react is the icon library. Use it for all new icons.
- **Legacy**: react-icons is legacy. Only [LinkedInSignIn](src/components/auth/LinkedInSignIn.tsx) and [CheckEmail](src/pages/auth/CheckEmail.tsx) still use it. Do not add new react-icons imports.
- **Usage**: Import specific icons only to reduce bundle size
- **Size**: Usually 4-6 units (h-4 w-4 to h-6 w-6)
- **Color**: Inherit from parent or explicit color class

```tsx
import { Search, Plus, ChevronDown } from 'lucide-react';

<Search className="h-5 w-5 text-gray-400" aria-hidden="true" />
```

## Theme selection

[ThemeSelector](src/components/ThemeSelector.tsx) offers Light, Dark and System. Use labeled radios in the signed-in account or mobile menu and the icon switch in the signed-out bar. The browser saves the selection locally. System follows the operating system preference.

Check new surfaces, text, borders and focus indicators in both modes. The [theme stylesheet](src/styles/theme.css) adapts Tailwind utilities using the root `data-theme` attribute. Preserve the original colors of logos and images.

## Animation & Transitions

### Tailwind Animations
- **Spin**: `animate-spin` - For loading spinners
- **Pulse**: `animate-pulse` - For subtle loading
- **Bounce**: `animate-bounce` - For emphasis
- **Duration**: `duration-300` (default 300ms)

### Hover Effects
- **Shadow**: `hover:shadow-lg transition-shadow duration-300`
- **Color**: `hover:bg-gray-50 hover:text-gray-900 transition-colors`
- **Scale**: `hover:scale-105 transition-transform` (use sparingly)

## Forms

### Form Structure
```tsx
<form className="space-y-6">
  <div>
    <label htmlFor="email" className="block text-sm font-medium text-gray-700">
      Email
    </label>
    <input
      id="email"
      type="email"
      className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-[#861F41] focus:border-[#861F41]"
    />
  </div>
</form>
```

### Validation Messages
```tsx
<div className="mt-1 flex items-center space-x-2">
  <span className="text-sm text-red-600">Error message</span>
</div>
```

## Data Tables

### Table Structure
```tsx
<div className="bg-white rounded-lg shadow">
  <table className="w-full">
    <thead>
      <tr className="border-b border-gray-200">
        <th className="px-6 py-3 text-left text-xs font-medium text-gray-900 uppercase">Column</th>
      </tr>
    </thead>
    <tbody className="divide-y divide-gray-200">
      <tr className="hover:bg-gray-50">
        <td className="px-6 py-4 text-sm text-gray-900">Data</td>
      </tr>
    </tbody>
  </table>
</div>
```

## Applications dashboard

Keep Add application and Import from Simplify together in the header. On narrow screens place the pair below the title and archive link. Let the import preview take the full width. Place the expandable Confirmed outcomes by resume section below the list and pagination.

Above current and archived applications, show search with plain text status buttons in this order — All, Applied, In progress, OA, VO, Interview, Offers, Rejected. Underline the selected button in the brand color and set `aria-pressed`. Use the brand focus outline. Below 768 px, show a labeled native select under search.

Count matches across all pages of the current search and view, before applying the status. Both `?status=offer` and `?status=accepted` select Offers. Keep other URL parameters intact. Start on page one after a filter change and offer to clear both controls when the combination has no matches.

At 1024 px and wider use one compact row with company and role, status, applied date, submitted resume reference, next step and Edit. Fit ten rows and pagination below the filters at 1440 × 900. Use two lines on tablets, stack on phones and allow long values to wrap. Keep archive Restore and Edit visible. Wrap unbroken role and company names in the Restore confirmation. Use plain status text from the shared map in these summaries alone. Mute Rejected with `text-gray-600` and keep badges elsewhere unchanged.

Use a native disclosure button over the company and role area. Keep the employer website as a separate link. Include the role and employer in the button’s accessible name. Use a brand focus outline, `aria-expanded` and `aria-controls`. Click, tap, Enter and Space toggle one row at a time and keep focus on the button. Give links and other actions their own targets.

Show only the submitted version label or its checking, unconfirmed or unavailable state. Offers and accepted offers have no next step. Prioritize JobGPT preparation for Interview, OA and VO. Otherwise show a current cooldown, or Set cooldown after rejection for a known employer. For Applied and In progress, use Review match when the opportunity ID matches and Review job description otherwise. Both open ResumeGPT. The closed row cannot inspect the description. On expansion show the full actions and cooldown in details and omit the duplicate summary action.

Inside the row, separate Draft resume, Submitted resume and Job description with a description list. Stack them on phones and let long names, checksums and text wrap. Group job actions and submission activity under those labels. Load text and activity on opening, fetch originals only on request and keep errors and retries beside the affected detail. Only an explicitly confirmed event identifies the submitted original. A version alone does not identify a file. Keep individual event downloads in activity. Close and discard private details when changing the selection or account.

Use the main navigation for Saved Jobs and Reapply. Keep employer cooldown actions on their rows. The list reloads on return and offers Retry if loading fails.

## Status badges

[applicationStatus](src/lib/applicationStatus.ts) is the single status map. It gives each [ApplicationStatus](src/types/supabase.ts) value a label and badge colors. Use `getStatusStyle` in the dashboard, [JobList](src/components/JobList.tsx), company pages, the landing preview and any new view that shows an application status. It also accepts display strings such as `In Progress`. Unrecognized values keep their own text and use gray. Always show the label so the status is clear without color.

| Color | Classes | Statuses |
| --- | --- | --- |
| Green | `bg-green-100 text-green-800` | `offer`, `accepted` |
| Red | `bg-red-100 text-red-800` | `rejected` |
| Yellow | `bg-yellow-100 text-yellow-800` | `vo` |
| Blue | `bg-blue-100 text-blue-800` | `oa` |
| Gray | `bg-gray-100 text-gray-800` | `applied`, `in_progress`, `interview`, other values |

Every pair passes WCAG AA in both themes, and each class has a dark override in [theme.css](src/styles/theme.css). If you add a color, add its dark rule there as well.

## Storybook

Run `npm run storybook` from `frontend/`. Component stories cover `Navbar`, `SearchBar`, `CompanyLogo`, `FeatureCard` and `LoadingSpinner`. [Page stories](src/pages/Pages.stories.tsx) show how components fit together.

When adding a new form or employer search control, include stories for keyboard focus, loading, empty results and errors.

## Resources

- **Tailwind CSS**: https://tailwindcss.com/docs
- **Lucide Icons**: https://lucide.dev
- **React Router**: https://reactrouter.com
- **Supabase**: https://supabase.com/docs
- **Web Accessibility**: https://www.w3.org/WAI/

### Structured résumé editing

Use a labeled file picker and a review step before replacing a draft. Group short fields in a scrollable panel and keep full source in a labeled, expandable monospace editor. Show which actions send data to the renderer. Keep native exports and plain text layout controls separate.

### Email links and recovery

Tell users to open the link in the same browser within ten minutes. Give an action for each registration error without indicating whether the account exists. For recovery, label both new-password fields and require an explicit update. Offer sign-in after success and a way to request a fresh link after expiry. Use the stronger gray input border on light surfaces and the control border in dark mode.

## Swelist guide

The standalone guide at `/swelist` uses the Swelist header, owl, navy and mint palette in both system themes. Keep the skip link and keyboard destinations visible. Private actions label the sign-in requirement and open a separate tab so the guide keeps its place. Make content and style changes in Swelist’s `docs/`, then refresh the reviewed export with `frontend/scripts/export-swelist.mjs`.
