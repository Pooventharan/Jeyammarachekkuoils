import { defineConfig, envField } from 'astro/config';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  // Behind Render's HTTPS proxy the app only sees plain http, so trust the proxy's forwarded host/protocol for these domains.
  // Without this the built-in CSRF check rejects every form POST ("Cross-site POST form submissions are forbidden").
  // Add your own domain at build time with SITE_DOMAIN=www.example.com.
  security: {
    allowedDomains: [
      { hostname: '*.onrender.com', protocol: 'https' },
      ...(process.env.SITE_DOMAIN ? [{ hostname: process.env.SITE_DOMAIN, protocol: 'https' }] : []),
    ],
  },
  // Read at runtime (never inlined into the bundle). All optional so the storefront runs without them; admin login fails closed.
  env: {
    schema: {
      ADMIN_USERNAME: envField.string({ context: 'server', access: 'secret', optional: true }),
      ADMIN_PASSWORD: envField.string({ context: 'server', access: 'secret', optional: true }),
      SESSION_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
  vite: { plugins: [tailwindcss()] },
});
