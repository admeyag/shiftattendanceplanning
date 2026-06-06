# Deployment guide

This ZIP is prepared for npm-based deployment. Do not run bun commands.

## Vercel

1. Upload/import this project ZIP in Vercel.
2. Use these settings if Vercel asks:
   - Framework Preset: Other
   - Install Command: `npm install`
   - Build Command: `npm run build:vercel`
   - Output Directory: `.vercel/output`
3. Deploy.

The included `vercel.json` already sets these commands.

## Cloudflare Workers

Use Workers deployment, not a static "Hello World" Worker template.

```bash
npm install
npm run deploy:cloudflare
```

If deploying from the Cloudflare dashboard or Git integration, use:

- Install command: `npm install`
- Build command: `npm run build:cloudflare`
- Deploy command: `npx wrangler deploy`

The included `wrangler.jsonc` points to the app server entry.
