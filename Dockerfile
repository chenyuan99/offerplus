# Frontend-only Dockerfile for OfferPlus
# This is now primarily used for building the frontend application

FROM node:26-slim AS builder

# Set working directory
WORKDIR /app/frontend

# Copy package files
COPY frontend/package*.json ./

# Install dependencies
RUN npm ci --include=dev --ignore-scripts

# Copy frontend source code
COPY frontend/ ./
COPY supabase/functions/_shared/resume-match.ts /app/supabase/functions/_shared/resume-match.ts

# Build frontend
RUN npm run build

# Production stage - serve with nginx
FROM nginxinc/nginx-unprivileged:alpine

# Explicitly run the server without root privileges.
USER 101

# Copy built assets from builder stage
COPY --from=builder /app/frontend/dist /usr/share/nginx/html

# Serve client-side routes through the React entry point.
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf

# Unprivileged Nginx listens on 8080; map host port 80 if needed.
EXPOSE 8080

# Start nginx
CMD ["nginx", "-g", "daemon off;"]
