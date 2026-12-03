# FFUCR site

SvelteKit and TypeScript. Setup and the demo login are in the project [report](../phase2/REPORT.md), section 10.

```sh
npm install
npm run dev
```

Vite listens on port 5173 and proxies `/api` to `http://localhost:3000`. If the API is on another port, set `FFUCR_API_PORT`.
