// confirm.js
// Step 3: the teacher checks what was read, corrects it, and saves the row.

import { findStudent, findCloseStudents } from "./roster.js";
import { markBoxes, questionBoxes, checkMarks, toMark, addUp } from "./checks.js";
import { drawBoxes } from "./guide.js";
import { shrinkPage } from "./camera.js";
import { saveRow } from "./storage.js";

let handlers = null;

// What is on the screen now.
let current = null;

function element(id) {
  return document.getElementById(id);
}

export function connectConfirm(newHandlers) {
  handlers = newHandlers;
  element("open-adjust").onclick = () => handlers.onAdjust();
  element("retake").onclick = function () {
    if (current.savedRow === null) {
      handlers.onRetake();
    } else {
      handlers.onCancel();
    }
  };
  element("save-row").onclick = save;
}

// Show a new scan. "readings" comes from reader.js, one entry per box.
export function showScan(classInfo, rows, capture, readings) {
  const texts = { id: "" };
  const unsure = {};
  for (const box of classInfo.layout.boxes) {
    const reading = readings[box.key];
    texts[box.key] = reading ? reading.text : "";
    unsure[box.key] = !reading || (reading.unsure && !reading.blank);
  }

  // Add the total up ourselves when the layout says so, or when the Total box is empty.
  const hasQuestions = questionBoxes(classInfo.layout).length > 0;
  const totalIsBlank = readings.total && readings.total.blank;
  const addTotal = hasQuestions && (classInfo.layout.totalMode === "sum" || Boolean(totalIsBlank));
  if (addTotal) {
    unsure.total = false;
  }

  current = {
    classInfo: classInfo,
    rows: rows,
    readings: readings,
    texts: texts,
    unsure: unsure,
    addTotal: addTotal,
    photo: shrinkPage(capture.photo, capture.page).toDataURL("image/jpeg", 0.7),
    savedRow: null,
    fields: {},
  };
  element("retake").textContent = "Retake";
  element("save-row").textContent = "Save and next";
  element("open-adjust").hidden = false;
  drawScreen();
}

// Show a row that was saved before, so it can be fixed.
export function showSavedRow(classInfo, rows, row) {
  const texts = { id: row.id };
  for (const box of markBoxes(classInfo.layout)) {
    const mark = row.marks[box.key];
    texts[box.key] = mark === null || mark === undefined ? "" : String(mark);
  }
  current = {
    classInfo: classInfo,
    rows: rows,
    readings: {},
    texts: texts,
    unsure: {},
    addTotal: false,
    photo: row.photo,
    savedRow: row,
    fields: {},
  };
  element("retake").textContent = "Cancel";
  element("save-row").textContent = "Save";
  element("open-adjust").hidden = true;
  drawScreen();
}

// ---------- Drawing ----------

function drawScreen() {
  element("confirm-image").src = current.photo;
  drawBoxes(element("confirm-frame"), current.classInfo.layout);
  element("confirm-problem").hidden = true;

  const holder = element("confirm-fields");
  holder.replaceChildren();
  holder.append(makeField("id", "Student ID", "numeric"));
  for (const box of markBoxes(current.classInfo.layout)) {
    const label = box.max ? box.label + " (out of " + box.max + ")" : box.label;
    holder.append(makeField(box.key, label, "decimal"));
  }
  refresh();
}

// One card: label, picture of the handwriting, text field, message.
function makeField(key, labelText, keyboard) {
  const card = document.createElement("div");
  card.className = "field";
  const label = document.createElement("label");
  label.textContent = labelText;
  label.htmlFor = "field-" + key;

  const inputs = document.createElement("div");
  inputs.className = "inputs";
  const reading = current.readings[key];
  if (reading) {
    const picture = document.createElement("img");
    picture.src = reading.cropImage;
    picture.alt = "Handwriting for " + labelText;
    inputs.append(picture);
  } else {
    card.classList.add("no-crop");
  }

  const input = document.createElement("input");
  input.type = "text";
  input.id = "field-" + key;
  input.inputMode = keyboard;
  input.autocomplete = "off";
  input.value = current.texts[key];
  input.oninput = () => changeText(key, input.value);
  inputs.append(input);

  const message = document.createElement("p");
  message.className = "message";
  message.id = "message-" + key;
  input.setAttribute("aria-describedby", message.id);
  const suggestions = document.createElement("div");
  suggestions.className = "suggestions";

  card.append(label, inputs, message, suggestions);
  current.fields[key] = { card: card, input: input, message: message, suggestions: suggestions };
  return card;
}

