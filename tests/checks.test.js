import { test } from "node:test";
import assert from "node:assert/strict";
import { toMark, isInRange, checkMarks, addUp } from "../js/checks.js";

const MIDTERM = {
  boxes: [
    { key: "id" },
    { key: "q1", max: 10 },
    { key: "q2", max: 8 },
    { key: "total" },
  ],
};
const QUIZ = { boxes: [{ key: "id" }, { key: "total", max: 20 }] };

test("only plain numbers count as marks", function () {
  assert.equal(toMark("7.5"), 7.5);
  assert.equal(toMark(" 0 "), 0);
  for (const bad of ["", "abc", "-1", "1.2.3", "1e3"]) {
    assert.equal(toMark(bad), null);
  }
});

test("range check includes both ends", function () {
  assert.equal(isInRange(0, 10), true);
  assert.equal(isInRange(10, 10), true);
  assert.equal(isInRange(10.5, 10), false);
  assert.equal(isInRange(null, 10), false);
});

test("a correct midterm has no problems", function () {
  assert.deepEqual(checkMarks(MIDTERM, { q1: "8.5", q2: "3", total: "11.5" }), {});
});

test("flags marks over the maximum, empty fields and wrong sums", function () {
  assert.match(checkMarks(MIDTERM, { q1: "11", q2: "3", total: "14" }).q1, /over the maximum of 10/);
  assert.match(checkMarks(MIDTERM, { q1: "", q2: "3", total: "3" }).q1, /empty/);
  assert.match(checkMarks(MIDTERM, { q1: "8", q2: "3", total: "12" }).total, /does not add up/);
});

test("a quiz only has a total", function () {
  assert.deepEqual(checkMarks(QUIZ, { total: "20" }), {});
  assert.match(checkMarks(QUIZ, { total: "21" }).total, /over the maximum of 20/);
});

test("sums do not pick up rounding noise", function () {
  assert.equal(addUp([0.1, 0.2]), 0.3);
});
