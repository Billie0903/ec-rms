import { z } from 'zod';
import { optionalText } from './common.js';

// Keep in sync with client/src/validation/photo.js
export const CAPTION_MAX = 500;

export const captionSchema = z.object({ caption: optionalText(CAPTION_MAX) });
