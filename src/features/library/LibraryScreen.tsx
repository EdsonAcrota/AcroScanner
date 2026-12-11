import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeftIcon,
  CameraIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  LoaderIcon,
  ScanIcon,
} from "../../components/icons";
import { saveBlob } from "../../lib/image-file";
import { useObjectUrl } from "../../lib/use-object-url";
import { buildMultipagePdf } from "../ocr/searchable-pdf";
import { SyncPanel } from "../sync/SyncPanel";
import type {
  LibraryDocument,
  LibraryFolder,
  LibraryPage,
} from "./db";
import {
  createFolder,
  deleteDocument,
  deleteFolder,
  emptyTrash,
  getDocument,
  getPageImage,
  listDocuments,
  listFolders,
  moveDocument,
  renameDocument,
  restoreDocument,
  trashDocument,
  type DocumentDetail,
} from "./library";

type View = "list" | "trash";

interface LibraryScreenProps {
  onOpenScanner: () => void;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("es", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function usePageImage(page: LibraryPage | undefined): string | null {
  const [blob, setBlob] = useState<Blob | null>(null);

  useEffect(() => {
    if (!page) return;
    let alive = true;
    void getPageImage(page).then((image) => {
      if (alive) setBlob(image);
    });
    return () => {
      alive = false;
    };
  }, [page]);

  return useObjectUrl(blob);
}

function Thumbnail({ page }: { page: LibraryPage | undefined }) {
  const url = usePageImage(page);
  return (
    <div className="flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-line/40">
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        <ScanIcon className="h-5 w-5 text-ink/25" />
      )}
    </div>
  );
}

function PageFigure({
  page,
  index,
  title,
}: {
  page: LibraryPage;
  index: number;
  title: string;
}) {
  const url = usePageImage(page);
  return (
    <figure className="overflow-hidden rounded-2xl border border-line bg-ink/85">
      {url ? (
        <img
          src={url}
          alt={`Página ${index + 1} de ${title}`}
          width={page.width}
          height={page.height}
          className="mx-auto max-h-[70vh] w-auto max-w-full"
        />
      ) : (
        <div className="flex h-48 items-center justify-center">
          <LoaderIcon className="h-6 w-6 animate-spin text-white/60" />
        </div>
      )}
    </figure>
  );
}

function IconButton({
  label,
  onClick,
  children,
  danger = false,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`rounded-lg border border-line bg-white p-1.5 text-ink/55 transition hover:border-teal/40 hover:text-teal ${
        danger ? "hover:border-red-300 hover:text-red-600" : ""
      }`}
    >
      {children}
    </button>
  );
}

