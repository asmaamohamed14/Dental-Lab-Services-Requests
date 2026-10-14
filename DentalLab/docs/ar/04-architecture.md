<div dir="rtl">

# 4. البنية التقنية

المكدّس التقني (Tech stack)، المصادقة، وكيفية ترابط الأجزاء ببعضها.

[العودة إلى الفهرس](index.md)

## المكدّس التقني

| الطبقة | التقنية |
|---|---|
| إطار عمل الواجهة | React 19 + TypeScript |
| أداة البناء | Vite 7، عبر `@microsoft/power-apps-vite` |
| حزمة تطوير Power Platform (SDK) | `@microsoft/power-apps` (وقت التشغيل)، `@microsoft/power-apps-cli` (أدوات `pac code`) |
| عرض ثلاثي الأبعاد | `@react-three/fiber`، `@react-three/drei`، `three` (مخطط أسنان ثلاثي الأبعاد إجرائي) |
| الأيقونات | Font Awesome Free، معروضة كـ SVG مضمّن (inline) |
| الخطوط | خطوط Inter وOutfit وJetBrains Mono المُجمَّعة عبر Fontsource |
| التنقل بين التطبيقات | `pulse-shared-navigation` (حزمة خارجية) |
| منصة البيانات | Microsoft Dataverse (قاعدة بيانات مايكروسوفت للمؤسسات)، عبر موصل Dataverse القياسي |

لا يُستخدم أي موجّه (router) أو مكتبة إدارة حالة خارجية؛ كل صفحة هي مكوّن React مستقل بحالته المحلية الخاصة.

## كيف يستخدم التطبيق حزمة Power Apps SDK

هذا التطبيق هو **Power Apps Code App** (تطبيق مبني بالكود ضمن منصة Power Apps) — أي تطبيق ويب قياسي (React، في هذه الحالة) مسجّل ومستضاف داخل Power Platform، بدلاً من أن يكون مبنيًا في مصمم Canvas App منخفض الكود. توفّر حزمة Power Apps SDK (`@microsoft/power-apps`):

- `getContext()` — تقرأ هوية المستخدم المسجّل دخوله وأي معاملات تشغيل من مضيف Power Apps.
- كود عميل Dataverse المُولَّد تلقائيًا لكل جدول تحت `src/generated/` (النماذج وخدمات CRUD)، الناتج عن أدوات `pac code` من مخطط Dataverse.

## المصادقة

لا توجد شاشة تسجيل دخول مخصصة. يعمل التطبيق داخل مضيف Power Platform، الذي يتطلب أن يكون المستخدم مسجّلًا دخوله مسبقًا بحساب **Microsoft Entra ID** الخاص بأندلسية. يعيد موصل Dataverse استخدام نفس الهوية (OAuth) لقراءة وكتابة البيانات — لا يتعامل كود التطبيق مع بيانات الاعتماد مباشرة أبدًا.

لتطبيق الوصول القائم على الأدوار، يبحث التطبيق بشكل منفصل عن سجل `systemusers` الخاص بالمستخدم المسجّل دخوله في Dataverse (بالمطابقة عبر معرّف كائن Azure AD، ثم اسم المستخدم الأساسي (UPN)، ثم الاسم الكامل) ويقرأ أدوار الأمان المُسندة له في Dataverse. راجع [الأدوار والصلاحيات — تقني](10-roles-and-permissions-technical.md).

## قرار معماري أساسي: بيانات التطبيق تعيش في بيئة مختلفة عن التطبيق نفسه

يتم **نشر** هذا الـ Code App في بيئة Dataverse واحدة ("Code App Development")، لكن بيانات الأعمال التي يقرأها ويكتبها (الحالات، خطوات الإنتاج، الفنيون، إلخ) تعيش في بيئة Dataverse **منفصلة** (حاليًا "Live Environment"). تم حل هذا باستخدام عمليات موصل Dataverse العامة والمدركة للبيئة (generic, environment-aware operations) (نفس الآلية التي تستخدمها تدفقات Power Automate للوصول إلى بيئة "أخرى") بدلاً من العميل الافتراضي لكل جدول، الذي لا يستطيع التواصل إلا مع بيئته الأصلية.

