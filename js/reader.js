// reader.js
// Turns one box on the photo into a number.
// Only this file and digit-model.js know about reading digits from a picture.
//
// The steps for each box:
//   1. Cut the box out of the photo, with a small margin around it.
//   2. Find the ink. Red pen is looked for first, because most marks are red
//      and the printed table lines are not.
//   3. Remove printed lines, and ink that belongs to a neighbouring box.
//   4. Read the digits one by one with our small handwriting reader (digit-model.js).
//      Tesseract reads the same picture as a second opinion.

import { loadDigitModel, recognizeDigit } from "./digit-model.js";

const BOX_HEIGHT = 100;            // every box is resized to this height before cleaning
const MARGIN_OF_PAGE = 0.03;       // margin around a box: 3 percent of the page
const MAX_MARGIN_OF_BOX = 0.4;     // but never more than 40 percent of the box height
const SURE_HANDWRITING = 80;        // out of 100. Below this we ask the teacher to check
const SURE_TESSERACT = 85;

let workerPromise = null;

// Start Tesseract once and keep it. It runs on a background thread,
// so the screen never freezes. All its files are in our own lib folder.
export function startReader() {
  if (workerPromise === null) {
    workerPromise = createDigitWorker();
    // If starting fails, forget it, so the next scan can try again.
    workerPromise.catch(function () {
      workerPromise = null;
    });
  }
  return workerPromise;
}

async function createDigitWorker() {
  const libFolder = new URL("lib/", document.baseURI).href;
  const onlyNewEngine = 1;
  return Tesseract.createWorker("eng", onlyNewEngine, {
    workerPath: libFolder + "worker.min.js",
    corePath: libFolder + "tesseract-core-simd-lstm.wasm.js",
    langPath: libFolder,
    workerBlobURL: false,
    cacheMethod: "none", // our service worker already keeps these files
  });
}

// Read every box of a layout.
// "page" says where the paper is on the photo, in pixels: { x, y, width, height }.
export async function readPage(photo, page, layout) {
  const results = {};
  for (const box of layout.boxes) {
    results[box.key] = await readBox(photo, page, box);
  }
  return results;
}

export async function readBox(photo, page, box) {
  const crop = cropBox(photo, page, box.rect);
  const result = {
    text: "",
    confidence: 0,
    blank: false,
    unsure: true,
    cropImage: crop.canvas.toDataURL("image/jpeg", 0.8),
  };

  const isMark = box.key !== "id" && box.key !== "section";
  const blobs = findInk(crop, isMark);
  if (blobs.length === 0) {
    result.blank = true;
    return result;
  }

  const model = await loadDigitModel();
  const handwriting = readDigits(model, blobs, crop.canvas.width, isMark);
  const tesseract = await readWithTesseract(drawBlobs(blobs, crop.canvas.width), isMark);
  return { ...result, ...chooseReading(handwriting, tesseract) };
}

async function readWithTesseract(picture, isMark) {
  const worker = await startReader();
  await worker.setParameters({
    tessedit_pageseg_mode: "7", // 7 means "one line of text"
    tessedit_char_whitelist: isMark ? "0123456789." : "0123456789",
  });
  const answer = await worker.recognize(picture);
  return { text: tidyNumber(answer.data.text, isMark), confidence: answer.data.confidence };
}

// Two readers look at every box. The digit reader is much better at handwriting,
// Tesseract is better at some printed digits.
export function chooseReading(handwriting, tesseract) {
  const isSure = handwriting.confidence >= SURE_HANDWRITING && !handwriting.looksOdd;
  if (isSure) {
    return { text: handwriting.text, confidence: handwriting.confidence, unsure: false };
  }
  // Not sure, so the teacher must look, even when both readers say the same:
  // our tests showed they sometimes make the same mistake.
  // Fill in the more likely answer.
  if (tesseract.confidence >= SURE_TESSERACT) {
    return { text: tesseract.text, confidence: tesseract.confidence, unsure: true };
  }
  return { text: handwriting.text, confidence: handwriting.confidence, unsure: true };
}

// Tesseract may add spaces, or a dot at the start or end.
export function tidyNumber(text, isMark) {
  const digitsOnly = text.replace(/[^0-9.]/g, "");
  if (!isMark) {
    return digitsOnly.replace(/\./g, "");
  }
  return digitsOnly.replace(/^\.+/, "").replace(/\.+$/, "");
}

