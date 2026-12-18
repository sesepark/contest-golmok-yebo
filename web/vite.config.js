import { defineConfig } from "vite";

// 정적 사이트는 ../docs 로 빌드해 GitHub Pages(main 브랜치 /docs)로 배포한다.
// docs/v0 에는 예선 때의 시연 화면을 그대로 둔다.
// --mode toss 는 토스 미니앱(앱인토스) 번들을 ../toss/dist 로 만든다(시민 앱으로 바로 열림).
export default defineConfig(({ mode }) => ({
  base: "./",
  build: mode === "toss"
    ? { outDir: "../toss/dist", emptyOutDir: true, chunkSizeWarningLimit: 2500 }
    : { outDir: "../docs", emptyOutDir: false, chunkSizeWarningLimit: 2500 },
  server: { proxy: { "/api": "http://127.0.0.1:8790" } },
}));