```mermaid
flowchart LR
    subgraph Browser["User's browser"]
        App["DentalLab Pro\n(React Code App)"]
    end

    subgraph HomeEnv["Dataverse: Code App Development"]
        Hosting["Hosts/serves the app"]
    end

    subgraph DataEnv["Dataverse: Live Environment\n(current data environment)"]
        Tables[("Case Requests, Case Steps,\nTechnicians, Pouring,\nRemake Approvals, Patients, Users, ...")]
    end

    subgraph Flows["Power Automate / Dataverse flows\n(hosted in the data environment)"]
        F1[Case onboarding]
        F2[Delay follow-up]
        F3[Remake approval + notification]
        F4[Remake case creation]
    end

    App -- "loads app shell from" --> Hosting
    App -- "Microsoft Dataverse connector" --> Tables
    Tables -- "triggers" --> Flows
    Flows -- "creates records / sends email" --> Tables
```

راجع [مصادر البيانات](07-data-sources.md) و[تدفقات Power Automate](08-power-automate-flows.md) للتفاصيل الكاملة.

## قرارات التصميم

| القرار | السبب |
|---|---|
| **Power Apps Code App بدلاً من Canvas App** | يمنح الفريق تطبيق React كامل قائم على الكود — أدوات قياسية (TypeScript، npm، Vite، git)، وتحكّم كامل في تجربة المستخدم/الواجهة (بما في ذلك مخطط أسنان ثلاثي الأبعاد مخصص)، مع الاستمرار في العمل داخل Power Platform واستخدام موصل Dataverse القياسي ونموذج الأمان الخاص به. |
| **استدعاءات Dataverse عامة عبر البيئات بدلاً من العميل المُولَّد الافتراضي** | العميل المُولَّد لكل جدول لا يستطيع الوصول إلا إلى بيئة الـ Code App الأصلية الخاصة به. وبما أن بيانات الأعمال يجب أن تعيش في بيئة منفصلة، يستخدم التطبيق عمليات `...WithOrganization` العامة لموصل Dataverse (نفس العمليات التي تستخدمها تدفقات Power Automate) للوصول إليها بشكل صريح. |
| **الربط من جانب العميل بدلاً من `$expand` من جانب الخادم** | عميل Dataverse المُولَّد لا يدعم `$expand` للسجلات المرتبطة. يجلب التطبيق كل جدول مرجعي صغير (الخدمات، الفنيون، المستخدمون، إلخ) مرة واحدة ويربطه بالمعرّف (ID) في المتصفح، مع تخزين مؤقت في الذاكرة لتجنب إعادة الجلب عند كل تبديل صفحة. |
| **الأيقونات كـ SVG مضمّن، وليس خط أيقونات ويب** | كان خط الأيقونات الويب يُعرض كمربعات فارغة داخل مضيف Power Apps؛ أما SVG المضمّن فلا يحمل هذا الاعتماد. |
| **منطق الأتمتة (توليد الخطوات، إنشاء إعادة التصنيع، الإشعارات) في تدفقات Dataverse، وليس في التطبيق** | يحافظ على موثوقية واتساق عمليات التسليم هذه بغض النظر عن العميل (هذا التطبيق، أو تطبيق آخر، أو استدعاء API مباشر) الذي غيّر السجل المُشغِّل — لا يحتاج التطبيق أبدًا إلى "أن يتذكر" إنشاء الحالة البديلة أيضًا، على سبيل المثال. |

[السابق: الأدوار والصلاحيات](03-roles-and-permissions.md) · [التالي: الإعداد](05-setup.md)

</div>
