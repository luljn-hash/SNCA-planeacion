import { useState } from 'react';
import { ArrowRight, BookOpen, GitBranch, CalendarRange, Table2 } from 'lucide-react';
import studioDeskImg from '../assets/images/curatorial_studio_desk_1798739089176.jpg';

interface SignedOutLandingProps {
  onSignIn: () => void;
  onContinueLocal: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutLanding({
  onSignIn,
  onContinueLocal,
  isSigningIn,
  notice,
}: SignedOutLandingProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F5F3] text-[#141413] dark:bg-[#0F1114] dark:text-[#F0F0EC]">
      <header className="border-b border-[#E4E4E0] bg-white dark:border-[#282B30] dark:bg-[#17191C]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <span className="font-serif text-lg font-semibold tracking-tight text-[#141413] whitespace-nowrap shrink-0 dark:text-[#F0F0EC]">
            Cuaderno de Exposición
          </span>
          <span className="hidden text-xs text-[#62625C] sm:inline whitespace-nowrap shrink-0 dark:text-[#A1A19A]">
            Planificación curatorial · Programa educativo · Google Sheets
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-12 lg:py-16">
        <div className="grid w-full grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-14">
          <section className="flex flex-col justify-center lg:col-span-6">
            <p className="text-xs font-medium tracking-wider text-[#62625C] uppercase dark:text-[#A1A19A]">
              Sincronización bidireccional con Google Sheets
            </p>
            <h1 className="mt-4 font-serif text-4xl leading-[1.12] font-semibold tracking-tight text-[#141413] sm:text-5xl dark:text-[#F0F0EC]">
              Del proceso en taller a la sala de exposición.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#464642] dark:text-[#C5C5BE]">
              Organiza un proyecto artístico complejo ligado a un programa educativo: visualiza todo el año por niveles de zoom, mapea dependencias en nodos, ajusta fechas ante el síndrome del estudiante y sincroniza cada cambio ida y vuelta con tu propia hoja de Google Sheets.
            </p>

            <div className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="gsi-material-button"
              >
                <span className="gsi-material-button-content-wrapper">
                  <span className="gsi-material-button-icon" aria-hidden="true">
                    <svg viewBox="0 0 48 48" className="block h-5 w-5">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  </span>
                  <span>
                    {isSigningIn ? 'Conectando con Google…' : 'Iniciar sesión con Google'}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={onContinueLocal}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1D3E78] underline-offset-4 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-[#1D3E78] dark:text-[#7CA2E8]"
              >
                <span>Abrir espacio vacío en este navegador</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            {notice && (
              <p
                role="alert"
                className="mt-4 max-w-lg rounded-md border border-[#9E2A2B]/25 bg-[#FAEEEE] px-4 py-3 text-sm text-[#9E2A2B] dark:border-[#E47777]/35 dark:bg-[#2F1B1D] dark:text-[#F09A9A]"
              >
                {notice}
              </p>
            )}

            <div className="mt-10 grid grid-cols-1 gap-4 border-t border-[#E4E4E0] pt-6 sm:grid-cols-2 dark:border-[#282B30]">
              <div className="flex items-start gap-3">
                <Table2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1D3E78] dark:text-[#7CA2E8]" />
                <div>
                  <p className="text-sm font-medium text-[#141413] dark:text-[#F0F0EC]">Acceso exclusivo a Google Sheets</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#62625C] dark:text-[#96968E]">
                    Crea una hoja nueva o vincula una existente con 4 pestañas: Tareas, Habitos, Lecturas y Programa.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <CalendarRange className="mt-0.5 h-4 w-4 shrink-0 text-[#1D3E78] dark:text-[#7CA2E8]" />
                <div>
                  <p className="text-sm font-medium text-[#141413] dark:text-[#F0F0EC]">Cronograma flexible con zoom</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#62625C] dark:text-[#96968E]">
                    Alterna entre año, trimestre, mes y semana, con modo de compresión de fechas a la mitad.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-[#1D3E78] dark:text-[#7CA2E8]" />
                <div>
                  <p className="text-sm font-medium text-[#141413] dark:text-[#F0F0EC]">Nodos y listas de acción</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#62625C] dark:text-[#96968E]">
                    Separa tareas listas para hacer hoy de las que dependen de otros hitos, y filtra lo más sencillo.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#1D3E78] dark:text-[#7CA2E8]" />
                <div>
                  <p className="text-sm font-medium text-[#141413] dark:text-[#F0F0EC]">Hábitos y lecturas vinculadas</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#62625C] dark:text-[#96968E]">
                    Sostiene rutinas de taller y conecta bibliografía teórica o pedagógica con cada objetivo.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <figure className="flex flex-col justify-center lg:col-span-6">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-[#E4E4E0] bg-white dark:border-[#282B30] dark:bg-[#17191C]">
              {!imgFailed ? (
                <img
                  src={studioDeskImg}
                  alt="Mesa de trabajo curatorial con planos arquitectónicos, cuaderno de bocetos y carpeta azul en una galería luminosa"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-[#EBEBE7] p-8 text-center dark:bg-[#1A1D22]">
                  <CalendarRange className="h-10 w-10 text-[#1D3E78] dark:text-[#7CA2E8]" />
                  <p className="mt-3 font-serif text-lg text-[#141413] dark:text-[#F0F0EC]">
                    Archivo de planificación curatorial
                  </p>
                </div>
              )}
            </div>
            <figcaption className="mt-2.5 text-xs text-[#62625C] dark:text-[#96968E]">
              Fig. 1 · Mesa de investigación, planos de sala y seguimiento de programa educativo.
            </figcaption>
          </figure>
        </div>
      </main>
    </div>
  );
}
