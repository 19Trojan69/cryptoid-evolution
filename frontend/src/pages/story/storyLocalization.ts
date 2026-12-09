import type { StorySubtitles } from './storyCaptions';
import type { StoryScene } from './storyScenes';
import type { StoryPresentation, StoryTiming } from './cinematic.js';

/** A failed or partial language chunk must never be treated as a translated scene. */
export function isValidSceneSubtitles(value: unknown, scene: StoryScene, count: number): value is StorySubtitles {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const captions = (value as Record<string, unknown>)[scene];
  return Array.isArray(captions) && captions.length === count
    && captions.every(line => typeof line === 'string' && line.trim().length > 0);
}

/** Reuse complete translated captions without modifying the recorded narration clock. */
export function localizedStoryCrawl(
  cues: readonly { start: number; end: number }[],
  translations: readonly string[] | undefined,
  timing: StoryTiming,
): NonNullable<StoryPresentation['crawl']> {
  if (!translations || translations.length !== cues.length
    || translations.some(text => typeof text !== 'string' || !text.trim())) return [];
  return cues.map((cue, index) => ({
    text: translations[index], start: cue.start, end: cue.end,
    kind: timing.groups.find(group => group.words.some(word => word.start === cue.start))?.kind ?? 'story',
  }));
}
