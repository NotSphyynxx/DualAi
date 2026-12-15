import { ALL_FORMATS, BlobSource, Input } from 'mediabunny';

export async function audioSeconds(sound: Blob): Promise<number> {
  using input = new Input({ source: new BlobSource(sound), formats: ALL_FORMATS });
  // Awaited here: the input is closed when this function returns.
  return await input.computeDuration();
}

/** A copy small enough to upload quickly. */
export async function smallPhoto(photo: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(photo);
  const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(
    Math.round(bitmap.width * scale),
    Math.round(bitmap.height * scale),
  );
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas');
  context.fillStyle = '#fff'; // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
}
