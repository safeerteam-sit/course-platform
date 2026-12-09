import { useState } from "react";
import { ChevronDown, LogOut, Menu, ShieldCheck, ShoppingBag, UserRound, X } from "lucide-react";
import { siteConfig } from "../config";
import { useAuth } from "../context/AuthContext";
import { useStore } from "../context/StoreContext";
import { Link, goToSection, useRoute } from "../lib/router";
import { SafeerLogo } from "./SafeerLogo";

const navLinkClass =
  "rounded-full px-4 py-2 text-[15px] font-medium text-ink-soft transition-colors hover:bg-cream-2 hover:text-ink";

export function Navbar() {
  const { cartIds, setCartOpen, currency, setCurrencyCode } = useStore();
  const { user, isAdmin, openAuthModal, signOut } = useAuth();
  const path = useRoute();
  const [menuOpen, setMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  const isHome = path === "/";
  const isCourses = path.startsWith("/courses");
  const isInstructor = path === "/instructor";

  return (
    <header className="glass sticky top-0 z-40 border-b border-line/70">
      <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between gap-3 px-4 md:px-8">
        <Link to="/" onClick={closeMenu} className="flex items-center gap-2.5">
          <SafeerLogo size="md" variant="mark" />
          <span className="flex flex-col leading-none">
            <span className="font-display text-xl font-black tracking-tight text-ink">سفير</span>
            <span className="mt-1 text-[10px] font-bold text-ink-soft">لتطوير الأعمال والتسويق</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="التنقل الرئيسي">
          <Link to="/" className={`${navLinkClass} ${isHome ? "bg-cream-2 text-ink!" : ""}`}>
            الرئيسية
          </Link>
          <Link to="/courses" className={`${navLinkClass} ${isCourses ? "bg-cream-2 text-ink!" : ""}`}>
            البرامج
          </Link>
          <button type="button" onClick={() => goToSection("why")} className={navLinkClass}>
            لماذا نحن
          </button>
          <button type="button" onClick={() => goToSection("faq")} className={navLinkClass}>
            الأسئلة الشائعة
          </button>
          <Link
            to="/instructor"
            className={`ms-2 inline-flex items-center gap-2 rounded-full border border-gold/60 bg-gold-tint px-4 py-2 text-[15px] font-semibold text-gold-ink transition-all duration-300 hover:-translate-y-0.5 hover:shadow-soft ${isInstructor ? "ring-2 ring-gold/50" : ""}`}
          >
            <UserRound className="size-4" /> عن المحاضر
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <label className="relative hidden sm:block">
            <span className="sr-only">العملة</span>
            <select
              value={currency.code}
              onChange={(event) => setCurrencyCode(event.target.value)}
              className="appearance-none rounded-full border border-line bg-cream-2 py-2 ps-4 pe-9 text-sm font-medium text-ink"
            >
              {siteConfig.currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
          </label>

          {/* زر تسجيل الدخول / بروفايل المستخدم */}
          {user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserDropdownOpen((o) => !o)}
                className="flex items-center gap-2 rounded-full border border-orange-500/35 bg-cream-2/90 py-1.5 ps-1.5 pe-3 text-xs font-bold text-ink hover:border-orange-500 hover:shadow-xs transition-all cursor-pointer"
              >
                {user.user_metadata?.avatar_url ? (
                  <img
                    src={user.user_metadata.avatar_url}
                    alt={user.user_metadata?.full_name || "المستخدم"}
                    className="size-7 rounded-full object-cover ring-1 ring-orange-500"
                  />
                ) : (
                  <span className="grid size-7 place-items-center rounded-full bg-linear-to-br from-[#7C3AED] to-[#EA580C] text-white text-[11px] font-black">
                    {(user.user_metadata?.full_name || user.email || "U").charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="hidden sm:inline max-w-[90px] truncate">
                  {user.user_metadata?.full_name?.split(" ")[0] || "حسابي"}
                </span>
                <ChevronDown className="size-3.5 text-ink-soft" />
              </button>

              {userDropdownOpen && (
                <div className="absolute end-0 top-full mt-2 w-52 overflow-hidden rounded-2xl border border-line bg-cream p-1.5 shadow-[0_15px_35px_-10px_rgba(0,0,0,0.15)] z-50 animate-in fade-in zoom-in-95">
                  <div className="px-3 py-2 border-b border-line/60">
                    <p className="text-xs font-bold text-ink truncate">{user.user_metadata?.full_name || "مرحباً بك"}</p>
                    <p className="text-[10px] text-ink-soft truncate">{user.email}</p>
                  </div>
                  {isAdmin && (
                    <Link
                      to="/admin"
                      onClick={() => setUserDropdownOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-purple-700 hover:bg-purple-50 transition-colors"
                    >
                      <ShieldCheck className="size-4" />
                      لوحة تحكم الإدارة
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setUserDropdownOpen(false);
                      signOut();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <LogOut className="size-4" />
                    تسجيل الخروج
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={openAuthModal}
              className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/40 bg-gradient-to-r from-orange-500/15 via-purple-500/10 to-orange-500/10 px-3.5 py-2 text-xs font-black text-orange-900 shadow-xs hover:border-orange-500 hover:shadow-sm hover:scale-[1.02] active:scale-95 transition-all cursor-pointer"
            >
              <UserRound className="size-3.5 text-[#EA580C]" />
              <span className="hidden sm:inline">دخول</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            aria-label={`السلة، ${cartIds.length} برنامج`}
            className="relative grid size-11 place-items-center rounded-full bg-brand text-cream shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:bg-brand-dark"
          >
            <ShoppingBag className="size-5" />
            {cartIds.length > 0 && (
              <span className="absolute -top-1 -end-1 grid size-5 place-items-center rounded-full bg-gold text-[11px] font-bold text-ink">
                {cartIds.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? "إغلاق القائمة" : "فتح القائمة"}
            aria-expanded={menuOpen}
            className="grid size-11 place-items-center rounded-full border border-line bg-cream-2 lg:hidden"
          >
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="animate-pop px-4 pb-4 lg:hidden">
          <nav className="flex flex-col rounded-3xl border border-line bg-cream p-2 shadow-soft" aria-label="القائمة">
            <Link to="/" onClick={closeMenu} className={`${navLinkClass} py-3`}>
              الرئيسية
            </Link>
            <Link to="/courses" onClick={closeMenu} className={`${navLinkClass} py-3`}>
              البرامج
            </Link>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                goToSection("why");
              }}
              className={`${navLinkClass} py-3 text-start`}
            >
              لماذا نحن
            </button>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                goToSection("faq");
              }}
              className={`${navLinkClass} py-3 text-start`}
            >
              الأسئلة الشائعة
            </button>
            <Link
              to="/instructor"
              onClick={closeMenu}
              className="mt-1 flex items-center gap-2 rounded-2xl bg-gold-tint px-4 py-3 text-[15px] font-semibold text-gold-ink"
            >
              <UserRound className="size-4" /> عن المحاضر
            </Link>
            <label className="mt-1 flex items-center justify-between rounded-2xl bg-cream-2 px-4 py-3 text-[15px] sm:hidden">
              <span className="font-medium text-ink-soft">العملة</span>
              <select
                value={currency.code}
                onChange={(event) => setCurrencyCode(event.target.value)}
                className="rounded-full border border-line bg-cream px-4 py-1.5 text-sm font-medium"
              >
                {siteConfig.currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </nav>
        </div>
      )}
    </header>
  );
}
