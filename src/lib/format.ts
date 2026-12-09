import type { Course, Currency } from "../types";

/** يعرض مبلغاً بعملة معيّنة. لا يوجد أي تحويل هنا: الرقم كما هو مكتوب. */
export function formatPrice(amount: number, currency: Currency): string {
  return `${amount.toLocaleString("en-US")} ${currency.symbol}`;
}

/** سعر الكورس في عملة معيّنة، أو null إذا لم يُحدَّد لها سعر */
export function priceIn(course: Course, code: string): number | null {
  if (code === "EGP") return course.price;
  const value = (course.prices as Record<string, number | undefined>)[code];
  return typeof value === "number" ? value : null;
}

export function coursePrice(course: Course, currency: Currency): number | null {
  return priceIn(course, currency.code);
}

export function lessonsLabel(count: number): string {
  if (count === 1) return "درس واحد";
  if (count === 2) return "درسان";
  if (count >= 3 && count <= 10) return `${count} دروس`;
  return `${count} درساً`;
}

export function countLessons(course: Course): number {
  return course.curriculum.reduce((total, unit) => total + unit.lessons.length, 0);
}

/** معرّف الدرس الكامل الذي يستخدمه خادم البث للتحقق من الاستحقاق */
export function lessonKey(course: Course, lessonId: string): string {
  return `${course.slug}/${lessonId}`;
}