// ---------- Step 1: cut out the box ----------

function cropBox(photo, page, rect) {
  const left = page.x + rect[0] * page.width;
  const top = page.y + rect[1] * page.height;
  const width = (rect[2] - rect[0]) * page.width;
  const height = (rect[3] - rect[1]) * page.height;
  const margin = Math.min(MARGIN_OF_PAGE * page.width, MAX_MARGIN_OF_BOX * height);

  const scale = BOX_HEIGHT / height;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((width + 2 * margin) * scale);
  canvas.height = Math.round((height + 2 * margin) * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.imageSmoothingQuality = "high";
  // White first, in case the box reaches past the edge of the photo.
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(
    photo,
    left - margin, top - margin, width + 2 * margin, height + 2 * margin,
    0, 0, canvas.width, canvas.height
  );
  return { canvas: canvas, margin: Math.round(margin * scale) };
}

// ---------- Steps 2 and 3: keep only the handwriting ----------

// Returns the blobs of ink. The list is empty when nothing was written.
function findInk(crop, isMark) {
  const width = crop.canvas.width;
  const height = crop.canvas.height;
  const pixels = crop.canvas.getContext("2d").getImageData(0, 0, width, height).data;

  if (isMark) {
    const redInk = findRedInk(pixels, width, height);
    const redBlobs = keepBlobsInsideBox(redInk, width, height, crop.margin);
    if (redBlobs.length > 0) {
      return redBlobs;
    }
  }

  const darkInk = findDarkInk(pixels, width, height);
  removeLines(darkInk, width, height);
  return keepBlobsInsideBox(darkInk, width, height, crop.margin);
}

// A pixel is red ink when it is clearly redder than the paper around it.
function findRedInk(pixels, width, height) {
  const redness = new Float32Array(width * height);
  let sum = 0;
  for (let i = 0; i < redness.length; i++) {
    const red = pixels[i * 4];
    const green = pixels[i * 4 + 1];
    const blue = pixels[i * 4 + 2];
    redness[i] = red - (green + blue) / 2;
    sum += redness[i];
  }
  const average = sum / redness.length;

  const ink = new Uint8Array(width * height);
  for (let i = 0; i < ink.length; i++) {
    ink[i] = redness[i] > average + 22 ? 1 : 0;
  }
  return ink;
}

// A pixel is dark ink when it is darker than the average of its surroundings.
// Comparing with the surroundings copes with shadows on the paper.
function findDarkInk(pixels, width, height) {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.3 * pixels[i * 4] + 0.59 * pixels[i * 4 + 1] + 0.11 * pixels[i * 4 + 2];
  }
  const average = averageAround(gray, width, height, 30);

  const ink = new Uint8Array(width * height);
  for (let i = 0; i < ink.length; i++) {
    ink[i] = gray[i] < average[i] * 0.82 ? 1 : 0;
  }
  return ink;
}

// For each pixel: the average of the square of pixels around it.
// "sums" holds running totals, which makes each average quick to work out.
function averageAround(values, width, height, radius) {
  const rowLength = width + 1;
  const sums = new Float64Array(rowLength * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    for (let x = 0; x < width; x++) {
      rowSum += values[y * width + x];
      sums[(y + 1) * rowLength + x + 1] = sums[y * rowLength + x + 1] + rowSum;
    }
  }

  const result = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width, x + radius + 1);
      const total =
        sums[bottom * rowLength + right] - sums[top * rowLength + right] -
        sums[bottom * rowLength + left] + sums[top * rowLength + left];
      result[y * width + x] = total / ((bottom - top) * (right - left));
    }
  }
  return result;
}

// Printed lines are long and thin. Handwriting never runs that far in one direction.
function removeLines(ink, width, height) {
  const longRun = Math.round(BOX_HEIGHT * 0.8);
  const lineThickness = Math.round(BOX_HEIGHT * 0.14);
  const horizontal = findLinePixels(ink, width, height, 1, width, longRun, lineThickness);
  const vertical = findLinePixels(ink, width, height, width, 1, longRun, lineThickness);
  for (let i = 0; i < ink.length; i++) {
    if (horizontal[i] === 1 || vertical[i] === 1) {
      ink[i] = 0;
    }
  }
}

