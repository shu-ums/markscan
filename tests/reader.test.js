import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitWeights, recognizeDigit } from "../js/digit-model.js";
import { chooseReading, groupBlobs, tidyNumber } from "../js/reader.js";

function drawing(lines) {
  const ink = lines.join("").split("").map((letter) => (letter === "#" ? 1 : 0));
  return { ink: ink, width: lines[0].length, height: lines.length };
}

function blob(left, right, top, bottom) {
  return { left, right, top, bottom, pixels: [0] };
}

test("the digit reader knows simple shapes", function () {
  const bytes = readFileSync(new URL("../lib/digit-model.bin", import.meta.url));
  const model = splitWeights(new Float32Array(new Uint8Array(bytes).buffer));
  const seven = drawing(["##########", "##########", "........##", ".......##.", "......##..", "......##..", ".....##...", ".....##...", "....##....", "....##...."]);
  const zero = drawing(["..######..", ".##....##.", "##......##", "##......##", "##......##", "##......##", "##......##", "##......##", ".##....##.", "..######.."]);
  assert.equal(recognizeDigit(model, seven.ink, seven.width, seven.height).digit, "7");
  assert.equal(recognizeDigit(model, zero.ink, zero.width, zero.height).digit, "0");
});

test("finds the dot between digits, and ignores a dot at the end", function () {
  const groups = groupBlobs([blob(0, 20, 0, 50), blob(28, 33, 44, 50), blob(40, 60, 0, 50), blob(70, 74, 45, 50)]);
  assert.deepEqual(groups.map((group) => group.isDot), [false, true, false]);
});

test("joins the loose top line of a 5 to the digit", function () {
  const groups = groupBlobs([blob(0, 20, 12, 50), blob(4, 24, 0, 5)]);
  assert.equal(groups.length, 1);
});

test("asks the teacher whenever the digit reader is not sure", function () {
  const weak = { text: "4", confidence: 50, looksOdd: false };
  assert.equal(chooseReading(weak, { text: "9", confidence: 95 }).unsure, true);
  assert.equal(chooseReading(weak, { text: "4", confidence: 95 }).unsure, true);
  assert.equal(chooseReading({ ...weak, confidence: 95 }, { text: "", confidence: 0 }).unsure, false);
  assert.equal(chooseReading({ ...weak, confidence: 95, looksOdd: true }, { text: "", confidence: 0 }).unsure, true);
});

test("tidies the text from Tesseract", function () {
  assert.equal(tidyNumber(" 7.5.\n", true), "7.5");
  assert.equal(tidyNumber("24 20", false), "2420");
});
