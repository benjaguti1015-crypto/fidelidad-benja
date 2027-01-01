import { INSTAGRAM, LINK_INSTAGRAM, type Programa } from "@/lib/marca";

export function Terminos({
  className = "",
  programa = "universidad",
}: {
  className?: string;
  programa?: Programa;
}) {
  return (
    <details
      className={`rounded-2xl border border-primary/30 bg-secondary/40 px-4 py-3 text-left ${className}`}
      aria-label="Términos y condiciones"
    >
      <summary className="cursor-pointer text-center text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
        Términos y condiciones
      </summary>
      <Lista programa={programa} />
    </details>
  );
}

function Lista({ programa }: { programa: Programa }) {
  return (
    <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[11px] leading-relaxed text-muted-foreground">
      <li>
        Cada $1 de compra suma 1 punto. Los puntos los suma la tripulación al momento de pagar.
      </li>
      <li>Los premios y los puntos que cuesta cada uno son los que aparecen en tu tarjeta.</li>
      <li>
        Los premios se canjean solo junto con una nueva compra: no se entregan sin comprar algo ese
        día. Los puntos de esa compra se suman para tu próximo premio. Al canjear se descuentan los
        puntos del premio y conservas los que sobren.
      </li>
      <li>Los premios están sujetos al stock del día y no se cambian por dinero.</li>
      {programa === "universidad" ? (
        <>
          <li>Si tenías sellos, cada uno se convirtió en 2.500 puntos.</li>
          <li>
            Para validar tus puntos y premios es obligatorio seguir a{" "}
            <a
              href={LINK_INSTAGRAM}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-primary underline"
            >
              @{INSTAGRAM}
            </a>{" "}
            en Instagram.
          </li>
        </>
      ) : (
        <li>
          Tu correo se usa para identificar tu tarjeta y ayudarte a recuperarla. Solo te enviaremos
          promociones (por correo o Google Wallet) si marcas la casilla «Deseo recibir
          notificaciones y promociones». Puedes darte de baja cuando quieras.
        </li>
      )}
      <li>
        Más detalles en la{" "}
        <a href="/privacidad" className="font-semibold text-primary underline">
          política de privacidad
        </a>
        .
      </li>
    </ul>
  );
}
