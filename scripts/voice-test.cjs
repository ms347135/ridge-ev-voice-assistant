process.chdir(require("node:path").join(__dirname, "..")); // paths below are relative to the repository root
const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  for (const zh of [false, true]) {
    const wav = path.resolve(".temp", zh ? "chinese.wav" : "voice.wav");
    const b = await chromium.launch({
      channel: "chrome",
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        "--use-file-for-fake-audio-capture=" + wav,
      ],
    });
    try {
      const page = await b.newPage();
      page.setDefaultTimeout(12000);
      page.on("pageerror", console.error);
      await page.goto("http://127.0.0.1:8002/#assistant");
      if (zh) await page.getByText("中文").click();
      await page.locator(".mic").click();
      await page.waitForSelector(".mic[aria-pressed=true]");
      await page.waitForTimeout(3200);
      await page.locator(".mic").click();
      await page.waitForSelector(".send:enabled");
      console.log(await page.locator("input").inputValue());
      await page.locator(".send").click();
      const msg = await page.locator("article p").innerText();
      console.log(msg);
      assert.ok(msg.includes(zh ? "46" : "268"));
      await page.locator("article button").click();
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => speechSynthesis.speaking), true);
      console.log("Playback started");
    } finally {
      await b.close();
    }
  }
})();
