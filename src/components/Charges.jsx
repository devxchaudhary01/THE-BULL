import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { CHARGE_LABELS } from "../lib/charges";
import { fmt } from "../lib/market";

/** Collapsible "Charges ₹x" row with the full breakdown. */
export function ChargesBreakdown({ charges, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between text-sm"
      >
        <span className="flex items-center gap-1 text-mute">
          Charges
          <ChevronDown size={13} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
        <span className="num font-medium text-amber-300">₹{fmt(charges.total)}</span>
      </button>
      {open && (
        <div className="mt-1.5 space-y-1 rounded-lg bg-ink-850 px-3 py-2 text-xs">
          {CHARGE_LABELS.map(([k, label]) => (
            <div key={k} className="flex justify-between">
              <span className="text-mute">{label}</span>
              <span className="num text-slate-300">₹{fmt(charges[k])}</span>
            </div>
          ))}
          {charges.total === 0 && <div className="pt-1 text-mute">No charges on simulated index/crypto trades.</div>}
        </div>
      )}
    </div>
  );
}
