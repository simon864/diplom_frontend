# Billiard diary frontend

Frontend for a Russian billiards training diary web application.

Stack: React, TypeScript, Vite.

## Requirements

Recommended Node.js version: `20.19+` or `22.x`.

## Local development

```bash
npm install
npm run dev
```

The frontend reads the backend URL from `VITE_API_URL`.
The default example value points to the deployed backend:

```env
VITE_API_URL=http://82.179.9.27:3105
```

Create a local `.env` file from `.env.example` if you need another backend URL.
Important: `VITE_API_URL` must be reachable from the user's browser, not only from inside Docker.

## Checks

Run these commands before committing:

```bash
npm run lint
npm run test
npm run build
```

`npm run test` runs unit/component tests with Vitest.

## Docker

Build with the default deployed backend:

```bash
docker build -t billiard-frontend .
```

Build with a custom backend URL:

```bash
docker build --build-arg VITE_API_URL=http://localhost:3000 -t billiard-frontend .
```

Run the container:

```bash
docker run --rm -p 5173:80 billiard-frontend
```

Open the app:

```text
http://localhost:5173
```

The Docker build stage runs `npm run lint`, `npm run test`, and `npm run build` before producing the nginx image.

## Project structure

```text
src/
  features/  feature modules, for example the exercise editor
  layouts/   role-based layouts
  pages/     application pages
  shared/    shared API clients, types, auth storage and UI components
  styles/    global CSS split by interface area
```
