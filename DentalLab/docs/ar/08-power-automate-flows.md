<div dir="rtl">

# 8. تدفقات Power Automate

[العودة إلى الفهرس](index.md)

> **ملاحظة حول المصدر:** هذه التدفقات **غير مخزّنة في مستودع الكود هذا** — تعيش تدفقات Dataverse المُشغَّلة (Dataverse-triggered flows) داخل بيئة Dataverse التي تستضيف الجداول المُشغِّلة (بيئة البيانات، "Live Environment")، وليس داخل بيئة الـ Code App الخاصة بها. تمت محاولة تصدير للقراءة فقط لحل بيئة الـ Code App الأصلية (`DentalLabServicesRequests`) لأغراض هذا التوثيق، وتأكد أنه يحتوي فقط على الـ Code App نفسه — لا تدفقات فيه. كما تمت محاولة سرد الحلول (solutions) مباشرة في Live Environment وتم رفضها بسبب عدم توفر صلاحية `prvReadPublisher` في تلك البيئة. لذا فإن منطق التدفقات أدناه أُعيد بناؤه من لقطات شاشة (screenshots) لواجهات مصمم التدفقات تمت مراجعتها مع مالك العمل، بالإضافة إلى تعليقات داعمة في كود مصدر التطبيق. تعذّر تأكيد **أسماء التدفقات** الدقيقة من أي من المصدرين وتم وضع تسميات وصفية لها أدناه — راجع [الأسئلة المفتوحة](../internal/open-questions.md).

## الملخص

| التدفق | المُشغِّل (Trigger) | الغرض |
|---|---|---|
| A — إعداد الحالة (Case Onboarding) | **إضافة** صف طلب حالة | إنشاء مهمة الصب الخاصة بالحالة تلقائيًا وخطوة حالة واحدة لكل خطوة محددة للخدمة المختارة |
| B — متابعة التأخير والإشعار | **تعديل** عمود `dl_delayflag` في خطوة الحالة | تسجيل سجل متابعة تأخير وإرسال إشعار بالبريد الإلكتروني |
| C — موافقة الإعادة وإشعار المستشار | **تعديل** `dl_remakeflag` في طلب الحالة إلى Yes | إنشاء سجل موافقة إعادة وإرسال بريد إلكتروني للمستشار بأن هناك قرارًا مطلوبًا |
| D — إنشاء حالة الإعادة | **تعديل** `dl_advisordecision` في موافقة الإعادة إلى Approve | إنشاء طلب الحالة البديل |

## كيف يتفاعل التطبيق والتدفقات

```mermaid
flowchart LR
    App["DentalLab Pro\n(Code App)"] -->|creates/updates records| DV[("Dataverse tables\n(Live Environment)")]
    DV -->|triggers on row added/modified| A[Flow A: Case Onboarding]
    DV -->|triggers on dl_delayflag change| B[Flow B: Delay Follow-Up]
    DV -->|triggers on dl_remakeflag = Yes| C[Flow C: Remake Approval]
    DV -->|triggers on dl_advisordecision = Approve| D[Flow D: Remake Case Creation]
    A -->|writes Pouring + Case Steps| DV
    B -->|writes Delay Follow Up + sends email| DV
    C -->|writes Remake Approval + sends email| DV
    D -->|writes new Case Request| DV
    DV -->|read back| App
```

---

## التدفق A — إعداد الحالة (Case Onboarding)

| | |
|---|---|
| **الغرض** | بمجرد طلب حالة جديدة، إعداد كل ما يحتاجه المعمل للبدء بالعمل عليها تلقائيًا، دون إدخال بيانات يدوي. |
| **نوع المُشغِّل** | Dataverse: "When a row is added, modified or deleted" — نوع التغيير **Added**، الجدول **Case Requests**، النطاق **Organization** |
| **المدخلات** | سجل طلب الحالة المُنشأ حديثًا (وتحديدًا، الخدمة المختارة فيه) |
| **المخرجات** | صف صب (Pouring) جديد واحد؛ وصف خطوة حالة (Case Step) واحد لكل خطوة محددة لخدمة الحالة |
| **الموصلات / مصادر البيانات** | Microsoft Dataverse فقط |
| **من أين يُستدعى في التطبيق** | لا يستدعيه التطبيق مباشرة — يُطلَق تلقائيًا كلما أنشأ `Dl_caserequestsService.create(...)` (`src/pages/Dashboard.tsx`) حالة بنجاح |

### المنطق

```mermaid
flowchart TD
    T[Trigger: Case Request added] --> P[Add a new row: Pouring\nlinked to the new case]
    T --> L[List rows: DL Services Steps\nwhere Service = the case's Service\nsorted by sequence number]
    L --> E[Apply to each step found]
    E --> S[Add a new row: Case Step\nlinked to the case and this step]
```

---

## التدفق B — متابعة التأخير والإشعار

