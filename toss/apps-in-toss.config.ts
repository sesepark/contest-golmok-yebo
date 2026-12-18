import { defineConfig } from "@apps-in-toss/web-framework/config";

// 웹 번들은 ../web 에서 `npm run build:toss` 로 dist 에 만든다. appName은 콘솔에 등록한 이름과 같아야 한다.
export default defineConfig({
  appName: "golmok-yebo",
  permissions: [],
  navigationBar: { withBackButton: true, withHomeButton: true, withTitle: true, theme: "light" },
  webView: { bounces: false, pullToRefreshEnabled: false },
  webBundleDir: "dist",
});
