import { test } from "node:test";
import assert from "node:assert/strict";
import { seeThrough } from "../src/utils/color.ts";

test("theme colours are made see-through; anything else is left as it is", () => {
  assert.equal(seeThrough("#0e8d6b", 0.14), "rgba(14,141,107,0.14)");
  assert.equal(seeThrough("#FFF", 0.5), "rgba(255,255,255,0.5)");
  assert.equal(seeThrough("#15131f", 2), "rgba(21,19,31,1)", "never more than solid");
  assert.equal(seeThrough("rgba(255,255,255,0.18)", 0.5), "rgba(255,255,255,0.18)");
  assert.equal(seeThrough("transparent", 0.5), "transparent");
});
