# Offers+ Frontend

A modern React application for tracking job applications and managing your job search process. Built with React, TypeScript, and Tailwind CSS.

## Features

- **Dashboard**: Track and visualize your job application progress
- **JobGPT**: AI-powered job search assistant
- **Application Management**: Create, update, and track job applications
- **Company Insights**: View and manage company information
- **Authentication**: Secure user authentication system
- **Responsive Design**: Works seamlessly on desktop and mobile devices

## Tech Stack

- **Framework**: React with TypeScript
- **Routing**: React Router
- **Styling**: Tailwind CSS
- **State Management**: React Context + Custom Hooks
- **API Client**: Axios
- **Icons**: Lucide Icons
- **Build Tool**: Vite
- **Package Manager**: npm

## Getting Started

Use the Node.js version pinned in [.nvmrc](.nvmrc) and a development Supabase project. From the repository root:

```sh
cd frontend
npm ci
cp .env.example .env.local
```

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`. Run `npm run dev` and open the URL Vite prints. See [local test accounts](../docs/setup/test-accounts.md) for registration.

## Check installation and offline launch

Run `npm run build`, then `npm run preview`. The worker and PNG icons are generated only for production builds. Run `node --test scripts/pwa.test.mjs` after installing Playwright Chromium. Set `PWA_WEBKIT=1` with Playwright WebKit installed to exercise the iPhone layout in WebKit.

For device testing, open the same HTTPS deployment throughout the check.

1. In Chrome on desktop or Android, check Application → Manifest for decoded icons and use Install OfferPlus when offered. On iPhone, open Safari and follow the install button's Share → Add to Home Screen instructions.
2. Launch from the home screen. Verify the app opens standalone without another install button. On supported launchers, check Dashboard and Add application while signed in.
3. After the worker activates, disconnect and reopen the homepage. Open an account URL directly, reconnect and select Try again. Private records and changes require connectivity.
4. After a new release, visit online, close all tabs and app windows for that origin, then reopen. Confirm the new build in the footer and repeat the offline check.

The privacy guard checks the four generated PNGs by path and SHA-256. Review new artwork and update the expected hashes in `scripts/privacy/guard.py` when changing the source vectors or renderer.

## Project Structure

```
frontend/
├── src/
│   ├── components/     # Reusable UI components
│   ├── contexts/       # React contexts for state management
│   ├── hooks/         # Custom React hooks
│   ├── lib/           # Utility functions and helpers
│   ├── pages/         # Page components
│   ├── services/      # API service functions
│   ├── types/         # TypeScript type definitions
│   └── utils/         # Helper utilities
├── public/            # Static assets
└── index.html         # Entry HTML file
```

## Available Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint
- `npm run format` - Format code with Prettier

## Development Guidelines

### Code Style

- Follow TypeScript best practices
- Use functional components with hooks
- Implement proper error handling
- Write meaningful component and function names
- Add JSDoc comments for complex functions

### Component Structure

```tsx
// Example component structure
import React from 'react';
import { ComponentProps } from './types';

export function MyComponent({ prop1, prop2 }: ComponentProps) {
  // Hooks at the top
  const [state, setState] = useState();

  // Event handlers
  const handleEvent = () => {
    // ...
  };

  // Render
  return (
    <div>
      {/* JSX */}
    </div>
  );
}
```

### API Integration

- Use the `api.ts` service for all API calls
- Implement proper error handling
- Use TypeScript interfaces for API responses
- Handle loading and error states

## Deployment

Configure the public variables for the target environment before running `npm run build`. Use `npm run preview` to serve the built app locally. See [Vercel configuration](../docs/setup/vercel.md) and the [production container](../README.md#production-container).

## Contributing

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to the branch
5. Create a Pull Request

Please follow our [contribution guidelines](../CONTRIBUTING.md).

## License

[Apache License 2.0](../LICENSE.md).

## Support

For support, please:
1. Check the [documentation](https://docs.offerplus.io)
2. Create an issue in the GitHub repository
3. Contact the development team

## Acknowledgments

- [React](https://reactjs.org/)
- [Tailwind CSS](https://tailwindcss.com/)
- [Vite](https://vitejs.dev/)
- [TypeScript](https://www.typescriptlang.org/)
