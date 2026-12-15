import { test, expect } from "@playwright/test";

const baseURL = process.env.OVERVIEW_TEST_URL || "http://127.0.0.1:5177";
test.use({ baseURL, channel: "chrome", viewport: { width: 1480, height: 940 } });

test("overview keeps the active pane covered through first paint and ignores superseded selections", async ({
  page,
}) => {
  const holds = new Map();
  const hold = (path) => {
    let release;
    holds.set(
      path,
      new Promise((resolve) => {
        release = resolve;
      })
    );
    return release;
  };
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem("zhihui-theme", "light");
    localStorage.setItem("token", "fixture");
    localStorage.setItem("user", JSON.stringify({ username: "test", role: 2 }));
  });
  const extent = [73, 3, 136, 54];
  const rows = ["first", "second", "third"].map((id) => ({
    file_uuid: id,
    file_name: id + ".grib2",
    data_type: "GFS",
    frame_count: 1,
    elements: id === "second" ? undefined : ["t2m"],
  }));
  const products = [
    { product_id: "pv", title: "功率预测", product: "prediction" },
    { product_id: "report", title: "异常报告", product: "decision" },
  ];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.abort();
    const path = url.pathname;
    const ok = (data) => route.fulfill({ json: { code: 0, data } });
    const type = url.searchParams.get("data_type");
    await holds.get(type || path);
    if (path === "/fixtures/broken") return route.abort();
    if (path.startsWith("/fixtures/")) {
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="16"><rect width="32" height="16" fill="#238ac9"/></svg>',
      });
    }
    if (path === "/api/catalog/resources") {
      if (type === "ECMWF") return route.fulfill({ status: 500, json: { code: 1, message: "目录读取失败" } });
      return ok({ items: type === "GFS" ? rows : [] });
    }
    if (path.startsWith("/api/catalog/resources/")) {
      const item = rows.find((r) => path.endsWith("/" + r.file_uuid));
      const image_url = baseURL + "/fixtures/" + item.file_uuid;
      return ok({ ...item, meta: { extent, variable_layers: { t2m: { label: "气温", image_url } } } });
    }
    if (path === "/api/models/pv_forecast/products") return ok({ items: products });
    if (path === "/api/models/icing_prediction/products")
      return ok({ items: [{ product_id: "broken", frame_count: 1 }] });
    if (path === "/api/models/precipitation_nowcasting/products")
      return ok({ items: [{ product_id: "forecast", frame_count: 1 }] });
    if (path === "/api/model-runs/forecast/result" || path === "/api/model-runs/broken/result") {
      const prediction_url = baseURL + "/fixtures/" + path.split("/")[3];
      return ok({ extent, frames: [{ valid_time: "2026-12-10 04:00:00", prediction_url }] });
    }
    if (path.startsWith("/api/model-runs/"))
      return ok(products.find((p) => path.includes("/" + p.product_id + "/")));
    if (path.startsWith("/api/")) return ok({ items: [] });
    return route.continue();
  });

  const select = (label) => page.locator(".data-type-grid").getByText(label, { exact: true }).click();
  const cell = page.locator(".cell").first();
  const mask = cell.locator(".display-loading:visible");
  const done = async () => {
    await expect(cell).toHaveAttribute("aria-busy", "false");
    await expect(mask).toHaveCount(0);
  };
  const list = hold("GFS");
  const details = hold("/api/catalog/resources/first");
  const image = hold("/fixtures/first");
  await page.goto("/?data_type=gfs", { waitUntil: "domcontentloaded" });
  await expect(mask).toHaveText("正在加载 GFS…");
  list();
  await expect(page.locator(".resource-list li")).toHaveCount(3);
  await expect(mask).toBeVisible();
  const firstImage = page.waitForRequest("**/fixtures/first", { timeout: 5000 });
  details();
  await firstImage;
  await expect(mask).toBeVisible();
  image();
  await done();
  await expect(cell.locator("canvas.proj-canvas")).toHaveAttribute("data-data-ready", "true");

  const slow = hold("/api/catalog/resources/second");
  await page.getByText("second.grib2", { exact: true }).first().click();
  await expect(mask).toBeVisible();
  const slowResponse = page.waitForResponse("**/resources/second");
  await page.locator(".resource-list").getByText("third.grib2").click();
  await done();
  slow();
  await slowResponse;
  await expect(page.locator(".resource-list li.sel")).toContainText("third.grib2");

  const forecast = hold("/fixtures/forecast");
  const pendingForecast = page.waitForRequest("**/fixtures/forecast");
  await select("短临预报");
  await pendingForecast;
  await expect(mask).toContainText("短临预报");
  forecast();
  await done();
  await select("覆冰预测");
  await expect(cell.getByRole("alert")).toContainText("结果图像暂未加载");
  await done();
  for (const [label, item] of [
    ["光伏功率", products[0]],
    ["光伏异常报告", products[1]],
  ]) {
    const release = hold("/api/model-runs/" + item.product_id + "/result");
    await select(label);
    await expect(mask).toContainText(label);
    release();
    await expect(cell.locator("h3")).toHaveText(item.title);
    await done();
  }
  await select("ECMWF");
  await expect(page.locator(".resource-state.error")).toContainText("目录读取失败");
  await done();
  await select("雷达");
  await expect(page.locator(".resource-results")).toContainText("暂无已解析数据");
  await done();
  await page.getByText("单屏", { exact: true }).click();
  await cell.click();
  const paneList = hold("GFS");
  await select("GFS");
  await expect(mask).toContainText("GFS");
  await expect(page.locator(".cell").nth(1)).toHaveAttribute("aria-busy", "false");
  paneList();
  await done();
  expect(errors).toEqual([]);
});
