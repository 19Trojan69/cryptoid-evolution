import { useLocale } from "../i18n";
import "./mainnetPreviewNotice.css";

export default function MainnetPreviewNotice({ expanded = false, commerceReleased }: { expanded?: boolean; commerceReleased?: boolean }) {
  const { t } = useLocale();
  return <aside className="mainnet-preview-notice" role="note" aria-label={t("Mainnet preview")}>
    <strong className="mainnet-preview-title"><span aria-hidden="true" />{t("Mainnet preview")}</strong>
    <p>{t("Grey Scout is free. Nova Wing and Solar Lance can be bought with Shards.")}</p>
    <details open={expanded || undefined}>
      <summary>{t("Full release & saved progress")}</summary>
      <p>{t(commerceReleased === true ? "Ordinary Pi purchases are enabled. Additional ships and NFT issuance remain in preview." : commerceReleased === false ? "Ordinary Pi purchases are on hold. Additional ships and NFT issuance remain in preview." : "The base game is playable. Weapon, power-up and armor purchases have a separate release. Additional ships and NFT issuance remain in preview until their own release.")}</p>
      <p>{t("No NFT is included in these weapon, power-up or armor purchases.")}</p>
      <p className="mainnet-preview-progress">{t("Mainnet progress is saved separately from Testnet and will be retained when the full version opens.")}</p>
    </details>
  </aside>;
}
