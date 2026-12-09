interface SafeerLogoProps {
  className?: string;
  variant?: "full" | "icon" | "mark";
  size?: "sm" | "md" | "lg" | "xl";
}

/** شعار الشركة الرسمي (الشكل الكامل أو العلامة وحدها) */
export function SafeerLogo({
  className = "",
  variant = "full",
  size = "md",
}: SafeerLogoProps) {
  const heights = {
    sm: "h-8",
    md: "h-11",
    lg: "h-14",
    xl: "h-20",
  };

  const base = import.meta.env.BASE_URL;
  // العلامة وحدها بخلفية كلون الموقع، والشكل الكامل يُدمج بالضرب على الخلفيات الفاتحة
  const blend = variant === "full" ? "mix-blend-multiply" : "";
  const src = variant === "full" ? `${base}brand/safeer-logo.webp` : `${base}brand/safeer-mark.webp`;

  return (
    <img
      src={src}
      alt="سفير لتطوير الأعمال والتسويق"
      className={`${heights[size]} w-auto shrink-0 ${blend} ${className}`}
    />
  );
}
