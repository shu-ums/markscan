// app.js
// Switches between the screens and connects the buttons.
// The Confirm screen has its own file (confirm.js), and so does the
// layout editor (template-editor.js).

import { parseRoster } from "./roster.js";
import * as storage from "./storage.js";
import * as templates from "./templates.js";
import { openCamera, closeCamera, isCameraOpen, takePhoto, openPhotoFile } from "./camera.js";
import { drawBoxes, fitFrame } from "./guide.js";
import { startReader, readPage } from "./reader.js";
import { toMark } from "./checks.js";
import { showScan, showSavedRow, connectConfirm } from "./confirm.js";
import { openEditor, connectEditor } from "./template-editor.js";

// Everything the app needs to remember while it is open.
const state = {
  screen: "",
  students: [],        // the class list that was just chosen
  className: "",
  layouts: [],         // built-in and saved layouts
  layoutId: "quiz",    // the chosen one
  currentClass: null,  // { classId, name, students, layout, lastUsed }
  rows: [],            // confirmed rows of the current class
  capture: null,       // { photo, page } of the script being checked
  editorLayout: null,  // set while photographing a page for the layout editor
  reading: false,
};

function element(id) {
  return document.getElementById(id);
}

// ---------- Screens ----------

const BACK_TO = {
  exam: "setup",
  scan: "exam",
  adjust: "scan",
  confirm: "scan",
  results: "scan",
  paper: "exam",
  editor: "exam",
};

function showScreen(name) {
  if (state.screen === "scan" && name !== "scan") {
    closeCamera(); // never leave the camera on behind another screen
  }
  document.querySelectorAll(".screen").forEach(function (screen) {
    screen.hidden = screen.id !== "screen-" + name;
  });
  state.screen = name;
  window.scrollTo(0, 0);
  // One extra history entry, so the phone's Back button moves inside the app.
  if (BACK_TO[name] && !history.state) {
    history.pushState({ inside: true }, "");
  }
}

function goBack() {
  const wasPhotographingLayout = state.editorLayout !== null;
  let target = BACK_TO[state.screen];
  if (state.screen === "scan" && wasPhotographingLayout) {
    target = "exam";
  }
  if (state.screen === "confirm" && state.capture === null) {
    target = "results"; // the teacher was fixing a saved row
  }
  if (target === "setup") {
    openSetup();
  } else if (target === "exam") {
    openExam();
  } else if (target === "scan") {
    openScan();
  } else if (target === "results") {
    openResults();
  }
}

window.addEventListener("popstate", function () {
  if (BACK_TO[state.screen]) {
    goBack();
  }
});

// Ask a yes/no question in a small window. Returns true or false.
function ask(text, yesLabel) {
  element("question-text").textContent = text;
  element("question-yes").textContent = yesLabel;
  const dialog = element("question");
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise(function (resolve) {
    dialog.onclose = () => resolve(dialog.returnValue === "yes");
  });
}

function showProblem(id, message) {
  element(id).textContent = message;
  element(id).hidden = message === "";
}

// ---------- Step 1a: class list ----------

async function openSetup() {
  showScreen("setup");
  const classes = await storage.loadClasses();
  const list = element("old-classes");
  list.replaceChildren();
  classes.forEach(function (classInfo, index) {
    const line = document.createElement("div");
    line.className = "old-class";
    const open = document.createElement("button");
    open.textContent = (index === 0 ? "Continue last class: " : "Continue: ") + classInfo.name;
    open.onclick = () => continueClass(classInfo);
    const remove = document.createElement("button");
    remove.textContent = "Delete";
    remove.setAttribute("aria-label", "Delete " + classInfo.name);
    remove.onclick = () => removeClass(classInfo);
    line.append(open, remove);
    list.append(line);
  });
}

async function continueClass(classInfo) {
  await useClass(classInfo);
  openScan();
}

