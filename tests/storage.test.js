import { test } from "node:test";
import assert from "node:assert/strict";
import { makeTable, makeCsv, findMissing } from "../js/storage.js";
import { readLayoutFile, makeLayoutFile, limitQuestions } from "../js/templates.js";

const LAYOUT = {
  name: "Midterm",
  pageRatio: 1.3,
  totalMode: "read",
  boxes: [
    { key: "id", label: "ID", rect: [0.7, 0.1, 0.9, 0.2] },
    { key: "q1", label: "Question 1", rect: [0.2, 0.3, 0.4, 0.4], max: 10 },
    { key: "q2", label: "Question 2", rect: [0.2, 0.4, 0.4, 0.5], max: 8 },
    { key: "total", label: "Total", rect: [0.2, 0.5, 0.4, 0.6] },
  ],
};

test("the table has one column per question", function () {
  const rows = [
    { id: "001", name: "A, B", section: "3", marks: { q1: 8.5, q2: null, total: 8.5 }, status: "needs_review" },
  ];
  const table = makeTable(LAYOUT, rows);
  assert.deepEqual(table[0], ["ID", "Name", "Section", "Q1", "Q2", "Total", "Status"]);
  assert.equal(makeCsv(table), '\uFEFFID,Name,Section,Q1,Q2,Total,Status\r\n001,"A, B",3,8.5,,8.5,Needs review\r\n');
});

test("text that looks like a formula is made harmless in CSV", function () {
  assert.match(makeCsv([["=1+1"]]), /'=1\+1/);
});

test("missing students are the ones without a row", function () {
  const missing = findMissing([{ id: "1" }, { id: "2" }], [{ id: "2" }]);
  assert.deepEqual(missing, [{ id: "1" }]);
});

test("a shared layout file can be read back", async function () {
  const text = await makeLayoutFile(LAYOUT).text();
  const layout = readLayoutFile(text);
  assert.equal(layout.name, "Midterm");
  assert.deepEqual(layout.boxes, LAYOUT.boxes);
});

test("bad layout files are refused", function () {
  assert.throws(() => readLayoutFile("hello"), /does not look like/);
  assert.throws(() => readLayoutFile('{"name":"x","pageRatio":1,"boxes":[]}'), /box for the ID/);
  const outside = { ...LAYOUT, boxes: [{ key: "id", rect: [0, 0, 2, 1] }] };
  assert.throws(() => readLayoutFile(JSON.stringify(outside)), /does not look like/);
});

test("unused question rows are left out", function () {
  const layout = limitQuestions(LAYOUT, [5]);
  assert.deepEqual(layout.boxes.map((box) => box.key), ["id", "q1", "total"]);
  assert.equal(layout.boxes[1].max, 5);
});
