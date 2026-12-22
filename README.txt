EVIL DARK — لعبة أكشن RPG عالم مفتوح للأندرويد (Three.js + Capacitor)
====================================================================

وش فيها (النموذج الأولي v1)
---------------------------
- شخصية الفامباير (Vampire A Lusth) بأنيميشن Mixamo: وقفة، جري، موت + ضربة بالسيف/الذراع.
- عالم لا نهائي يتولّد تلقائيا ويتحمّل بالتدريج (chunks 40×40م): Greenmarch، Gloomwood، Ashlands.
- مدينة آمنة Hollowgate في الوسط (تعالج اللاعب، الوحوش ما تدخلها).
- 4 أنواع وحوش، كل ما تبعد عن المدينة تقوى (المستوى = Danger في الأعلى).
- قتال: ضربة (زر السيف، اضغط وامسك)، Earth Rend (ضربة مساحة)، Hellfire (كرة نار)، جرعة علاج.
- لوت (ذهب + جرعات)، XP ومستويات، حفظ تلقائي في الهاتف، رادار صغير.
- تحكم: جويستيك يسار الشاشة (يظهر وين تلمس) + أزرار يمين. في الكمبيوتر: WASD + Space + 1 + 2 + Q.

أول مرة
-------
1) github.com ← New repository ← الاسم: evil-dark ← Public ← Create.
2) Add file ← Upload files، وارفع كل محتويات هذا المجلد (www, tools, assets,
   package.json, capacitor.config.json, build.yml.txt ...) ثم Commit changes.
   * تأكد أن المجلد www رُفع بكل محتوياته (vendor, js, assets) — الملفات صغيرة (أكبرها ~1.2MB).
3) ملف البناء: Add file ← Create new file، في خانة الاسم اكتب بالضبط:
      .github/workflows/build.yml
   وانسخ فيه كل محتوى build.yml.txt ثم Commit changes.
   (إذا رفعت المجلد .github مع الباقي وبان في Actions ما تحتاج هذي الخطوة.)

بناء أول APK
-------------
4) Releases ← Create a new release ← Choose a tag: v1.0.0 (Create new tag)
   Title: EVIL DARK 1.0.0 ← Publish release.
5) تبويب Actions: انتظر 8–15 دقيقة حتى تكمل ✅.
6) Releases ← v1.0.0 ← نزّل EvilDark-1.0.0.apk وثبّته (اسمح بمصدر غير معروف).
   التطبيق يتثبّت جنب Zone X ما يعوّضها (appId مختلف: com.evildark.game).

تحديث تلقائي (OTA)
------------------
- عدّل الملفات داخل www/ (ارفعها فوق القديمة)، ثم Release جديد بتاغ أكبر: v1.0.1 ...
- الهاتف أول ما يفتح اللعبة وعندو إنترنت: ينزّل مجلد www كامل (ZIP) ويثبّتو وحدو.
- ملاحظة: التحديث يغيّر ملفات اللعبة فقط. إذا بدّلنا شي في الأندرويد نفسو (صلاحيات، أيقونة)
  نحتاج APK جديد.

تجربة سريعة في الكمبيوتر (اختياري)
---------------------------------
   cd www && python3 -m http.server 8000      ثم افتح  http://localhost:8000
(لا تفتح index.html بالنقر المزدوج: المتصفح يمنع تحميل الملفات من file://)

هيكل المشروع
------------
www/index.html          الواجهة (HUD، جويستيك، أزرار)
www/js/world.js         توليد العالم (ضجيج، تضاريس، مناطق، أشجار، مدينة)
www/js/game.js          اللاعب، الوحوش، القتال، المؤثرات، الحفظ، الحلقة الرئيسية
www/js/updater.js       التحديث التلقائي
www/assets/vampire/     موديل الفامباير (JSON خفيف + 3 تكستشر مصغّرة)
www/assets/anim/        idle / run / death (FBX)
www/vendor/             Three.js r128 + FBXLoader + fflate (نفس نسخة Zone X)
tools/                  سكريبت تعديل مشروع الأندرويد + مفتاح التوقيع
.github/workflows/      بناء الـ APK تلقائيا

ملاحظات
-------
- مفتاح التوقيع tools/evildark.keystore (كلمة السر evildark123) موجود في المستودع العام:
  مناسب للتجارب. قبل Google Play نبدّلو بمفتاح سري.
- موارد الفامباير والأنيميشن من Mixamo — تأكد من شروط الاستعمال قبل النشر التجاري.
