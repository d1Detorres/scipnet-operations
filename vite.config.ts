import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const upstream=process.env.VITE_SUPABASE_URL;
const hosts=upstream ? [new URL(upstream).origin,new URL(upstream).origin.replace(/^https:/,'wss:')] : [];
export default defineConfig({
  plugins:[react(),{
    name:'operations-content-policy',
    apply:'build',
    transformIndexHtml:()=>[{
      tag:'meta',injectTo:'head-prepend',
      attrs:{'http-equiv':'Content-Security-Policy',content:[
        "default-src 'self'","script-src 'self'","style-src 'self' 'unsafe-inline'",
        "font-src 'self'","img-src 'self' data: blob:","object-src 'none'","base-uri 'self'",
        "form-action 'self'","connect-src 'self' "+hosts.join(' '),
      ].join('; ')},
    }],
  }],
  base:process.env.SITE_BASE || './',
  server:{proxy:{'/api':'http://127.0.0.1:8761'}},
  preview:{proxy:{'/api':'http://127.0.0.1:8761'}},
});
