import { restorePauseDisplay } from './pauseReviewedChanges.mjs';
import { restoreStorageChanges } from './storageReviewedChanges.mjs';
// Only invert the reviewed display fragments. All prior gameplay fingerprints
// and their mutation checks still run against the exact published controller.
const edits = [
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
  source = restorePauseDisplay(source);
  source = restoreStorageChanges(source, 'src/pages/GamePage.tsx');
  for (const {before, after} of edits) {
    if (source.split(after).length !== 2) throw Error('Expected one exact career display change');
    source = source.replace(after, () => before);
  }
  return source;
}