async function removeClass(classInfo) {
  const rows = await storage.loadRows(classInfo.classId);
  const question =
    "Delete " + classInfo.name + " and its " + rows.length + " saved scripts from this phone? " +
    "This cannot be undone.";
  if (await ask(question, "Delete")) {
    await storage.deleteClass(classInfo.classId);
    openSetup();
  }
}

async function useClass(classInfo) {
  classInfo.lastUsed = Date.now();
  await storage.saveClass(classInfo);
  state.currentClass = classInfo;
  state.rows = await storage.loadRows(classInfo.classId);
}

async function chooseRoster(event) {
  const file = event.target.files[0];
  event.target.value = ""; // so choosing the same file again still works
  if (!file) {
    return;
  }
  state.students = [];
  showProblem("roster-problem", "");
  try {
    state.students = parseRoster(await file.text());
    state.className = file.name.replace(/\.[^.]*$/, "");
    showRosterPreview();
  } catch (error) {
    showProblem("roster-problem", error.message);
  }
  element("roster-preview").hidden = state.students.length === 0;
  element("setup-continue").disabled = state.students.length === 0;
}

function showRosterPreview() {
  element("roster-count").textContent = state.students.length + " students found";
  const body = element("roster-rows");
  body.replaceChildren();
  for (const student of state.students.slice(0, 3)) {
    const line = body.insertRow();
    line.insertCell().textContent = student.id;
    line.insertCell().textContent = student.name;
    line.insertCell().textContent = student.section;
  }
}

// ---------- Step 1b: exam type ----------

async function openExam() {
  state.editorLayout = null;
  // After Back from scanning, use the class list we already have.
  if (state.students.length === 0 && state.currentClass !== null) {
    state.students = state.currentClass.students;
    state.className = state.currentClass.fileName;
  }
  showScreen("exam");
  showProblem("exam-problem", "");
  await refreshLayouts();
}

async function refreshLayouts() {
  const builtIn = await templates.getBuiltInLayouts();
  const saved = await templates.getSavedLayouts();
  state.layouts = builtIn.concat(saved);
  if (!state.layouts.some((layout) => layout.id === state.layoutId)) {
    state.layoutId = "quiz";
  }
  showLayoutChoices();
}

function isBuiltIn(layoutId) {
  return layoutId === "quiz" || layoutId === "midterm";
}

function chosenLayout() {
  return state.layouts.find((layout) => layout.id === state.layoutId);
}

function showLayoutChoices() {
  const list = element("layout-choices");
  list.replaceChildren();
  for (const layout of state.layouts) {
    const isChosen = layout.id === state.layoutId;
    const button = document.createElement("button");
    button.className = "choice";
    button.setAttribute("role", "radio");
    button.setAttribute("aria-checked", String(isChosen));

    const text = document.createElement("span");
    const name = document.createElement("b");
    name.textContent = layout.name;
    const description = document.createElement("small");
    description.textContent = describeLayout(layout);
    text.append(name, description);
    button.append(text);
    if (isChosen) {
      const picked = document.createElement("span");
      picked.className = "picked";
      picked.textContent = "Selected";
      button.append(picked);
    }
    button.onclick = function () {
      state.layoutId = layout.id;
      showLayoutChoices();
    };
    list.append(button);
  }
  element("quiz-options").hidden = state.layoutId !== "quiz";
  element("midterm-options").hidden = state.layoutId !== "midterm";
  element("saved-options").hidden = isBuiltIn(state.layoutId);
}

function describeLayout(layout) {
  if (layout.id === "quiz") {
    return "Total mark only";
  }
  if (layout.id === "midterm") {
    return "Marks for each question";
  }
  const questions = layout.boxes.filter((box) => box.key.startsWith("q")).length;
  return questions === 0 ? "Saved layout, total only" : "Saved layout, " + questions + " questions";
}

function fillQuestionCount() {
  const select = element("question-count");
  for (let count = 1; count <= 10; count++) {
    select.add(new Option(String(count), String(count)));
  }
  select.value = "3";
  select.onchange = showQuestionMaximums;
  showQuestionMaximums();
}

