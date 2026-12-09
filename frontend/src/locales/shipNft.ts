import { translate } from '../i18n.ts';
import { normalizeLocale } from './config.ts';

const en = {
  title: "Ship NFTs", signIn: "Connect your Pi account to see your ship cards.",
  livery: "Original livery", ready: "Eligible for NFT issuance", maxSupply: "Edition of {count}",
  "needs-hull": "Acquire this ship in the ship shop.",
  "needs-hull-proof": "A confirmed Shard purchase is required.",
  "needs-advanced": "Acquire the Advanced stage of this ship first.",
  "needs-purchase": "A confirmed purchase of this stage is required.",
  account: "The NFT is linked to your Pi account.",
  starter: "Your free starter ship unlocks its Standard NFT.",
  standard: "A confirmed Shard purchase unlocks this Standard NFT for free.",
  upgrade: "A confirmed purchase of this ship stage unlocks its NFT at no extra cost.",
};

const copy: Record<string, typeof en> = {
  en,
  de: {
    title: "Schiffs-NFTs", signIn: "Verbinde dein Pi-Konto, um deine Schiffskarten zu sehen.",
    livery: "Originallackierung", ready: "Für die NFT-Ausgabe berechtigt", maxSupply: "Auflage von {count} Stück",
    "needs-hull": "Erwirb dieses Schiff im Schiff-Shop.",
    "needs-hull-proof": "Ein bestätigter Kauf mit Shards ist erforderlich.",
    "needs-advanced": "Erwirb zuerst die fortgeschrittene Stufe dieses Schiffs.",
    "needs-purchase": "Ein bestätigter Kauf dieser Stufe ist erforderlich.",
    account: "Das NFT wird deinem Pi-Konto zugeordnet.",
    starter: "Dein kostenloses Startschiff schaltet sein Standard-NFT frei.",
    standard: "Ein bestätigter Kauf mit Shards schaltet das Standard-NFT kostenlos frei.",
    upgrade: "Der bestätigte Kauf dieser Schiffsstufe schaltet ihr NFT ohne Aufpreis frei.",
  },
  es: {
    title: "NFT de naves", signIn: "Conecta tu cuenta de Pi para ver las cartas de tus naves.",
    livery: "Pintura original", ready: "Cumples los requisitos para recibir el NFT", maxSupply: "Edición limitada a {count} ejemplares",
    "needs-hull": "Adquiere esta nave en la tienda de naves.",
    "needs-hull-proof": "Se requiere una compra con Shards confirmada.",
    "needs-advanced": "Adquiere primero la etapa avanzada de esta nave.",
    "needs-purchase": "Se requiere una compra confirmada de esta etapa.",
    account: "El NFT se vincula a tu cuenta de Pi.",
    starter: "Tu nave inicial gratuita desbloquea su NFT estándar.",
    standard: "Una compra con Shards confirmada desbloquea gratis este NFT estándar.",
    upgrade: "La compra confirmada de esta etapa desbloquea su NFT sin coste adicional.",
  },
  zh: {
    title: "飞船 NFT", signIn: "关联你的 Pi 账户以查看飞船卡牌。",
    livery: "原版涂装", ready: "已符合 NFT 发放条件", maxSupply: "限量 {count} 枚",
    "needs-hull": "请在飞船商店获取这艘飞船。",
    "needs-hull-proof": "需要一笔已确认的、使用 Shards 购买的记录。",
    "needs-advanced": "请先获取这艘飞船的进阶阶段。",
    "needs-purchase": "需要该阶段的已确认购买记录。",
    account: "NFT 将关联到你的 Pi 账户。",
    starter: "免费初始飞船可解锁其标准版 NFT。",
    standard: "确认使用 Shards 购买后，可免费解锁这张标准版 NFT。",
    upgrade: "确认购买该飞船阶段后，即可解锁对应 NFT，无需额外付费。",
  },
  vi: {
    title: "NFT phi thuyền", signIn: "Kết nối tài khoản Pi để xem thẻ phi thuyền của bạn.",
    livery: "Màu sơn nguyên bản", ready: "Đủ điều kiện nhận NFT", maxSupply: "Giới hạn {count} bản",
    "needs-hull": "Hãy mua phi thuyền này trong cửa hàng.",
    "needs-hull-proof": "Cần giao dịch bằng Shards đã được xác nhận.",
    "needs-advanced": "Hãy sở hữu phiên bản nâng cao của phi thuyền này trước.",
    "needs-purchase": "Cần giao dịch mua phiên bản này đã được xác nhận.",
    account: "NFT được liên kết với tài khoản Pi của bạn.",
    starter: "Phi thuyền khởi đầu miễn phí mở khóa NFT tiêu chuẩn tương ứng.",
    standard: "Giao dịch bằng Shards đã xác nhận sẽ mở khóa NFT tiêu chuẩn miễn phí.",
    upgrade: "Giao dịch mua phiên bản này đã xác nhận sẽ mở khóa NFT tương ứng mà không mất thêm phí.",
  },
};

export const shipNftCopy = (locale: string): typeof en => {
  const selected = normalizeLocale(locale) ?? 'en';
  return copy[selected] ?? Object.fromEntries(Object.entries(en).map(([key, source]) => [key, translate(selected, source)])) as typeof en;
};
