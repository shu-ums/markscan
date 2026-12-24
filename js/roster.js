// roster.js
// Reads the class list (a .csv file) and finds students in it.

// Turn the text of a CSV file into a list of students.
// Throws an Error with a friendly message when the file cannot be used.
export function parseRoster(csvText) {
  const lines = splitCsv(csvText);
  if (lines.length === 0) {
    throw new Error("This file is empty. Please choose your class list.");
  }

  const headings = lines[0].map(function (heading) {
    return heading.trim().toLowerCase();
  });
  const idColumn = findColumn(headings, ["id", "student id", "studentid", "student_id"]);
  const nameColumn = findColumn(headings, ["name", "student name", "full name"]);
  const sectionColumn = findColumn(headings, ["section", "sec"]);
  if (idColumn === -1 || nameColumn === -1 || sectionColumn === -1) {
    throw new Error("The first line of the file should be: ID, Name, Section.");
  }

  const students = [];
  const seenIds = new Set();
  for (const line of lines.slice(1)) {
    const id = cleanId(line[idColumn]);
    if (id === "") {
      continue;
    }
    // Excel sometimes turns long IDs into 2.42E+07, which loses digits.
    if (/^\d+(\.\d+)?e\+?\d+$/i.test(id)) {
      throw new Error(
        "Excel has shortened the IDs (for example " + id + "). " +
        "Format the ID column as Number with no decimals, then save the file again."
      );
    }
    if (seenIds.has(id)) {
      throw new Error("The ID " + id + " is in the list twice. Please fix the file and try again.");
    }
    seenIds.add(id);
    students.push({
      id: id,
      name: (line[nameColumn] || "").trim(),
      section: (line[sectionColumn] || "").trim(),
    });
  }

  if (students.length === 0) {
    throw new Error("No students were found in this file.");
  }
  return students;
}

function findColumn(headings, acceptedNames) {
  return headings.findIndex(function (heading) {
    return acceptedNames.includes(heading);
  });
}

function cleanId(value) {
  return (value || "").replace(/\s/g, "");
}

// Split CSV text into lines of cells. Handles "quoted, cells" and
// the semicolons or tabs that some versions of Excel use.
export function splitCsv(csvText) {
  const text = csvText.replace(/^\uFEFF/, ""); // Excel adds this invisible mark
  const separator = guessSeparator(text);
  const lines = [];
  let line = [];
  let cell = "";
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const letter = text[i];
    if (insideQuotes) {
      if (letter === '"' && text[i + 1] === '"') {
        cell += '"'; // two quotes in a row mean one real quote
        i++;
      } else if (letter === '"') {
        insideQuotes = false;
      } else {
        cell += letter;
      }
    } else if (letter === '"') {
      insideQuotes = true;
    } else if (letter === separator) {
      line.push(cell);
      cell = "";
    } else if (letter === "\n" || letter === "\r") {
      line.push(cell);
      lines.push(line);
      line = [];
      cell = "";
    } else {
      cell += letter;
    }
  }
  line.push(cell);
  lines.push(line);

  // Drop empty lines.
  return lines.filter(function (cells) {
    return cells.some((value) => value.trim() !== "");
  });
}

function guessSeparator(text) {
  const firstLine = text.split(/[\r\n]/)[0];
  for (const separator of [";", "\t"]) {
    if (firstLine.includes(separator) && !firstLine.includes(",")) {
      return separator;
    }
  }
  return ",";
}

// Returns the student, or null when the ID is not in the class list.
export function findStudent(students, id) {
  const wanted = cleanId(id);
  const found = students.find((student) => student.id === wanted);
  return found || null;
}

// The students whose ID is nearly the same as the one read from the page.
// A 4 is easily misread as a 9, so this offers the teacher a one-tap fix.
export function findCloseStudents(students, id) {
  const wanted = cleanId(id);
  if (wanted.length < 4) {
    return [];
  }
  const close = [];
  for (const student of students) {
    const distance = countDifferences(student.id, wanted);
    if (distance <= 2) {
      close.push({ student: student, distance: distance });
    }
  }
  close.sort((a, b) => a.distance - b.distance);
  return close.slice(0, 3).map((item) => item.student);
}

// How many digits must be changed, added or removed to turn one ID into the other.
export function countDifferences(first, second) {
  let previousRow = [];
  for (let j = 0; j <= second.length; j++) {
    previousRow.push(j);
  }
  for (let i = 1; i <= first.length; i++) {
    const row = [i];
    for (let j = 1; j <= second.length; j++) {
      const change = first[i - 1] === second[j - 1] ? 0 : 1;
      row.push(Math.min(previousRow[j - 1] + change, previousRow[j] + 1, row[j - 1] + 1));
    }
    previousRow = row;
  }
  return previousRow[second.length];
}
