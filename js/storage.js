// storage.js
// Keeps everything on the phone (in IndexedDB), and makes the Excel and CSV files.
//
// Three stores:
//   classes : one class list plus the layout used for it
//   rows    : one confirmed script. Its key is [classId, id], so a student has one row per class
//   layouts : front-page layouts the teacher made or imported

import { markBoxes } from "./checks.js";

const DATABASE_NAME = "markscan";
const DATABASE_VERSION = 1;

let databasePromise = null;

function openDatabase() {
  if (databasePromise === null) {
    databasePromise = new Promise(function (resolve, reject) {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = function () {
        const database = request.result;
        database.createObjectStore("classes", { keyPath: "classId" });
        database.createObjectStore("layouts", { keyPath: "id" });
        const rows = database.createObjectStore("rows", { keyPath: ["classId", "id"] });
        rows.createIndex("byClass", "classId");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return databasePromise;
}

// Run one or more changes together: either all of them are saved, or none.
// Waits for "oncomplete", which means the phone really has saved the data.
async function change(storeNames, makeChanges) {
  const database = await openDatabase();
  return new Promise(function (resolve, reject) {
    const transaction = database.transaction(storeNames, "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
    makeChanges(transaction);
  });
}

async function readAll(storeName, indexName, value) {
  const database = await openDatabase();
  return new Promise(function (resolve, reject) {
    const store = database.transaction(storeName).objectStore(storeName);
    const request = indexName ? store.index(indexName).getAll(value) : store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// ---------- Classes ----------

export function saveClass(classInfo) {
  return change(["classes"], function (transaction) {
    transaction.objectStore("classes").put(classInfo);
  });
}

// Newest first.
export async function loadClasses() {
  const classes = await readAll("classes");
  return classes.sort((a, b) => b.lastUsed - a.lastUsed);
}

export async function deleteClass(classId) {
  const rows = await loadRows(classId);
  return change(["classes", "rows"], function (transaction) {
    transaction.objectStore("classes").delete(classId);
    for (const row of rows) {
      transaction.objectStore("rows").delete([classId, row.id]);
    }
  });
}

// ---------- Rows ----------

// "oldId" is given when the teacher corrects the ID of a saved row,
// so the row under the wrong ID is removed in the same step.
export function saveRow(row, oldId) {
  return change(["rows"], function (transaction) {
    const store = transaction.objectStore("rows");
    if (oldId && oldId !== row.id) {
      store.delete([row.classId, oldId]);
    }
    store.put(row);
  });
}

export async function loadRows(classId) {
  const rows = await readAll("rows", "byClass", classId);
  return rows.sort((a, b) => a.savedAt - b.savedAt);
}

// ---------- Layouts ----------

export function saveLayout(layout) {
  return change(["layouts"], function (transaction) {
    transaction.objectStore("layouts").put(layout);
  });
}

export function deleteLayout(layoutId) {
  return change(["layouts"], function (transaction) {
    transaction.objectStore("layouts").delete(layoutId);
  });
}

export function loadLayouts() {
  return readAll("layouts");
}

// ---------- Missing students ----------

export function findMissing(students, rows) {
  const savedIds = new Set(rows.map((row) => row.id));
  return students.filter((student) => !savedIds.has(student.id));
}

// ---------- Excel and CSV ----------

// A table as a list of lines. The first line holds the headings.
export function makeTable(layout, rows) {
  const boxes = markBoxes(layout);
  const headings = ["ID", "Name", "Section"];
  for (const box of boxes) {
    headings.push(box.key === "total" ? "Total" : box.key.toUpperCase());
  }
  headings.push("Status");

  const table = [headings];
  for (const row of rows) {
    const line = [row.id, row.name, row.section];
    for (const box of boxes) {
      line.push(row.marks[box.key]);
    }
    line.push(row.status === "saved" ? "Saved" : "Needs review");
    table.push(line);
  }
  return table;
}

export function makeCsv(table) {
  const lines = table.map((line) => line.map(toCsvCell).join(","));
  // The first character tells Excel the file is UTF-8, so Bangla names show correctly.
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function toCsvCell(value) {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "number") {
    return String(value);
  }
  let text = value;
  // Excel would run text that starts with one of these as a formula.
  if (/^[=+\-@]/.test(text)) {
    text = "'" + text;
  }
  if (/[",\r\n]/.test(text)) {
    text = '"' + text.replaceAll('"', '""') + '"';
  }
  return text;
}

// XLSX comes from lib/xlsx.mini.min.js (SheetJS).
export function makeExcelFile(table, fileName) {
  const sheet = XLSX.utils.aoa_to_sheet(table);
  sheet["!cols"] = table[0].map(function (heading) {
    return { wch: heading === "Name" ? 28 : 12 };
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Marks");
  const bytes = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return new File([bytes], fileName, { type: type });
}

export function saveFileToPhone(file) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  // Give the phone time to start the download before letting go of the file.
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// Opens the phone's Share menu. If there is none, saves the file instead.
export async function shareFile(file) {
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  if (!canShare) {
    saveFileToPhone(file);
    return;
  }
  try {
    await navigator.share({ files: [file], title: file.name });
  } catch (error) {
    // AbortError only means the teacher closed the Share menu.
    if (error.name !== "AbortError") {
      saveFileToPhone(file);
    }
  }
}
