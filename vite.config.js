import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // cho phép đặt bản build ở thư mục con bất kỳ
  build: { chunkSizeWarningLimit: 900 },
});
