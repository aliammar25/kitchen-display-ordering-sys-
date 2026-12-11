/** Bilingual EN/AR FAQ content entries for the homepage accordion. */
export interface HomeFaqItem {
  readonly qEn: string;
  readonly qAr: string;
  readonly aEn: string;
  readonly aAr: string;
}

export const FAQ_ITEMS: ReadonlyArray<HomeFaqItem> = [
  {
    qEn: "Do I need to download an app or create an account?",
    qAr: "هل محتاج أنزل تطبيق أو أعمل حساب؟",
    aEn: "No. Everything runs right in your browser. You can sit down, browse the menu, order with friends, and pay as a guest. Signing in is optional.",
    aAr: "لأ خالص. كل حاجة شغالة مباشرة من المتصفح. تقدر تقعد، تتصفح المنيو، تطلب مع صحابك، وتدفع كضيف بدون أي حساب.",
  },
  {
    qEn: "Can we walk in today without a reservation?",
    qAr: "ينفع نيجي النهاردة من غير حجز مسبق؟",
    aEn: "Yes, walk-ins are welcome daily from 12 PM to 1 AM. Open tables are live on the floor plan, and reservations can be booked from 2 hours ahead up to 30 days in advance, with the last seating at 11:30 PM.",
    aAr: "أكيد، الزيارة المباشرة متاحة يوميا من 12 الظهر حتى 1 صباحا. تقدر تفتح أي ترابيزة متاحة مباشرة، والحجز متاح من ساعتين قبل الموعد وحتى 30 يوم مقدما، وآخر دخول 11:30 مساء.",
  },
  {
    qEn: "How does ordering together at one table work?",
    qAr: "إزاي بنطلب سوا على نفس الترابيزة؟",
    aEn: "The first person opens the table and shares the 4-digit code with everyone else at the table. Each person adds and edits only their own dishes. Then the whole table's order is sent to the kitchen at once.",
    aAr: "أول شخص بيفتح الترابيزة ويشارك كود من 4 أرقام مع صحابه. كل واحد بيضيف ويعدل أطباقه هو فقط. وبعدها طلب الترابيزة كله بيتبعت للمطبخ مرة واحدة.",
  },
  {
    qEn: "Can we split the bill at the end?",
    qAr: "ينفع نقسّم الفاتورة بينا؟",
    aEn: "Yes. Pay the full check, pay only for your own dishes, or split the bill evenly across the table, either online from your phone or at the counter.",
    aAr: "طبعا. تقدر تدفع الفاتورة كاملة، أو أطباقك فقط، أو تقسّموها بالتساوي بينكم، سواء أونلاين من موبايلك أو عند الكاشير.",
  },
  {
    qEn: "Are taxes or service fees added on top of menu prices?",
    qAr: "هل فيه ضرائب أو خدمة إضافية على أسعار المنيو؟",
    aEn: "No surprises. Every menu price already includes 14% VAT, with zero mandatory service charge. Leaving a tip for our kitchen and floor team is completely optional.",
    aAr: "لأ خالص، مفيش مفاجآت. كل أسعار المنيو شاملة 14% ضريبة القيمة المضافة وبدون أي رسوم خدمة إجبارية. الإكرامية للفريق اختيارية بالكامل.",
  },
  {
    qEn: "Can I cancel an order?",
    qAr: "ينفع ألغي طلبي قبل الدفع؟",
    aEn: "Any unpaid order, including cashier tickets before payment, can be cancelled in one tap from Order Tracker, as long as the kitchen has not started cooking it.",
    aAr: "أي طلب لم يُدفع بعد، بما فيه تذاكر الكاشير، تقدر تلغيه بضغطة واحدة من صفحة متابعة الطلب، طول ما المطبخ ما بدأش يجهّزه.",
  },
  {
    qEn: "Can I add allergy notes?",
    qAr: "أقدر أضيف ملاحظات حساسية؟",
    aEn: "Yes. Add allergy notes to your profile or to any dish, and the kitchen highlights them on the ticket so the plate is made the right way.",
    aAr: "أكيد. تضيف ملاحظات الحساسية في حسابك أو على أي طبق، والمطبخ بيبرزها على التذكرة عشان الطبق يتعمل صح.",
  },
];
