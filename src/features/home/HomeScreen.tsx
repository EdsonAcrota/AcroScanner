import {
  ArrowRightIcon,
  CameraIcon,
  CropIcon,
  ShieldIcon,
  SlidersIcon,
  SparklesIcon,
} from "../../components/icons";

const features = [
  {
    icon: SparklesIcon,
    title: "Detección automática",
    text: "Encuentra la hoja en la foto y coloca las esquinas por ti.",
  },
  {
    icon: CropIcon,
    title: "Perspectiva corregida",
    text: "Convierte una foto inclinada en un documento plano y legible.",
  },
  {
    icon: SlidersIcon,
    title: "Cuatro estilos",
    text: "Original, Foto, Documento y Nítido, en color o blanco y negro.",
  },
  {
    icon: ShieldIcon,
    title: "Privacidad local",
    text: "La imagen se procesa en tu dispositivo. Nada se sube a un servidor.",
  },
];

function ScanPreview() {
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden="true">
      <div className="absolute -inset-8 rounded-[3rem] bg-teal/10 blur-2xl" />

      <div className="relative rounded-[2rem] border border-line bg-white/80 p-4 shadow-[0_30px_90px_-55px_rgba(16,32,28,0.7)] backdrop-blur sm:p-5">
        <div className="flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-widest text-ink/45">
          <span>Vista previa</span>
          <span className="inline-flex items-center gap-1.5 text-teal">
            <span className="h-1.5 w-1.5 rounded-full bg-teal" />
            Bordes detectados
          </span>
        </div>

        <div className="mt-4 rounded-2xl bg-ink/[0.06] p-6 sm:p-8">
          <div className="relative mx-auto w-full max-w-[240px] -rotate-3 rounded-sm bg-white px-6 py-7 shadow-[0_24px_45px_-25px_rgba(16,32,28,0.55)] ring-1 ring-ink/10">
            <span className="absolute -left-2 -top-2 h-4 w-4 rounded-full border-2 border-teal bg-white shadow" />
            <span className="absolute -right-2 -top-2 h-4 w-4 rounded-full border-2 border-teal bg-white shadow" />
            <span className="absolute -bottom-2 -left-2 h-4 w-4 rounded-full border-2 border-teal bg-white shadow" />
            <span className="absolute -bottom-2 -right-2 h-4 w-4 rounded-full border-2 border-teal bg-white shadow" />

            <div className="h-2.5 w-24 rounded-full bg-ink/80" />
            <div className="mt-2 h-1.5 w-16 rounded-full bg-amber-400" />
            <div className="mt-6 space-y-2">
              <div className="h-1.5 w-full rounded-full bg-ink/15" />
              <div className="h-1.5 w-11/12 rounded-full bg-ink/15" />
              <div className="h-1.5 w-full rounded-full bg-ink/15" />
              <div className="h-1.5 w-9/12 rounded-full bg-ink/15" />
            </div>
            <div className="mt-5 space-y-2">
              <div className="h-1.5 w-full rounded-full bg-ink/10" />
              <div className="h-1.5 w-10/12 rounded-full bg-ink/10" />
              <div className="h-1.5 w-11/12 rounded-full bg-ink/10" />
            </div>
            <div className="mt-6 rounded-lg bg-mint/70 px-3 py-2">
              <div className="h-1.5 w-8/12 rounded-full bg-teal/30" />
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-line bg-paper/80 px-3 py-2.5">
          <span className="rounded-lg bg-teal px-2.5 py-1 text-[11px] font-semibold text-white">
            Documento
          </span>
          <span className="text-[11px] font-medium text-ink/50">Color</span>
          <span className="text-[11px] font-medium text-ink/50">A4</span>
        </div>
      </div>

      <div className="absolute -bottom-5 -left-3 hidden rounded-xl border border-line bg-white px-3 py-2 text-[11px] font-medium text-ink shadow-lg sm:block">
        <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />
        Perspectiva corregida
      </div>
    </div>
  );
}

interface HomeScreenProps {
  onStart: () => void;
}

export function HomeScreen({ onStart }: HomeScreenProps) {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pb-16 pt-10 sm:px-8 lg:pt-16">
      <div className="grid items-center gap-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
        <section>
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-white/70 px-3 py-1.5 text-xs font-medium text-ink/70">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Procesamiento local · sin subir tus documentos
          </p>

          <h1 className="max-w-xl text-5xl font-semibold leading-[1.02] tracking-[-0.045em] sm:text-6xl">
            Escanea. Endereza. <span className="text-teal">Listo.</span>
          </h1>

          <p className="mt-6 max-w-lg text-base leading-relaxed text-ink/65 sm:text-lg">
            Toma una foto o importa una imagen, corrige las esquinas y obtén un
            documento limpio. Funciona sin conexión y también como app Android.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStart}
              className="inline-flex items-center gap-2.5 rounded-xl bg-teal px-5 py-3.5 text-sm font-semibold text-white shadow-[0_18px_35px_-22px_rgba(15,118,110,0.9)] transition hover:bg-teal/90"
            >
              <CameraIcon className="h-5 w-5" />
              Escanear documento
              <ArrowRightIcon className="h-4 w-4 opacity-70" />
            </button>
            <a
              href="#como-funciona"
              className="inline-flex items-center gap-2 rounded-xl border border-line bg-white/70 px-5 py-3.5 text-sm font-semibold text-ink transition hover:border-teal/40 hover:text-teal"
            >
              Cómo funciona
            </a>
          </div>

          <dl className="mt-11 grid max-w-lg grid-cols-3 gap-4 border-t border-line pt-6">
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-widest text-ink/45">
                Captura
              </dt>
              <dd className="mt-1 text-sm font-medium">Cámara o archivo</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-widest text-ink/45">
                Salida
              </dt>
              <dd className="mt-1 text-sm font-medium">JPG enderezado</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-widest text-ink/45">
                Datos
              </dt>
              <dd className="mt-1 text-sm font-medium">Solo en tu equipo</dd>
            </div>
          </dl>
        </section>

        <ScanPreview />
      </div>

      <section
        id="como-funciona"
        className="mt-20 scroll-mt-8 border-t border-line pt-10"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-ink/45">
              Cómo funciona
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">
              De la foto al documento en tres pasos
            </h2>
          </div>
          <p className="text-sm text-ink/50">
            1. Captura · 2. Ajusta · 3. Guarda
          </p>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((feature) => (
            <article
              key={feature.title}
              className="rounded-2xl border border-line bg-white/60 p-4"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-mint/70 text-teal">
                <feature.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-3 text-sm font-semibold">{feature.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink/55">
                {feature.text}
              </p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