export function LibraryScreen({ onOpenScanner }: LibraryScreenProps) {
  const [view, setView] = useState<View>("list");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [documents, setDocuments] = useState<LibraryDocument[]>([]);
  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [detail, setDetail] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [docs, allFolders] = await Promise.all([
        listDocuments(
          view === "trash"
            ? { trash: true, query }
            : { folderId, query },
        ),
        listFolders(),
      ]);
      setDocuments(docs);
      setFolders(allFolders);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo abrir la biblioteca.",
      );
    } finally {
      setLoading(false);
    }
  }, [view, folderId, query]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const [pageLookup, setPageLookup] = useState<Map<string, LibraryPage>>(
    new Map(),
  );
  const [detailPages, setDetailPages] = useState<LibraryPage[]>([]);

  useEffect(() => {
    let alive = true;
    void Promise.all(
      documents.map(async (document) => {
        const found = await getDocument(document.id);
        return [document.id, found?.pages[0]] as const;
      }),
    ).then((entries) => {
      if (alive) {
        setPageLookup(
          new Map(entries.filter((entry) => entry[1]) as [string, LibraryPage][]),
        );
      }
    });
    return () => {
      alive = false;
    };
  }, [documents]);

  const openDocument = async (id: string) => {
    setBusy("Abriendo documento…");
    setError(null);
    try {
      const found = await getDocument(id);
      if (!found) return;
      setDetail(found);
      setDetailPages(found.pages);
      setRenameValue(found.document.title);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No se pudo abrir el documento.",
      );
    } finally {
      setBusy(null);
    }
  };

  const closeDetail = () => {
    setDetail(null);
    setDetailPages([]);
    setRenaming(false);
  };

  const refreshDetail = async (id: string) => {
    const found = await getDocument(id);
    if (found) {
      setDetail(found);
      setDetailPages(found.pages);
    } else {
      closeDetail();
    }
  };

  const exportPdf = async (found: DocumentDetail) => {
    setBusy("Generando PDF…");
    try {
      const pages = [];
      for (const page of found.pages) {
        const image = await getPageImage(page);
        if (!image) continue;
        pages.push({
          image: { blob: image, width: page.width, height: page.height },
          words: page.ocrWords,
        });
      }
      const blob = await buildMultipagePdf(pages, found.document.title);
      const filename = `${found.document.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "documento"}-acroscanner.pdf`;
      await saveBlob(blob, filename);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No se pudo generar el PDF.",
      );
    } finally {
      setBusy(null);
    }
  };

  const exportTxt = async (found: DocumentDetail) => {
    const text = found.pages
      .map((page) => page.ocrText.trim())
      .filter(Boolean)
      .join("\n\n");
    if (!text) {
      setError("Este documento no tiene texto reconocido.");
      return;
    }
    await saveBlob(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
      `${found.document.title}-acroscanner.txt`,
    );
  };

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-8 sm:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-ink/45">
            Biblioteca
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {detail
              ? detail.document.title
              : view === "trash"
                ? "Papelera"
                : "Tus documentos"}
          </h1>
        </div>
        {detail ? (
          <button
            type="button"
            onClick={closeDetail}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white/70 px-3 py-2 text-xs font-semibold text-ink/65 transition hover:border-teal/40 hover:text-teal"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            Biblioteca
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex items-center gap-2 rounded-xl bg-teal px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal/90"
          >
            <CameraIcon className="h-4 w-4" />
            Escanear
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs leading-relaxed text-red-700"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Cerrar aviso"
            className="shrink-0 rounded-md p-1 hover:bg-red-100"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      {!detail && (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por título o texto del documento…"
              aria-label="Buscar documentos"
              className="min-w-0 flex-1 rounded-xl border border-line bg-white/70 px-3.5 py-2.5 text-sm outline-none transition placeholder:text-ink/35 focus:border-teal/50 focus:bg-white"
            />
            {view === "trash" ? (
              <>
                <button
                  type="button"
                  onClick={() => setView("list")}
                  className="rounded-xl border border-line bg-white px-3 py-2.5 text-xs font-semibold text-ink/65 transition hover:border-teal/40 hover:text-teal"
                >
                  Volver
                </button>
                <button
                  type="button"
                  disabled={documents.length === 0}
                  onClick={async () => {
                    await emptyTrash();
                    await refresh();
                  }}
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-600 transition hover:bg-red-100 disabled:opacity-50"
                >
                  Vaciar papelera
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setCreatingFolder((value) => !value)}
                  className="rounded-xl border border-line bg-white px-3 py-2.5 text-xs font-semibold text-ink/65 transition hover:border-teal/40 hover:text-teal"
                >
                  Nueva carpeta
                </button>
                <button
                  type="button"
                  onClick={() => setView("trash")}
                  className="rounded-xl border border-line bg-white px-3 py-2.5 text-xs font-semibold text-ink/65 transition hover:border-teal/40 hover:text-teal"
                >
                  Papelera
                </button>
              </>
            )}
          </div>

          {creatingFolder && view === "list" && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!folderName.trim()) return;
                await createFolder(folderName);
                setFolderName("");
                setCreatingFolder(false);
                await refresh();
              }}
            >
              <input
                value={folderName}
                onChange={(event) => setFolderName(event.target.value)}
                placeholder="Nombre de la carpeta"
                aria-label="Nombre de la carpeta"
                className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 text-xs outline-none focus:border-teal/50"
              />
              <button
                type="submit"
                className="rounded-xl bg-teal px-3 py-2 text-xs font-semibold text-white"
              >
                Crear
              </button>
            </form>
          )}

          {view === "list" && folders.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFolderId(null)}
                aria-pressed={folderId === null}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  folderId === null
                    ? "bg-ink text-paper"
                    : "border border-line bg-white text-ink/60 hover:border-teal/40"
                }`}
              >
                Todos
              </button>
              {folders.map((folder) => (
                <span
                  key={folder.id}
                  className={`inline-flex items-center gap-1 rounded-full ${
                    folderId === folder.id
                      ? "bg-ink text-paper"
                      : "border border-line bg-white text-ink/60"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setFolderId(folder.id)}
                    className="py-1.5 pl-3 pr-1 text-xs font-semibold"
                  >
                    {folder.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Eliminar carpeta ${folder.name}`}
                    onClick={async () => {
                      await deleteFolder(folder.id);
                      if (folderId === folder.id) setFolderId(null);
                      await refresh();
                    }}
                    className="pr-2 text-[10px] opacity-50 hover:opacity-100"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          {view === "list" && (
            <SyncPanel onSynced={() => void refresh()} />
          )}

          <div className="mt-5">
            {loading ? (
              <div className="flex items-center gap-2 py-16 text-sm text-ink/50">
                <LoaderIcon className="h-5 w-5 animate-spin text-teal" />
                Cargando biblioteca…
              </div>
            ) : documents.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-line bg-white/50 px-6 py-14 text-center">
                <ScanIcon className="mx-auto h-8 w-8 text-ink/20" />
                <p className="mt-3 text-sm font-medium text-ink/60">
                  {view === "trash"
                    ? "La papelera está vacía."
                    : query
                      ? "Ningún documento coincide con la búsqueda."
                      : "Aún no hay documentos guardados."}
                </p>
                {view === "list" && !query && (
                  <button
                    type="button"
                    onClick={onOpenScanner}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl bg-teal px-4 py-2.5 text-xs font-semibold text-white"
                  >
                    <CameraIcon className="h-4 w-4" />
                    Escanear el primero
                  </button>
                )}
              </div>
            ) : (
              <ul className="space-y-2">
                {documents.map((document) => (
                  <li
                    key={document.id}
                    className="flex items-center gap-3 rounded-2xl border border-line bg-white/70 p-3"
                  >
                    <button
                      type="button"
                      onClick={() => void openDocument(document.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <Thumbnail page={pageLookup.get(document.id)} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">
                          {document.title}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-ink/45">
                          {formatDate(document.updatedAt)} ·{" "}
                          {document.pageCount}{" "}
                          {document.pageCount === 1 ? "página" : "páginas"}
                        </span>
                        {document.ocrText && (
                          <span className="mt-0.5 block truncate text-[11px] text-ink/40">
                            {document.ocrText.replace(/\s+/g, " ").slice(0, 90)}
                          </span>
                        )}
                      </span>
                    </button>

                    {view === "trash" ? (
                      <>
                        <IconButton
                          label="Restaurar"
                          onClick={async () => {
                            await restoreDocument(document.id);
                            await refresh();
                          }}
                        >
                          <CheckIcon className="h-4 w-4" />
                        </IconButton>
                        <IconButton
                          label="Eliminar para siempre"
                          danger
                          onClick={async () => {
                            await deleteDocument(document.id);
                            await refresh();
                          }}
                        >
                          <CloseIcon className="h-4 w-4" />
                        </IconButton>
                      </>
                    ) : (
                      <IconButton
                        label="Mover a la papelera"
                        danger
                        onClick={async () => {
                          await trashDocument(document.id);
                          await refresh();
                        }}
                      >
                        <CloseIcon className="h-4 w-4" />
                      </IconButton>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {detail && (
        <div className="mt-5 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-3">
            {detailPages.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line bg-white/50 px-4 py-10 text-center text-sm text-ink/50">
                Este documento no tiene páginas.
              </p>
            ) : (
              detailPages.map((page, index) => (
                <PageFigure
                  key={page.id}
                  page={page}
                  index={index}
                  title={detail.document.title}
                />
              ))
            )}
          </div>

          <aside className="h-fit rounded-3xl border border-line bg-white/75 p-4 sm:p-5">
            {renaming ? (
              <form
                className="flex gap-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  await renameDocument(detail.document.id, renameValue);
                  await refreshDetail(detail.document.id);
                  await refresh();
                  setRenaming(false);
                }}
              >
                <input
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                  aria-label="Nuevo título"
                  autoFocus
                  className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-teal/50"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-teal px-3 py-2 text-xs font-semibold text-white"
                >
                  Guardar
                </button>
              </form>
            ) : (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{detail.document.title}</p>
                  <p className="mt-0.5 text-[11px] text-ink/45">
                    {formatDate(detail.document.createdAt)} ·{" "}
                    {detail.document.pageCount}{" "}
                    {detail.document.pageCount === 1 ? "página" : "páginas"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRenaming(true)}
                  className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink/60 hover:border-teal/40 hover:text-teal"
                >
                  Renombrar
                </button>
              </div>
            )}

            <div className="mt-4 space-y-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void exportPdf(detail)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal/90 disabled:opacity-60"
              >
                <DownloadIcon className="h-4 w-4" />
                Exportar PDF
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void exportTxt(detail)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 py-2.5 text-xs font-semibold text-ink/70 transition hover:border-teal/40 hover:text-teal disabled:opacity-60"
              >
                Exportar TXT
              </button>
            </div>

            <label className="mt-4 block">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-ink/45">
                Carpeta
              </span>
              <select
                value={detail.document.folderId ?? ""}
                onChange={async (event) => {
                  const value = event.target.value || null;
                  await moveDocument(detail.document.id, value);
                  await refreshDetail(detail.document.id);
                  await refresh();
                }}
                className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-xs outline-none focus:border-teal/50"
              >
                <option value="">Sin carpeta</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </label>

            {detail.document.ocrText && (
              <details className="mt-4 rounded-xl border border-line bg-paper/60 px-3.5 py-3">
                <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-widest text-ink/50">
                  Texto reconocido
                </summary>
                <p className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-ink/65">
                  {detail.document.ocrText}
                </p>
              </details>
            )}

            <div className="mt-4 border-t border-line pt-3">
              {detail.document.deletedAt ? (
                <button
                  type="button"
                  onClick={async () => {
                    await restoreDocument(detail.document.id);
                    await refreshDetail(detail.document.id);
                    await refresh();
                  }}
                  className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink/65 hover:border-teal/40 hover:text-teal"
                >
                  Restaurar de la papelera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    await trashDocument(detail.document.id);
                    await refreshDetail(detail.document.id);
                    await refresh();
                  }}
                  className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink/65 hover:border-red-300 hover:text-red-600"
                >
                  Mover a la papelera
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {busy && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-paper/80 px-6 backdrop-blur-sm"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-white px-8 py-7 shadow-xl">
            <LoaderIcon className="h-7 w-7 animate-spin text-teal" />
            <p className="text-sm font-medium text-ink/70">{busy}</p>
          </div>
        </div>
      )}
    </main>
  );
}