// One "maximum marks" field per question. Keeps what was already typed.
function showQuestionMaximums() {
  const holder = element("question-maximums");
  const count = Number(element("question-count").value);
  while (holder.children.length > count) {
    holder.lastElementChild.remove();
  }
  while (holder.children.length < count) {
    const label = document.createElement("label");
    label.textContent = "Q" + (holder.children.length + 1);
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.value = "10";
    label.append(input);
    holder.append(label);
  }
}

// The chosen layout, with the maximum marks that were typed on this screen.
// Returns null (and says why) when a maximum is not a number.
function prepareLayout() {
  const layout = structuredClone(chosenLayout());
  if (layout.id === "quiz") {
    const maximum = toMark(element("quiz-max").value);
    if (!(maximum > 0)) {
      showProblem("exam-problem", "Please type the maximum marks as a number.");
      return null;
    }
    layout.boxes.find((box) => box.key === "total").max = maximum;
    return layout;
  }
  if (layout.id === "midterm") {
    const inputs = [...element("question-maximums").querySelectorAll("input")];
    const maximums = inputs.map((input) => toMark(input.value));
    if (!maximums.every((maximum) => maximum > 0)) {
      showProblem("exam-problem", "Please type the maximum marks of every question as a number.");
      return null;
    }
    return templates.limitQuestions(layout, maximums);
  }
  return layout;
}

async function startScanning() {
  const layout = prepareLayout();
  if (layout === null) {
    return;
  }
  // Same class list and same boxes as before: carry on with that class.
  const current = state.currentClass;
  const nothingChanged =
    current !== null &&
    current.students === state.students &&
    JSON.stringify(current.layout) === JSON.stringify(layout);
  if (!nothingChanged) {
    const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    await useClass({
      classId: templates.makeId(),
      name: state.className + ", " + layout.name + " (" + today + ")",
      fileName: state.className,
      students: state.students,
      layout: layout,
    });
  }
  openScan();
}

async function importLayout(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) {
    return;
  }
  try {
    const layout = templates.readLayoutFile(await file.text());
    await storage.saveLayout(layout);
    state.layoutId = layout.id;
    showProblem("exam-problem", "");
    await refreshLayouts();
  } catch (error) {
    showProblem("exam-problem", error.message);
  }
}

async function deleteChosenLayout() {
  const layout = chosenLayout();
  if (await ask("Delete the layout " + layout.name + "?", "Delete")) {
    await storage.deleteLayout(layout.id);
    await refreshLayouts();
  }
}

// ---------- Layout editor: photograph a page first ----------

function startNewLayout() {
  state.editorLayout = { id: templates.makeId(), name: "", pageRatio: 1.414, totalMode: "read", boxes: [] };
  showScreen("paper");
}

function editChosenLayout() {
  const layout = prepareLayout();
  if (layout === null) {
    return;
  }
  if (isBuiltIn(layout.id)) {
    // The built-in layouts stay as they are. The changed copy is saved beside them.
    layout.id = templates.makeId();
    layout.name = "My " + layout.name.replace(" / ", " or ");
  }
  state.editorLayout = layout;
  openScan();
}

async function finishLayout(layout) {
  await storage.saveLayout(layout);
  state.layoutId = layout.id;
  openExam();
}

// ---------- Step 2: scan ----------

function activeLayout() {
  return state.editorLayout || state.currentClass.layout;
}

function openScan() {
  state.capture = null;
  state.reading = false;
  const forLayout = state.editorLayout !== null;
  showScreen("scan");
  element("scan-step").textContent = forLayout ? "One time only" : "Step 2 of 4";
  element("scan-title").textContent = forLayout ? "Photograph a blank page" : "Scan the front page";
  element("scan-counter").hidden = forLayout;
  element("see-results").hidden = forLayout;
  if (!forLayout) {
    element("scan-counter").textContent = state.rows.length + " of " + state.currentClass.students.length + " scanned";
    // Start loading the reader now, so the first scan is not slow.
    startReader().catch(() => {});
  }
  placeScanFrame();

  // The first time, explain before the phone shows its camera question.
  if (localStorage.getItem("cameraExplained") === "yes") {
    turnOnCamera();
  } else {
    stageMessage("MarkScan uses your camera to read the page. Tap the button, then choose Allow.");
    element("capture").textContent = "Turn on camera";
    element("capture").disabled = false;
  }
}

