import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import Jimp from "jimp-compact";

const assets = new URL("../assets/", import.meta.url);
const image = (path) => Jimp.read(readFileSync(new URL(path, assets)));

for (const name of ["LunaLS", "LunaMoon", "LunaCalendar"]) {
  test(`${name} has a transparent foreground and distinct light, OLED and iOS mono appearances`, async () => {
    const dir = `app-icons/${name}.icon/`;
    const icon = JSON.parse(readFileSync(new URL(dir + "icon.json", assets), "utf8"));
    const layer = icon.groups[0].layers[0];
    assert.equal(layer["image-name"], name + ".png");
    const { bitmap } = await image(dir + "Assets/" + layer["image-name"]);
    assert.equal(bitmap.width, 1024);
    assert.equal(bitmap.height, 1024);
    assert.equal(bitmap.data[3], 0);
    const fills = icon["fill-specializations"];
    assert.equal(
      fills.find((f) => !f.appearance).value.solid,
      "srgb:1.00000,1.00000,1.00000,1.00000",
    );
    assert.equal(
      fills.find((f) => f.appearance === "dark").value.solid,
      "srgb:0.00000,0.00000,0.00000,1.00000",
    );
    assert.equal(fills.find((f) => f.appearance === "tinted").value, "automatic");

    if (name === "LunaLS") {
      assert.equal(layer.glass, false);
      assert.equal(layer.position, undefined);
      // iOS uses the mono foreground for both clear appearances and tinting.
      const foreground = layer["fill-specializations"];
      assert.equal(
        foreground.find((f) => !f.appearance).value.solid,
        "srgb:0.06275,0.07059,0.10588,1.00000",
      );
      for (const appearance of ["dark", "tinted"]) {
        assert.equal(
          foreground.find((f) => f.appearance === appearance).value.solid,
          "srgb:1.00000,1.00000,1.00000,1.00000",
        );
      }
      const original = await image("images/icon-tinted.png");
      const alpha = bitmap.data.filter((_, i) => i % 4 === 3);
      assert.deepEqual(
        alpha,
        original.bitmap.data.filter((_, i) => i % 4 === 0),
      );
    } else {
      const preview = await image(`app-icons/${name}-tinted.png`);
      assert.equal(preview.bitmap.width, preview.bitmap.height);
      if (name === "LunaCalendar") {
        const start = (512 * 1024 + 410) * 4;
        assert.deepEqual([...bitmap.data.subarray(start, start + 4)], [0, 0, 0, 255]);
      }
    }
  });
}
