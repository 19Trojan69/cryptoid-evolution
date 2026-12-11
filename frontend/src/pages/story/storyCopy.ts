import type { Locale } from '../../locales/config';

type Copy = [skip: string, setting: string, retryAudio: string, subtitles: string];
const english: Copy = ['Skip', 'Story intros', 'Play audio', 'Subtitles'];

const labels: Partial<Record<Locale, Copy>> = {
  de: ['Überspringen', 'Story-Vorspänne', 'Ton abspielen', 'Untertitel'],
  es: ['Saltar', 'Introducciones de la historia', 'Reproducir audio', 'Subtítulos'],
  fr: ['Passer', 'Introductions de l’histoire', 'Lire l’audio', 'Sous-titres'],
  pt: ['Pular', 'Introduções da história', 'Reproduzir áudio', 'Legendas'],
  it: ['Salta', 'Introduzioni della storia', 'Riproduci audio', 'Sottotitoli'],
  pl: ['Pomiń', 'Wstępy fabularne', 'Odtwórz dźwięk', 'Napisy'],
  tr: ['Atla', 'Hikâye girişleri', 'Sesi oynat', 'Altyazılar'],
  ru: ['Пропустить', 'Сюжетные вступления', 'Включить звук', 'Субтитры'],
  hr: ['Preskoči', 'Uvodne priče', 'Reproduciraj zvuk', 'Titlovi'],
  cs: ['Přeskočit', 'Příběhové úvody', 'Přehrát zvuk', 'Titulky'],
  sk: ['Preskočiť', 'Príbehové úvody', 'Prehrať zvuk', 'Titulky'],
  hu: ['Kihagyás', 'Történetbevezetők', 'Hang lejátszása', 'Feliratok'],
  ro: ['Sari peste', 'Introduceri de poveste', 'Redă sunetul', 'Subtitrări'],
  sr: ['Прескочи', 'Уводне приче', 'Пусти звук', 'Титлови'],
  uk: ['Пропустити', 'Сюжетні вступи', 'Увімкнути звук', 'Субтитри'],
  th: ['ข้าม', 'บทนำเนื้อเรื่อง', 'เล่นเสียง', 'คำบรรยาย'],
  zh: ['跳过', '剧情序幕', '播放音频', '字幕'],
  vi: ['Bỏ qua', 'Đoạn mở đầu cốt truyện', 'Phát âm thanh', 'Phụ đề'],
};

export const storyCopy = (locale: Locale) => labels[locale] ?? english;
