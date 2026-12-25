import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { existsSync, readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { parseEnv } from 'node:util';
import { moonloop } from './api/moonloop.js';

const localEnv = new URL('./.env.local', import.meta.url);
const pagesBase = process.env.PUBLIC_PAGES_BASE;

export default defineConfig({
  base: pagesBase || '/',
  integrations: [react()],
  vite: {
    server: {
      proxy: pagesBase ? {} : {
        '^/api/moonloop(?:\\?|$)': {
          async bypass(req, res) {
            if (!res) return false;
            const key = existsSync(localEnv) ? parseEnv(readFileSync(localEnv, 'utf8')).OPENROUTER_API_KEY?.trim() : undefined;
            const controller = new AbortController();
            res.on('close', () => controller.abort());
            const headers = new Headers();
            for (const [name, value] of Object.entries(req.headers)) {
              if (typeof value === 'string') headers.set(name, value);
            }
            const response = await moonloop({
              url: `http://${req.headers.host}/api/moonloop`, method: req.method, headers,
              signal: controller.signal, body: req.method === 'POST' ? Readable.toWeb(req) : null,
            }, key);
            res.writeHead(response.status, Object.fromEntries(response.headers));
            res.end(await response.text());
            return '/api/moonloop';
          },
        },
      },
    },
  },
});
