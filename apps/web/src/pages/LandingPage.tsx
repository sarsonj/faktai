import { Link } from "react-router-dom";
import { useAuth } from "../auth/auth-context";
import { SiteHeader } from "../components/SiteHeader";
import { LANDING_HIGHLIGHTS } from "../landing-copy";

const PAPER = "bg-[#f6f4ee]";
const RULE = "border-[#dad6cb]";
const BODY_TEXT = "text-[#45423a]";
const MUTED_TEXT = "text-[#6b675c]";

function PrimaryCta({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="rounded-md bg-primary px-6 py-3.5 text-base font-semibold text-primary-foreground no-underline hover:bg-[#0b5a54]"
    >
      {children}
    </Link>
  );
}

/** Ukázková faktura v hero sekci: skutečný doklad místo ilustrace. */
function SampleInvoice() {
  return (
    <figure
      aria-label="Ukázka faktury vystavené ve FaktAI"
      className={`m-0 rotate-[1.2deg] rounded border ${RULE} bg-white p-6 shadow-[0_30px_60px_-30px_rgba(27,27,24,0.25)] sm:p-9`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="font-serif text-[28px] leading-tight">Faktura</div>
          <div className={`mt-1 text-[13px] ${MUTED_TEXT}`}>č. 2026000029</div>
        </div>
        <div className={`text-right text-[13px] leading-relaxed ${MUTED_TEXT}`}>
          Vystaveno 28. 12. 2026
          <br />
          Splatnost 11. 1. 2027
        </div>
      </div>
      <div className="mt-7 grid grid-cols-2 gap-6 text-[13px] leading-relaxed">
        <div>
          <div className={`text-[11px] tracking-wider uppercase ${MUTED_TEXT}`}>
            Dodavatel
          </div>
          Jana Nováková
          <br />
          IČO 12345678
        </div>
        <div>
          <div className={`text-[11px] tracking-wider uppercase ${MUTED_TEXT}`}>
            Odběratel
          </div>
          Petra Svobodová
          <br />
          Krátká 5, Jičín
        </div>
      </div>
      <div className="mt-7 border-t border-[#1b1b18] text-sm">
        <div className="flex justify-between border-b border-[#e8e4da] py-3">
          <span>Balíček 5 lekcí</span>
          <span className="tabular-nums">1 600,00 Kč</span>
        </div>
        <div className="flex justify-between border-b border-[#e8e4da] py-3">
          <span>Jednotlivá lekce · 2 h</span>
          <span className="tabular-nums">700,00 Kč</span>
        </div>
      </div>
      <div className="mt-6 flex items-end justify-between gap-4">
        <svg
          width="72"
          height="72"
          viewBox="0 0 9 9"
          role="img"
          aria-label="QR platba"
          className="[shape-rendering:crispEdges]"
        >
          <rect width="9" height="9" fill="#ffffff" />
          <path
            fill="#1b1b18"
            d="M0 0h3v3H0zM6 0h3v3H6zM0 6h3v3H0zM4 0h1v2H4zM4 3h2v1H4zM3 4h1v2H3zM5 5h1v1H5zM7 4h2v1H7zM6 6h1v1H6zM8 6h1v3H8zM4 7h2v1H4zM6 8h1v1H6z"
          />
          <path fill="#ffffff" d="M1 1h1v1H1zM7 1h1v1H7zM1 7h1v1H1z" />
        </svg>
        <div className="text-right">
          <div className={`text-xs ${MUTED_TEXT}`}>Celkem k úhradě</div>
          <div className="font-serif text-[34px] leading-tight tabular-nums">
            2 300,00 Kč
          </div>
        </div>
      </div>
    </figure>
  );
}

export function LandingPage() {
  const { me, loading } = useAuth();
  const appTarget = me?.hasSubject ? "/invoices" : "/onboarding/subject";
  const ctaTarget = me ? appTarget : "/onboarding/start";
  const ctaLabel = me ? "Pokračovat do aplikace" : "Vytvořit účet";

  return (
    <div className={`min-h-screen ${PAPER} text-[#1b1b18]`}>
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-8">
        <div className={`border-b ${RULE}`}>
          <SiteHeader />
        </div>

        <main>
          <section className="flex flex-wrap items-center gap-14 py-14 sm:py-24">
            <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-6">
              <p className="m-0 text-sm font-semibold tracking-[0.08em] text-primary uppercase">
                Faktury · DPH · Kontrolní hlášení
              </p>
              <h1 className="m-0 font-serif text-[clamp(44px,5.5vw,68px)] leading-[1.02] font-normal tracking-[-0.02em]">
                Fakturuj v klidu. DPH se sečte samo.
              </h1>
              <p
                className={`m-0 max-w-[520px] text-[19px] leading-relaxed ${BODY_TEXT}`}
              >
                Vystavíš fakturu s QR platbou, zapíšeš přijaté doklady a na
                konci čtvrtletí stáhneš přiznání k DPH i kontrolní hlášení v XML
                pro finanční úřad.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {!loading && <PrimaryCta to={ctaTarget}>{ctaLabel}</PrimaryCta>}
                <a
                  href="#umi"
                  className="px-2 py-3.5 text-base text-[#1b1b18] underline underline-offset-4 hover:text-primary"
                >
                  Co všechno umí
                </a>
              </div>
            </div>
            <div className="min-w-0 flex-[1_1_420px]">
              <SampleInvoice />
            </div>
          </section>

          <section
            id="umi"
            className={`scroll-mt-6 border-t ${RULE} py-16 sm:py-20`}
          >
            <h2 className="m-0 mb-10 font-serif text-[clamp(34px,4vw,44px)] font-normal tracking-[-0.01em]">
              Co za tebe udělá
            </h2>
            <ol className={`m-0 list-none border-b ${RULE} p-0`}>
              {LANDING_HIGHLIGHTS.map((item, index) => (
                <li
                  key={item.title}
                  className={`flex flex-wrap gap-x-10 gap-y-2 border-t py-7 ${index === 0 ? "border-[#1b1b18]" : RULE}`}
                >
                  <span
                    className="flex-[0_0_64px] font-serif text-[28px] leading-none text-primary"
                    aria-hidden="true"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="m-0 min-w-0 flex-[1_1_280px] text-[22px] font-semibold">
                    {item.title}
                  </h3>
                  <p
                    className={`m-0 min-w-0 flex-[2_1_420px] text-[17px] leading-relaxed ${BODY_TEXT}`}
                  >
                    {item.text}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          <section className="flex flex-wrap gap-12 pt-4 pb-20 sm:pb-24">
            <h2 className="m-0 min-w-0 flex-[1_1_360px] font-serif text-[clamp(34px,4vw,44px)] font-normal tracking-[-0.01em]">
              Pro koho to je
            </h2>
            <div
              className={`flex min-w-0 flex-[2_1_520px] flex-col gap-5 text-lg leading-relaxed ${BODY_TEXT}`}
            >
              <p className="m-0">
                Pro OSVČ, které chtějí fakturovat rychle a nemít z DPH noční
                můru. Pro plátce i neplátce DPH.
              </p>
              <p className="m-0">
                Zdarma a bez reklam. Postavené s pomocí AI, zdrojový kód je na{" "}
                <a
                  href="https://github.com/sarsonj/faktai"
                  target="_blank"
                  rel="noreferrer"
                >
                  GitHubu
                </a>
                . Bez záruky, ale s dobrými úmysly.
              </p>
            </div>
          </section>
        </main>
      </div>

      <footer className="bg-[#1b1b18] text-[#d8d4c8]">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-8 px-4 py-16 sm:px-8">
          <p className="m-0 max-w-[640px] font-serif text-[clamp(28px,3.5vw,36px)] leading-tight text-[#f6f4ee]">
            První faktura je hotová dřív, než dopiješ kafe.
          </p>
          {!loading && (
            <Link
              to={ctaTarget}
              className="rounded-md bg-[#f6f4ee] px-6 py-3.5 font-semibold text-[#1b1b18] no-underline hover:bg-white"
            >
              {ctaLabel}
            </Link>
          )}
        </div>
      </footer>
    </div>
  );
}
