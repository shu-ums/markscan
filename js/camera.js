// camera.js
// Opens the rear camera and takes the picture.

import { fitFrame } from "./guide.js";

let stream = null;

export async function openCamera(video) {
  closeCamera();
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: "environment" },
      // Ask for a sharp picture: the mark boxes are small.
      width: { ideal: 2560 },
      height: { ideal: 1440 },
    },
  });
  video.srcObject = stream;
  await video.play();
}

export function closeCamera() {
  if (stream !== null) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
}

export function isCameraOpen() {
  return stream !== null && stream.getVideoTracks().every((track) => track.readyState === "live");
}

// Returns the photo, and where the guide frame sits on it in photo pixels.
// The photo includes a little space around the frame, so the boxes can be moved later.
export function takePhoto(video, stage, pageRatio) {
  // The video fills the stage and the overflow is hidden (object-fit: cover).
  // Work out which part of the video the teacher can actually see.
  const scale = Math.max(stage.clientWidth / video.videoWidth, stage.clientHeight / video.videoHeight);
  const visibleWidth = stage.clientWidth / scale;
  const visibleHeight = stage.clientHeight / scale;
  const left = (video.videoWidth - visibleWidth) / 2;
  const top = (video.videoHeight - visibleHeight) / 2;

  const photo = document.createElement("canvas");
  photo.width = Math.round(visibleWidth);
  photo.height = Math.round(visibleHeight);
  photo.getContext("2d").drawImage(
    video,
    left, top, visibleWidth, visibleHeight,
    0, 0, photo.width, photo.height
  );
  return { photo: photo, page: fitFrame(photo.width, photo.height, pageRatio) };
}

// Used when the teacher chooses a picture from the phone instead.
export async function openPhotoFile(file, pageRatio) {
  const picture = await createImageBitmap(file);
  // Very large pictures are made smaller, to save memory on older phones.
  const scale = Math.min(1, 3000 / Math.max(picture.width, picture.height));
  const photo = document.createElement("canvas");
  photo.width = Math.round(picture.width * scale);
  photo.height = Math.round(picture.height * scale);
  photo.getContext("2d").drawImage(picture, 0, 0, photo.width, photo.height);
  picture.close();
  return { photo: photo, page: fitFrame(photo.width, photo.height, pageRatio) };
}

// Cuts out only the page, about 800 pixels wide, so saved photos stay small.
export function shrinkPage(photo, page) {
  const small = document.createElement("canvas");
  small.width = Math.min(800, Math.round(page.width));
  small.height = Math.round((small.width * page.height) / page.width);
  const context = small.getContext("2d");
  context.fillStyle = "white";
  context.fillRect(0, 0, small.width, small.height);
  context.drawImage(photo, page.x, page.y, page.width, page.height, 0, 0, small.width, small.height);
  return small;
}
