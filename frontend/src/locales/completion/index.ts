import type { SupportedLocale } from '../config.ts';
import en from './en.json' with { type: 'json' };
import de from './de.json' with { type: 'json' };
import es from './es.json' with { type: 'json' };
import fr from './fr.json' with { type: 'json' };
import pt from './pt.json' with { type: 'json' };
import it from './it.json' with { type: 'json' };
import pl from './pl.json' with { type: 'json' };
import tr from './tr.json' with { type: 'json' };
import ru from './ru.json' with { type: 'json' };
import hr from './hr.json' with { type: 'json' };
import cs from './cs.json' with { type: 'json' };
import sk from './sk.json' with { type: 'json' };
import hu from './hu.json' with { type: 'json' };
import ro from './ro.json' with { type: 'json' };
import sr from './sr.json' with { type: 'json' };
import uk from './uk.json' with { type: 'json' };
import th from './th.json' with { type: 'json' };
import zh from './zh.json' with { type: 'json' };
import vi from './vi.json' with { type: 'json' };

/** Authored completion packs, merged after legacy catalogs. */
export const completionTranslations: Record<SupportedLocale, Record<string, string>> = { en, de, es, fr, pt, it, pl, tr, ru, hr, cs, sk, hu, ro, sr, uk, th, zh, vi };
