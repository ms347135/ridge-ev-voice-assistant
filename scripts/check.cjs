process.chdir(require("node:path").join(__dirname, "..")); // paths below are relative to the repository root
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage();
    p.setDefaultTimeout(4500);
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await p.goto("http://127.0.0.1:8002/");
    await p.waitForSelector("h1");
    await p.evaluate(() => document.fonts.ready);
    async function snap(key, width, height) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(270);
      assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      console.log(
        key,
        width,
        await p.evaluate(() => document.body.scrollWidth),
      );
      await p.screenshot({
        path: "docs/" + key + width + ".jpg",
        quality: 86,
        fullPage: true,
      });
    }
    for (let [w, h] of [
      [1440, 900],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [320, 640],
    ])
      await snap("home", w, h);
    await p.getByText("Open copilot").click();
    await p.waitForSelector("form");
    await snap("chat", 390, 844);
    await snap("chat", 1360, 850);
    await p.getByText("How far can I drive?").click();
    await p.getByText(/Estimated range is 268/).waitFor();
    await p.locator("input").fill("Why?");
    await p.locator("input").press("Enter");
    await p.locator("article").nth(1).waitFor();
    await snap("answer", 1360, 850);
    await p.reload();
    await p.locator("article").nth(1).waitFor();
    await p.selectOption("select", { index: 1 });
    assert.equal(await p.locator("article").count(), 0);
    await p.getByText("中文").click();
    await p.locator("input").fill("电量多少");
    await p.locator("input").press("Enter");
    await p.waitForSelector("article");
    await snap("cn", 390, 844);
    await p.getByText("记录", { exact: true }).click();
    await snap("activity", 1360, 850);
    await p.getByText("清空全部记录").click();
    await p.getByText("删除", { exact: true }).click();
    await p.waitForSelector("dialog", { state: "hidden" });
    assert.deepEqual(errors, []);
    console.log("PASS");
  } finally {
    await b.close();
  }
})();
