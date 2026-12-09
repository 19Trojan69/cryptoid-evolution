export const storyGraphemes = (text, locale) => typeof Intl.Segmenter === 'function'
  ? [...new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(text)].map(part => part.segment)
  : [text];
const graphemes = storyGraphemes;
const words = (text, locale) => typeof Intl.Segmenter === 'function'
  ? [...new Intl.Segmenter(locale, { granularity: 'word' }).segment(text)].map(part => part.segment)
  : text.split(/(\s+)/);

export const storyFontFamily = locale => /^th(?:-|$)/.test(locale ?? '') ? '"Noto Sans Thai", sans-serif'
  : /^zh(?:-|$)/.test(locale ?? '') ? '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
    : 'Barlow, Arial, sans-serif';

/** Preserve shaped Thai words and combining marks during the distant vortex effect. */
export const storyCrawlPieces = (text, locale) => /^(th|zh)(-|$)/.test(locale ?? '') ? words(text, locale) : graphemes(text, locale);

/** Localized labels wrap by words and never split Thai or Vietnamese combining marks. */
export function storyLabelLines(ctx, text, spacing, maxWidth, locale = 'en') {
  const complex = /^(th|zh)(-|$)/.test(locale);
  const width = value => complex ? ctx.measureText(value).width
    : graphemes(value, locale).reduce((sum, part) => sum + ctx.measureText(part).width, 0)
      + Math.max(0, graphemes(value, locale).length - 1) * spacing;
  const lines = [];
  let current = '';
  for (const word of words(text, locale)) {
    if (!current || width(current + word) <= maxWidth) current += word;
    else { lines.push(current.trim()); current = word.trimStart(); }
    if (width(current) > maxWidth) {
      let segment = '';
      for (const part of graphemes(current, locale)) {
        if (segment && width(segment + part) > maxWidth) { lines.push(segment); segment = part; }
        else segment += part;
      }
      current = segment;
    }
  }
  if (current.trim()) lines.push(current.trim());
  return lines;
}

export function drawStoryLabel(ctx, text, x, y, spacing, maxWidth, lineHeight, locale = 'en') {
  const lines = storyLabelLines(ctx, text, spacing, maxWidth, locale);
  for (const [index, line] of lines.entries()) {
    const baseline = y + (index - (lines.length - 1) / 2) * lineHeight;
    if (/^(th|zh)(-|$)/.test(locale) || typeof Intl.Segmenter !== 'function') {
      // Preserve font shaping for complex scripts and browsers without segmentation support.
      ctx.textAlign = 'center';
      ctx.fillText(line, x, baseline, maxWidth);
    } else {
      const clusters = graphemes(line, locale), widths = clusters.map(part => ctx.measureText(part).width);
      let left = x - (widths.reduce((a, b) => a + b, 0) + (clusters.length - 1) * spacing) / 2;
      ctx.textAlign = 'left';
      for (let i = 0; i < clusters.length; i++) {
        ctx.fillText(clusters[i], left, baseline);
        left += widths[i] + spacing;
      }
    }
  }
  return lines.length;
}
