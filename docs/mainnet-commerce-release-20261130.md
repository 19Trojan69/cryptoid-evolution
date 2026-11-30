# Ordinary Mainnet commerce release

Prepared 30 November 2026 against the published Mainnet baseline
`ac4b3567f201f31c1fa9ce2bbe4ccaca34288aff`. This is an application release
policy and operator runbook. It is not evidence of Pi approval or a completed
payment. Deployment prepares the controls; it does not activate a release,
prepare a payment plan, change wallet configuration or create approval evidence.

## Product boundary

An independent ordinary-commerce release admits only these existing canonical
product IDs with the corresponding catalog kind. Prices and entitlements are
unchanged. The amount of a purchase still comes from the server quote and its
existing quantity/variant rules.

| ID | Kind | Existing base price, Pi |
| --- | --- | ---: |
| `weapon_twin` | weapon | 0.15 |
| `weapon_rapid_twin` | weapon | 0.20 |
| `weapon_triple` | weapon | 0.30 |
| `weapon_plasma` | weapon | 0.40 |
| `start_shield` | power | 0.15 |
| `start_rapid` | power | 0.15 |
| `start_overdrive` | power | 0.20 |
| `start_emp` | power | 0.30 |
| `start_bomb` | power | 0.50 |
| `armor_hull_mk1` | armor | 19.90 |
| `armor_hull_mk2` | armor | 29.90 |

These are in-game benefits without NFT issuance. This gate admits no ship,
paid hull, collection NFT, mint, transfer or reward publication. A future product
does not become eligible merely by reusing one of the three kinds.
Existing prerequisite and ownership checks still apply, including the first
armor before the second. Testnet purchase policy is unchanged.

## Two independent releases

| Contract | Purpose |
| --- | --- |
| `mainnet-commerce-release:v1` | Ordinary purchases above; new catalog flag `mainnetCommerceReleased` |
| `mainnet-release:v1` | Original full release, including its NFT and publication checks; original catalog flag `mainnetReleased` |

The original full release remains sufficient for its existing offers. An
ordinary release cannot set the full flag or make NFT, ship or paid-hull
capabilities ready. Both flags are false when the corresponding requirements
are not met, irrespective of a stored operator release choice.

The existing verified-owner Admin area exposes the ordinary release separately.
`GET /api/admin/mainnet-commerce-release` reports the persisted choice,
revision, readiness and effective enablement. `POST` accepts `action: release`
or `action: hold` with the current integer `revision`. Release requires every
ordinary-commerce check. Hold persists before readiness inspection and
invalidates unapproved acceptance plans, even when commerce is already held.
A stale revision cannot overwrite a newer choice. Unavailable storage is not
reported as a successful hold. Viewing status does not initialize a record.

## Reviewed prerequisites and checkout evidence

Ordinary readiness requires working persistent storage, the explicit Mainnet
app identity, its dedicated server-only key, the actual approved and connected
incoming wallet, reviewed applicable Pi approval, and a completed, reviewed
end-to-end Mainnet checkout for the current source revision.

It uses the separate `mainnet-commerce-evidence:v1` record, with
`scope: non_nft_commerce`. All binding, official-source, expiry and retained
artifact rules in [the original evidence contract](mainnet-evidence-contract.md)
still apply. The selected completed receipt must describe one of the ordinary
products above. Its quantity, variant, amount, account, destination, Mainnet
network, verified transaction and developer completion are rechecked against
the server order and the Pi Platform API. A full/NFT evidence record cannot
silently substitute for this scoped record.

There is no HTTP endpoint to write reviewed evidence. The protected operator
administration process must record only facts supported by actual retained
artifacts. Configuring a wallet address does not establish approval or connection.
A screenshot of a pending wallet cannot be stored as approved. An API GET,
mocked test or database insert cannot establish end-to-end payment acceptance.

Before the first controlled payment, the scoped evidence may contain the real
approval and connection artifacts without a completed checkout. This makes
only the owner acceptance prerequisites assessable; public commerce remains
unready until the real checkout and its reviewed acceptance are present.

## Bounded first-payment acceptance

The verified Mainnet owner can later deliberately prepare a plan in the Admin
area through `POST /api/admin/mainnet-commerce-acceptance` with exactly
`{ "action": "prepare", "confirm": true }`. A GET is read-only. Preparation
requires every ordinary prerequisite except the payment it is intended to test.
It cannot bypass a pending wallet, missing scoped key or absent approval.

