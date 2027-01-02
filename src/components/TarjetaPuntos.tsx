import { useEffect, useState, type ReactNode } from "react";
import { CodigoQR, codigoQrDeInstagram } from "@/components/CodigoQR";
import {
  MARCA,
  PROGRAMA_PUNTOS,
  conMiles,
  premiosDisponibles,
  proximoPremio,
  type Premio,
} from "@/lib/marca";

function Cara({
  visible,
  reverso = false,
  children,
}: {
  visible: boolean;
  reverso?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      inert={!visible}
      className={`cara-tarjeta flex flex-col rounded-3xl border border-primary/30 bg-card p-5 shadow-card ${
        reverso ? "cara-reverso" : ""
      }`}
    >
      {children}
    </div>
  );
}

// Tarjeta de puntos: al frente los puntos, al reverso los premios. Gira siempre hacia el mismo lado.
export function TarjetaPuntos({
  nombre,
  puntos,
  premios,
  instagram,
}: {
  nombre: string;
  puntos: number;
  premios: Premio[];
  instagram?: string | null;
}) {
  const [giro, setGiro] = useState(0);
  // Al abrirla da una vuelta completa: así se descubre que tiene reverso.
  useEffect(() => {
    const espera = setTimeout(() => setGiro((g) => g + 360), 350);
    return () => clearTimeout(espera);
  }, []);

  const alFrente = (giro / 180) % 2 === 0;
  const girar = () => setGiro((g) => g + 180);

  const proximo = proximoPremio(puntos, premios);
  const disponibles = premiosDisponibles(puntos, premios);
  const mejor = disponibles[disponibles.length - 1];

  const botonGirar =
    "mt-auto h-11 w-full rounded-xl border border-primary/30 text-sm font-semibold text-primary transition-transform active:scale-[0.97]";

  return (
    <article
      aria-label={`Tarjeta de puntos de ${nombre}`}
      className="escena-tarjeta w-full max-w-sm"
    >
      <div
        onClick={girar}
        className="giro-tarjeta cursor-pointer"
        style={{ transform: `rotateY(${giro}deg)` }}
      >
        <Cara visible={alFrente}>
          <header className="flex items-center gap-3">
            <img
              src="/logo.jpg"
              alt={`Logo ${MARCA}`}
              className="h-12 w-12 rounded-full border border-primary/20 bg-cream object-contain p-0.5"
            />
            <div className="min-w-0">
              <h1 className="text-lg font-bold leading-tight text-primary">{MARCA}</h1>
              <p className="mt-0.5 text-sm font-semibold text-caramel">{PROGRAMA_PUNTOS}</p>
            </div>
          </header>

          <p className="mt-6 text-center">
            <span className="block font-rustic text-5xl leading-none text-caramel">
              {conMiles(puntos)}
            </span>
            <span className="mt-2 block text-sm font-semibold text-primary">
              {puntos === 1 ? "punto" : "puntos"}
            </span>
          </p>

          {proximo && (
            <div className="mt-5">
              <div className="h-2 overflow-hidden rounded-full bg-cream" aria-hidden>
                <div
                  className="h-full w-full origin-left rounded-full bg-caramel"
                  style={{ transform: `scaleX(${puntos / proximo.puntos})` }}
                />
              </div>
              <p className="mt-2 text-center text-sm text-muted-foreground">
                Te faltan <b className="text-primary">{conMiles(proximo.puntos - puntos)}</b> para:{" "}
                <b className="text-primary">{proximo.nombre}</b>
              </p>
            </div>
          )}

          {mejor && (
            <p className="mt-4 rounded-2xl border border-gold bg-gold/20 px-4 py-3 text-center text-sm font-semibold text-primary">
              🎁 Canjéalo en tu próxima compra: {mejor.nombre}
            </p>
          )}

          <div className="mb-5 mt-5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                Nombre
              </p>
              <p className="break-words text-base font-bold leading-tight text-primary">{nombre}</p>
              {instagram && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Muestra este QR para sumar puntos
                </p>
              )}
            </div>
            {instagram && <CodigoQR valor={codigoQrDeInstagram(instagram)} size={112} />}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              girar();
            }}
            className={botonGirar}
          >
            ↻ Ver premios
          </button>
        </Cara>

        <Cara visible={!alFrente} reverso>
          <h2 className="text-lg font-bold text-primary">Tu botín</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Tienes <b className="text-primary">{conMiles(puntos)} puntos</b>. Canjea en tu próxima
            compra o junta para uno mejor.
          </p>

          <ul className="my-4 space-y-2">
            {premios.map((p) => {
              const alcanza = p.puntos <= puntos;
              return (
                <li
                  key={p.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 ${
                    alcanza ? "border-gold bg-gold/20" : "border-primary/15 bg-cream"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold leading-tight text-primary">
                      {p.nombre}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {alcanza ? "¡Ya te alcanza!" : `Te faltan ${conMiles(p.puntos - puntos)}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-bold text-caramel">
                    {conMiles(p.puntos)}
                  </span>
                </li>
              );
            })}
          </ul>

          <p className="mb-4 text-center text-xs text-muted-foreground">
            <b className="text-primary">Los premios se entregan junto con una nueva compra.</b> $1
            de compra = 1 punto; al canjear se descuentan los puntos del premio.
          </p>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              girar();
            }}
            className={botonGirar}
          >
            ↻ Ver mis puntos
          </button>
        </Cara>
      </div>
    </article>
  );
}
