import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * Security headers for the HTML app (the API sets its own).
 * - X-Frame-Options / frame-ancestors: no site may embed us in a frame (clickjacking).
 * Only frame-ancestors is set in the CSP here so Vite's dev tooling keeps working; see the
 * README for the full production Content-Security-Policy.
 */
const securityHeaders = {
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    headers: securityHeaders,
    // In development the browser talks to Vite, which forwards /api to the Express backend.
    proxy: {
      '/api': { target: process.env.VITE_PROXY_TARGET ?? 'http://localhost:4100', changeOrigin: true },
    },
  },
  preview: {
    port: 5174,
    headers: securityHeaders,
  },
})
