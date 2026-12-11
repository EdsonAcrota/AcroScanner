import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
} from "../../components/icons";

interface IconButtonProps {
  /** Nombre accesible (también se muestra como globo de ayuda). */
  label: string;
  /** Texto del globo si debe ser distinto del nombre. */
  tooltip?: string;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  /** Marca el botón como interruptor (`aria-pressed`). */
  pressed?: boolean;
  /** Para barras sobre el lienzo oscuro. */
  dark?: boolean;
  /** Dónde aparece el globo de ayuda. */
  side?: "top" | "bottom";
  className?: string;
  onPointerDown?: () => void;
  onPointerUp?: () => void;
  onPointerLeave?: () => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
  onKeyUp?: () => void;
}

/** Botón de solo ícono con globo de ayuda al pasar el mouse o al enfocarlo. */
export function IconButton({
  label,
  tooltip,
  children,
  onClick,
  disabled,
  pressed,
  dark = false,
  side = "top",
  className = "",
  ...events
}: IconButtonProps) {
  const tone = dark
    ? pressed
      ? "bg-teal text-white"
      : "text-white/80 hover:bg-white/10 hover:text-white"
    : pressed
      ? "bg-teal text-white shadow-sm"
      : "text-ink/65 hover:bg-ink/[0.06] hover:text-ink";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      {...events}
      className={`group relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition duration-150 disabled:cursor-not-allowed disabled:opacity-35 ${tone} ${className}`}
    >
      {children}
      <span
        aria-hidden="true"
        className={`tooltip ${side === "top" ? "bottom-full mb-2" : "top-full mt-2"}`}
      >
        {tooltip ?? label}
      </span>
    </button>
  );
}

export interface PanelSection {
  id: string;
  title: string;
  icon: ReactNode;
  /** Texto corto a la derecha del título (estado). */
  badge?: string;
  content: ReactNode;
}

interface EditorShellProps {
  title: string;
  stepIndex: number;
  steps: string[];
  onBack: () => void;
  /** Acciones principales en la barra superior. */
  actions: ReactNode;
  /** Lienzo de trabajo. */
  canvas: ReactNode;
  sections: PanelSection[];
  /** Avisos sobre el lienzo (errores, etc.). */
  notice?: ReactNode;
}

/**
 * Estructura del editor: barra superior compacta, lienzo grande con fondo
 * oscuro y panel de ajustes. En escritorio el panel va a la derecha con
 * secciones plegables; en el celular va abajo, una sección a la vez, elegida
 * en la barra inferior.
 */
