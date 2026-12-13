import directoryJson from '../data/directory.patna.json';
import stepsJson from '../data/steps.json';
import type { DirectoryEntry, Step } from './types.js';

/** Hand-verified contacts. Every entry carries its official source and check date. */
export const DIRECTORY = directoryJson as DirectoryEntry[];

/** Safety steps adapted verbatim from official sources. */
export const STEPS = stepsJson as Step[];
