<div dir="rtl">

# 11. النشر

[العودة إلى الفهرس](index.md)

## البناء والنشر

```bash
npx tsc -b --noEmit          # 1. Typecheck
npm run build                # 2. Build -> ./dist
pac auth select --index 1    # 3. Select the "Code App Development" auth profile
pac code push                # 4. Upload ./dist to Power Platform
```

يقرأ `pac code push` ملف `power.config.json` لمعرفة `appId` و`environmentId` المستهدفين ويرفع محتويات `./dist` كحزمة ذلك الـ Code App.

## البيئات

| البيئة | الرابط | الدور |
|---|---|---|
| Code App Development | `org998df960.crm4.dynamics.com` | تستضيف الـ Code App نفسه — هدف `pac code push`. تحتوي على حل (solution) باسم `DentalLabServicesRequests`، مكوّنه الوحيد هو هذا الـ Code App (مسجَّل تحت الغطاء كمكوّن من نوع Canvas App يحمل حزمة React المبنية). |
| DT New | `org319b4ea9.crm4.dynamics.com` | بيئة Dataverse أشار إليها اتصال بيانات التطبيق سابقًا |
| Live Environment | `org19eaa06a.crm4.dynamics.com` | البيئة التي يشير إليها اتصال بيانات التطبيق حاليًا |

> **ملاحظة:** لم يُعثَر على خط أنابيب رسمي لترقية الحلول (Dev → Test → Prod) لهذا الـ Code App — النشر حاليًا هو عملية `pac code push` مباشرة إلى بيئة هدف واحدة، مُحدَّدة في `power.config.json`. راجع [الأسئلة المفتوحة](../internal/open-questions.md) لتأكيد استراتيجية البيئة طويلة المدى المقصودة.

## ملفات تعريف `pac auth`

تشغيل أوامر `pac` أخرى خلال جلسة ما قد يُبدِّل بصمت ملف التعريف النشط للمصادقة. **دائمًا** شغّل `pac auth select` لملف تعريف "Code App Development" مباشرة قبل `pac code push` — لا تفترض أن ملف تعريف تم اختياره سابقًا في الجلسة ما زال نشطًا.

```bash
pac auth list     # confirm which profile is active (marked *)
```

## تبديل بيئة البيانات

بيئة بيانات التطبيق ليست إعدادًا في `power.config.json` ولا مفتاح تحكم إداري — بل هي ثابت واحد:

```ts
// src/lib/crossOrgDataverse.ts
export const TARGET_ORG = 'https://org19eaa06a.crm4.dynamics.com';
```

تغييرها يتطلب: تعديل الثابت ← إعادة البناء ← `pac auth select` (Code App Development) ← `pac code push`. يجب أن يتوفر كل جدول في [مصادر البيانات](07-data-sources.md)، بأسماء حقول مطابقة، في أي بيئة يشير إليها هذا الثابت، ويجب أن يحمل المستخدمون دور أمان Dataverse مناسبًا فيها.

## مراجع الاتصال (Connection References)

مرجع اتصال واحد مسجَّل في `power.config.json`، لموصل Microsoft Dataverse (`shared_commondataserviceforapps`). وهو الاتصال الوحيد الذي تستخدمه خدمات التطبيق المُولَّدة لبيئته الأصلية؛ تعيد استدعاءات عبر البيئات الموضحة في [البنية التقنية](04-architecture.md) استخدام نفس الموصل الأساسي، مُوجَّهةً على مستوى العمليات العامة إلى بيئة البيانات.

## كيف تُنشَر التدفقات

التدفقات الأربعة الموضحة في [تدفقات Power Automate](08-power-automate-flows.md) **ليست جزءًا من نشر هذا الـ Code App** — بل تعيش ضمن حل في بيئة البيانات (Live Environment)، وتُنشَر كجزء منه، بشكل مستقل عن `pac code push`. لم يتمكن هذا الجهد التوثيقي من تصدير أو فحص ذلك الحل مباشرة (راجع الملاحظة في أعلى [تدفقات Power Automate](08-power-automate-flows.md))؛ يجب أن يمر نشر أو تعديل تلك التدفقات عبر أيًّا كانت عملية إدارة دورة حياة التطبيق (ALM) القائمة على الحلول المستخدمة لتلك البيئة، وليس عبر هذا المستودع.

[السابق: الأدوار والصلاحيات — تقني](10-roles-and-permissions-technical.md) · [التالي: التحسينات المستقبلية](12-roadmap.md)

</div>
