import { CreditCard, MessageCircle, Smartphone, Wallet } from "lucide-react";
import { CopyButton } from "./CopyButton";
import { btn } from "./ui";
import { useStore } from "../context/StoreContext";
import type { SiteConfigType } from "../lib/content";
import type { PaymentMethod } from "../types";

/**
 * طرق الدفع الثلاثة المعتمدة: بطاقة بنكية (فيزا/ماستركارد)، محفظة فودافون كاش،
 * وتحويل إنستاباي. كل القيم تُقرأ من إعدادات الموقع التي يحفظها من لوحة التحكم،
 * والطريقة التي لم تُضبط بياناتها لا تظهر للعميل إطلاقاً.
 */
export interface PayRoute {
  id: PaymentMethod;
  label: string;
  hint: string;
  icon: typeof Wallet;
  /** اسم الخانة التي يحوّل عليها العميل */
  fieldLabel: string;
  /** القيمة المضبوطة، أو نص فارغ إن لم تُضبط بعد */
  value: string;
  holder: string;
  /** ما يرسله العميل وما يصله في المقابل */
  steps: string[];
}

export function paymentRoutes(config: SiteConfigType): PayRoute[] {
  const { visa, vodafoneCash, instapay } = config.payment;

  return [
    {
      id: "visa",
      label: "فيزا / ماستركارد",
      hint: "بطاقة بنكية",
      icon: CreditCard,
      fieldLabel: "رابط الدفع الآمن بالبطاقة",
      value: visa.link.trim(),
      holder: visa.merchant.trim(),
      steps: [
        "افتح رابط الدفع الآمن وادفع بالبطاقة من أي بنك.",
        "لا نطلب بيانات بطاقتك على هذا الموقع إطلاقاً؛ الدفع يتم على صفحة البوابة.",
        "بعد نجاح الدفع أرسل صورة التأكيد على واتساب، ونفعّل اشتراكك ونرسل لك تأكيداً.",
      ],
    },
    {
      id: "vodafone_cash",
      label: "فودافون كاش",
      hint: "تحويل إلى محفظة",
      icon: Smartphone,
      fieldLabel: "رقم محفظة التحويل",
      value: vodafoneCash.number.trim(),
      holder: vodafoneCash.holder.trim(),
      steps: [
        "حوّل المبلغ بالضبط على رقم المحفظة أعلاه من تطبيق فودافون كاش.",
        "أرسل صورة التحويل على واتساب مع اسمك واسم البرنامج.",
        "نراجع التحويل ونفعّل اشتراكك، ويصلك تأكيد بالتفعيل.",
      ],
    },
    {
      id: "instapay",
      label: "إنستاباي",
      hint: "تحويل لحظي من البنك",
      icon: Wallet,
      fieldLabel: "عنوان الدفع (IPA)",
      value: instapay.address.trim(),
      holder: instapay.holder.trim(),
      steps: [
        "حوّل المبلغ بالضبط على عنوان الدفع أعلاه من تطبيق بنكك.",
        "أرسل صورة التحويل على واتساب مع اسمك واسم البرنامج.",
        "نراجع التحويل ونفعّل اشتراكك، ويصلك تأكيد بالتفعيل.",
      ],
    },
  ];
}

/** الطرق التي ضُبطت بياناتها فقط، وهي التي يجوز عرضها للعميل */
export function activePaymentRoutes(config: SiteConfigType): PayRoute[] {
  return paymentRoutes(config).filter((route) => route.value.length > 0);
}

function RouteCard({ route }: { route: PayRoute }) {
  const Icon = route.icon;
  const isLink = route.value.startsWith("http");

  return (
    <article className="flex flex-col rounded-3xl border border-line bg-cream p-5 md:p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-tint text-brand">
          <Icon className="size-5" strokeWidth={1.8} />
        </span>
        <div className="leading-tight">
          <h3 className="font-display text-lg font-extrabold">{route.label}</h3>
          <p className="text-xs text-ink-soft">{route.hint}</p>
        </div>
      </div>

      <div className="mt-5">
        <p className="mb-1.5 text-xs text-ink-soft">{route.fieldLabel}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-cream-2 px-4 py-3">
          <span dir="ltr" className="text-start font-display text-base font-extrabold tracking-wide break-all">
            {route.value}
          </span>
          <CopyButton value={route.value} />
        </div>
        {route.holder && (
          <p className="mt-2 text-xs text-ink-soft">
            باسم: <strong className="text-ink">{route.holder}</strong>
          </p>
        )}
      </div>

      <ol className="mt-4 space-y-1.5 text-sm leading-7 text-ink-soft">
        {route.steps.map((step, index) => (
          <li key={step} className="flex gap-2">
            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-cream-3 text-[11px] font-bold text-ink">
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>

      {isLink && (
        <a href={route.value} target="_blank" rel="noopener noreferrer" className={btn("primary", "md", "mt-4 w-full")}>
          افتح صفحة الدفع بالبطاقة
        </a>
      )}
    </article>
  );
}

export function PaymentMethods({ compact = false }: { compact?: boolean }) {
  const { config } = useStore();
  const routes = activePaymentRoutes(config);
  const wa = `https://wa.me/${config.whatsappNumber}`;

  return (
    <div className="rounded-[2rem] border border-line bg-cream-2/60 p-6 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-wide text-gold-ink">طرق الدفع</p>
          <h2 className={`mt-1 font-display font-extrabold ${compact ? "text-2xl" : "text-2xl md:text-3xl"}`}>
            ادفع بالطريقة التي تناسبك
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-ink-soft">
            كل برنامج يُدفع منفصلاً بسعره المعلن، والدفع بالجنيه المصري.
          </p>
        </div>
        <a href={wa} target="_blank" rel="noopener noreferrer" className={btn("secondary", "md")}>
          <MessageCircle className="size-5 text-brand" /> اسأل عن الدفع
        </a>
      </div>

      {routes.length > 0 ? (
        <div className={`mt-6 grid gap-4 ${routes.length > 1 ? "md:grid-cols-3" : "md:max-w-md"}`}>
          {routes.map((route) => (
            <RouteCard key={route.id} route={route} />
          ))}
        </div>
      ) : (
        <div className="mt-6 rounded-3xl border border-dashed border-line bg-cream px-5 py-6">
          <p className="font-display text-lg font-bold">الدفع يتم بالتنسيق معنا</p>
          <p className="mt-1 text-sm leading-7 text-ink-soft">
            تواصل معنا على واتساب لاختيار طريقة الدفع المناسبة وإتمام اشتراكك.
          </p>
          <a href={wa} target="_blank" rel="noopener noreferrer" className={btn("primary", "md", "mt-4")}>
            <MessageCircle className="size-5" /> تواصل عبر واتساب
          </a>
        </div>
      )}

      {config.payment.notes.length > 0 && routes.some((r) => r.id !== "visa") && (
        <ul className="mt-5 space-y-1.5 border-t border-line pt-4 text-sm leading-7 text-ink-soft">
          {config.payment.notes.map((note) => (
            <li key={note} className="flex gap-2">
              <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-gold" /> {note}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
