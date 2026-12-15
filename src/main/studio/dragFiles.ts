import { nativeImage, type NativeImage, type WebContents } from 'electron';

const SIZE = 96;

async function dragIcon(file: string): Promise<NativeImage> {
  const image = nativeImage.createFromPath(file);
  if (!image.isEmpty()) return image.resize({ width: SIZE });
  try {
    // Videos, on macOS and Windows.
    return await nativeImage.createThumbnailFromPath(file, { width: SIZE, height: SIZE });
  } catch {
    // Electron refuses an empty drag icon, so fall back to a plain square.
    const pixels = Buffer.alloc(SIZE * SIZE * 4, 0xc0);
    return nativeImage.createFromBitmap(pixels, { width: SIZE, height: SIZE });
  }
}

/** Starts an OS drag of real files, so they can be dropped into an AI pane or any other app. */
export async function dragFiles(contents: WebContents, files: string[]): Promise<void> {
  const [first] = files;
  if (!first) return;
  contents.startDrag({ file: first, files, icon: await dragIcon(first) });
}
