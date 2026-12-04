import type { RoomType } from '../types/database';

const DEFAULT_ROOM_IMAGES: Record<RoomType, string> = {
  Single: '/rooms/single.jpg',
  Double: '/rooms/double.jpg',
  Studio: '/rooms/studio.jpg',
  Quad: '/rooms/quad.jpg',
};

export function getRoomImageUrl(roomType: RoomType, imageUrl?: string | null): string {
  if (imageUrl && imageUrl.trim()) return imageUrl;
  return DEFAULT_ROOM_IMAGES[roomType] ?? '/rooms/single.jpg';
}

/** Compresses an uploaded room photo cleanly to landscape 720x450 JPEG */
export function compressRoomPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose a valid image file (JPG, PNG, or WebP).'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Room photo must be smaller than 10 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unable to process selected image.'));
      img.onload = () => {
        const targetW = 720;
        const targetH = 450;
        const targetRatio = targetW / targetH;
        const srcRatio = img.width / img.height;

        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;

        if (srcRatio > targetRatio) {
          sw = img.height * targetRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / targetRatio;
          sy = (img.height - sh) / 2;
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas not supported.'));
          return;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
