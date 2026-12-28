import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// 画像を外部へ送信できないよう、本番ビルドでは通信先を自サイトだけに制限する
const csp: Plugin = {
  name: 'inject-csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
      },
    },
  ],
};

export default defineConfig({
  base: './', // GitHub Pagesのサブパスでも動くように相対パスにする
  plugins: [react(), csp],
});