export function EditorShell({
  title,
  stepIndex,
  steps,
  onBack,
  actions,
  canvas,
  sections,
  notice,
}: EditorShellProps) {
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const [sheetOpen, setSheetOpen] = useState(true);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const current = sections.some((section) => section.id === active)
    ? active
    : (sections[0]?.id ?? "");

  const panelRef = useRef<HTMLElement>(null);
  // Al cambiar de sección en el celular, el panel vuelve arriba.
  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
  }, [current]);

  const toggleSection = (id: string) =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="editor-shell fixed inset-0 z-50 flex flex-col bg-[#f4f6f3] text-ink">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line/80 bg-white/90 px-2 backdrop-blur sm:gap-3 sm:px-3">
        <IconButton
          label="Volver al inicio"
          tooltip="Inicio"
          side="bottom"
          onClick={onBack}
        >
          <ArrowLeftIcon className="h-5 w-5" />
        </IconButton>
        <span className="hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold tracking-tight sm:text-[15px]">
            {title}
          </h1>
          <ol
            className="mt-0.5 hidden items-center gap-1.5 text-[10.5px] font-medium sm:flex"
            aria-label="Pasos del escaneo"
          >
            {steps.map((label, index) => {
              const done = index < stepIndex;
              const now = index === stepIndex;
              return (
                <li
                  key={label}
                  aria-current={now ? "step" : undefined}
                  className={`inline-flex items-center gap-1 ${
                    now ? "text-teal" : done ? "text-ink/55" : "text-ink/30"
                  }`}
                >
                  {done ? (
                    <CheckIcon className="h-3 w-3" />
                  ) : (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${now ? "bg-teal" : "bg-current"}`}
                    />
                  )}
                  {label}
                  {index < steps.length - 1 && (
                    <span className="ml-0.5 text-ink/20" aria-hidden="true">
                      /
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {actions}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative flex min-h-0 flex-1 flex-col">
          {canvas}
          {notice && (
            <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-3">
              <div className="pointer-events-auto w-full max-w-md">
                {notice}
              </div>
            </div>
          )}
        </div>

        <aside
          ref={panelRef}
          aria-label="Ajustes"
          className={`panel-scroll flex max-h-[40dvh] shrink-0 flex-col overflow-y-auto border-t border-line/80 bg-white lg:max-h-none lg:w-[360px] lg:border-l lg:border-t-0 ${
            sheetOpen ? "" : "max-lg:hidden"
          }`}
        >
          {sections.map((section) => {
            const open = !collapsed.has(section.id);
            return (
              <section
                key={section.id}
                id={`panel-${section.id}`}
                role="tabpanel"
                aria-label={section.title}
                className={`border-b border-line/70 last:border-b-0 ${
                  section.id === current ? "" : "max-lg:hidden"
                }`}
              >
                <h2 className="max-lg:hidden">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggleSection(section.id)}
                    className="flex w-full items-center gap-2.5 px-5 py-3.5 text-left transition hover:bg-ink/[0.025]"
                  >
                    <span className="text-teal">{section.icon}</span>
                    <span className="flex-1 text-[13px] font-semibold tracking-tight">
                      {section.title}
                    </span>
                    {section.badge && (
                      <span className="rounded-full bg-ink/[0.05] px-2 py-0.5 text-[10.5px] font-medium text-ink/55">
                        {section.badge}
                      </span>
                    )}
                    <ChevronDownIcon
                      className={`h-4 w-4 text-ink/40 transition-transform duration-200 ${
                        open ? "" : "-rotate-90"
                      }`}
                    />
                  </button>
                </h2>
                <div
                  className={`px-4 pb-5 pt-4 sm:px-5 lg:pt-0 ${open ? "" : "lg:hidden"} animate-panel`}
                >
                  {section.content}
                </div>
              </section>
            );
          })}
        </aside>
      </div>

      <nav
        role="tablist"
        aria-label="Secciones de ajustes"
        className="flex shrink-0 border-t border-line/80 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {sections.map((section) => {
          const selected = section.id === current && sheetOpen;
          return (
            <button
              key={section.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`panel-${section.id}`}
              onClick={() => {
                if (section.id === current) setSheetOpen((open) => !open);
                else {
                  setActive(section.id);
                  setSheetOpen(true);
                }
              }}
              className={`relative flex flex-1 flex-col items-center gap-0.5 px-1 pb-2 pt-2.5 text-[10.5px] font-semibold transition ${
                selected ? "text-teal" : "text-ink/50 hover:text-ink"
              }`}
            >
              <span
                className={`absolute inset-x-5 top-0 h-0.5 rounded-full transition ${
                  selected ? "bg-teal" : "bg-transparent"
                }`}
                aria-hidden="true"
              />
              {section.icon}
              {section.title}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/** Título pequeño dentro de una sección del panel. */
export function FieldLabel({
  children,
  value,
}: {
  children: ReactNode;
  value?: ReactNode;
}) {
  return (
    <span className="flex items-baseline justify-between gap-3">
      <span className="text-[12px] font-semibold text-ink/75">{children}</span>
      {value !== undefined && (
        <span className="text-[11px] font-medium tabular-nums text-ink/45">
          {value}
        </span>
      )}
    </span>
  );
}

/** Texto de ayuda gris. */
export function Help({ children }: { children: ReactNode }) {
  return (
    <p className="mt-1 text-[11.5px] leading-relaxed text-ink/50">{children}</p>
  );
}

/** Control segmentado (dos a cuatro opciones de texto). */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  disabled,
  onSelect,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  disabled?: boolean;
  onSelect: (id: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid gap-1 rounded-xl bg-ink/[0.05] p-1"
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={String(option.id)}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onSelect(option.id)}
            className={`rounded-lg px-2 py-1.5 text-[12px] font-semibold transition duration-150 disabled:opacity-50 ${
              active
                ? "bg-white text-teal shadow-[0_1px_3px_rgba(16,32,28,0.14)]"
                : "text-ink/55 hover:text-ink"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Botón secundario pequeño de texto. */
export function SmallButton({
  children,
  onClick,
  disabled,
  ariaLabel,
  className = "",
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-ink/70 transition hover:border-teal/40 hover:text-teal disabled:cursor-not-allowed disabled:opacity-45 ${className}`}
    >
      {children}
    </button>
  );
}