| | |
|---|---|
| **الغرض** | إظهار تأخيرات الإنتاج فور تمييزها، بدلاً من اكتشافها لاحقًا فقط. |
| **نوع المُشغِّل** | Dataverse: "When a row is added, modified or deleted" — نوع التغيير **Modified**، الجدول **Case Steps**، النطاق **Organization**، بمراقبة عمود **`dl_delayflag`** |
| **المدخلات** | سجل خطوة الحالة المُعدَّل |
| **المخرجات** | صف متابعة تأخير (Delay Follow Up) جديد؛ بريد إلكتروني للإشعار |
| **الموصلات / مصادر البيانات** | Microsoft Dataverse؛ موصل Outlook/البريد الإلكتروني ("Send an email (V2)") |
| **من أين يُستدعى في التطبيق** | لا يستدعيه التطبيق مباشرة — يُطلَق كلما حفظت `src/pages/ProductionHub.tsx` خطوة بتغيير حالة/علامة التأخير الخاصة بها |

### المنطق

```mermaid
flowchart TD
    T[Trigger: Case Step's dl_delayflag changes] --> G1[Get the related Case Request]
    G1 --> G2[Get the related KSA Patient]
    G2 --> D[Add a new row: Delay Follow Up]
    D --> M[Send an email notification]
```

> **تفصيل تهيئة ملاحَظ:** مستلم بريد الإشعار حاليًا هو صندوق بريد مُسمّى محدد وليس دورًا يُحَلّ ديناميكيًا (مثل "مشرف معمل الحالة"). راجع [الأسئلة المفتوحة](../internal/open-questions.md).

---

## التدفق C — موافقة الإعادة وإشعار المستشار

| | |
|---|---|
| **الغرض** | بمجرد تمييز حالة لإعادة التصنيع، وضعها رسميًا في قائمة انتظار قرار المستشار والتأكد من إشعاره — بحيث لا يُمكن تمييز إعادة تصنيع ثم نسيانها. |
| **نوع المُشغِّل** | Dataverse: "When a row is added, modified or deleted" — نوع التغيير **Modified**، الجدول **Case Requests**، النطاق **Organization**، بمراقبة **`dl_remakeflag`**، بتصفية `dl_remakeflag eq Yes` |
| **المدخلات** | طلب الحالة الذي تم تمييزه للتو لإعادة التصنيع |
| **المخرجات** | صف موافقة إعادة (Remake Approval) جديد (مرتبط بالحالة، والقرار متروك معلّقًا)؛ بريد إلكتروني "مطلوب قرار إعادة تصنيع" |
| **الموصلات / مصادر البيانات** | Microsoft Dataverse؛ موصل Outlook/البريد الإلكتروني |
| **من أين يُستدعى في التطبيق** | لا يستدعيه التطبيق مباشرة — يُطلَق كلما عيّنت `src/pages/Dashboard.tsx` `dl_remakeflag = Yes` (عبر إجراء "Remake") |

### المنطق

```mermaid
flowchart TD
    T["Trigger: Case Request's dl_remakeflag\nchanges to Yes"] --> R[Add a new row: Remake Approval\nlinked to the case]
    R --> M["Send email: 'Remake Decision Required'\nincluding the case number, to the advisor"]
```

> **مشكلة معروفة (مؤكدة من سجل التشغيل الخاص به):** لوحظ أن هذا التدفق يُشغَّل **مرتين** لطلب إعادة تصنيع واحد، منتجًا صفَّي موافقة إعادة معلّقين مكرّرين. يتعامل التطبيق مع هذا على شاشة موافقات الإعادة عبر عرض أقدم صف معلّق فقط لكل حالة، لكن التشغيل المكرر نفسه لم يُصحَّح على مستوى التدفق. راجع [التحسينات المستقبلية](12-roadmap.md).
>
> **تفصيل تهيئة ملاحَظ:** كما في التدفق B، يُرسَل الإشعار إلى صندوق بريد مُسمّى محدد وليس إلى مستشار يُحَلّ ديناميكيًا. راجع [الأسئلة المفتوحة](../internal/open-questions.md).

---

## التدفق D — إنشاء حالة الإعادة

| | |
|---|---|
| **الغرض** | بمجرد موافقة المستشار على إعادة تصنيع، إنشاء الحالة البديلة تلقائيًا، مع نقل التفاصيل السريرية للحالة الأصلية، بحيث لا يضطر المعمل لإعادة إدخالها. |
| **نوع المُشغِّل** | Dataverse: "When a row is added, modified or deleted" — نوع التغيير **Modified**، الجدول **Remake Approvals**، النطاق **Organization**، بمراقبة **`dl_advisordecision`**، بتصفية `dl_advisordecision eq Approve` |
| **المدخلات** | صف موافقة الإعادة الذي تمت الموافقة عليه، وطلب الحالة المرتبط به |
| **المخرجات** | صف طلب حالة جديد (الحالة البديلة) |
| **الموصلات / مصادر البيانات** | Microsoft Dataverse فقط |
| **من أين يُستدعى في التطبيق** | لا يستدعيه التطبيق مباشرة — يُطلَق كلما سجّلت `src/pages/RemakeApprovals.tsx` قرار موافقة. يتعمّد التطبيق **عدم** إنشاء الحالة البديلة بنفسه، تحديدًا لتجنب أن ينشئها كلٌّ من هذا التدفق والتطبيق معًا (مما قد ينتج سجلات مكررة). |

### المنطق

```mermaid
flowchart TD
    T["Trigger: Remake Approval's dl_advisordecision\nchanges to Approve"] --> G["Get the related (original) Case Request"]
    G --> C["Add a new row: Case Request\n(the replacement case, status = Remake)"]
```

[السابق: مصادر البيانات](07-data-sources.md) · [التالي: الشاشات](09-screens.md)

</div>
