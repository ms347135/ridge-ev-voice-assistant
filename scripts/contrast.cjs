process.chdir(require("node:path").join(__dirname, "..")); // paths below are relative to the repository root
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage();
    await p.goto("http://127.0.0.1:8002/");
    await p.waitForSelector(".land footer");
    await p.evaluate(() => document.fonts.ready);
    for (let [width, height] of [
      [1280, 800],
      [390, 844],
      [1920, 1080],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(300);
      const rects = await p.locator(".land footer>*").evaluateAll((es) =>
        es.map((e) => {
          let r = e.getBoundingClientRect();
          e.style.visibility = "hidden";
          return [r.left, r.top + r.height / 2, r.right];
        }),
      );
      const data = await p.evaluate(
        async (url) => {
          let img = new Image();
          img.src = url;
          await img.decode();
          let c = document.createElement("canvas");
          c.width = img.width;
          c.height = img.height;
          let ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0);
          return Array.from(
            ctx.getImageData(0, img.height - 90, img.width, 90).data,
          );
        },
        "data:image/png;base64," + (await p.screenshot()).toString("base64"),
      );
      const lum = (x) =>
        x / 255 <= 0.04045
          ? x / 255 / 12.92
          : ((x / 255 + 0.055) / 1.055) ** 2.4;
      for (let [l, mid, r] of rects) {
        let m = 0;
        for (let y = Math.floor(mid - 11); y <= mid + 11; y++)
          for (let x = Math.floor(l); x < r; x++) {
            let i = ((y - height + 90) * width + x) * 4;
            m = Math.max(
              m,
              0.2126 * lum(data[i]) +
                0.7152 * lum(data[i + 1]) +
                0.0722 * lum(data[i + 2]),
            );
          }
        console.log(width, (1.035 / (m + 0.05)).toFixed(2));
      }
    }
  } finally {
    await b.close();
  }
})();
