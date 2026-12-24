import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRoster, findStudent, findCloseStudents, countDifferences } from "../js/roster.js";

const GOOD_FILE = "ID,Name,Section\n20210001,Rahim Uddin,3\n20210002,\"Jahan, Nusrat\",3\n";

test("reads students from a normal file", function () {
  const students = parseRoster(GOOD_FILE);
  assert.equal(students.length, 2);
  assert.deepEqual(students[1], { id: "20210002", name: "Jahan, Nusrat", section: "3" });
});

test("reads files saved by Excel: BOM, Windows line ends, semicolons, other headings", function () {
  const students = parseRoster("\uFEFFStudent ID;Name;SEC\r\n0012;Sadia;1\r\n\r\n");
  assert.deepEqual(students, [{ id: "0012", name: "Sadia", section: "1" }]);
});

test("explains what is wrong with a bad file", function () {
  assert.throws(() => parseRoster(""), /empty/);
  assert.throws(() => parseRoster("A,B\n1,2"), /ID, Name, Section/);
  assert.throws(() => parseRoster("ID,Name,Section\n"), /No students/);
  assert.throws(() => parseRoster("ID,Name,Section\n1,A,1\n1,B,1"), /twice/);
  assert.throws(() => parseRoster("ID,Name,Section\n2.42E+07,A,1"), /shortened/);
});

test("finds a student by ID", function () {
  const students = parseRoster(GOOD_FILE);
  assert.equal(findStudent(students, " 20210001 ").name, "Rahim Uddin");
  assert.equal(findStudent(students, "99999999"), null);
  assert.equal(findStudent(students, ""), null);
});

test("suggests students with a nearly equal ID, closest first", function () {
  const students = parseRoster("ID,Name,Section\n20214446,A,1\n20219946,B,1\n55555555,C,1");
  const names = findCloseStudents(students, "20219446").map((student) => student.name);
  assert.deepEqual(names, ["A", "B"]);
  assert.deepEqual(findCloseStudents(students, "20"), []);
  assert.equal(countDifferences("123", "1234"), 1);
});
