// template-editor.js
// The teacher draws a box over each field of a front page. Done once per kind of page.

import { placeBox, shortLabel } from "./guide.js";
import { labelForKey, findLayoutProblem } from "./templates.js";
import { toMark } from "./checks.js";

const HIGHEST_QUESTION = 20;
const SMALLEST_BOX = 0.012; // 1.2 percent of the page

let layout = null;   // the layout being edited
let selected = null; // the selected box, one of layout.boxes
let handlers = null;

function element(id) {
  return document.getElementById(id);
}

export function connectEditor(newHandlers) {
  handlers = newHandlers;

  const keySelect = element("editor-key");
  const keys = ["id", "section"];
  for (let number = 1; number <= HIGHEST_QUESTION; number++) {
    keys.push("q" + number);
  }
  keys.push("total");
  for (const key of keys) {
    keySelect.add(new Option(labelForKey(key), key));
  }

  keySelect.onchange = function () {
    selected.key = keySelect.value;
    selected.label = labelForKey(selected.key);
    drawEditor();
  };
  element("editor-max").oninput = function (event) {
    const maximum = toMark(event.target.value);
    if (maximum > 0) {
      selected.max = maximum;
    } else {
      delete selected.max;
    }
  };
  element("editor-add").onclick = addBox;
  element("editor-next").onclick = addNextQuestion;
  element("editor-remove").onclick = removeBox;
  element("editor-zoom").onchange = applyZoom;
  element("editor-save").onclick = save;
}

// "capture" is the photo of the page: { photo, page }.
export function openEditor(newLayout, capture) {
  layout = structuredClone(newLayout);
  selected = null;
  element("editor-name").value = layout.name;
  element("editor-sum").checked = layout.totalMode === "sum";
  showProblem("");

  const picture = document.createElement("canvas");
  picture.width = Math.min(1600, Math.round(capture.page.width));
  picture.height = Math.round(picture.width * layout.pageRatio);
  picture.getContext("2d").drawImage(
    capture.photo,
    capture.page.x, capture.page.y, capture.page.width, capture.page.height,
    0, 0, picture.width, picture.height
  );
  element("editor-page").replaceChildren(picture);
  applyZoom();

  if (layout.boxes.length === 0) {
    layout.boxes.push({ key: "id", label: "ID", rect: [0.55, 0.12, 0.9, 0.17] });
  }
  selected = layout.boxes[0];
  drawEditor();
}

function showProblem(message) {
  element("editor-problem").textContent = message;
  element("editor-problem").hidden = message === "";
}

function applyZoom() {
  element("editor-page").style.width = Number(element("editor-zoom").value) * 100 + "%";
}

// ---------- Drawing ----------

function drawEditor() {
  const page = element("editor-page");
  page.querySelectorAll(".edit-box").forEach((box) => box.remove());
  for (const box of layout.boxes) {
    page.append(makeBoxElement(box));
  }
  showPanel();
}

function makeBoxElement(box) {
  const outline = document.createElement("div");
  outline.className = "edit-box";
  outline.classList.toggle("selected", box === selected);
  placeBox(outline, box.rect);

  const label = document.createElement("span");
  label.textContent = shortLabel(box.key);
  const handle = document.createElement("div");
  handle.className = "handle";
  outline.append(label, handle);

  makeDraggable(outline, outline, box, moveRect);
  makeDraggable(handle, outline, box, resizeRect);
  return outline;
}

// "target" receives the finger. "changeRect" is moveRect or resizeRect.
function makeDraggable(target, outline, box, changeRect) {
  let start = null;
  target.onpointerdown = function (event) {
    event.stopPropagation(); // the handle lies inside the box; do not move both
    target.setPointerCapture(event.pointerId);
    start = { x: event.clientX, y: event.clientY, rect: [...box.rect] };
    selectBox(box, outline);
  };
  target.onpointermove = function (event) {
    if (start === null) {
      return;
    }
    const page = element("editor-page");
    const moveX = (event.clientX - start.x) / page.clientWidth;
    const moveY = (event.clientY - start.y) / page.clientHeight;
    box.rect = changeRect(start.rect, moveX, moveY);
    placeBox(outline, box.rect);
  };
  target.onpointerup = () => (start = null);
  target.onpointercancel = () => (start = null);
}

