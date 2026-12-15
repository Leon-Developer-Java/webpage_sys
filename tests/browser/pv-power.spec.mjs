import { test, expect } from "@playwright/test";

test.use({
  baseURL: process.env.OVERVIEW_TEST_URL || "http://127.0.0.1:5177",
  channel: "chrome",
  viewport: { width: 1560, height: 934 },
});

const rows = Array.from({ length: 37 }, (_, i) => {
  const time = new Date(Date.UTC(2024, 9, 30, 9, i * 15)).toISOString().slice(0, 16);
  return { 北京时间: time + "+08:00", "功率 (kW)": i === 2 ? null : 1000 * i };
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("zhihui-theme", "light");
    localStorage.setItem("token", "fixture");
    localStorage.setItem("user", JSON.stringify({ username: "test", role: 2 }));
  });
  const item = { product_id: "solar", title: "白昼功率预测", product: "prediction", frame_count: rows.length };
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (!["localhost", "127.0.0.1"].includes(url.hostname)) return route.abort();
    const ok = data => route.fulfill({ json: { code: 0, data } });
    if (url.pathname === "/api/models/pv_forecast/products") return ok({ items: [item] });
    if (url.pathname === "/api/model-runs/solar/result")
      return ok({ ...item, rows, region: "贵州光伏2号站", longitude: 103.566, latitude: 27.544,
        action: "power_predict", model_id: "pv_forecast" });
    if (url.pathname.startsWith("/api/")) return ok({ items: [] });
    return route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator(".data-type-grid").getByText("光伏功率", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "图表对照" })).toBeChecked();
  await expect(page.locator(".pv-list tbody tr").nth(2)).toBeVisible();
});

async function checkFit(page) {
  await expect.poll(() => page.locator(".pv-product,.pv-list").evaluateAll(nodes =>
    nodes.length > 0 && nodes.every(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)
  )).toBe(true);
}

test("光伏区使用顶栏背景，右栏跟随曲线和表格，切换资料后恢复气象信息", async ({ page }) => {
  const panel = page.locator(".meta-panel");
  const reading = panel.getByRole("region", { name: "当前光伏功率" });
  await expect(panel.locator(".mp-title")).toHaveText("光伏信息");
  await expect(page.locator(".cell-tag")).toHaveCount(0);
  const location = panel.getByRole("region", { name: "空间对象" });
  await expect(location.locator(".station-map b")).toHaveText("贵州光伏2号站");
  await expect(location.locator(".station-pin")).toBeVisible();
  await expect(location.locator(".city")).toHaveText("昭通市");
  await expect(reading.locator("strong")).toHaveText("0.00");
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.locator(".theme").click();
    await expect(page.locator(".app")).toHaveClass(new RegExp(theme));
    const [bar, surface] = await page.locator(".topbar,.pv-product").evaluateAll(nodes => nodes.map(el => {
      const style = getComputedStyle(el);
      return [style.backgroundColor, style.backdropFilter];
    }));
    expect(surface).toEqual(bar);
  }

  const tableRows = page.locator(".pv-list tbody tr");
  await tableRows.nth(2).hover();
  await expect(reading).toContainText("2024-10-30 09:30");
  await expect(reading.locator("strong")).toHaveText("—");
  await tableRows.nth(1).click();
  await expect(reading).toContainText("+1,000.00 kW");
  await expect(reading).toContainText("2.8%");
  await page.getByRole("radio", { name: "功率曲线" }).check();
  const canvas = page.locator(".pv-chart canvas");
  const box = await canvas.boundingBox();
  await canvas.hover({ position: { x: box.width - 36, y: box.height / 2 } });
  await expect(reading).toContainText("2024-10-30 17:");
  await expect(reading.locator("strong")).toHaveText("35,000.00");
  await panel.locator(".mp-title").hover();
  await expect(reading.locator("strong")).toHaveText("1,000.00");

  await page.locator(".data-type-grid").getByText("GFS", { exact: true }).click();
  await expect(panel.locator(".mp-title")).toHaveText("气象信息");
  await expect(reading).toHaveCount(0);
  await expect(page.locator(".station-map")).toHaveCount(0);
  await expect(page.locator(".cell-tag")).toBeVisible();
});

test("光伏明细分页完整，零值与缺失区分，翻页保留相邻时次变化", async ({ page }) => {
  await checkFit(page);
  await page.getByRole("radio", { name: "数据明细" }).check();
  await expect(page.locator(".pv-chart")).toHaveCount(0);
  const table = page.locator(".pv-list tbody");
  await expect(table.locator("tr").first().locator("td").first()).toHaveText("0.00");
  await expect(table.locator("tr").nth(2).locator("td").first()).toHaveText("—");
  await expect(table.locator("tr").nth(3).locator(".delta")).toHaveText("—");
  const next = page.getByRole("button", { name: "下一页" });
  const times = [];
  do {
    await checkFit(page);
    if (times.length) await expect(table.locator(".delta").first()).toHaveText("+1,000.00");
    times.push(...(await table.locator("th").allTextContents()).map(text => text.slice(0, 5)));
    if (await next.isDisabled()) break;
    await next.click();
  } while (times.length < rows.length);
  expect(times).toEqual(rows.map(row => row.北京时间.slice(11, 16)));
  await expect(next).toBeDisabled();
  await page.getByRole("button", { name: "上一页" }).click();
  await expect(next).toBeEnabled();
});

test("点击曲线定位明细，切换视图、缩窄窗口和切换主题后仍可核对同一时次", async ({ page }) => {
  const chart = page.locator(".pv-chart canvas");
  const box = await chart.boundingBox();
  await chart.click({ position: { x: box.width - 36, y: box.height / 2 } });
  const selected = page.locator(".pv-list tr.selected th");
  await expect(selected).toContainText("17:");
  const time = await selected.textContent();
  await page.getByRole("radio", { name: "功率曲线" }).check();
  await expect(page.locator(".pv-table")).toHaveCount(0);
  await checkFit(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.locator(".theme").click();
  await page.getByRole("radio", { name: "图表对照" }).check();
  await expect(selected).toHaveText(time);
  await checkFit(page);
  await page.getByRole("radio", { name: "数据明细" }).check();
  await expect(selected).toHaveText(time);
  await checkFit(page);
});
