// templates.js
// A layout (template) says where each box is on the front page, and what it means.
// The two built-in layouts are in template.json. The teacher's own are in storage.

import { loadLayouts } from "./storage.js";

let builtInLayouts = null;

export async function getBuiltInLayouts() {
  if (builtInLayouts === null) {
    const response = await fetch("template.json");
    builtInLayouts = await response.json();
  }
  return structuredClone(builtInLayouts); // a copy, so the originals never change
}

export function getSavedLayouts() {
  return loadLayouts();
}

// The Midterm / Final page has 10 rows. Keep only the ones this exam uses.
export function limitQuestions(layout, maximums) {
  const boxes = [];
  for (const box of layout.boxes) {
    if (!/^q\d+$/.test(box.key)) {
      boxes.push(box);
      continue;
    }
    const number = Number(box.key.slice(1));
    if (number <= maximums.length) {
      boxes.push({ ...box, max: maximums[number - 1] });
    }
  }
  return { ...layout, boxes: boxes };
}

export function makeLayoutFile(layout) {
  const shared = {
    name: layout.name,
    pageRatio: layout.pageRatio,
    totalMode: layout.totalMode,
    boxes: layout.boxes,
  };
  const fileName = layout.name.replace(/[^\p{L}\p{N} _-]/gu, "") + ".json";
  return new File([JSON.stringify(shared, null, 2)], fileName, { type: "application/json" });
}

// Read a layout file from a colleague. Every value is checked,
// because the file may have been damaged or be something else entirely.
export function readLayoutFile(text) {
  const friendlyError = new Error("This does not look like a MarkScan layout file.");
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw friendlyError;
  }
  if (!data || typeof data.name !== "string" || !Array.isArray(data.boxes)) {
    throw friendlyError;
  }
  if (!(data.pageRatio > 0.3 && data.pageRatio < 4)) {
    throw friendlyError;
  }

  const boxes = [];
  for (const box of data.boxes) {
    if (!isGoodBox(box)) {
      throw friendlyError;
    }
    const cleanBox = { key: box.key, label: labelForKey(box.key), rect: box.rect };
    if (typeof box.max === "number" && box.max > 0) {
      cleanBox.max = box.max;
    }
    boxes.push(cleanBox);
  }

  const layout = {
    id: makeId(),
    name: data.name.trim().slice(0, 60) || "Shared layout",
    pageRatio: data.pageRatio,
    totalMode: data.totalMode === "sum" ? "sum" : "read",
    boxes: boxes,
  };
  const problem = findLayoutProblem(layout);
  if (problem !== "") {
    throw new Error(problem);
  }
  return layout;
}

function isGoodBox(box) {
  if (!box || !/^(id|section|total|q[1-9]\d?)$/.test(box.key) || !Array.isArray(box.rect)) {
    return false;
  }
  const [left, top, right, bottom] = box.rect;
  const allInside = box.rect.length === 4 && box.rect.every((n) => typeof n === "number" && n >= 0 && n <= 1);
  return allInside && left < right && top < bottom;
}

// Returns a friendly sentence, or "" when the layout is ready to use.
export function findLayoutProblem(layout) {
  const keys = layout.boxes.map((box) => box.key);
  if (new Set(keys).size !== keys.length) {
    return "Two boxes have the same label. Please change one of them.";
  }
  if (!keys.includes("id")) {
    return "Please add a box for the ID.";
  }
  const questions = layout.boxes.filter((box) => box.key.startsWith("q"));
  const appAddsUp = layout.totalMode === "sum" && questions.length > 0;
  if (!keys.includes("total") && !appAddsUp) {
    return "Please add a box for the Total.";
  }
  if (questions.some((box) => !(box.max > 0))) {
    return "Please set the maximum marks for every question.";
  }
  const total = layout.boxes.find((box) => box.key === "total");
  if (questions.length === 0 && !(total.max > 0)) {
    return "Please set the maximum marks for the Total.";
  }
  return "";
}

export function labelForKey(key) {
  if (key === "id") {
    return "ID";
  }
  if (key === "section") {
    return "Section";
  }
  if (key === "total") {
    return "Total";
  }
  return "Question " + key.slice(1);
}

export function makeId() {
  return Date.now() + "-" + Math.random().toString(36).slice(2, 8);
}
