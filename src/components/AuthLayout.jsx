import { BullLogo } from "./Navbar";

export function AuthLayout({ title, subtitle, children }) {
  return (
    <main className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-12">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-brand/10 blur-[120px]" />
      <div className="panel relative w-full max-w-md p-8 shadow-2xl shadow-black/40">
        <div className="mb-6 flex flex-col items-center text-center">
          <BullLogo className="mb-4 h-12 w-12" />
          <h1 className="text-2xl font-bold text-white">{title}</h1>
          <p className="mt-1 text-sm text-mute">{subtitle}</p>
        </div>
        {children}
        <p className="mt-6 border-t border-white/[0.06] pt-4 text-center text-[11px] leading-relaxed text-mute">
          The Bull is a paper-trading simulator with virtual money. Nothing here is investment advice, and no real
          orders are placed. Market data may be delayed.
        </p>
      </div>
    </main>
  );
}

export function Field({ formik, name, label, type = "text", placeholder, autoComplete }) {
  const err = formik.touched[name] && formik.errors[name];
  return (
    <div className="mb-4">
      <label htmlFor={name} className="mb-1.5 block text-xs font-medium text-slate-300">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        placeholder={placeholder}
        autoComplete={autoComplete}
        value={formik.values[name]}
        onChange={formik.handleChange}
        onBlur={formik.handleBlur}
        className={`h-11 w-full rounded-lg border bg-ink-850 px-3.5 text-sm text-white placeholder:text-mute/60 focus:outline-none ${
          err ? "border-down/60" : "border-white/[0.08] focus:border-brand/60"
        }`}
      />
      {err && <p className="mt-1 text-xs text-down">{err}</p>}
    </div>
  );
}

export const primaryBtn =
  "h-11 w-full rounded-lg bg-brand text-sm font-bold text-ink-950 transition hover:brightness-110 disabled:opacity-50";
