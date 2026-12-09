# Historical runtime sources

These fixtures contain exact Git blob bytes, extracted with `git show` from
historical commits. They are not copies of the working implementation or hand
written models. `manifest.json` records commit, complete tree, path, Git blob ID,
SHA-256 and byte length. The reader verifies both content hashes and length.

The original tests named local commit IDs that were never available from the
remote repository. Existing release documentation records their public
equivalents. Extraction verified each documented complete tree before reading
any file:

| Original local commit | Available commit | Identical complete tree |
| --- | --- | --- |
| `ab587934596011a05294ead81490ee510efac8a0` | `a765aab60841b4aa3cdc6a543529a36a91fd250f` | `344722edc99426ef63551d7f04ea7deb6c598819` |
| `1dc329f210346eedfeea0f40ca80b66dc54b7601` | `25d80d4fea43bd18b9c3ce643a1766cde537114e` | `36c1887d871364b8721c9db8a7c19cd940d67b83` |
| `759b63e853023a1c9bf44e91c69d6872cef9b029` | `9b5f07c55a1f440ca925ee49b002bb223241793a` | `d92cd586d6257357de893c2357960e6c2cd116bc` |
| `ac9525d8094bf1ad527d018b2bdc79f28a56c92d` | `b92ab45bc1e493fb86c36da4f01bd88d15a5f498` | `9f68861ff277ef7a4b92da7392d82611333c6a29` |

Provenance is recorded in `docs/static-hull-memory-20261022.md`,
`docs/post-interruption-audio-retry-20261021.md`,
`docs/audio-graph-initialization-20261022.md`, and
`docs/boss-victory-audio-release-20261021/release.json`.

The historical audio tests still execute their actual preceding implementations
as negative controls. Historical whole-file comparisons use the original before
and after release trees. A separate whole-file preservation assertion checks the
current code against the actual Mainnet release `ed587ca9e2722b29e0a3dd857363499b3fd078be`.
The checked files have identical blobs in the Testnet release
`cf6d644238d63ac3928d843165538bc13a0d67d0`. Only the exact, separately reviewed
localization presentation hunks are reversed before that comparison. New
unreviewed changes remain failures.

The `initial-effects` and `preceding-clock` entries retain the original raw Git
blob IDs already pinned in `audioClockRecovery.test.mjs`.

The passive owner-audio audit uses its original before commit `53640c01` and
preparation commit `48b6d8b`, as documented in
`docs/iphone-audio-transition-20261020/preparation.json`. The complete simulation
and server owner gate are compared between those two real historical sources.
The current whole-controller comparison remains separately pinned to December.
The retired Blob-encoder lifecycle suite likewise runs the actual preceding
encoder; current static loading and all 1740 PNG byte comparisons remain in
`staticHullAssets.test.mjs`, alongside the current Canvas integration suite.

Do not regenerate fixtures from a working tree to make a failure disappear.
Changing a historical fixture requires independently identifying and verifying
its actual Git source. An unavailable or altered fixture is a test failure.