The plan fixes **one Twin Laser charge**, `weapon_twin`, quantity `1`,
`weaponModel: 2`, **0.15 Pi**, the existing 45-second entitlement. It binds the
verified owner, Mainnet app, wallet, key fingerprint and exact source revision.
It expires after ten minutes. Its random identifier must be present in the
actual Pi payment metadata as `mainnetAcceptancePlanId`, alongside exactly the
fixed product, quantity and weapon model. A browser-supplied price or request
body cannot authorize another product, variant, user, amount or destination.

Preparation does not open Pi Wallet or transfer funds. The separate owner
payment button uses the normal Pi SDK and backend approval/completion flow.
It must be deliberately used in normal Mainnet mode; Admin test mode still
cannot make real purchases. The owner must review the visible amount and
destination and authorize any real Pi payment in Pi Browser. No payment is
executed as part of this implementation or deployment.

A plan is claimed atomically by one authoritative Pi payment ID. Retrying the
same ID cannot replace its claim with another payment. Expired or held plans
cannot admit a fresh unapproved payment. Ambiguous claims are retained rather
than freed by a timer. A single active plan slot also prevents a changed source
revision or configuration from silently opening a second plan while a prior
claim remains unresolved. New configuration needs a matching terminal paid or
Pi-confirmed cancelled order before replacing such an active claim. Admission
is checked again immediately before upstream approval after quote/order I/O.
Plan validity uses embedded `validUntil`; it is not a
top-level TTL field that could erase payment provenance. A real Pi-approved
payment can still complete or recover after expiry or Hold. The same stored
quote and plan must match during recovery and completion. Hold does not undo
a payment already accepted upstream or cancel an upstream request already
in progress.

The owner can resume a claimed current-plan payment through the existing
server-verified incomplete-payment path without creating a payment. If the
configuration or revision has changed, resolve the prior payment by signing
out and signing in again in Pi Browser so the normal SDK incomplete-payment
callback can discover it, or through protected receipt reconciliation. Do not
clear the stored claim to work around an unavailable or uncertain receipt.

Only the verified completed receipt and independently retained/reviewed
end-to-end acceptance can finish the commerce evidence. The public ordinary
release still needs its separate explicit operator release action afterwards.
No automatic completion callback activates either release.

## Permanent armor and receipt safety

The two permanent armor benefits are not repeatable consumables. Before a new
Mainnet armor payment is approved, the order reserves a hash of account,
network and product under a unique partial database index. Two simultaneous
payment IDs cannot both reserve the same armor. Legacy paid or unresolved
Mainnet receipts also prevent a second purchase; known Testnet receipts do not
block Mainnet ownership.

An ambiguous approval retains its reservation. Only a Pi-confirmed cancellation
of an unpaid order removes it. A paid order keeps its reservation and the
normal ownership check. The claim is stored on the existing order and follows
the existing account-deletion receipt minimization; it introduces no separate
personal claim collection. Existing verified-payment and exactly-once service
delivery checks continue to apply.

## Operator sequence after Pi's decision

1. Verify the actual incoming-wallet approval, then activate/connect it to the
   correct Mainnet app in the Pi portal. Check the listing's receiving-wallet
   requirement and submit the actual listing when the portal permits it.
2. Supply the matching scoped Mainnet server key and the connected wallet's
   actual public address through protected configuration. Never use a signer
   address, a Testnet key, a guessed app ID or a key committed to source.
3. Retain and review actual app/payment approval and wallet connection
   artifacts for the exact deployed revision. Provide the scoped prerequisite
   evidence through protected administration.
4. Deliberately prepare the bounded owner plan, authorize its one real payment
   in Pi Browser and verify approval, chain confirmation, completion and the
   single 45-second charge. Resolve any incomplete payment through the same
   normal recovery path before another attempt.
5. Retain the actual end-to-end acceptance artifact and finish the scoped
   evidence. Review readiness and explicitly release ordinary commerce only.
   Keep the full/NFT release held until its separate implementation, evidence
   and release decision are complete.

These prerequisites are not all complete at preparation time. The last observed
portal state is **Incoming Pending review**, **App wallet Not connected**,
**Listing Not submitted**. A deployment or passing automated tests does not
change those external states.

## Official payment interfaces

- [Pi SDK: payment data, callbacks and incomplete-payment recovery](https://developers.minepi.com/docs/api-reference/SdkReference)
- [Pi Platform API: server authentication and payment verification](https://developers.minepi.com/docs/api-reference/PlatformAPI)
- [User-to-app payment flow](https://developers.minepi.com/docs/accept-payment/Payments)

The stricter bounded plan and separate application gates are project controls,
not claims that the Pi SDK itself supplies these release or evidence records.