// "along" is the step to the next pixel in the direction of the line,
// "across" is the step sideways. For a horizontal line: along = 1, across = width.
function findLinePixels(ink, width, height, along, across, longRun, lineThickness) {
  const isHorizontal = along === 1;
  const lineCount = isHorizontal ? height : width;
  const lineLength = isHorizontal ? width : height;
  const found = new Uint8Array(ink.length);

  for (let line = 0; line < lineCount; line++) {
    let runStart = 0;
    for (let position = 0; position <= lineLength; position++) {
      const index = line * across + position * along;
      const isInk = position < lineLength && ink[index] === 1;
      if (isInk) {
        continue;
      }
      if (position - runStart >= longRun) {
        for (let p = runStart; p < position; p++) {
          const pixel = line * across + p * along;
          // Where a digit crosses the line the ink is thick. Keep it there.
          if (thicknessAt(ink, pixel, line, lineCount, across) <= lineThickness) {
            found[pixel] = 1;
          }
        }
      }
      runStart = position + 1;
    }
  }
  return found;
}

function thicknessAt(ink, pixel, line, lineCount, across) {
  let thickness = 1;
  for (let k = 1; line - k >= 0 && ink[pixel - k * across] === 1; k++) {
    thickness++;
  }
  for (let k = 1; line + k < lineCount && ink[pixel + k * across] === 1; k++) {
    thickness++;
  }
  return thickness;
}

// A blob is a group of ink pixels that touch each other: a digit, a dot, a speck.
// Keep a blob when its middle is inside the box. This drops ink from the rows
// above and below, but keeps a digit that sticks out a little.
function keepBlobsInsideBox(ink, width, height, margin) {
  const kept = [];
  for (const blob of findBlobs(ink, width, height)) {
    const middleX = (blob.left + blob.right) / 2;
    const middleY = (blob.top + blob.bottom) / 2;
    const isInside =
      middleX > margin && middleX < width - margin &&
      middleY > margin && middleY < height - margin;
    const isSpeck = blob.pixels.length < 25;
    const isLeftoverLine =
      blob.right - blob.left > BOX_HEIGHT && blob.bottom - blob.top < BOX_HEIGHT * 0.15;
    // Scraps of a printed line are only 1 or 2 pixels thick. Pen strokes are thicker.
    const longestSide = Math.max(blob.right - blob.left, blob.bottom - blob.top) + 1;
    const isThinScrap = blob.pixels.length / longestSide < 3;
    if (isInside && !isSpeck && !isLeftoverLine && !isThinScrap) {
      kept.push(blob);
    }
  }

  // Dots alone are dirt, not a number: at least one blob must be as tall as a digit.
  const hasDigit = kept.some(function (blob) {
    return blob.bottom - blob.top > BOX_HEIGHT * 0.25;
  });
  return hasDigit ? kept : [];
}

function findBlobs(ink, width, height) {
  const seen = new Uint8Array(ink.length);
  const blobs = [];
  for (let start = 0; start < ink.length; start++) {
    if (ink[start] === 0 || seen[start] === 1) {
      continue;
    }
    const blob = { pixels: [], left: width, right: 0, top: height, bottom: 0 };
    const waiting = [start];
    seen[start] = 1;
    while (waiting.length > 0) {
      const pixel = waiting.pop();
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      blob.pixels.push(pixel);
      blob.left = Math.min(blob.left, x);
      blob.right = Math.max(blob.right, x);
      blob.top = Math.min(blob.top, y);
      blob.bottom = Math.max(blob.bottom, y);
      // Look at the 8 neighbours.
      for (let nextY = Math.max(0, y - 1); nextY <= Math.min(height - 1, y + 1); nextY++) {
        for (let nextX = Math.max(0, x - 1); nextX <= Math.min(width - 1, x + 1); nextX++) {
          const next = nextY * width + nextX;
          if (ink[next] === 1 && seen[next] === 0) {
            seen[next] = 1;
            waiting.push(next);
          }
        }
      }
    }
    blobs.push(blob);
  }
  return blobs;
}

