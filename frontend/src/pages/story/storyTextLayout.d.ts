export function storyLabelLines(context: Pick<CanvasRenderingContext2D, 'measureText'>, text: string, spacing: number, maxWidth: number, locale?: string): string[];
export function drawStoryLabel(context: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number, maxWidth: number, lineHeight: number, locale?: string): number;
export function storyGraphemes(text: string, locale?: string): string[];
export function storyFontFamily(locale?: string): string;
export function storyCrawlPieces(text: string, locale?: string): string[];
