<div dir="rtl">

# 7. مصادر البيانات

[العودة إلى الفهرس](index.md)

## الموصل (Connector)

يوجد موصل Power Platform واحد فقط مسجّل لهذا التطبيق (`power.config.json` ← `connectionReferences`):

| الموصل | مصدر البيانات | المصادقة |
|---|---|---|
| Microsoft Dataverse (`shared_commondataserviceforapps`) | `commondataserviceforapps` | OAuth (المستخدم المسجّل دخوله، عبر Microsoft Entra ID) |

يُستخدم بطريقتين في الكود: الخدمات **المُولَّدة** لكل جدول (`src/generated/services/`، مقتصرة على بيئة التطبيق الأصلية) والخدمات **عبر البيئات** (`src/lib/crossOrgServices.ts`، تستخدمها كل صفحة) التي تصل إلى بيئة البيانات المنفصلة. راجع [البنية التقنية](04-architecture.md).

## الجداول المستخدمة، وأين

| الجدول (الاسم المعروض) | الاسم المنطقي (Logical name) | يُستخدم في | الأعمدة الرئيسية المستخدمة |
|---|---|---|---|
| طلب الحالة (Case Request) | `dl_caserequests` | لوحة المتابعة، مركز الإنتاج، موافقات الإعادة، الأداء | `dl_name`, `dl_status`, `dl_doctor`, `dl_patientksa`, `dl_services`, `dl_subspeciality`, `dl_tooth21`, `dl_shade`/`dl_newshade`, `dl_requestdatetime`, `dl_deliverydate`, `dl_remakeflag`, `dl_remakereason`, `dl_remakenotes`, `dl_remakecaserefrence`, `dl_rejectionreason` |
| خطوة الحالة (Case Step) | `dl_casesteps` | لوحة المتابعة (قراءة)، مركز الإنتاج، الأداء | `dl_case`, `dl_step`, `dl_assignedtechnician`, `dl_stepstatus`, `dl_startedat`, `dl_finishedat`, `dl_delayflag`, `dl_delayreason`, `dl_delayjustification`, `dl_tatflag` |
| خطوات خدمات DL (مرجعي) | `dl_dlservicesstepses` | مركز الإنتاج، لوحة المتابعة | اسم الخطوة، رقم التسلسل، الخدمة الأصل |
| خدمات DL (مرجعي) | `dl_dlserviceses` | لوحة المتابعة، مركز الإنتاج، موافقات الإعادة، الأداء | اسم الخدمة |
| التخصص الفرعي (مرجعي) | `dl_subspecialities` | لوحة المتابعة، موافقات الإعادة، الأداء | الاسم |
| الفني (مرجعي) | `dl_technicians` | مركز الإنتاج، الأداء | `dl_name`, `dl_technicianname` (ربط إلى جدول المستخدمين) |
| سبب التأخير (مرجعي) | `dl_delayreasons` | مركز الإنتاج، الأداء | نص السبب |
| سبب الإعادة (مرجعي) | `dl_remakereasons` | لوحة المتابعة، موافقات الإعادة، الأداء | نص السبب، الفئة |
| موافقات الإعادة | `dl_remakeapprovalses` | لوحة المتابعة (قراءة)، موافقات الإعادة | `dl_case`, `dl_advisordecision`, `dl_advisorjustification`, `dl_remakereason` |
| الصب (Pouring) | `dl_pourings` | محطة الصب | `dl_case`, `dl_pouringstatus`, `dl_completiondate`, `dl_PouringTechician` |
| مرضى KSA | `opd_ksapatientses` | لوحة المتابعة، مركز الإنتاج، محطة الصب، الأداء | الاسم، الهاتف، الكود، وحدة العمل |
| المستخدمون | `systemusers` | كل صفحة (هوية الطبيب، هوية الفني، المستخدم الحالي وحل الأدوار) | الاسم الكامل، البريد الإلكتروني، اسم النطاق (domain name)، معرّف كائن Azure AD |
| علاقة الدور / دور الأمان | `role` (+ `systemuserroles`) | حل الأدوار (`src/lib/roles.ts`) | اسم الدور |
| متابعة التأخير (Delay Follow Up) | `dl_delayfollowups` | *لا يقرأه هذا التطبيق* — يُكتب بواسطة تدفق Dataverse عند تأخر خطوة؛ راجع [تدفقات Power Automate](08-power-automate-flows.md) | — |

## جداول موجودة لكن غير مستخدمة من قبل هذا التطبيق

يعرض اتصال Dataverse أيضًا هذه الجداول، المولَّدة في الكود بواسطة الأدوات، لكن لا توجد صفحة في هذا التطبيق تقرأها أو تكتب إليها:

| الجدول | الاسم المنطقي | ملاحظة |
|---|---|---|
| المريض (Patient) | `dl_patients` | يستخدم التطبيق **مرضى KSA** (`opd_ksapatientses`) بدلاً من ذلك |
| خدمات KSA | `opd_ksaserviceses` | يستخدم التطبيق **خدمات DL** (`dl_dlserviceses`) بدلاً من ذلك |
| زيارات KSA | `opd_ksavisitses` | يحتوي طلب الحالة على عمود ربط (lookup) لهذا الجدول، لكن لا توجد صفحة تقرأه |

## قيم الخيارات (option set) المستخدمة في الكود

| الحقل | القيم |
|---|---|
| `dl_caserequests.dl_status` | New، Remake، Rejected، Fail Remake، Done |
| `dl_casesteps.dl_stepstatus` | Not Started، In Progress، Delayed، Done |
| `dl_pourings.dl_pouringstatus` | Done، Not Done |
| `dl_remakeapprovalses.dl_advisordecision` | Approve، Reject |
| `dl_caserequests.dl_remakeflag` | Yes، No |
| `dl_caserequests.dl_shade` / `dl_newshade` | دليل الظلال (Shade guide) A1–D4 |
| `dl_caserequests.dl_tooth21` | أرقام أسنان FDI من 11 إلى 48 (اختيار متعدد) |

## التخزين المؤقت (Caching)

يتم تخزين الجداول المرجعية (الخدمات، الفنيون، المستخدمون، إلخ — وليس بيانات الحالات، التي تُجلب دائمًا بشكل حديث) مؤقتًا في ذاكرة المتصفح لمدة 5 دقائق لتجنب إعادة الجلب عند كل تبديل صفحة. يُمسح هذا التخزين المؤقت تلقائيًا عند إعادة تحميل كامل للصفحة، وبشكل صريح مباشرة بعد إنشاء سجل مرجعي جديد (مثل فني جديد) ليظهر فورًا.

[السابق: هيكل المشروع](06-project-structure.md) · [التالي: تدفقات Power Automate](08-power-automate-flows.md)

</div>
