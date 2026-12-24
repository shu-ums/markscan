// checks.js
// The rules on the Confirm screen. No screen code here, so it is easy to test.

const PLEASE_CHECK = "please double-check";

export function questionBoxes(layout) {
  return layout.boxes.filter((box) => /^q\d+$/.test(box.key));
}

// The fields on the Confirm screen: the questions and then the Total.
// A page without a Total box still gets a Total, which the app adds up itself.
export function markBoxes(layout) {
  const total = layout.boxes.find((box) => box.key === "total");
  return questionBoxes(layout).concat([total || { key: "total", label: "Total" }]);
}

// The highest possible total: the Total box's own maximum, or the questions added up.
export function maximumTotal(layout) {
  const questions = questionBoxes(layout);
  if (questions.length > 0) {
    return questions.reduce((sum, box) => sum + box.max, 0);
  }
  return layout.boxes.find((box) => box.key === "total").max;
}

// Turns typed text into a number, or null when it is not a plain number.
export function toMark(text) {
  const trimmed = String(text).trim();
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(trimmed)) {
    return null;
  }
  return Number(trimmed);
}

export function isInRange(mark, maximum) {
  return mark !== null && mark >= 0 && mark <= maximum;
}

export function addUp(marks) {
  const sum = marks.reduce((total, mark) => total + mark, 0);
  return Math.round(sum * 100) / 100; // avoids 0.1 + 0.2 = 0.30000000000000004
}

// Look at every mark. "texts" is like { q1: "8", total: "8" }.
// Returns the fields that need attention, like { q1: "over the maximum of 5, please double-check" }.
export function checkMarks(layout, texts) {
  const problems = {};
  const questions = questionBoxes(layout);

  for (const box of questions) {
    const problem = describeProblem(texts[box.key], box.max);
    if (problem !== "") {
      problems[box.key] = problem;
    }
  }

  const totalProblem = describeProblem(texts.total, maximumTotal(layout));
  if (totalProblem !== "") {
    problems.total = totalProblem;
  }

  // Only compare the sum when every single field is fine on its own.
  if (questions.length > 0 && Object.keys(problems).length === 0) {
    const sum = addUp(questions.map((box) => toMark(texts[box.key])));
    if (sum !== toMark(texts.total)) {
      problems.total = "does not add up (the questions make " + sum + "), please check";
    }
  }
  return problems;
}

function describeProblem(text, maximum) {
  if (String(text || "").trim() === "") {
    return "empty, " + PLEASE_CHECK;
  }
  const mark = toMark(text);
  if (mark === null) {
    return "not a number, " + PLEASE_CHECK;
  }
  if (!isInRange(mark, maximum)) {
    return "over the maximum of " + maximum + ", " + PLEASE_CHECK;
  }
  return "";
}
