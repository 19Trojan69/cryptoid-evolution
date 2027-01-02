export const shipBalanceKeys = [
  "Advanced: permanent twin fire with 15% more total damage than Standard and a 10% larger pickup radius for normal power-ups.",
  "Elite: permanent rapid twin fire with 30% more damage per second than Standard and a 20% larger pickup radius for normal power-ups. Requires Advanced.",
  "Ship stages do not absorb hits. Active shields protect separately; armor determines your maximum hearts. The larger pickup radius applies only to normal power-ups, not boss hearts or bonus targets.",
  "Power-up pickup radius",
  "Your ship has permanent twin fire. An active Twin Laser charge doubles the damage of each beam.",
  "Charge paused",
  "Your ship has permanent rapid twin fire. Twin Laser charges double its damage. Rapid Twin charges add even more damage."
] as const;
const copy: Record<string, string[]> = {
  "en": [
    "Advanced: permanent twin fire with 15% more total damage than Standard and a 10% larger pickup radius for normal power-ups.",
    "Elite: permanent rapid twin fire with 30% more damage per second than Standard and a 20% larger pickup radius for normal power-ups. Requires Advanced.",
    "Ship stages do not absorb hits. Active shields protect separately; armor determines your maximum hearts. The larger pickup radius applies only to normal power-ups, not boss hearts or bonus targets.",
    "Power-up pickup radius",
    "Your ship has permanent twin fire. An active Twin Laser charge doubles the damage of each beam.",
    "Charge paused",
    "Your ship has permanent rapid twin fire. Twin Laser charges double its damage. Rapid Twin charges add even more damage."
  ],
  "de": [
    "Fortgeschritten: dauerhaftes Doppelfeuer mit insgesamt 15 % mehr Schaden als die Standardstufe und einem 10 % größeren Sammelradius für normale Power-ups.",
    "Elite: Der eingebaute schnelle Doppellaser verursacht pro Sekunde 30 % mehr Schaden als die Standardwaffe. Der Sammelradius für normale Power-ups ist 20 % größer. Erfordert die fortgeschrittene Stufe.",
    "Die Schiffsstufen fangen keine Treffer ab. Aktive Schilde schützen separat; die Rüstung bestimmt deine maximalen Herzen. Der größere Sammelradius gilt nur für normale Power-ups, nicht für Bossherzen oder Bonusziele.",
    "Power-up-Sammelradius",
    "Dein Schiff hat dauerhaftes Doppelfeuer. Eine aktive Doppellaser-Ladung verdoppelt den Schaden pro Strahl.",
    "Ladung pausiert",
    "Dein Schiff hat einen fest eingebauten schnellen Doppellaser. Eine Doppellaser-Ladung verdoppelt seinen Schaden. Eine Ladung für den schnellen Doppellaser erhöht ihn noch stärker."
  ],
  "es": [
    "Avanzado: fuego doble permanente con un 15 % más de daño total que el nivel estándar y un radio de recogida un 10 % mayor para potenciadores normales.",
    "Élite: disparo doble rápido permanente con un 30 % más de daño por segundo que el nivel estándar y un radio de recogida un 20 % mayor para potenciadores normales. Requiere el nivel avanzado.",
    "Los niveles de nave no absorben impactos. Los escudos activos protegen por separado; el blindaje determina el máximo de corazones. El mayor radio de recogida solo se aplica a potenciadores normales, no a corazones de jefes ni a objetivos de bonificación.",
    "Radio de recogida de potenciadores",
    "Tu nave tiene disparo doble permanente. Una carga activa del láser doble duplica el daño de cada rayo.",
    "Carga en pausa",
    "Tu nave siempre dispone de disparo doble rápido. Una carga de láser doble duplica el daño. Una carga de disparo doble rápido lo aumenta aún más."
  ],
  "fr": [
    "Avancé : tir double permanent avec 15 % de dégâts totaux de plus que le niveau standard et un rayon de ramassage des bonus normaux augmenté de 10 %.",
    "Élite : tir double rapide permanent avec 30 % de dégâts par seconde de plus qu’au niveau standard et un rayon de ramassage des bonus normaux augmenté de 20 %. Nécessite le niveau avancé.",
    "Les niveaux de vaisseau n'absorbent pas les impacts. Les boucliers actifs protègent séparément ; le blindage détermine le maximum de cœurs. Le rayon de ramassage accru concerne uniquement les bonus normaux, pas les cœurs de boss ni les cibles du défi bonus.",
    "Rayon de ramassage des bonus",
    "Ton vaisseau dispose du tir double permanent. Une charge active du laser double multiplie par deux les dégâts de chaque rayon.",
    "Charge en pause",
    "Ton vaisseau dispose en permanence du tir double rapide. Une charge de laser double multiplie les dégâts par deux. Une charge de tir double rapide les augmente encore davantage."
  ],
  "pt": [
    "Avançado: disparo duplo permanente com 15% mais dano total do que o nível padrão e um raio de recolha 10% maior para potenciadores normais.",
    "Elite: disparo duplo rápido permanente com 30% mais dano por segundo do que o nível padrão e um raio de recolha 20% maior para potenciadores normais. Requer o nível avançado.",
    "Os níveis da nave não absorvem impactos. Os escudos ativos protegem separadamente; a blindagem determina o máximo de corações. O raio de recolha maior aplica-se apenas a potenciadores normais, não a corações de chefes nem a alvos de bónus.",
    "Raio de recolha de potenciadores",
    "A tua nave tem disparo duplo permanente. Uma carga ativa do laser duplo duplica o dano de cada feixe.",
    "Carga em pausa",
    "A tua nave tem disparo duplo rápido permanente. Uma carga de laser duplo duplica o dano. Uma carga de disparo duplo rápido aumenta-o ainda mais."
  ],
  "it": [
    "Avanzato: fuoco doppio permanente con il 15% di danni totali in più rispetto al livello standard e un raggio di raccolta dei potenziamenti normali maggiore del 10%.",
    "Élite: fuoco doppio rapido permanente con il 30% di danni al secondo in più rispetto al livello standard e un raggio di raccolta dei potenziamenti normali maggiore del 20%. Richiede il livello avanzato.",
    "I livelli della nave non assorbono colpi. Gli scudi attivi proteggono separatamente; la corazza determina il massimo di cuori. Il raggio di raccolta maggiore vale solo per i potenziamenti normali, non per i cuori dei boss o i bersagli bonus.",
    "Raggio di raccolta dei potenziamenti",
    "La tua nave ha il fuoco doppio permanente. Una carica attiva del laser doppio raddoppia i danni di ogni raggio.",
    "Carica in pausa",
    "La tua nave dispone sempre del fuoco doppio rapido. Una carica di laser doppio raddoppia i danni. Una carica di fuoco doppio rapido li aumenta ancora di più."
  ],
  "pl": [
    "Zaawansowany: stały podwójny ogień z łącznymi obrażeniami o 15% większymi niż na poziomie standardowym i promieniem zbierania zwykłych ulepszeń większym o 10%.",
    "Elitarny: stały szybki ogień podwójny z obrażeniami na sekundę o 30% większymi niż na poziomie standardowym i promieniem zbierania zwykłych ulepszeń większym o 20%. Wymaga poziomu zaawansowanego.",
    "Poziomy statku nie pochłaniają trafień. Aktywne tarcze chronią oddzielnie; pancerz określa maksymalną liczbę serc. Większy promień zbierania dotyczy tylko zwykłych ulepszeń, nie serc bossów ani celów bonusowych.",
    "Promień zbierania ulepszeń",
    "Twój statek na stałe strzela podwójnie. Aktywny ładunek podwójnego lasera podwaja obrażenia każdej wiązki.",
    "Ładunek wstrzymany",
    "Twój statek ma na stałe szybki podwójny laser. Ładunek podwójnego lasera podwaja obrażenia. Ładunek szybkiego podwójnego lasera zwiększa je jeszcze bardziej."
  ],
  "tr": [
    "Gelişmiş: standart aşamaya göre toplam %15 daha fazla hasar veren kalıcı çift atış ve normal güçlendirmeler için %10 daha geniş toplama yarıçapı.",
    "Seçkin: standart aşamaya göre saniyede %30 daha fazla hasar veren kalıcı hızlı çift atış ve normal güçlendirmeler için %20 daha geniş toplama yarıçapı. Gelişmiş aşamayı gerektirir.",
    "Gemi aşamaları isabetleri soğurmaz. Etkin kalkanlar ayrıca korur; zırh en yüksek kalp sayısını belirler. Daha geniş toplama yarıçapı yalnızca normal güçlendirmeler için geçerlidir; bölüm sonu düşmanlarının kalpleri ve bonus hedefleri için geçerli değildir.",
    "Güçlendirme toplama yarıçapı",
    "Geminde kalıcı çift atış var. Çift lazer şarjı etkinken her ışının hasarı iki katına çıkar.",
    "Şarj duraklatıldı",
    "Geminde kalıcı hızlı çift lazer var. Çift lazer şarjı hasarı iki katına çıkarır. Hızlı çift lazer şarjı hasarı daha da artırır."
  ],
  "ru": [
    "Улучшенный: постоянный двойной огонь с общим уроном на 15% выше стандартного уровня и радиусом сбора обычных усилений на 10% больше.",
    "Элитный: постоянная скоростная стрельба двумя лучами с уроном в секунду на 30% выше, чем на стандартном уровне. Радиус сбора обычных усилений увеличен на 20%. Требуется улучшенный уровень.",
    "Уровни корабля не поглощают попадания. Активные щиты защищают отдельно; броня определяет максимальное число сердец. Увеличенный радиус сбора действует только на обычные усиления, но не на сердца боссов и бонусные цели.",
    "Радиус сбора усилений",
    "Твой корабль всегда стреляет парными залпами. Активный заряд двойного лазера удваивает урон каждого луча.",
    "Заряд на паузе",
    "На корабле постоянно установлен скоростной двойной лазер. Заряд двойного лазера удваивает урон. Заряд скоростного двойного лазера увеличивает его ещё сильнее."
  ],
  "hr": [
    "Napredni: trajna dvostruka paljba s ukupno 15% više štete od standardnog stupnja i 10% većim radijusom skupljanja običnih pojačanja.",
    "Elitni: trajna brza dvostruka paljba s 30 % više štete u sekundi od standardnog stupnja i 20 % većim radijusom skupljanja običnih pojačanja. Zahtijeva napredni stupanj.",
    "Stupnjevi broda ne upijaju pogotke. Aktivni štitovi štite zasebno; oklop određuje najveći broj srca. Veći radijus skupljanja vrijedi samo za obična pojačanja, ne za srca šefova ni bonus mete.",
    "Radijus skupljanja pojačanja",
    "Tvoj brod ima trajnu dvostruku paljbu. Aktivno punjenje dvostrukog lasera udvostručuje štetu svake zrake.",
    "Punjenje pauzirano",
    "Tvoj brod ima trajno ugrađen brzi dvostruki laser. Punjenje dvostrukog lasera udvostručuje štetu. Punjenje brzog dvostrukog lasera povećava je još više."
  ],
  "cs": [
    "Pokročilý: trvalá dvojitá palba s celkovým poškozením o 15 % vyšším než u standardního stupně a o 10 % větším dosahem sběru běžných vylepšení.",
    "Elitní: trvalá rychlá dvojitá palba s poškozením za sekundu o 30 % vyšším než u standardního stupně a o 20 % větším dosahem sběru běžných vylepšení. Vyžaduje pokročilý stupeň.",
    "Stupně lodi nepohlcují zásahy. Aktivní štíty chrání samostatně; pancíř určuje maximální počet srdcí. Větší dosah sběru platí pouze pro běžná vylepšení, ne pro srdce bossů ani bonusové cíle.",
    "Dosah sběru vylepšení",
    "Tvá loď má trvalou dvojitou palbu. Aktivní náboj dvojitého laseru zdvojnásobí poškození každého paprsku.",
    "Náboj pozastaven",
    "Tvá loď má trvale zabudovaný rychlý dvojitý laser. Náboj dvojitého laseru zdvojnásobí poškození. Náboj rychlého dvojitého laseru ho zvýší ještě více."
  ],
  "sk": [
    "Pokročilý: trvalá dvojitá paľba s celkovým poškodením o 15 % vyšším než pri štandardnom stupni a o 10 % väčším dosahom zbierania bežných vylepšení.",
    "Elitný: trvalá rýchla dvojitá paľba s poškodením za sekundu o 30 % vyšším než pri štandardnom stupni a o 20 % väčším dosahom zbierania bežných vylepšení. Vyžaduje pokročilý stupeň.",
    "Stupne lode nepohlcujú zásahy. Aktívne štíty chránia samostatne; pancier určuje maximálny počet sŕdc. Väčší dosah zbierania platí iba pre bežné vylepšenia, nie pre srdcia bossov ani bonusové ciele.",
    "Dosah zbierania vylepšení",
    "Tvoja loď má trvalú dvojitú paľbu. Aktívny náboj dvojitého lasera zdvojnásobí poškodenie každého lúča.",
    "Náboj pozastavený",
    "Tvoja loď má trvalo zabudovaný rýchly dvojitý laser. Náboj dvojitého lasera zdvojnásobí poškodenie. Náboj rýchleho dvojitého lasera ho zvýši ešte viac."
  ],
  "hu": [
    "Fejlett: állandó ikertűz az alapfokozatnál összesen 15%-kal nagyobb sebzéssel és a normál erősítésekhez 10%-kal nagyobb begyűjtési sugárral.",
    "Elit: állandó gyors ikertűz az alapfokozatnál 30%-kal nagyobb másodpercenkénti sebzéssel és a normál erősítésekhez 20%-kal nagyobb begyűjtési sugárral. Fejlett fokozat szükséges.",
    "A hajófokozatok nem nyelnek el találatokat. Az aktív pajzsok külön védenek; a páncél határozza meg a szívek maximális számát. A nagyobb begyűjtési sugár csak a normál erősítésekre vonatkozik, a főellenfelek szíveire és a bónuszcélokra nem.",
    "Erősítések begyűjtési sugara",
    "A hajód alapból két sugárral tüzel. Az ikerlézer aktív töltete megduplázza mindkét sugár sebzését.",
    "Töltet szüneteltetve",
    "A hajód alapfegyvere a gyors ikerlézer. Az ikerlézer töltete megduplázza a sebzést. A gyors ikerlézer töltete még ennél is jobban növeli."
  ],
  "ro": [
    "Avansat: foc dublu permanent cu daune totale cu 15% mai mari decât la treapta standard și o rază de colectare cu 10% mai mare pentru bonusurile normale.",
    "Elită: foc dublu rapid permanent cu daune pe secundă cu 30% mai mari decât la treapta standard și o rază de colectare cu 20% mai mare pentru bonusurile normale. Necesită treapta avansată.",
    "Treptele navei nu absorb lovituri. Scuturile active protejează separat; blindajul determină numărul maxim de inimi. Raza de colectare mărită se aplică doar bonusurilor normale, nu inimilor de la șefi sau țintelor bonus.",
    "Rază de colectare a bonusurilor",
    "Nava ta are foc dublu permanent. O încărcătură activă a laserului dublu dublează daunele fiecărei raze.",
    "Încărcătură în pauză",
    "Nava ta are un laser dublu rapid permanent. O încărcătură de laser dublu dublează daunele. O încărcătură de laser dublu rapid le mărește și mai mult."
  ],
  "sr": [
    "Напредни: стална двострука паљба са укупно 15% већом штетом него на стандардном степену и 10% већим радијусом сакупљања обичних појачања.",
    "Елитни: трајна брза двострука паљба са 30% већом штетом у секунди него на стандардном степену и 20% већим радијусом сакупљања обичних појачања. Захтева напредни степен.",
    "Степени брода не упијају поготке. Активни штитови штите засебно; оклоп одређује највећи број срца. Већи радијус сакупљања важи само за обична појачања, не за срца шефова или бонус мете.",
    "Радијус сакупљања појачања",
    "Твој брод има трајну двоструку паљбу. Активно пуњење двоструког ласера удвостручује штету сваког зрака.",
    "Пуњење паузирано",
    "Твој брод има трајно уграђен брзи двоструки ласер. Пуњење двоструког ласера удвостручује штету. Пуњење брзог двоструког ласера повећава је још више."
  ],
  "uk": [
    "Покращений: постійний подвійний вогонь із загальною шкодою на 15% вищою, ніж на стандартному рівні, і на 10% більшим радіусом збирання звичайних підсилень.",
    "Елітний: постійний швидкий подвійний вогонь зі шкодою за секунду на 30% вищою, ніж на стандартному рівні, і на 20% більшим радіусом збирання звичайних підсилень. Потрібен покращений рівень.",
    "Рівні корабля не поглинають влучання. Активні щити захищають окремо; броня визначає максимальну кількість сердець. Збільшений радіус збирання діє лише на звичайні підсилення, а не на серця босів чи бонусні цілі.",
    "Радіус збирання підсилень",
    "Твій корабель має постійний подвійний вогонь. Активний заряд подвійного лазера подвоює шкоду від кожного променя.",
    "Заряд на паузі",
    "На кораблі постійно встановлено швидкий подвійний лазер. Заряд подвійного лазера подвоює шкоду. Заряд швидкого подвійного лазера збільшує її ще більше."
  ],
  "th": [
    "ขั้นสูง: ยิงคู่ถาวร สร้างความเสียหายรวมมากกว่าระดับมาตรฐาน 15% และเพิ่มรัศมีเก็บพาวเวอร์อัปปกติ 10%",
    "ระดับยอดเยี่ยม: ยิงคู่แบบรวดเร็วได้ถาวร สร้างความเสียหายต่อวินาทีมากกว่าระดับมาตรฐาน 30% และเพิ่มรัศมีเก็บพาวเวอร์อัปปกติ 20% ต้องมีระดับขั้นสูงก่อน",
    "ระดับยานไม่ช่วยรับการโจมตี โล่ที่เปิดใช้งานป้องกันแยกต่างหาก เกราะกำหนดจำนวนหัวใจสูงสุด รัศมีเก็บที่เพิ่มขึ้นใช้กับพาวเวอร์อัปปกติเท่านั้น ไม่รวมใจจากบอสหรือเป้าหมายโบนัส",
    "รัศมีเก็บพาวเวอร์อัป",
    "ยานของคุณยิงคู่ได้ถาวร เมื่อเปิดใช้เลเซอร์คู่ แต่ละลำแสงจะสร้างความเสียหายเป็นสองเท่า",
    "พักการใช้ชุดชั่วคราว",
    "ยานของคุณติดตั้งเลเซอร์คู่ยิงเร็วแบบถาวร เมื่อใช้ชุดเลเซอร์คู่ ความเสียหายจะเพิ่มเป็นสองเท่า ส่วนชุดเลเซอร์คู่ยิงเร็วจะเพิ่มความเสียหายได้มากกว่านั้นอีก"
  ],
  "zh": [
    "进阶：永久双发射击，总伤害比标准阶段高 15%，普通强化道具的拾取半径扩大 10%。",
    "精英：永久双发速射，每秒伤害比标准阶段高 30%，普通强化道具的拾取半径扩大 20%。需要先拥有进阶阶段。",
    "飞船等级不会抵挡攻击。启用的护盾独立提供保护，装甲决定生命上限。扩大的拾取半径仅适用于普通强化道具，不适用于首领掉落的生命或奖励目标。",
    "强化道具拾取半径",
    "你的飞船自带永久双发射击。双联激光充能生效时，每束激光的伤害翻倍。",
    "充能已暂停",
    "你的飞船自带永久双发速射。双联激光充能可使伤害翻倍，速射双联激光充能可进一步提高伤害。"
  ],
  "vi": [
    "Nâng cao: bắn đôi vĩnh viễn với tổng sát thương cao hơn cấp tiêu chuẩn 15% và bán kính nhặt vật phẩm tăng sức mạnh thông thường lớn hơn 10%.",
    "Tinh nhuệ: bắn đôi tốc độ cao vĩnh viễn với sát thương mỗi giây cao hơn cấp tiêu chuẩn 30% và bán kính nhặt vật phẩm tăng sức mạnh thông thường lớn hơn 20%. Yêu cầu cấp nâng cao.",
    "Cấp tàu không hấp thụ đòn đánh. Khiên đang bật bảo vệ riêng; giáp quyết định số tim tối đa. Bán kính nhặt lớn hơn chỉ áp dụng cho vật phẩm tăng sức mạnh thông thường, không áp dụng cho tim từ trùm hoặc mục tiêu thưởng.",
    "Bán kính nhặt vật phẩm tăng sức mạnh",
    "Tàu của bạn có chế độ bắn đôi vĩnh viễn. Khi kích hoạt một lượt nạp laser đôi, sát thương của mỗi tia tăng gấp đôi.",
    "Lượt nạp tạm dừng",
    "Tàu của bạn luôn có chế độ bắn đôi tốc độ cao. Một lượt nạp laser đôi tăng gấp đôi sát thương. Một lượt nạp laser đôi tốc độ cao tăng sát thương nhiều hơn nữa."
  ]
};
export const shipBalanceTranslations = Object.fromEntries(Object.entries(copy).map(([locale, values]) => [locale, Object.fromEntries(shipBalanceKeys.map((key, index) => [key, values[index]]))]));
