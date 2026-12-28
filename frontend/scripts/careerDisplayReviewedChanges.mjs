// Only invert the reviewed display fragments. All prior gameplay fingerprints
// and their mutation checks still run against the exact published controller.
const edits = [
    {"before": "readPreference, reportStorageFailure, savePreference", "after": "readPreference, reportStorageFailure, savePreference, storageLimited"},
    {"before": " : t('Your current mission will end. Your records will be saved locally.')", "after": " : storageLimited() ? t(\"Local saving is limited. Allow site storage or free up space without deleting game data.\") : t('Your current mission will end. Your records will be saved locally.')"},
    {"before": "setAutoReload(parseAutoReload(localStorage.getItem(autoReloadKey", "after": "setAutoReload(parseAutoReload(readPreference(autoReloadKey"},
    {"before": "const reloadPreferences = parseAutoReload(localStorage.getItem(autoReloadKey", "after": "const reloadPreferences = parseAutoReload(readPreference(autoReloadKey"},
    {"before": "      .then(() => setScoreSync(\"saved\"))\n      .catch(() => setScoreSync(\"failed\"));", "after": "      .then(() => { if (stateRef.current === state) setScoreSync(\"saved\"); })\n      .catch(() => { if (stateRef.current === state) setScoreSync(\"failed\"); });"},
    {"before": "saveQueueRef.current?.archive(); saveQueueReadyRef.current = true;", "after": "if (!saveQueueRef.current?.archive()) { reportStorageFailure(); setStartError(\"Save failed. Please retry.\"); return; } saveQueueReadyRef.current = true;"},
    {"before": "  useModalNavigation(homePrompt ? \"leave\" : weaponMenuOpen ? \"weapons\" : pauseVisible ? \"pause\" : null, () => {", "after": "  // A failed server submission can only survive navigation if this exact\n  // score is still backed up. Otherwise keep the retry and its queue alive.\n  const holdResult = accountRun && (scoreSync === \"saving\" || scoreSync === \"failed\")\n    && !saveQueueRef.current?.hasDurableScore();\n  useModalNavigation(holdResult ? \"unsaved-result\" : homePrompt ? \"leave\" : weaponMenuOpen ? \"weapons\" : pauseVisible ? \"pause\" : null, () => {\n    if (holdResult) return;"},
    {"before": "className=\"game-control home-control\" type=\"button\" disabled={weaponBusy", "after": "className=\"game-control home-control\" type=\"button\" disabled={holdResult || weaponBusy"},
    {"before": "scoreSync === \"saved\" ? t(\"Game saved.\") : t(\"Save not confirmed. Pending data will be retried.\")", "after": "scoreSync === \"saved\" ? t(\"Game saved.\") : holdResult ? t(\"Save not confirmed. Check your connection and sign-in.\") : t(\"Save not confirmed. Pending data will be retried.\")"},
    {"before": "type=\"button\" onClick={restart}>{t(\"Play Again\")}", "after": "type=\"button\" disabled={holdResult} onClick={restart}>{t(\"Play Again\")}"},
    {"before": "type=\"button\" onClick={goHome}>{t('Home')}", "after": "type=\"button\" disabled={holdResult} onClick={goHome}>{t('Home')}"},
    {"before": "      void saveQueueRef.current?.recover().then(() => { setScoreSync(\"saved\"); setSaveNotice(\"Game saved.\"); }).catch(() => setScoreSync(\"failed\"));", "after": "      pendingScoreRef.current = saveQueueRef.current?.recover().then(() => {\n        setScoreSync(\"saved\"); setSaveNotice(\"Game saved.\");\n      }).catch(() => setScoreSync(\"failed\")) ?? null;"},
  // Storage failure handling is reversed exactly before checking the earlier controller.
  {"before": "import { combatCryptoid,", "after": "import { readPreference, reportStorageFailure, savePreference } from \"../lib/browserStorage.ts\";\nimport { combatCryptoid,"},
  {"before": "localStorage.getItem(MUSIC_STORAGE_KEY)", "after": "readPreference(MUSIC_STORAGE_KEY)"},
  {"before": "localStorage.setItem(EFFECTS_VOLUME_KEY,", "after": "savePreference(EFFECTS_VOLUME_KEY,"},
  {"before": "localStorage.setItem(MUSIC_VOLUME_KEY,", "after": "savePreference(MUSIC_VOLUME_KEY,"},
  {"before": "const readRecord = (key: string) => Number(window.localStorage.getItem(key) || 0);\n\nconst saveRecords = (state: GameState) => {\n  window.localStorage.setItem(BEST_SCORE_KEY, String(Math.max(readRecord(BEST_SCORE_KEY), state.score)));\n  window.localStorage.setItem(HIGHEST_SECTOR_KEY, String(Math.max(readRecord(HIGHEST_SECTOR_KEY), state.sector)));\n  window.localStorage.setItem(TOTAL_DESTROYED_KEY, String(readRecord(TOTAL_DESTROYED_KEY) + state.destroyed));", "after": "const readRecord = (key: string) => Number(window.localStorage.getItem(key) || 0);\nconst saveRecords = (state: GameState) => {\n  try {\n    window.localStorage.setItem(BEST_SCORE_KEY, String(Math.max(readRecord(BEST_SCORE_KEY), state.score)));\n    window.localStorage.setItem(HIGHEST_SECTOR_KEY, String(Math.max(readRecord(HIGHEST_SECTOR_KEY), state.sector)));\n    window.localStorage.setItem(TOTAL_DESTROYED_KEY, String(readRecord(TOTAL_DESTROYED_KEY) + state.destroyed));\n  } catch { reportStorageFailure(); }"},
  {"before": "    if (!delta || adminRunRef.current || scoreRunRef.current || stateRef.current.status === 'loading' || localStorage.getItem('cryptoid_pi_session')) return;\n    try {", "after": "    if (!delta || authenticated || adminRunRef.current || scoreRunRef.current || stateRef.current.status === 'loading') return;\n    try {\n      if (localStorage.getItem('cryptoid_pi_session')) return;"},
  {"before": "    } catch { setSaveNotice('Save failed. Please retry.'); }", "after": "    } catch { reportStorageFailure(); setSaveNotice('Save failed. Please retry.'); }"},
  {"before": "const bestThisDeviceRef = useInitialRef(() => readRecord(BEST_SCORE_KEY));", "after": "const bestThisDeviceRef = useInitialRef(() => Number(readPreference(BEST_SCORE_KEY) || 0));"},
  {"before": "if (!adminRunRef.current && !scoreRunRef.current && state.score > bestThisDeviceRef.current) {\n          bestThisDeviceRef.current = state.score;\n          window.localStorage.setItem(BEST_SCORE_KEY, String(state.score));", "after": "if (!authenticated && !adminRunRef.current && !scoreRunRef.current && state.score > bestThisDeviceRef.current) {\n          bestThisDeviceRef.current = state.score;\n          try {\n            if (state.score > readRecord(BEST_SCORE_KEY)) window.localStorage.setItem(BEST_SCORE_KEY, String(state.score));\n          } catch { reportStorageFailure(); }"},
  {"before": "if (!adminRunRef.current && !scoreRunRef.current) saveRecords(stateRef.current);", "after": "if (!authenticated && !adminRunRef.current && !scoreRunRef.current) saveRecords(stateRef.current);"},
  {
    "before": "import GameHudStats from \"./GameHudStats\";",
    "after": "import GameHudStats from \"./GameHudStats\";\nimport { careerTotal, readCareerBase } from \"./careerScore\";"
  },
  {
    "before": "  const [accountRun, setAccountRun] = useState(false);",
    "after": "  const [accountRun, setAccountRun] = useState(false);\n  const [careerBase, setCareerBase] = useState<number | null>(null);"
  },
  {
    "before": "      if (!adminRunRef.current && data.scoreRunId) {\n        try {\n          const rewards = await axiosClient.get<{ progress: RewardProgress }>(\"/rewards/me\");\n          rewardProgressRef.current = rewards.data.progress;\n        } catch (error) { console.warn(\"Could not load account rewards\", error); }\n      }",
    "after": "      if (!adminRunRef.current && data.scoreRunId) {\n        // The previous run and any durable saves have settled before this start.\n        // Keep the baseline outside GameState, snapshots and submitted scores.\n        const startingState = stateRef.current, startKey = startKeyRef.current;\n        const stillCurrent = () => weaponMountedRef.current && stateRef.current === startingState &&\n          startKeyRef.current === startKey && scoreRunRef.current === data.scoreRunId;\n        const readBase = () => readCareerBase(shipSaveNetwork, () =>\n          axiosClient.get<unknown>(\"/leaderboard/me\", { timeout: 3500 }));\n        const baseline = readBase();\n        try {\n          const rewards = await axiosClient.get<{ progress: RewardProgress }>(\"/rewards/me\");\n          rewardProgressRef.current = rewards.data.progress;\n        } catch (error) { console.warn(\"Could not load account rewards\", error); }\n        const banked = await baseline;\n        if (!stillCurrent()) return;\n        setCareerBase(banked);\n        if (banked === null) {\n          void readBase().then(value => {\n            if (value !== null && stillCurrent()) setCareerBase(value);\n          });\n        }\n      }"
  },
  {
    "before": "    setAccountRun(false);",
    "after": "    setAccountRun(false);\n    setCareerBase(null);"
  },
  {
    "before": "  const totalShards = missionShardTotal(game.shardBase, game.shards);",
    "after": "  const totalShards = missionShardTotal(game.shardBase, game.shards);\n  const careerScore = accountRun && careerBase !== null && careerBase > 0 ? careerTotal(careerBase, game.score) : null;"
  },
  {
    "before": "shards={totalShards} score={game.score} block={hudBlock}",
    "after": "shards={totalShards} score={game.score} careerScore={careerScore} block={hudBlock}"
  },
  {
    "before": "            <h1 id=\"pause-settings-title\">{t('MISSION PAUSED')}</h1>",
    "after": "            <h1 id=\"pause-settings-title\">{t('MISSION PAUSED')}</h1>\n            {careerScore !== null && <p className=\"mission-pause-sector\">{t(\"Career score\")} {careerScore.toLocaleString(locale)} · {t(\"Score\")} {game.score.toLocaleString(locale)}</p>}"
  },
  {
    "before": "              <dl className=\"game-outcome-stats\">",
    "after": "              <dl className=\"game-outcome-stats\">\n                {careerScore !== null && <div style={{ gridColumn: \"1 / -1\" }}><dt>{t(\"Career score\")}</dt><dd>{careerScore.toLocaleString(locale)}</dd></div>}"
  }
];

export function restoreCareerDisplay(source) {
  if (!source.includes('from "./careerScore"')) return source;
  for (const {before, after} of edits) {
    if (source.split(after).length !== 2) throw Error('Expected one exact career display change');
    source = source.replace(after, () => before);
  }
  return source;
}