function stageMessage(text) {
  element("stage-message").textContent = text;
}

function placeScanFrame() {
  const stage = element("stage");
  const frame = element("scan-frame");
  const place = fitFrame(stage.clientWidth, stage.clientHeight, activeLayout().pageRatio);
  frame.style.left = place.x + "px";
  frame.style.top = place.y + "px";
  frame.style.width = place.width + "px";
  frame.style.height = place.height + "px";
  drawBoxes(frame, activeLayout());
}

async function turnOnCamera() {
  const button = element("capture");
  button.disabled = true;
  stageMessage("Opening the camera...");
  try {
    await openCamera(element("video"));
    localStorage.setItem("cameraExplained", "yes");
    stageMessage("");
    button.textContent = "Capture";
  } catch (error) {
    closeCamera();
    if (error.name === "NotAllowedError") {
      stageMessage(
        "The camera is switched off for MarkScan. In Chrome, tap the icon beside the web address, " +
        "then Permissions, and allow the camera. You can also use a photo instead."
      );
    } else {
      stageMessage("The camera did not open. Close other camera apps and try again, or use a photo instead.");
    }
    button.textContent = "Try again";
  }
  button.disabled = false;
  // The teacher may have left this screen while the camera was opening.
  if (state.screen !== "scan") {
    closeCamera();
  }
}

function pressCapture() {
  if (!isCameraOpen()) {
    turnOnCamera();
    return;
  }
  state.capture = takePhoto(element("video"), element("stage"), activeLayout().pageRatio);
  if (state.editorLayout !== null) {
    openAdjust(); // the page edges must be exact when a layout is made
  } else {
    readCapture();
  }
}

async function choosePhoto(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) {
    return;
  }
  try {
    state.capture = await openPhotoFile(file, activeLayout().pageRatio);
    openAdjust();
  } catch (error) {
    stageMessage("This photo could not be opened. Please choose another one.");
  }
}

// Phones stop the camera when the app goes to the background.
document.addEventListener("visibilitychange", function () {
  const shouldRun = state.screen === "scan" && localStorage.getItem("cameraExplained") === "yes";
  if (document.hidden) {
    closeCamera();
  } else if (shouldRun && !isCameraOpen()) {
    turnOnCamera();
  }
});

window.addEventListener("resize", function () {
  if (state.screen === "scan") {
    placeScanFrame();
  }
});

async function readCapture() {
  if (state.reading) {
    return;
  }
  state.reading = true;
  const buttons = [element("capture"), element("adjust-done")];
  buttons.forEach((button) => (button.disabled = true));
  const oldLabel = element("adjust-done").textContent;
  element("adjust-done").textContent = "Reading...";
  if (state.screen === "scan") {
    stageMessage("Reading the marks...");
  }

  const capture = state.capture;
  let readings;
  try {
    readings = await readPage(capture.photo, capture.page, state.currentClass.layout);
  } catch (error) {
    // Reading failed, but the teacher can still type the marks beside the photo.
    console.error(error);
    readings = {};
  }
  buttons.forEach((button) => (button.disabled = false));
  element("adjust-done").textContent = oldLabel;
  state.reading = false;

  // Ignore the result when the teacher went back in the meantime.
  if (state.capture !== capture) {
    return;
  }
  showScreen("confirm");
  showScan(state.currentClass, state.rows, capture, readings);
}

// ---------- Line up the boxes ----------

