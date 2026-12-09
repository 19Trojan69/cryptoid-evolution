/** Paint colours have a separate context from award medals, particularly in Chinese. */
export const metallicPaintSources = Object.freeze({
  Gold: 'Gold paint',
  Silver: 'Silver paint',
  Bronze: 'Bronze paint',
} as const);
export const paintSource = (name: string) => Object.hasOwn(metallicPaintSources, name)
  ? metallicPaintSources[name as keyof typeof metallicPaintSources] : name;
