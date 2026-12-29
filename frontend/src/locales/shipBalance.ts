export const shipBalanceKeys = [
  "Advanced: permanent twin fire with 15% more total damage than Standard and a 10% larger pickup radius for normal power-ups.",
  "Elite: permanent twin fire with 30% more total damage than Standard and a 20% larger pickup radius for normal power-ups. Requires Advanced.",
  "Ship stages do not absorb hits. Active shields protect separately; armor determines your maximum hearts. The larger pickup radius applies only to normal power-ups, not boss hearts or bonus targets.",
  "Power-up pickup radius",
  "Your ship has permanent twin fire. An active Twin Laser charge doubles the damage of each beam.",
  "Charge paused"
] as const;
const copy: Record<string, string[]> = {
  "en": [
    "Advanced: permanent twin fire with 15% more total damage than Standard and a 10% larger pickup radius for normal power-ups.",
    "Elite: permanent twin fire with 30% more total damage than Standard and a 20% larger pickup radius for normal power-ups. Requires Advanced.",
    "Ship stages do not absorb hits. Active shields protect separately; armor determines your maximum hearts. The larger pickup radius applies only to normal power-ups, not boss hearts or bonus targets.",
    "Power-up pickup radius",
    "Your ship has permanent twin fire. An active Twin Laser charge doubles the damage of each beam.",
    "Charge paused"
  ],
  "de": [
    "Fortgeschritten: dauerhaftes Doppelfeuer mit insgesamt 15 % mehr Schaden als die Standardstufe und einem 10 % größeren Sammelradius für normale Power-ups.",
    "Elite: dauerhaftes Doppelfeuer mit insgesamt 30 % mehr Schaden als die Standardstufe und einem 20 % größeren Sammelradius für normale Power-ups. Erfordert die fortgeschrittene Stufe.",
    "Die Schiffsstufen fangen keine Treffer ab. Aktive Schilde schützen separat; die Rüstung bestimmt deine maximalen Herzen. Der größere Sammelradius gilt nur für normale Power-ups, nicht für Bossherzen oder Bonusziele.",
    "Power-up-Sammelradius",
    "Dein Schiff hat dauerhaftes Doppelfeuer. Eine aktive Doppellaser-Ladung verdoppelt den Schaden pro Strahl.",
    "Ladung pausiert"
  ],
  "es": [
    "Avanzado: fuego doble permanente con un 15 % más de daño total que el nivel estándar y un radio de recogida un 10 % mayor para potenciadores normales.",
    "Élite: fuego doble permanente con un 30 % más de daño total que el nivel estándar y un radio de recogida un 20 % mayor para potenciadores normales. Requiere el nivel avanzado.",
    "Los niveles de nave no absorben impactos. Los escudos activos protegen por separado; el blindaje determina el máximo de corazones. El mayor radio de recogida solo se aplica a potenciadores normales, no a corazones de jefes ni a objetivos de bonificación.",
    "Radio de recogida de potenciadores",
    "Tu nave tiene disparo doble permanente. Una carga activa del láser doble duplica el daño de cada rayo.",
    "Carga en pausa"
  ],
  "fr": [
    "Avancé : tir double permanent avec 15 % de dégâts totaux de plus que le niveau standard et un rayon de ramassage des bonus normaux augmenté de 10 %.",
    "Élite : tir double permanent avec 30 % de dégâts totaux de plus que le niveau standard et un rayon de ramassage des bonus normaux augmenté de 20 %. Nécessite le niveau avancé.",
    "Les niveaux de vaisseau n'absorbent pas les impacts. Les boucliers actifs protègent séparément ; le blindage détermine le maximum de cœurs. Le rayon de ramassage accru concerne uniquement les bonus normaux, pas les cœurs de boss ni les cibles du défi bonus.",
    "Rayon de ramassage des bonus",
    "Ton vaisseau dispose du tir double permanent. Une charge active du laser double multiplie par deux les dégâts de chaque rayon.",
    "Charge en pause"
  ],
  "pt": [
    "Avançado: disparo duplo permanente com 15% mais dano total do que o nível padrão e um raio de recolha 10% maior para potenciadores normais.",
    "Elite: disparo duplo permanente com 30% mais dano total do que o nível padrão e um raio de recolha 20% maior para potenciadores normais. Requer o nível avançado.",
    "Os níveis da nave não absorvem impactos. Os escudos ativos protegem separadamente; a blindagem determina o máximo de corações. O raio de recolha maior aplica-se apenas a potenciadores normais, não a corações de chefes nem a alvos de bónus.",
    "Raio de recolha de potenciadores",
    "A tua nave tem disparo duplo permanente. Uma carga ativa do laser duplo duplica o dano de cada feixe.",
    "Carga em pausa"
  ],
  "it": [
    "Avanzato: fuoco doppio permanente con il 15% di danni totali in più rispetto al livello standard e un raggio di raccolta dei potenziamenti normali maggiore del 10%.",
    "Élite: fuoco doppio permanente con il 30% di danni totali in più rispetto al livello standard e un raggio di raccolta dei potenziamenti normali maggiore del 20%. Richiede il livello avanzato.",
    "I livelli della nave non assorbono colpi. Gli scudi attivi proteggono separatamente; la corazza determina il massimo di cuori. Il raggio di raccolta maggiore vale solo per i potenziamenti normali, non per i cuori dei boss o i bersagli bonus.",
    "Raggio di raccolta dei potenziamenti",
    "La tua nave ha il fuoco doppio permanente. Una carica attiva del laser doppio raddoppia i danni di ogni raggio.",
    "Carica in pausa"
  ],
  "pl": [
    "Zaawansowany: stały podwójny ogień z łącznymi obrażeniami o 15% większymi niż na poziomie standardowym i promieniem zbierania zwykłych ulepszeń większym o 10%.",
    "Elitarny: stały podwójny ogień z łącznymi obrażeniami o 30% większymi niż na poziomie standardowym i promieniem zbierania zwykłych ulepszeń większym o 20%. Wymaga poziomu zaawansowanego.",
    "Poziomy statku nie pochłaniają trafień. Aktywne tarcze chronią oddzielnie; pancerz określa maksymalną liczbę serc. Większy promień zbierania dotyczy tylko zwykłych ulepszeń, nie serc bossów ani celów bonusowych.",
    "Promień zbierania ulepszeń",
    "Twój statek na stałe strzela podwójnie. Aktywny ładunek podwójnego lasera podwaja obrażenia każdej wiązki.",
    "Ładunek wstrzymany"
  ],
  "tr": [
    "Gelişmiş: standart aşamaya göre toplam %15 daha fazla hasar veren kalıcı çift atış ve normal güçlendirmeler için %10 daha geniş toplama yarıçapı.",
    "Seçkin: standart aşamaya göre toplam %30 daha fazla hasar veren kalıcı çift atış ve normal güçlendirmeler için %20 daha geniş toplama yarıçapı. Gelişmiş aşamayı gerektirir.",
    "Gemi aşamaları isabetleri soğurmaz. Etkin kalkanlar ayrıca korur; zırh en yüksek kalp sayısını belirler. Daha geniş toplama yarıçapı yalnızca normal güçlendirmeler için geçerlidir; bölüm sonu düşmanlarının kalpleri ve bonus hedefleri için geçerli değildir.",
    "Güçlendirme toplama yarıçapı",
    "Geminde kalıcı çift atış var. Çift lazer şarjı etkinken her ışının hasarı iki katına çıkar.",
    "Şarj duraklatıldı"
  ],
  "ru": [
    "Улучшенный: постоянный двойной огонь с общим уроном на 15% выше стандартного уровня и радиусом сбора обычных усилений на 10% больше.",
    "Элитный: постоянный двойной огонь с общим уроном на 30% выше стандартного уровня и радиусом сбора обычных усилений на 20% больше. Требуется улучшенный уровень.",
    "Уровни корабля не поглощают попадания. Активные щиты защищают отдельно; броня определяет максимальное число сердец. Увеличенный радиус сбора действует только на обычные усиления, но не на сердца боссов и бонусные цели.",
    "Радиус сбора усилений",
    "Твой корабль всегда стреляет парными залпами. Активный заряд двойного лазера удваивает урон каждого луча.",
    "Заряд на паузе"
  ],
  "hr": [
    "Napredni: trajna dvostruka paljba s ukupno 15% više štete od standardnog stupnja i 10% većim radijusom skupljanja običnih pojačanja.",
    "Elitni: trajna dvostruka paljba s ukupno 30% više štete od standardnog stupnja i 20% većim radijusom skupljanja običnih pojačanja. Zahtijeva napredni stupanj.",
    "Stupnjevi broda ne upijaju pogotke. Aktivni štitovi štite zasebno; oklop određuje najveći broj srca. Veći radijus skupljanja vrijedi samo za obična pojačanja, ne za srca šefova ni bonus mete.",
    "Radijus skupljanja pojačanja",
    "Tvoj brod ima trajnu dvostruku paljbu. Aktivno punjenje dvostrukog lasera udvostručuje štetu svake zrake.",
    "Punjenje pauzirano"
  ],
  "cs": [
    "Pokročilý: trvalá dvojitá palba s celkovým poškozením o 15 % vyšším než u standardního stupně a o 10 % větším dosahem sběru běžných vylepšení.",
    "Elitní: trvalá dvojitá palba s celkovým poškozením o 30 % vyšším než u standardního stupně a o 20 % větším dosahem sběru běžných vylepšení. Vyžaduje pokročilý stupeň.",
    "Stupně lodi nepohlcují zásahy. Aktivní štíty chrání samostatně; pancíř určuje maximální počet srdcí. Větší dosah sběru platí pouze pro běžná vylepšení, ne pro srdce bossů ani bonusové cíle.",
    "Dosah sběru vylepšení",
    "Tvá loď má trvalou dvojitou palbu. Aktivní náboj dvojitého laseru zdvojnásobí poškození každého paprsku.",
    "Náboj pozastaven"
  ],
  "sk": [
    "Pokročilý: trvalá dvojitá paľba s celkovým poškodením o 15 % vyšším než pri štandardnom stupni a o 10 % väčším dosahom zbierania bežných vylepšení.",
    "Elitný: trvalá dvojitá paľba s celkovým poškodením o 30 % vyšším než pri štandardnom stupni a o 20 % väčším dosahom zbierania bežných vylepšení. Vyžaduje pokročilý stupeň.",
    "Stupne lode nepohlcujú zásahy. Aktívne štíty chránia samostatne; pancier určuje maximálny počet sŕdc. Väčší dosah zbierania platí iba pre bežné vylepšenia, nie pre srdcia bossov ani bonusové ciele.",
    "Dosah zbierania vylepšení",
    "Tvoja loď má trvalú dvojitú paľbu. Aktívny náboj dvojitého lasera zdvojnásobí poškodenie každého lúča.",
    "Náboj pozastavený"
  ],
  "hu": [
    "Fejlett: állandó ikertűz az alapfokozatnál összesen 15%-kal nagyobb sebzéssel és a normál erősítésekhez 10%-kal nagyobb begyűjtési sugárral.",
    "Elit: állandó ikertűz az alapfokozatnál összesen 30%-kal nagyobb sebzéssel és a normál erősítésekhez 20%-kal nagyobb begyűjtési sugárral. Fejlett fokozat szükséges.",
    "A hajófokozatok nem nyelnek el találatokat. Az aktív pajzsok külön védenek; a páncél határozza meg a szívek maximális számát. A nagyobb begyűjtési sugár csak a normál erősítésekre vonatkozik, a főellenfelek szíveire és a bónuszcélokra nem.",
    "Erősítések begyűjtési sugara",
    "A hajód alapból két sugárral tüzel. Az ikerlézer aktív töltete megduplázza mindkét sugár sebzését.",
    "Töltet szüneteltetve"
  ],
  "ro": [
    "Avansat: foc dublu permanent cu daune totale cu 15% mai mari decât la treapta standard și o rază de colectare cu 10% mai mare pentru bonusurile normale.",
    "Elită: foc dublu permanent cu daune totale cu 30% mai mari decât la treapta standard și o rază de colectare cu 20% mai mare pentru bonusurile normale. Necesită treapta avansată.",
    "Treptele navei nu absorb lovituri. Scuturile active protejează separat; blindajul determină numărul maxim de inimi. Raza de colectare mărită se aplică doar bonusurilor normale, nu inimilor de la șefi sau țintelor bonus.",
    "Rază de colectare a bonusurilor",
    "Nava ta are foc dublu permanent. O încărcătură activă a laserului dublu dublează daunele fiecărei raze.",
    "Încărcătură în pauză"
  ],
  "sr": [
    "Напредни: стална двострука паљба са укупно 15% већом штетом него на стандардном степену и 10% већим радијусом сакупљања обичних појачања.",
    "Елитни: стална двострука паљба са укупно 30% већом штетом него на стандардном степену и 20% већим радијусом сакупљања обичних појачања. Захтева напредни степен.",
    "Степени брода не упијају поготке. Активни штитови штите засебно; оклоп одређује највећи број срца. Већи радијус сакупљања важи само за обична појачања, не за срца шефова или бонус мете.",
    "Радијус сакупљања појачања",
    "Твој брод има трајну двоструку паљбу. Активно пуњење двоструког ласера удвостручује штету сваког зрака.",
    "Пуњење паузирано"
  ],
  "uk": [
    "Покращений: постійний подвійний вогонь із загальною шкодою на 15% вищою, ніж на стандартному рівні, і на 10% більшим радіусом збирання звичайних підсилень.",
    "Елітний: постійний подвійний вогонь із загальною шкодою на 30% вищою, ніж на стандартному рівні, і на 20% більшим радіусом збирання звичайних підсилень. Потрібен покращений рівень.",
    "Рівні корабля не поглинають влучання. Активні щити захищають окремо; броня визначає максимальну кількість сердець. Збільшений радіус збирання діє лише на звичайні підсилення, а не на серця босів чи бонусні цілі.",
    "Радіус збирання підсилень",
    "Твій корабель має постійний подвійний вогонь. Активний заряд подвійного лазера подвоює шкоду від кожного променя.",
    "Заряд на паузі"
  ],
  "th": [
    "ขั้นสูง: ยิงคู่ถาวร สร้างความเสียหายรวมมากกว่าระดับมาตรฐาน 15% และเพิ่มรัศมีเก็บพาวเวอร์อัปปกติ 10%",
    "ระดับยอดเยี่ยม: ยิงคู่ถาวร สร้างความเสียหายรวมมากกว่าระดับมาตรฐาน 30% และเพิ่มรัศมีเก็บพาวเวอร์อัปปกติ 20% ต้องมีระดับขั้นสูงก่อน",
    "ระดับยานไม่ช่วยรับการโจมตี โล่ที่เปิดใช้งานป้องกันแยกต่างหาก เกราะกำหนดจำนวนหัวใจสูงสุด รัศมีเก็บที่เพิ่มขึ้นใช้กับพาวเวอร์อัปปกติเท่านั้น ไม่รวมใจจากบอสหรือเป้าหมายโบนัส",
    "รัศมีเก็บพาวเวอร์อัป",
    "ยานของคุณยิงคู่ได้ถาวร เมื่อเปิดใช้เลเซอร์คู่ แต่ละลำแสงจะสร้างความเสียหายเป็นสองเท่า",
    "พักการใช้ชุดชั่วคราว"
  ],
  "zh": [
    "进阶：永久双发射击，总伤害比标准阶段高 15%，普通强化道具的拾取半径扩大 10%。",
    "精英：永久双发射击，总伤害比标准阶段高 30%，普通强化道具的拾取半径扩大 20%。需要先拥有进阶阶段。",
    "飞船等级不会抵挡攻击。启用的护盾独立提供保护，装甲决定生命上限。扩大的拾取半径仅适用于普通强化道具，不适用于首领掉落的生命或奖励目标。",
    "强化道具拾取半径",
    "你的飞船自带永久双发射击。双联激光充能生效时，每束激光的伤害翻倍。",
    "充能已暂停"
  ],
  "vi": [
    "Nâng cao: bắn đôi vĩnh viễn với tổng sát thương cao hơn cấp tiêu chuẩn 15% và bán kính nhặt vật phẩm tăng sức mạnh thông thường lớn hơn 10%.",
    "Tinh nhuệ: bắn đôi vĩnh viễn với tổng sát thương cao hơn cấp tiêu chuẩn 30% và bán kính nhặt vật phẩm tăng sức mạnh thông thường lớn hơn 20%. Yêu cầu cấp nâng cao.",
    "Cấp tàu không hấp thụ đòn đánh. Khiên đang bật bảo vệ riêng; giáp quyết định số tim tối đa. Bán kính nhặt lớn hơn chỉ áp dụng cho vật phẩm tăng sức mạnh thông thường, không áp dụng cho tim từ trùm hoặc mục tiêu thưởng.",
    "Bán kính nhặt vật phẩm tăng sức mạnh",
    "Tàu của bạn có chế độ bắn đôi vĩnh viễn. Khi kích hoạt một lượt nạp laser đôi, sát thương của mỗi tia tăng gấp đôi.",
    "Lượt nạp tạm dừng"
  ]
};
export const shipBalanceTranslations = Object.fromEntries(Object.entries(copy).map(([locale, values]) => [locale, Object.fromEntries(shipBalanceKeys.map((key, index) => [key, values[index]]))]));
