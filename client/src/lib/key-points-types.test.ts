import test from "node:test";
import assert from "node:assert/strict";
import { normalizeKeyPoint } from "./key-points-types.ts";

test("HUI-099: legacy key points get no invented ratings or placeholder copy", () => {
  const p = normalizeKeyPoint({ text: "Photosynthesis needs light" }, 0);
  assert.equal(p.description, "Photosynthesis needs light");
  assert.equal(p.importance, undefined);
  assert.equal(p.examFrequency, undefined);
  assert.equal(p.difficulty, undefined);
  assert.equal(p.example, undefined);
  assert.equal(p.relatedConcept, undefined);
  assert.equal(p.rememberTip, undefined);
  const rated = { title: "T", description: "D", importance: "high" };
  assert.deepEqual(normalizeKeyPoint(rated, 0), rated);
});
