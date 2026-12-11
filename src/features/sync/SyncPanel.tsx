import { useState } from "react";
import { CheckIcon, LoaderIcon } from "../../components/icons";
import {
  loadCursor,
  loadSyncSettings,
  saveSyncSettings,
  syncLibrary,
  type SyncSettings,
  type SyncStats,
} from "./sync";

interface SyncPanelProps {
  onSynced?: () => void;
}

const inputClass =
  "mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-xs outline-none transition placeholder:text-ink/35 focus:border-teal/50";

export function SyncPanel({ onSynced }: SyncPanelProps) {
  const [settings, setSettings] = useState<SyncSettings | null>(() =>
    loadSyncSettings(),
  );
  const [serverUrl, setServerUrl] = useState(settings?.serverUrl ?? "");
  const [token, setToken] = useState(settings?.token ?? "");
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<SyncStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const connected = settings !== null;
  const cursor = connected ? loadCursor(settings.serverUrl) : 0;

  const connect = async () => {
    if (!serverUrl.trim() || !token.trim()) return;
    const next = {
      serverUrl: serverUrl.trim().replace(/\/+$/, ""),
      token: token.trim(),
    };
    saveSyncSettings(next);
    setSettings(next);
    setError(null);
  };

  const disconnect = () => {
    saveSyncSettings(null);
    setSettings(null);
    setStats(null);
    setError(null);
  };

  const runSync = async () => {
    if (!settings) return;
    setBusy(true);
    setError(null);
    try {
      const result = await syncLibrary(settings);
      setStats(result);
      onSynced?.();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo sincronizar con el servidor.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-4 rounded-2xl border border-line bg-white/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Sincronización</h2>
          <p className="mt-0.5 text-xs text-ink/50">
            Conecta tu servidor propio para compartir la biblioteca entre
            dispositivos.
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest ${
            connected ? "bg-mint/70 text-teal" : "bg-line/60 text-ink/45"
          }`}
        >
          {connected ? "Conectado" : "Sin conexión"}
        </span>
      </div>

      {!connected ? (
        <form
          className="mt-3 grid gap-2 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            void connect();
          }}
        >
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-ink/45">
              URL del servidor
            </span>
            <input
              value={serverUrl}
              onChange={(event) => setServerUrl(event.target.value)}
              placeholder="http://localhost:8787"
              inputMode="url"
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-ink/45">
              Token
            </span>
            <input
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Token del servidor"
              type="password"
              className={inputClass}
            />
          </label>
          <button
            type="submit"
            className="rounded-xl bg-teal px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal/90"
          >
            Conectar
          </button>
        </form>
      ) : (
        <>
          <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg bg-paper/70 px-3 py-2">
              <dt className="text-[10px] font-semibold uppercase tracking-widest text-ink/40">
                Servidor
              </dt>
              <dd className="mt-0.5 truncate font-medium text-ink/75">
                {settings.serverUrl}
              </dd>
            </div>
            <div className="rounded-lg bg-paper/70 px-3 py-2">
              <dt className="text-[10px] font-semibold uppercase tracking-widest text-ink/40">
                Última marca
              </dt>
              <dd className="mt-0.5 font-medium text-ink/75">
                {cursor ? new Date(cursor).toLocaleString("es") : "Nunca"}
              </dd>
            </div>
            <div className="rounded-lg bg-paper/70 px-3 py-2">
              <dt className="text-[10px] font-semibold uppercase tracking-widest text-ink/40">
                Último envío
              </dt>
              <dd className="mt-0.5 font-medium text-ink/75">
                {stats
                  ? `${stats.uploaded} subidos · ${stats.downloaded} bajados · ${stats.deleted} borrados`
                  : "—"}
              </dd>
            </div>
          </dl>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runSync()}
              className="inline-flex items-center gap-2 rounded-xl bg-teal px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal/90 disabled:opacity-60"
            >
              {busy ? (
                <LoaderIcon className="h-4 w-4 animate-spin" />
              ) : (
                <CheckIcon className="h-4 w-4" />
              )}
              {busy ? "Sincronizando…" : "Sincronizar ahora"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={disconnect}
              className="rounded-xl border border-line bg-white px-4 py-2 text-xs font-semibold text-ink/60 transition hover:border-teal/40 hover:text-teal disabled:opacity-60"
            >
              Desconectar
            </button>
          </div>
        </>
      )}

      {error && (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