function openAdjust() {
  const forLayout = state.editorLayout !== null;
  element("adjust-step").textContent = forLayout ? "One time only" : "Step 2 of 4";
  element("adjust-done").textContent = forLayout ? "Continue" : "Read the marks";
  showScreen("adjust");
  const canvas = element("adjust-photo");
  canvas.width = state.capture.photo.width;
  canvas.height = state.capture.photo.height;
  canvas.getContext("2d").drawImage(state.capture.photo, 0, 0);
  drawBoxes(element("adjust-frame"), activeLayout());
  placeAdjustFrame();
}

function placeAdjustFrame() {
  const { photo, page } = state.capture;
  const frame = element("adjust-frame");
  frame.style.left = (page.x / photo.width) * 100 + "%";
  frame.style.top = (page.y / photo.height) * 100 + "%";
  frame.style.width = (page.width / photo.width) * 100 + "%";
  frame.style.height = (page.height / photo.height) * 100 + "%";
}

function nudge(direction) {
  const page = state.capture.page;
  const step = page.width * 0.004;
  if (direction === "left") {
    page.x -= step;
  } else if (direction === "right") {
    page.x += step;
  } else if (direction === "up") {
    page.y -= step;
  } else if (direction === "down") {
    page.y += step;
  } else {
    resizePage(page, direction === "bigger" ? 1.01 : 1 / 1.01);
  }
  placeAdjustFrame();
}

// Grow or shrink around the middle, keeping the page's shape.
function resizePage(page, factor) {
  page.x -= (page.width * (factor - 1)) / 2;
  page.y -= (page.height * (factor - 1)) / 2;
  page.width *= factor;
  page.height *= factor;
}

function connectAdjustDrag() {
  const frame = element("adjust-frame");
  let last = null;
  frame.onpointerdown = function (event) {
    frame.setPointerCapture(event.pointerId);
    last = { x: event.clientX, y: event.clientY };
  };
  frame.onpointermove = function (event) {
    if (last === null) {
      return;
    }
    const photoPixels = state.capture.photo.width / element("adjust-stage").clientWidth;
    state.capture.page.x += (event.clientX - last.x) * photoPixels;
    state.capture.page.y += (event.clientY - last.y) * photoPixels;
    last = { x: event.clientX, y: event.clientY };
    placeAdjustFrame();
  };
  frame.onpointerup = () => (last = null);
  frame.onpointercancel = () => (last = null);
}

function finishAdjust() {
  if (state.editorLayout !== null) {
    showScreen("editor");
    openEditor(state.editorLayout, state.capture);
  } else {
    readCapture();
  }
}

// ---------- Step 3 is in confirm.js. This runs after a row is saved. ----------

async function afterSave(row, wasFixingRow) {
  state.rows = await storage.loadRows(state.currentClass.classId);
  if (localStorage.getItem("buzz") === "yes" && navigator.vibrate) {
    navigator.vibrate(60);
  }
  const everyoneDone = storage.findMissing(state.currentClass.students, state.rows).length === 0;
  if (wasFixingRow || everyoneDone) {
    openResults();
  } else {
    openScan();
  }
}

// ---------- Step 4: results ----------

function openResults() {
  state.capture = null;
  showScreen("results");
  element("results-status").textContent = "";
  const rows = state.rows;
  const toReview = rows.filter((row) => row.status === "needs_review").length;
  const missing = storage.findMissing(state.currentClass.students, rows);
  element("results-summary").textContent =
    rows.length - toReview + " saved, " + toReview + " need a look, " + missing.length + " missing";

  const list = element("results-rows");
  list.replaceChildren();
  for (const row of rows) {
    list.append(makeResultRow(row));
  }

  element("missing").hidden = missing.length === 0;
  element("missing").querySelector("summary").textContent = "Show missing students (" + missing.length + ")";
  const names = missing.map(function (student) {
    const item = document.createElement("li");
    item.textContent = student.id + " " + student.name;
    return item;
  });
  element("missing").querySelector("ul").replaceChildren(...names);
  element("save-excel").disabled = rows.length === 0;
  element("share-csv").disabled = rows.length === 0;
}

