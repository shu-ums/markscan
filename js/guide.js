// guide.js
// Draws the page frame with the layout's boxes in it.
// The same drawing is used on the Scan, Line up and Confirm screens.

export function drawBoxes(frame, layout) {
  frame.replaceChildren();
  for (const box of layout.boxes) {
    const outline = document.createElement("div");
    outline.className = "guide-box";
    placeBox(outline, box.rect);
    const label = document.createElement("span");
    label.textContent = shortLabel(box.key);
    outline.append(label);
    frame.append(outline);
  }
}

// Percentages keep the box in the right spot at any screen size.
export function placeBox(element, rect) {
  const [left, top, right, bottom] = rect;
  element.style.left = left * 100 + "%";
  element.style.top = top * 100 + "%";
  element.style.width = (right - left) * 100 + "%";
  element.style.height = (bottom - top) * 100 + "%";
}

export function shortLabel(key) {
  if (key === "id") {
    return "ID";
  }
  if (key === "section") {
    return "Sec";
  }
  if (key === "total") {
    return "Total";
  }
  return key.toUpperCase();
}

// The biggest frame with the page's shape that fits in the space, with some room around it.
export function fitFrame(spaceWidth, spaceHeight, pageRatio) {
  const roomAround = 0.92;
  let width = spaceWidth * roomAround;
  let height = width * pageRatio;
  if (height > spaceHeight * roomAround) {
    height = spaceHeight * roomAround;
    width = height / pageRatio;
  }
  return {
    x: (spaceWidth - width) / 2,
    y: (spaceHeight - height) / 2,
    width: width,
    height: height,
  };
}
