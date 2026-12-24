// digit-model.js
// A very small neural network that recognises ONE handwritten digit.
// It was trained on public samples (see the training folder) and runs right here
// in plain JavaScript. Nothing is sent anywhere.
//
// The network has four layers:
//   1. 12 small filters look for strokes,   then the picture is halved (28 -> 14)
//   2. 24 small filters look for shapes,    then the picture is halved (14 -> 7)
//   3. 96 numbers combine the shapes
//   4. 10 numbers, one score for each digit

const SIZE = 28;
const DIGIT_SIZE = 20;

let modelPromise = null;

export function loadDigitModel() {
  if (modelPromise === null) {
    modelPromise = fetchModel();
    modelPromise.catch(function () {
      modelPromise = null; // try again next time
    });
  }
  return modelPromise;
}

async function fetchModel() {
  const response = await fetch("lib/digit-model.bin");
  if (!response.ok) {
    throw new Error("digit-model.bin could not be loaded");
  }
  return splitWeights(new Float32Array(await response.arrayBuffer()));
}

// The file is one long list of numbers. Cut it into the parts of each layer.
export function splitWeights(numbers) {
  let position = 0;
  function take(count) {
    const part = numbers.subarray(position, position + count);
    position += count;
    return part;
  }
  const model = {
    filters1: take(12 * 1 * 9),
    bias1: take(12),
    filters2: take(24 * 12 * 9),
    bias2: take(24),
    weights3: take(96 * 24 * 7 * 7),
    bias3: take(96),
    weights4: take(10 * 96),
    bias4: take(10),
  };
  if (position !== numbers.length) {
    throw new Error("digit-model.bin has the wrong size");
  }
  return model;
}

// "ink" holds 1 for ink and 0 for paper, row by row.
// Returns the most likely digit and how sure the network is (0 to 1).
export function recognizeDigit(model, ink, width, height) {
  let values = normalizeDigit(ink, width, height);
  values = halve(applyFilters(values, 1, SIZE, model.filters1, model.bias1), 12, SIZE);
  values = halve(applyFilters(values, 12, 14, model.filters2, model.bias2), 24, 14);
  values = combine(values, model.weights3, model.bias3).map((value) => Math.max(0, value));
  const chances = toChances(combine(values, model.weights4, model.bias4));

  let best = 0;
  for (let digit = 1; digit < 10; digit++) {
    if (chances[digit] > chances[best]) {
      best = digit;
    }
  }
  return { digit: String(best), confidence: chances[best] };
}

// Make every digit the same size and put it in the middle, as in the training samples.
export function normalizeDigit(ink, width, height) {
  const scale = DIGIT_SIZE / Math.max(width, height);
  const newWidth = Math.max(1, Math.round(width * scale));
  const newHeight = Math.max(1, Math.round(height * scale));
  const small = shrink(ink, width, height, newWidth, newHeight);

  let total = 0;
  let sumX = 0;
  let sumY = 0;
  for (let y = 0; y < newHeight; y++) {
    for (let x = 0; x < newWidth; x++) {
      const value = small[y * newWidth + x];
      total += value;
      sumX += x * value;
      sumY += y * value;
    }
  }
  const left = keepBetween(Math.round(SIZE / 2 - sumX / total - 0.5), 0, SIZE - newWidth);
  const top = keepBetween(Math.round(SIZE / 2 - sumY / total - 0.5), 0, SIZE - newHeight);

  const result = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < newHeight; y++) {
    for (let x = 0; x < newWidth; x++) {
      result[(top + y) * SIZE + left + x] = small[y * newWidth + x];
    }
  }
  return result;
}

function keepBetween(value, lowest, highest) {
  return Math.min(highest, Math.max(lowest, value));
}

// Each new pixel is the average of the old pixels it covers.
function shrink(ink, width, height, newWidth, newHeight) {
  const result = new Float32Array(newWidth * newHeight);
  for (let y = 0; y < newHeight; y++) {
    const top = Math.floor((y * height) / newHeight);
    const bottom = Math.max(top + 1, Math.floor(((y + 1) * height) / newHeight));
    for (let x = 0; x < newWidth; x++) {
      const left = Math.floor((x * width) / newWidth);
      const right = Math.max(left + 1, Math.floor(((x + 1) * width) / newWidth));
      let sum = 0;
      for (let oldY = top; oldY < bottom; oldY++) {
        for (let oldX = left; oldX < right; oldX++) {
          sum += ink[oldY * width + oldX];
        }
      }
      result[y * newWidth + x] = sum / ((bottom - top) * (right - left));
    }
  }
  return result;
}

// Slide each 3x3 filter over the pictures. Negative results become 0.
function applyFilters(input, inputCount, size, filters, bias) {
  const filterCount = bias.length;
  const output = new Float32Array(filterCount * size * size);
  for (let f = 0; f < filterCount; f++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = bias[f];
        for (let i = 0; i < inputCount; i++) {
          for (let dy = 0; dy < 3; dy++) {
            for (let dx = 0; dx < 3; dx++) {
              const oldY = y + dy - 1;
              const oldX = x + dx - 1;
              if (oldY >= 0 && oldY < size && oldX >= 0 && oldX < size) {
                sum += input[(i * size + oldY) * size + oldX] * filters[((f * inputCount + i) * 3 + dy) * 3 + dx];
              }
            }
          }
        }
        output[(f * size + y) * size + x] = Math.max(0, sum);
      }
    }
  }
  return output;
}

// Make each picture half as big, keeping the strongest value of every 2x2 square.
function halve(input, count, size) {
  const half = size / 2;
  const output = new Float32Array(count * half * half);
  for (let i = 0; i < count; i++) {
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const corner = (i * size + 2 * y) * size + 2 * x;
        output[(i * half + y) * half + x] = Math.max(
          input[corner], input[corner + 1], input[corner + size], input[corner + size + 1]
        );
      }
    }
  }
  return output;
}

// Every output is a weighted sum of all inputs.
function combine(input, weights, bias) {
  const output = new Float32Array(bias.length);
  for (let i = 0; i < bias.length; i++) {
    let sum = bias[i];
    for (let j = 0; j < input.length; j++) {
      sum += input[j] * weights[i * input.length + j];
    }
    output[i] = sum;
  }
  return output;
}

// Turn scores into chances that add up to 1.
function toChances(scores) {
  const highest = Math.max(...scores);
  const powers = Array.from(scores, (score) => Math.exp(score - highest));
  const total = powers.reduce((sum, power) => sum + power, 0);
  return powers.map((power) => power / total);
}