// Draw the kept ink in black on white, with an empty border around it.
export function drawBlobs(blobs, sourceWidth) {
  const left = Math.min(...blobs.map((blob) => blob.left));
  const right = Math.max(...blobs.map((blob) => blob.right));
  const top = Math.min(...blobs.map((blob) => blob.top));
  const bottom = Math.max(...blobs.map((blob) => blob.bottom));

  const exact = document.createElement("canvas");
  exact.width = right - left + 1;
  exact.height = bottom - top + 1;
  const exactContext = exact.getContext("2d");
  exactContext.fillStyle = "white";
  exactContext.fillRect(0, 0, exact.width, exact.height);
  exactContext.fillStyle = "black";
  for (const blob of blobs) {
    for (const pixel of blob.pixels) {
      exactContext.fillRect((pixel % sourceWidth) - left, Math.floor(pixel / sourceWidth) - top, 1, 1);
    }
  }

  // Tesseract reads best when digits are about 40 pixels tall.
  const scale = 40 / exact.height;
  const border = 20;
  const result = document.createElement("canvas");
  result.width = Math.round(exact.width * scale) + 2 * border;
  result.height = 40 + 2 * border;
  const context = result.getContext("2d");
  context.fillStyle = "white";
  context.fillRect(0, 0, result.width, result.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(exact, border, border, exact.width * scale, 40);
  return result;
}

// ---------- Step 4: read digit by digit ----------

// Sort the blobs into digits and decimal dots, from left to right.
// A digit may be written in two strokes, like a 5 with a loose top line,
// so blobs that are above each other are joined into one digit.
export function groupBlobs(blobs) {
  const top = Math.min(...blobs.map((blob) => blob.top));
  const bottom = Math.max(...blobs.map((blob) => blob.bottom));
  const fullHeight = bottom - top + 1;

  const characters = [];
  const dots = [];
  for (const blob of [...blobs].sort((a, b) => a.left - b.left)) {
    const isSmall =
      blob.bottom - blob.top < fullHeight * 0.3 && blob.right - blob.left < fullHeight * 0.35;
    const isLow = (blob.top + blob.bottom) / 2 > top + fullHeight * 0.45;
    if (isSmall && isLow) {
      dots.push({ ...blob, isDot: true });
      continue;
    }
    const previous = characters[characters.length - 1];
    if (previous && overlapSideways(previous, blob) > 0.5) {
      joinBlobs(previous, blob);
    } else {
      characters.push({ ...blob, isDot: false });
    }
  }

  // A dot counts only when there is a digit on both sides. Otherwise it is dirt.
  const middle = (blob) => (blob.left + blob.right) / 2;
  const realDots = dots.filter(function (dot) {
    const hasDigitBefore = characters.some((digit) => middle(digit) < middle(dot));
    const hasDigitAfter = characters.some((digit) => middle(digit) > middle(dot));
    return hasDigitBefore && hasDigitAfter;
  });
  return characters.concat(realDots).sort((a, b) => middle(a) - middle(b));
}

// How much of the narrower blob is above or below the other one (0 to 1).
function overlapSideways(first, second) {
  const shared = Math.min(first.right, second.right) - Math.max(first.left, second.left) + 1;
  const narrower = Math.min(first.right - first.left, second.right - second.left) + 1;
  return shared / narrower;
}

function joinBlobs(target, extra) {
  target.pixels = target.pixels.concat(extra.pixels);
  target.left = Math.min(target.left, extra.left);
  target.right = Math.max(target.right, extra.right);
  target.top = Math.min(target.top, extra.top);
  target.bottom = Math.max(target.bottom, extra.bottom);
}

// Returns the text, how sure we are (0 to 100), and whether something looks odd.
export function readDigits(model, blobs, sourceWidth, isMark) {
  let text = "";
  let lowest = 1;
  let looksOdd = false;
  for (const character of groupBlobs(blobs)) {
    if (character.isDot) {
      looksOdd = looksOdd || text.includes(".");
      if (isMark && !text.includes(".")) {
        text += ".";
      }
      continue;
    }
    const width = character.right - character.left + 1;
    const height = character.bottom - character.top + 1;
    // Very wide ink is usually two digits that touch.
    looksOdd = looksOdd || width > height * 1.3;
    const ink = new Uint8Array(width * height);
    for (const pixel of character.pixels) {
      const x = (pixel % sourceWidth) - character.left;
      const y = Math.floor(pixel / sourceWidth) - character.top;
      ink[y * width + x] = 1;
    }
    const answer = recognizeDigit(model, ink, width, height);
    text += answer.digit;
    lowest = Math.min(lowest, answer.confidence);
  }
  return { text: text, confidence: lowest * 100, looksOdd: looksOdd };
}

// Used by the tests and measurements.
export function findInkForTest(photo, page, box) {
  const crop = cropBox(photo, page, box.rect);
  return { blobs: findInk(crop, box.key !== "id"), width: crop.canvas.width };
}
