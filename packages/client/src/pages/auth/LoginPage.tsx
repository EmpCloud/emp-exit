import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  DoorOpen,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  ArrowRight,
  ClipboardCheck,
  ShieldCheck,
  BookOpen,
  Wallet,
  MessageSquare,
  Users,
  FileText,
  BarChart3,
} from "lucide-react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { Button } from "@/components/ui/Button";
import { useLogin } from "@/api/hooks";
import { useAuthStore, homeFor } from "@/lib/auth-store";
import toast from "react-hot-toast";

const FEATURES = [
  { key: "workflows", icon: ClipboardCheck },
  { key: "clearance", icon: ShieldCheck },
  { key: "knowledge", icon: BookOpen },
  { key: "settlement", icon: Wallet },
  { key: "interviews", icon: MessageSquare },
  { key: "alumni", icon: Users },
  { key: "letters", icon: FileText },
  { key: "analytics", icon: BarChart3 },
];

function Brand() {
  return (
    <div className="flex shrink-0 items-center gap-2.5">
      <span className="grid size-10 place-items-center rounded-xl bg-brand-600 text-white shadow-sm">
        <DoorOpen className="size-5" aria-hidden="true" />
      </span>
      <span
        translate="no"
        className="text-xl font-semibold tracking-tight text-foreground"
      >
        EMP Exit
      </span>
    </div>
  );
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const sessionExpired = searchParams.get("session") === "expired";
  const loginMutation = useLogin();
  const login = useAuthStore((s) => s.login);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<
    | { message: string }
    | { key: "login.failed" | "login.credentialsFailed" }
    | null
  >(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (loginError) errorRef.current?.focus();
  }, [loginError]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    try {
      const res = await loginMutation.mutateAsync({ email, password });
      if (res.success) {
        login(res.data.user, res.data.tokens);
        toast.success(
          t("login.welcomeUser", { name: res.data.user.firstName }),
        );
        navigate(homeFor(res.data.user));
      } else {
        setLoginError(
          res.error?.message
            ? { message: res.error.message }
            : { key: "login.failed" },
        );
      }
    } catch (err: any) {
      const message = err.response?.data?.error?.message;
      setLoginError(message ? { message } : { key: "login.credentialsFailed" });
    }
  }

  return (
    <div className="login-shell min-h-dvh bg-card">
      <a href="#sign-in" className="skip-link">
        {t("common.skipToMainContent")}
      </a>
      <div className="grid min-h-dvh w-full lg:grid-cols-2">
        <aside className="relative hidden flex-col border-e border-border bg-brand-50/70 px-10 py-9 lg:flex xl:px-16 dark:bg-brand-950/20">
          <Brand />
          <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center py-14">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.14em] text-brand-700 dark:text-brand-300">
              {t("login.eyebrow")}
            </p>
            <h2 className="max-w-lg text-[clamp(2rem,3.2vw,3rem)] font-semibold leading-[1.12] tracking-[-0.035em] text-foreground">
              {t("login.heroTitle")}
            </h2>
            <p className="mt-5 max-w-md text-base leading-7 text-muted-foreground">
              {t("login.heroDescription")}
            </p>
            <ul
              className="mt-9 grid grid-cols-2 gap-x-5 gap-y-4"
              aria-label={t("login.capabilities")}
            >
              {FEATURES.map(({ key, icon: Icon }) => (
                <li
                  key={key}
                  className="flex min-w-0 items-center gap-2.5 text-sm text-foreground/85"
                >
                  <Icon
                    className="size-4 shrink-0 text-brand-600 dark:text-brand-300"
                    aria-hidden="true"
                  />
                  <span>{t(`login.features.${key}`)}</span>
                </li>
              ))}
            </ul>
            <div
              aria-hidden="true"
              className="mt-10 flex items-center gap-3 rounded-2xl border border-brand-200/60 bg-card/85 p-5 shadow-[0_2px_8px_rgba(76,5,25,0.03)] dark:border-border dark:bg-card"
            >
              {[ClipboardCheck, ShieldCheck, DoorOpen].map((Icon, index) => (
                <div key={index} className="contents">
                  {index > 0 && <div className="h-px flex-1 bg-border" />}
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-brand-100 bg-brand-50 text-brand-700 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-300">
                    <Icon className="size-5" />
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>

        <section
          className="flex min-w-0 flex-col px-5 py-5 sm:px-10 sm:py-7 lg:px-12 xl:px-16"
          aria-labelledby="login-title"
        >
          <header className="flex flex-wrap items-center justify-between gap-4 lg:justify-end">
            <div className="lg:hidden">
              <Brand />
            </div>
            <div className="flex items-center gap-2">
              <LanguageSwitcher />
              <ThemeToggle />
            </div>
          </header>
          <main
            id="sign-in"
            tabIndex={-1}
            className="flex flex-1 items-center justify-center py-14 sm:py-16"
          >
            <div className="w-full max-w-[400px]">
              <span className="mb-6 grid size-12 place-items-center rounded-2xl border border-brand-100 bg-brand-50 text-brand-700 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-300">
                <DoorOpen className="size-6" aria-hidden="true" />
              </span>
              <h1
                id="login-title"
                className="text-[1.875rem] font-semibold leading-tight tracking-tight text-foreground sm:text-[2rem]"
              >
                {t("common.welcome")}
              </h1>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {t("login.subtitle")}
              </p>
              {sessionExpired && (
                <div
                  role="status"
                  className="mt-6 flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-3 text-sm leading-5 text-foreground"
                >
                  <AlertCircle
                    className="mt-0.5 size-4 shrink-0 text-warning"
                    aria-hidden="true"
                  />
                  <span>{t("login.sessionExpired")}</span>
                </div>
              )}
              {loginError && (
                <div
                  ref={errorRef}
                  id="login-error"
                  role="alert"
                  tabIndex={-1}
                  className="mt-6 flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-3 text-sm leading-5 text-danger dark:text-red-300"
                >
                  <AlertCircle
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {"key" in loginError
                      ? t(loginError.key)
                      : loginError.message}
                  </span>
                </div>
              )}
              <form
                onSubmit={handleSubmit}
                className="mt-8 space-y-5"
                aria-busy={loginMutation.isPending}
              >
                <div>
                  <label htmlFor="email" className="field-label">
                    {t("login.email")}
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setLoginError(null);
                    }}
                    required
                    autoComplete="email"
                    spellCheck={false}
                    aria-invalid={Boolean(loginError)}
                    aria-describedby={loginError ? "login-error" : undefined}
                    className="control min-h-12 text-base sm:text-sm"
                    placeholder="you@company.com"
                  />
                </div>
                <div>
                  <label htmlFor="password" className="field-label">
                    {t("login.password")}
                  </label>
                  <div className="relative">
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setLoginError(null);
                      }}
                      required
                      autoComplete="current-password"
                      aria-invalid={Boolean(loginError)}
                      aria-describedby={loginError ? "login-error" : undefined}
                      className="control min-h-12 pe-12 text-base sm:text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={
                        showPassword
                          ? t("login.hidePassword")
                          : t("login.showPassword")
                      }
                      aria-pressed={showPassword}
                      className="absolute end-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
                <Button
                  type="submit"
                  disabled={loginMutation.isPending}
                  className="min-h-12 w-full border-brand-600 bg-brand-600 text-white hover:border-brand-700 hover:bg-brand-700 motion-safe:active:scale-[0.99] active:translate-y-0"
                >
                  {loginMutation.isPending ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                  {loginMutation.isPending
                    ? t("login.signingIn")
                    : t("login.signIn")}
                  {!loginMutation.isPending && (
                    <ArrowRight
                      className="size-4 rtl:rotate-180"
                      aria-hidden="true"
                    />
                  )}
                </Button>
              </form>
              <p className="mt-7 text-center text-xs leading-5 text-muted-foreground">
                {t("login.footer")}
              </p>
            </div>
          </main>
        </section>
      </div>
    </div>
  );
}
