<div dir="rtl">

# 5. الإعداد

تشغيل المشروع على جهازك.

[العودة إلى الفهرس](index.md)

## المتطلبات الأساسية

| الأداة | ملاحظات |
|---|---|
| Node.js | إصدار LTS حديث (تعتمد تبعيات المشروع — Vite 7، TypeScript ~5.9 — على إصدار Node حديث؛ لا يوجد حد أدنى محدد بدقة في `package.json`، راجع [الأسئلة المفتوحة](../internal/open-questions.md)) |
| npm | يأتي مع Node.js |
| واجهة سطر أوامر Power Platform (`pac CLI`) | تُثبَّت عبر `@microsoft/power-apps-cli` (تبعية تطوير) أو بشكل عام؛ تُستخدم للمصادقة والنشر |
| Git | لاستنساخ المستودع |
| بيئة تطوير (IDE) تدعم TypeScript | مثل Visual Studio Code |
| الوصول إلى مستأجر (tenant) Power Platform الخاص بأندلسية | حساب Microsoft Entra ID له وصول إلى بيئة Dataverse "Code App Development"، ودور أمان Dataverse يملك صلاحيات الجدول المناسبة في بيئة البيانات (راجع [مصادر البيانات](07-data-sources.md)) |

## 1. استنساخ المستودع

```bash
git clone https://github.com/asmaamohamed14/Dental-Lab-Services-Requests.git
cd Dental-Lab-Services-Requests/DentalLab
```

## 2. تثبيت التبعيات

```bash
npm install
```

## 3. تسجيل الدخول واختيار البيئة الصحيحة

```bash
pac auth list
```

تأكد من وجود ملف تعريف (profile) يشير إلى بيئة **Code App Development**؛ وإن لم يكن موجودًا، أنشئ واحدًا:

```bash
pac auth create --url https://org998df960.crm4.dynamics.com
```

اختره (افعل ذلك دائمًا قبل أي خطوة نشر، لأن أوامر `pac` الأخرى قد تُبدّل ملف التعريف النشط):

```bash
pac auth select --index <index-of-Code-App-Development>
```

## 4. التشغيل محليًا

```bash
npm run dev
```

يُشغِّل هذا التطبيق على `http://localhost:3000` (مُهيّأ في `power.config.json`). يتصل بالبيئة **الفعلية (live)** لبيانات Dataverse عبر الشبكة — لا توجد وضعية عمل دون اتصال أو بيانات وهمية، لذا يجب التعامل مع أي تغييرات في البيانات أثناء الاختبار المحلي على أنها حقيقية.

## 5. فحص الأنواع والتدقيق اللغوي للكود (Lint)

```bash
npx tsc -b --noEmit
npm run lint
```

## 6. البناء

```bash
npm run build
```

ينتج بناء إنتاج (production build) في `./dist`.

## 7. النشر

```bash
pac auth select --index <index-of-Code-App-Development>
pac code push
```

راجع [النشر](11-deployment.md) للإجراء الكامل، بما في ذلك كيفية توجيه التطبيق إلى بيئة بيانات Dataverse مختلفة.

[السابق: البنية التقنية](04-architecture.md) · [التالي: هيكل المشروع](06-project-structure.md)

</div>
