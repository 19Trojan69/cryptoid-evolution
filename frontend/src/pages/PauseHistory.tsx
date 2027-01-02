import { useState } from 'react';
import { useLocale } from '../i18n';
import { readPauseHistory } from './pauseRecords';
import type { GameInterruption } from './gameLoop';
import { campaignLevel, sectorInChapter } from './sectorManager';
import './pauseHistory.css';

export function PauseCode({ reason }: { reason: GameInterruption }) {
  return <code className="pause-fault-code" dir="ltr" translate="no">{reason}</code>;
}

export default function PauseHistory() {
  const { t, locale } = useLocale();
  const [history] = useState(() => readPauseHistory());
  if (!history.length) return null;
  return <details className="pause-history">
    <summary>{t("Lokaler Bericht")}</summary>
    <ol>
      {history.map(({ at, sector, reason, error, bonus }, index) =>
        <li key={index}>
          <time dateTime={at.toISOString()}>{at.toLocaleString(locale)}</time>
          <div>{t("Level")} {campaignLevel(sector)} · {bonus ? t("Bonus round") : sectorInChapter(sector) === 10 ? t("Boss") : <>{t("Block")} {sectorInChapter(sector)}</>}</div>
          <code dir="ltr" translate="no">{reason}{error && ' · ' + error}</code>
        </li>)}
    </ol>
  </details>;
}