function makeResultRow(row) {
  const button = document.createElement("button");
  button.className = "row";
  const who = document.createElement("span");
  who.textContent = row.name || "Not in class list";
  const id = document.createElement("small");
  id.textContent = row.id;
  who.append(id);
  const mark = document.createElement("b");
  const total = row.marks.total === null ? "no total" : String(row.marks.total);
  mark.textContent = total;
  if (row.status === "needs_review") {
    button.classList.add("review");
    mark.textContent = total + ", needs a look";
  }
  button.append(who, mark);
  button.onclick = function () {
    showScreen("confirm");
    showSavedRow(state.currentClass, state.rows, row);
  };
  return button;
}

function resultFileName(ending) {
  return state.currentClass.name.replace(/[^\p{L}\p{N} _-]/gu, "") + ending;
}

function saveExcel() {
  const table = storage.makeTable(state.currentClass.layout, state.rows);
  storage.saveFileToPhone(storage.makeExcelFile(table, resultFileName(".xlsx")));
  element("results-status").textContent = "Saved. Look in the Downloads folder of your phone.";
}

function shareCsv() {
  const table = storage.makeTable(state.currentClass.layout, state.rows);
  const file = new File([storage.makeCsv(table)], resultFileName(".csv"), { type: "text/csv" });
  storage.shareFile(file);
}

// ---------- Start ----------

function connectButtons() {
  document.querySelectorAll("button.back").forEach((button) => (button.onclick = goBack));
  element("question-no").onclick = () => element("question").close("no");
  element("question-yes").onclick = () => element("question").close("yes");

  element("install-done").onclick = function () {
    localStorage.setItem("installSeen", "yes");
    openSetup();
  };
  element("roster-file").onchange = chooseRoster;
  element("setup-continue").onclick = openExam;

  element("start-scanning").onclick = startScanning;
  element("layout-new").onclick = startNewLayout;
  element("layout-edit").onclick = editChosenLayout;
  element("layout-file").onchange = importLayout;
  element("layout-share").onclick = () => storage.shareFile(templates.makeLayoutFile(chosenLayout()));
  element("layout-delete").onclick = deleteChosenLayout;
  element("buzz").checked = localStorage.getItem("buzz") === "yes";
  element("buzz").onchange = (event) => localStorage.setItem("buzz", event.target.checked ? "yes" : "no");
  element("paper-continue").onclick = function () {
    state.editorLayout.pageRatio = Number(element("paper-size").value);
    openScan();
  };

  element("capture").onclick = pressCapture;
  element("photo-file").onchange = choosePhoto;
  element("see-results").onclick = openResults;

  element("adjust-done").onclick = finishAdjust;
  document.querySelectorAll("[data-nudge]").forEach(function (button) {
    button.onclick = () => nudge(button.dataset.nudge);
  });
  connectAdjustDrag();

  connectConfirm({ onRetake: openScan, onAdjust: openAdjust, onSaved: afterSave, onCancel: openResults });
  connectEditor({ onSave: finishLayout });

  element("save-excel").onclick = saveExcel;
  element("share-csv").onclick = shareCsv;
}

async function prepareOffline() {
  if (!("serviceWorker" in navigator)) {
    element("offline-status").textContent = "This browser cannot work without internet. Please use Chrome.";
    return;
  }
  try {
    await navigator.serviceWorker.register("service-worker.js");
    await navigator.serviceWorker.ready;
    element("offline-status").textContent = "Ready. MarkScan now works without internet.";
  } catch (error) {
    element("offline-status").textContent = "Not ready for offline use yet. Please check your internet and open this page again.";
  }
  // Ask Chrome not to clear our data when the phone is low on space. This shows no question.
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist();
  }
}

function start() {
  connectButtons();
  fillQuestionCount();
  prepareOffline();
  const isInstalled = window.matchMedia("(display-mode: standalone)").matches;
  if (isInstalled || localStorage.getItem("installSeen") === "yes") {
    openSetup();
  } else {
    showScreen("install");
  }
}

start();
