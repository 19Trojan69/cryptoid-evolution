import { restoreAudioReturnChanges } from './audioReturnReviewedChanges.mjs';
// Reconstruct the controller before the Testnet pause display. Each edit
// must match once. All earlier whole-file fingerprints still apply.
const edits = [
  {
    "before": "import { startGuardedGameLoop, type GameInterruption } from './gameLoop';",
    "after": "import { startGuardedGameLoop, type GameInterruption } from './gameLoop';\nimport { isPiHostTimeout } from './guestPiTimeout';"
  },
  {
    "before": "      probe?.lifecycle('rejection', event.reason);",
    "after": "      probe?.lifecycle('rejection', event.reason);\n      // A guest has no active Pi operation. Leave the browser event intact.\n      if (shipSaveNetwork === 'testnet' && !authenticated && !ownerDiagnostics &&\n          !adminRunRef.current && !scoreRunRef.current && isPiHostTimeout(event.reason)) return;"
  },
  {
    "before": "  }, [diagnosticContext, ownerDiagnostics, ownerResourceContext, recordOwnerResourceSnapshot]);",
    "after": "  }, [authenticated, diagnosticContext, ownerDiagnostics, ownerResourceContext, recordOwnerResourceSnapshot]);"
  },
  {
    "before": "import GameSceneBoundary from './GameSceneBoundary';",
    "after": "import GameSceneBoundary from './GameSceneBoundary';\nimport PauseHistory, { PauseCode } from './PauseHistory';"
  },
  {
    "before": "const [technicalPause, setTechnicalPause] = useState(false);",
    "after": "const [technicalPause, setTechnicalPause] = useState<false | GameInterruption>(false);"
  },
  {
    "before": "setTechnicalPause(true);",
    "after": "setTechnicalPause(reason);"
  },
  {
    "before": "{t(\"The mission was paused after a technical interruption. Try Resume to continue.\")}</p><button type=\"button\" className=\"button button-primary\" onClick={retry}>",
    "after": "{t(\"The mission was paused after a technical interruption. Try Resume to continue.\")}{shipSaveNetwork === 'testnet' && <PauseCode reason=\"render-error\" />}</p><button type=\"button\" className=\"button button-primary\" onClick={retry}>"
  },
  {
    "before": "{technicalPause && <p role=\"alert\">{t(\"The mission was paused after a technical interruption. Try Resume to continue.\")}</p>}",
    "after": "{technicalPause && <p role=\"alert\">{t(\"The mission was paused after a technical interruption. Try Resume to continue.\")}\n            {shipSaveNetwork === 'testnet' && <PauseCode reason={technicalPause} />}\n          </p>}"
  },
  {
    "before": "          }}>{t(\"Go home\")}</button>}\n        </div></div>}",
    "after": "          }}>{t(\"Go home\")}</button>}\n          {shipSaveNetwork === 'testnet' && <PauseHistory />}\n        </div></div>}"
  }
];

export function restorePauseDisplay(source) {
  source = restoreAudioReturnChanges(source);
  for (const {before, after} of edits) {
    if (source.split(after).length !== 2) throw Error('Expected one exact pause display change');
    source = source.replace(after, () => before);
  }
  return source;
}
