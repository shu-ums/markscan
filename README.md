<div align="center">

<img src="icons/icon-192.png" width="88" alt="MarkScan icon">

# MarkScan

**Scan exam marks into Excel with your phone.**

Point the camera at the front page of an exam script. MarkScan reads the student ID and marks,<br>
checks the ID against your class list, and lets you confirm before anything is saved.

[**Open MarkScan**](https://shu-ums.github.io/markscan/) · [How to use it](#scan-a-class) · [Try it with sample files](#try-it-with-sample-files)

Free · Open source · Works offline · Student data stays on your phone

</div>

| 1. Class list | 2. Scan | 3. Check | 4. Save |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/setup.png" width="200" alt="Class list with three students"> | <img src="docs/screenshots/scan.png" width="200" alt="Camera view with a blue frame around the page"> | <img src="docs/screenshots/confirm.png" width="200" alt="Handwritten marks beside the numbers that were read"> | <img src="docs/screenshots/results.png" width="200" alt="List of students and totals"> |

<sub>The exam page and students shown here are made up. The handwritten digits come from the public MNIST samples.</sub>

It is a web page that you add to your home screen. There is nothing to install from a store and
no "unknown app" warning. The only question your phone asks is whether MarkScan may use the camera.

## Put it on your phone (one time)

1. Open [shu-ums.github.io/markscan](https://shu-ums.github.io/markscan/) in Chrome on Android.
2. Wait until the screen says "Ready. MarkScan now works without internet." (about 7 MB)
3. Tap the menu (three dots), then **Add to Home screen**.
4. Open MarkScan from your home screen.

## Scan a class

1. **Class list.** In Excel, make a sheet whose first line is `ID`, `Name`, `Section`.
   Save it as CSV, send it to your phone, and choose it in MarkScan.
2. **Exam type.**
   - **Midterm / Final** is set up for the BRAC University answer script.
     Set the number of questions and the maximum marks for each.
   - **Quiz** is for the printable page [quiz-front-page.pdf](docs/quiz-front-page.pdf). Print it at 100 percent on A4.
   - **Custom** is for any other page. Photograph a blank one and draw a box over each field.
     Your layout is kept on the phone. Use **Share** to send it to a colleague.
3. **Scan.** Lay the paper flat, hold the phone straight above it, line up the paper's edges with
   the blue frame, and tap **Capture**.
4. **Check.** Compare every number with the handwriting beside it. Amber means "please look".
   Correct anything that is wrong, then tap **Save and next**.
5. **Results.** Tap **Save Excel file to phone**. The file is in your Downloads folder.
   Send it to your PC and open it in Excel or Google Sheets.

## Good to know

- **Check every mark.** The reader handles clear handwriting well, but not every digit.
  A 4 can look like a 9. It can be wrong without showing amber. The picture beside each field is there for this.
- **Marks in red pen work best**, because the app can tell them apart from the printed table.
- **An empty Total box** is added up for you from the questions.
- **Clearing Chrome's site data deletes your saved marks.** Save the Excel file first.
- Everything stays on the phone. The app makes no connections after the first load, except that
  Chrome itself checks your own link for a newer version of MarkScan when you are online.
- When a class is finished, save the Excel file and use **Delete** on the first screen, so student
  photos do not stay on your phone.

## How well does it read?

Measured on test pages made from handwriting samples the reader had never seen:

| | Read correctly | Wrong with no amber warning |
|---|---|---|
| Marks | 825 of 880 | 3 of 880 |
| Student IDs | 71 of 80 | 1 of 80 |

Real scripts vary more than test samples, so expect it to do worse on some handwriting.
This is why nothing is saved until you confirm it.

## Try it with sample files

No exam scripts at hand? Use these two files:

1. Class list: [class-list.csv](docs/sample/class-list.csv)
2. Front page: [front-page.jpg](docs/sample/front-page.jpg)

Choose **Midterm / Final** with 3 questions. On the Scan screen tap **Use a photo instead**, choose the
front page, and make the blue frame match the edges of the page.

## For developers

Plain HTML, CSS and JavaScript. No framework and no build step.

### Host your own copy

1. Fork this repository.
2. In your fork, open **Settings**, then **Pages**. Under **Branch** choose `main`, then **Save**.
3. After a minute or two the page shows your link.

Only the app goes online. **Never upload class lists, marks or photos of real scripts to GitHub.**

### Work on the code

- Run it on a computer: `npx http-server .` and open `http://localhost:8080`.
- Run the tests (Node 22 or newer): `node --test`
- After changing any file, change `VERSION` in `service-worker.js`. Otherwise phones keep the old one.

| File | What it does |
|---|---|
| `js/app.js` | Switches screens, connects buttons |
| `js/confirm.js` | The Check and save screen |
| `js/checks.js` | Rules: range of marks, do they add up |
| `js/reader.js` | Cuts out the boxes, cleans them, reads the digits |
| `js/digit-model.js`, `lib/digit-model.bin` | The small handwriting reader, and what it learned |
| `js/camera.js` | Opens the camera, takes the photo |
| `js/guide.js` | Draws the blue frame and boxes |
| `js/roster.js` | Reads the class list, finds a student |
| `js/storage.js` | Saves on the phone, makes Excel and CSV files |
| `js/templates.js`, `template.json` | Layouts: where each box is on the page |
| `js/template-editor.js` | The screen for drawing a layout |
| `training/train.py` | How the handwriting reader was made. Not needed to use the app |
| `service-worker.js` | Makes the app work without internet |

### Software used, all open source and included in `lib/`

| Name | Version | Licence |
|---|---|---|
| [Tesseract.js](https://github.com/naptha/tesseract.js) | 7.0.0 | Apache-2.0 |
| [Tesseract.js-core](https://github.com/naptha/tesseract.js-core) | 7.0.0 | Apache-2.0 |
| English data for Tesseract (`@tesseract.js-data/eng`) | 1.0.0 | MIT package, Apache-2.0 data |
| [SheetJS Community Edition](https://sheetjs.com) | 0.18.5 | Apache-2.0 |

The handwriting reader was trained for this project on the public MNIST digits (Yann LeCun, Corinna Cortes
and Christopher Burges, shared under CC BY-SA 3.0) and on digits drawn with open fonts.

SheetJS 0.18.5 has known security problems when it *opens* files. MarkScan only uses it to *write* them.

## Contributors

| | |
|---|---|
| **[Shooms](https://github.com/shu-ums)** | Creator. Original idea, design and direction, thought up on a brain that runs on about 20 watts |
| **[Claude](https://claude.com/claude-code)** | Wrote the code with Shooms |

## Licence

[MIT](LICENSE)