function changeText(key, text) {
  current.texts[key] = text;
  current.unsure[key] = false; // the teacher has looked at it
  if (key === "total") {
    current.addTotal = false; // the teacher decided the total
  }
  refresh();
}

// Work out all messages again. Runs after every change.
function refresh() {
  if (current.addTotal) {
    updateTotal();
  }
  refreshId();
  const problems = checkMarks(current.classInfo.layout, current.texts);
  for (const box of markBoxes(current.classInfo.layout)) {
    let text = problems[box.key] || "";
    let needsCheck = text !== "" || current.unsure[box.key];
    if (current.unsure[box.key] && current.texts[box.key] === "") {
      text = "could not be read, please type it";
    } else if (current.unsure[box.key] && text === "") {
      text = "hard to read, please double-check";
    }
    if (box.key === "total" && current.addTotal) {
      if (current.texts.total === "") {
        text = "will be added up when every question is filled in";
        needsCheck = false;
      } else if (text === "") {
        text = "added up from the questions";
      }
    }
    setMessage(box.key, text, needsCheck);
  }
}

function updateTotal() {
  const marks = questionBoxes(current.classInfo.layout).map((box) => toMark(current.texts[box.key]));
  const allRead = marks.every((mark) => mark !== null);
  current.texts.total = allRead ? String(addUp(marks)) : "";
  current.fields.total.input.value = current.texts.total;
}

function refreshId() {
  const id = current.texts.id.trim();
  const student = findStudent(current.classInfo.students, id);
  const suggestions = current.fields.id.suggestions;
  suggestions.replaceChildren();

  if (student === null) {
    const text = id === "" ? "empty, please type the ID" : "not in the class list, please double-check";
    setMessage("id", text, true);
    for (const close of findCloseStudents(current.classInfo.students, id)) {
      suggestions.append(makeSuggestion(close));
    }
    return;
  }

  const details = student.name + ", section " + student.section;
  if (isAlreadySaved(student.id)) {
    setMessage("id", details + ". Already saved once. Saving again replaces it.", true);
  } else if (current.unsure.id) {
    setMessage("id", details + ". Hard to read, please double-check the name.", true);
  } else {
    setMessage("id", "\u2713 matched: " + details, false);
    current.fields.id.message.classList.add("good");
  }
}

function makeSuggestion(student) {
  const button = document.createElement("button");
  button.textContent = "Is it " + student.id + ", " + student.name + "?";
  button.onclick = function () {
    current.fields.id.input.value = student.id;
    changeText("id", student.id);
  };
  return button;
}

function isAlreadySaved(id) {
  const isSameRow = current.savedRow !== null && current.savedRow.id === id;
  return !isSameRow && current.rows.some((row) => row.id === id);
}

function setMessage(key, text, needsCheck) {
  const field = current.fields[key];
  field.message.textContent = text;
  field.message.classList.remove("good");
  field.card.classList.toggle("check", Boolean(needsCheck));
}

// ---------- Saving ----------

async function save() {
  const id = current.texts.id.replace(/\s/g, "");
  if (id === "") {
    current.fields.id.input.focus();
    return;
  }

  const layout = current.classInfo.layout;
  const student = findStudent(current.classInfo.students, id);
  const problems = checkMarks(layout, current.texts);
  const isFine = student !== null && Object.keys(problems).length === 0;

  const marks = {};
  for (const box of markBoxes(layout)) {
    marks[box.key] = toMark(current.texts[box.key]); // null when it is empty
  }

  const row = {
    classId: current.classInfo.classId,
    id: id,
    name: student ? student.name : "",
    section: student ? student.section : current.texts.section || "",
    marks: marks,
    status: isFine ? "saved" : "needs_review",
    photo: current.photo,
    savedAt: current.savedRow ? current.savedRow.savedAt : Date.now(),
  };

  const button = element("save-row");
  button.disabled = true; // a double tap must not save twice
  try {
    const oldId = current.savedRow ? current.savedRow.id : null;
    await saveRow(row, oldId);
    await handlers.onSaved(row, current.savedRow !== null);
  } catch (error) {
    console.error(error);
    element("confirm-problem").textContent =
      "This row could not be saved. The phone may be out of space. Free some space, then tap Save again.";
    element("confirm-problem").hidden = false;
  }
  button.disabled = false;
}
