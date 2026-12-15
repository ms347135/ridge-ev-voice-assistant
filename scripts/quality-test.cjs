process.chdir(require("node:path").join(__dirname, "..")); // paths below are relative to the repository root
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" }),
    url = "http://127.0.0.1:8002/";
  try {
    for (const [width, height, w, h] of [
      [1440, 900, 1920, 1080],
      [390, 844, 1080, 1920],
      [3840, 2160, 1920, 1080],
    ]) {
      const p = await b.newPage({ viewport: { width, height } });
      p.setDefaultTimeout(12000);
      await p.goto(url);
      await p.waitForFunction(
        () => document.querySelector("video")?.currentTime > 0.7,
      );
      const v = p.locator("video"),
        dims = await v.evaluate((el) => [
          el.videoWidth,
          el.videoHeight,
          el.duration,
        ]);
      assert.deepEqual(dims, [w, h, 18]);
      await p.locator(".playback").click();
      await p.locator(".chapter").nth(1).click();
      await p.waitForTimeout(500);
      await p.locator(".quality").click();
      await p.waitForFunction(() => {
        let e = document.querySelector("video");
        return (
          e?.readyState >= 2 &&
          [1440, 720].includes(e.videoWidth) &&
          Math.abs(e.currentTime - 6) < 0.2 &&
          e.paused
        );
      });
      await p.locator(".quality").click();
      await p.waitForFunction(() => {
        let e = document.querySelector("video");
        return (
          e?.readyState >= 2 &&
          e.currentSrc.endsWith("-1080p.mp4") &&
          Math.abs(e.currentTime - 6) < 0.2 &&
          e.paused
        );
      });
      await p.locator(".playback").click();
      await p.waitForFunction(
        () => document.querySelector("video").currentTime > 6.7,
      );
      console.log(width, dims, "pause, HD, 1080p, resume passed");
      await p.close();
    }
    const p = await b.newPage();
    p.setDefaultTimeout(12000);
    await p.route("**/*-1080p.mp4", (r) => r.abort());
    await p.goto(url);
    await p.waitForFunction(() => {
      let v = document.querySelector("video");
      return v?.currentSrc.endsWith("/drive.mp4") && v.videoWidth === 1440 && v.currentTime > 0.2;
    });
    console.log("HD fallback passed");
  } finally {
    await b.close();
  }
})();
