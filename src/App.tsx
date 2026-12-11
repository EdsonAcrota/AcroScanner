import { useState } from "react";
import { Logo } from "./components/Logo";
import { HomeScreen } from "./features/home/HomeScreen";
import { LibraryScreen } from "./features/library/LibraryScreen";
import { ScannerScreen } from "./features/scanner/ScannerScreen";

type Screen = "home" | "scanner" | "library";

export default function App() {
  const [screen, setScreen] = useState<Screen>("home");

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <button
            type="button"
            onClick={() => setScreen("home")}
            aria-label="Ir al inicio de AcroScanner"
            className="flex items-center gap-3 rounded-xl pr-2 text-left"
          >
            <Logo className="h-9 w-9" />
            <span>
              <span className="block text-base font-semibold leading-tight tracking-tight">
                AcroScanner
              </span>
              <span className="hidden text-[11px] text-ink/50 sm:block">
                Escáner de documentos · web + Android
              </span>
            </span>
          </button>

          <div className="flex items-center gap-2">
            <nav aria-label="Secciones" className="flex rounded-xl border border-line bg-white/70 p-1">
              <button
                type="button"
                onClick={() => setScreen("scanner")}
                aria-current={screen === "scanner" ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  screen === "scanner"
                    ? "bg-teal text-white"
                    : "text-ink/55 hover:text-ink"
                }`}
              >
                Escanear
              </button>
              <button
                type="button"
                onClick={() => setScreen("library")}
                aria-current={screen === "library" ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  screen === "library"
                    ? "bg-teal text-white"
                    : "text-ink/55 hover:text-ink"
                }`}
              >
                Biblioteca
              </button>
            </nav>
            <span className="hidden rounded-full border border-teal/25 bg-teal/10 px-3 py-1 text-[11px] font-semibold text-teal sm:inline">
              v0.6 · M6
            </span>
          </div>
        </div>
      </header>

      <div className="flex-1">
        {screen === "home" && (
          <HomeScreen onStart={() => setScreen("scanner")} />
        )}
        {screen === "scanner" && (
          <ScannerScreen onExit={() => setScreen("home")} />
        )}
        {screen === "library" && (
          <LibraryScreen onOpenScanner={() => setScreen("scanner")} />
        )}      </div>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-5 py-6 text-xs text-ink/45 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>AcroScanner · marca propia, reimplementación limpia.</p>
          <p>Funciona sin conexión. Tus documentos se quedan contigo.</p>
        </div>
      </footer>
    </div>
  );
}
