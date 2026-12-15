import { test, expect } from "@playwright/test";

const baseURL = process.env.OVERVIEW_TEST_URL || "http://127.0.0.1:5177";
test.use({ baseURL, channel: "chrome" });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("zhihui-theme", "light");
    localStorage.setItem("token", "fixture");
    localStorage.setItem("user", JSON.stringify({ username: "test", role: 2 }));
  });
  await page.route("**/*", route => {
    const request = route.request();
    if (request.resourceType() === "document" && request.frame().parentFrame()) {
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><html><body><input aria-label="对话输入"></body></html>',
      });
    }
    return new URL(request.url()).origin === new URL(baseURL).origin ? route.continue() : route.abort();
  });
  await page.goto("/agent");
  await expect(page.locator(".agent-loading")).toContainText("正在连接服务");
});

async function signal(page, message) {
  await page.frameLocator(".agentscope-frame").locator("body").evaluate((_, data) => {
    window.parent.postMessage(data, new URL(document.referrer).origin);
  }, message);
}

test("the loader stays through bootstrap and releases the keyboard only after first render", async ({ page }) => {
  const loading = page.locator(".agent-loading");
  const frame = page.locator(".agentscope-frame");
  await expect(loading).not.toContainText(/127\.0\.0\.1|握手/);
  await signal(page, { type: "weather-agent-auth-ready", waitForUi: true });
  await expect(loading).toContainText("正在加载会话");
  await expect(frame).toHaveJSProperty("inert", true);
  await page.evaluate(() => window.postMessage({ type: "weather-agent-ui-ready" }, location.origin));
  // Cross the original 2.5s handshake deadline while the UI is still loading.
  await page.waitForTimeout(2700);
  await expect(loading).toContainText("正在加载会话");
  await signal(page, { type: "weather-agent-ui-ready" });
  await expect(loading).toHaveCount(0);
  await expect(frame).toHaveJSProperty("inert", false);
  await page.frameLocator(".agentscope-frame").getByRole("textbox").fill("测试");
});

test("a timeout allows retry and an older embed can connect without a render signal", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".scan")).toHaveCSS("animation-name", "none");
  await page.getByRole("button", { name: "重新连接" }).click();
  await expect(page.locator(".agent-loading")).toContainText("正在连接服务");
  await signal(page, { type: "weather-agent-auth-ready" });
  await expect(page.locator(".agent-loading")).toHaveCount(0);
  await expect(page.locator(".agentscope-frame")).toHaveClass(/ready/);
});