function moveRect(rect, moveX, moveY) {
  const width = rect[2] - rect[0];
  const height = rect[3] - rect[1];
  const left = keepBetween(rect[0] + moveX, 0, 1 - width);
  const top = keepBetween(rect[1] + moveY, 0, 1 - height);
  return [left, top, left + width, top + height];
}

function resizeRect(rect, moveX, moveY) {
  const right = keepBetween(rect[2] + moveX, rect[0] + SMALLEST_BOX, 1);
  const bottom = keepBetween(rect[3] + moveY, rect[1] + SMALLEST_BOX, 1);
  return [rect[0], rect[1], right, bottom];
}

function keepBetween(value, lowest, highest) {
  return Math.min(highest, Math.max(lowest, value));
}

// ---------- The panel for the selected box ----------

function selectBox(box, outline) {
  selected = box;
  element("editor-page").querySelectorAll(".edit-box").forEach(function (other) {
    other.classList.toggle("selected", other === outline);
  });
  showPanel();
}

function showPanel() {
  element("editor-panel").hidden = selected === null;
  if (selected === null) {
    return;
  }
  const isMark = selected.key.startsWith("q") || selected.key === "total";
  element("editor-key").value = selected.key;
  element("editor-max-label").hidden = !isMark;
  element("editor-max").value = selected.max || "";
  element("editor-next").hidden = !selected.key.startsWith("q");
}

// ---------- Adding and removing ----------

function nextFreeKey() {
  const used = layout.boxes.map((box) => box.key);
  if (!used.includes("id")) {
    return "id";
  }
  for (let number = 1; number <= HIGHEST_QUESTION; number++) {
    if (!used.includes("q" + number)) {
      return "q" + number;
    }
  }
  return "total";
}

function addBox() {
  // Put the new box in the middle of the part of the page that is visible.
  const view = element("editor-scroll");
  const page = element("editor-page");
  const middleX = (view.scrollLeft + view.clientWidth / 2) / page.clientWidth;
  const middleY = (view.scrollTop + view.clientHeight / 2) / page.clientHeight;
  const rect = moveRect([0, 0, 0.12, 0.03], middleX - 0.06, middleY - 0.015);
  const key = nextFreeKey();
  addAndSelect({ key: key, label: labelForKey(key), rect: rect });
}

// Mark tables have equal rows, so copy the selected box to the row below it.
function addNextQuestion() {
  const key = nextFreeKey();
  const height = selected.rect[3] - selected.rect[1];
  const box = { key: key, label: labelForKey(key), rect: moveRect(selected.rect, 0, height) };
  if (selected.max) {
    box.max = selected.max;
  }
  addAndSelect(box);
}

function addAndSelect(box) {
  layout.boxes.push(box);
  selected = box;
  drawEditor();
}

function removeBox() {
  layout.boxes = layout.boxes.filter((box) => box !== selected);
  selected = null;
  drawEditor();
}

// ---------- Saving ----------

function save() {
  layout.name = element("editor-name").value.trim();
  layout.totalMode = element("editor-sum").checked ? "sum" : "read";
  const problem = layout.name === "" ? "Please give this layout a name." : findLayoutProblem(layout);
  showProblem(problem);
  if (problem !== "") {
    return;
  }
  // Questions in order, so the columns of the spreadsheet are in order too.
  layout.boxes.sort((a, b) => sortNumber(a.key) - sortNumber(b.key));
  handlers.onSave(layout);
}

function sortNumber(key) {
  if (key === "id") {
    return 0;
  }
  if (key === "section") {
    return 1;
  }
  if (key === "total") {
    return 1000;
  }
  return 1 + Number(key.slice(1));
}
