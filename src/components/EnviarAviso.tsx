import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { esHoyCumpleanos } from "@/lib/fecha";
import {
  AVISO_LLEGADA,
  PRECIO_PACK,
  premiosDisponibles,
  proximoPremio,
  type Premio,
  type Programa,
} from "@/lib/marca";

const campo =
  "w-full rounded-xl border border-primary/30 bg-cream px-3 py-2.5 text-base text-primary outline-none focus:border-primary";

export type ClienteAviso = {
  id: string;
  nombre_completo: string;
  instagram: string | null;
  cumpleanos: string | null;
  puntos: number;
  programa: Programa;
  acepta_avisos: boolean;
};

// Concepción: solo quien marcó «Deseo recibir notificaciones y promociones».
const aceptaPromos = (c: ClienteAviso) => c.programa !== "concepcion" || c.acepta_avisos;

const CANALES = {
  app: "🔔 Avisos de la app",
  wallet: "💳 Google Wallet",
} as const;
type Canal = keyof typeof CANALES;

const GRUPOS = {
  todos: "Todos",
  cumple: "🎂 Cumpleaños hoy",
  cerca: "⭐ A 1 pack de un premio",
  canjeable: "🎁 Con premio disponible",
  elegir: "👆 Elegir clientes",
} as const;
type Grupo = keyof typeof GRUPOS;

function enGrupo(grupo: Grupo, c: ClienteAviso, premios: Premio[]) {
  if (grupo === "cumple") return esHoyCumpleanos(c.cumpleanos);
  if (grupo === "cerca") {
    const proximo = proximoPremio(c.puntos, premios);
    return proximo !== null && proximo.puntos - c.puntos <= PRECIO_PACK;
  }
  if (grupo === "canjeable") return premiosDisponibles(c.puntos, premios).length > 0;
  return true;
}

export function EnviarAviso({
  clientes,
  premios,
}: {
  clientes: ClienteAviso[];
  premios: Premio[];
}) {
  const [canal, setCanal] = useState<Canal>("app");
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [grupo, setGrupo] = useState<Grupo>("todos");
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [busqueda, setBusqueda] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<string | null>(null);

  // Por la app solo se puede avisar a quien activó los avisos en su celular.
  const { data: conAvisos = new Set<string>() } = useQuery({
    queryKey: ["suscripciones_push"],
    queryFn: async () => {
      const { data, error } = await supabase.from("suscripciones_push").select("cliente_id");
      if (error) throw error;
      return new Set((data ?? []).map((s) => s.cliente_id));
    },
    refetchInterval: 30000,
  });

  const permitidos = useMemo(() => clientes.filter(aceptaPromos), [clientes]);
  const conApp = useMemo(
    () => permitidos.filter((c) => conAvisos.has(c.id)),
    [permitidos, conAvisos],
  );
  // Wallet: no sabemos quién guardó el pase, así que se intenta con todos los del grupo.
  const universo = canal === "app" ? conApp : permitidos;
  const destinatarios =
    grupo === "elegir"
      ? universo.filter((c) => elegidos.has(c.id))
      : universo.filter((c) => enGrupo(grupo, c, premios));

  const visiblesParaElegir = useMemo(() => {
    const q = busqueda.trim().toLowerCase().replace(/^@/, "");
    if (!q) return universo;
    return universo.filter(
      (c) =>
        c.nombre_completo.toLowerCase().includes(q) ||
        (c.instagram ?? "").toLowerCase().includes(q),
    );
  }, [universo, busqueda]);

  function alternar(id: string) {
    setElegidos((prev) => {
      const nuevo = new Set(prev);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });
  }

  async function enviar() {
    setEnviando(true);
    setResultado(null);
    const { data } = await supabase.auth.getSession();
    const ids = grupo === "todos" ? undefined : destinatarios.map((c) => c.id);
    const resp = await fetch("/api/enviar-aviso", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${data.session?.access_token ?? ""}`,
      },
      // Un canal por envío. Sin lista = todos los del canal.
      body: JSON.stringify(
        canal === "app"
          ? { titulo, texto, push: true, clientes: ids }
          : { titulo, texto, push: false, wallet: true, clientesWallet: ids },
      ),
    }).catch(() => null);
    const cuerpo = (await resp?.json().catch(() => null)) as {
      enviados?: number;
      total?: number;
      error?: string;
      wallet?: { enviados: number; intentos: number } | { error: string };
    } | null;
    setEnviando(false);
    setConfirmando(false);

    if (!resp?.ok) {
      setResultado(cuerpo?.error ?? "No se pudo enviar. Inténtalo de nuevo.");
      return;
    }
    if (canal === "app") {
      setResultado(`Enviado a ${cuerpo?.enviados} de ${cuerpo?.total} dispositivos.`);
    } else if (cuerpo?.wallet && "error" in cuerpo.wallet) {
      setResultado(cuerpo.wallet.error);
      return;
    } else {
      const w = cuerpo?.wallet as { enviados: number; intentos: number } | undefined;
      setResultado(
        `${w?.enviados ?? 0} pases recibieron el mensaje (de ${w?.intentos ?? 0} clientes).`,
      );
    }
    setTitulo("");
    setTexto("");
  }

  const listo = titulo.trim() && texto.trim() && destinatarios.length > 0;

  return (
    <details className="mt-3 rounded-2xl border border-primary/30 bg-card px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold text-primary">
        🔔 Enviar aviso{" "}
        <span className="font-normal text-muted-foreground">
          ({conApp.length} con avisos activos)
        </span>
      </summary>
      <div className="mt-3 space-y-3">
        <button
          type="button"
          onClick={() => {
            // A todos los del canal elegido; la confirmación evita mandarlo por error.
            setGrupo("todos");
            setTitulo(AVISO_LLEGADA.titulo);
            setTexto(AVISO_LLEGADA.texto);
            setResultado(universo.length ? null : "Nadie para avisar en este canal.");
            setConfirmando(universo.length > 0);
          }}
          className="w-full rounded-xl border border-gold bg-gold/20 px-4 py-2.5 text-sm font-semibold text-primary transition-transform active:scale-[0.98]"
        >
          🍪 Ya llegué a la U
        </button>

        <fieldset>
          <legend className="text-xs font-semibold text-primary">¿Por dónde?</legend>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            {(Object.keys(CANALES) as Canal[]).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={canal === c}
                onClick={() => {
                  setCanal(c);
                  setConfirmando(false);
                  setResultado(null);
                }}
                className={`rounded-xl border px-3 py-2 text-sm font-semibold transition-[transform,background-color] duration-150 active:scale-[0.97] ${
                  canal === c
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-primary/30 bg-cream text-primary"
                }`}
              >
                {CANALES[c]}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {canal === "app"
              ? "Llega como notificación a quien activó los avisos en su tarjeta."
              : "Se intenta con todos los del grupo; solo lo recibe quien guardó su pase en Wallet."}{" "}
            Los clientes de Concepción sin permiso de promociones no aparecen.
          </p>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-semibold text-primary">¿A quién?</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {(Object.keys(GRUPOS) as Grupo[]).map((g) => {
              const cuantos =
                g === "elegir"
                  ? elegidos.size
                  : universo.filter((c) => enGrupo(g, c, premios)).length;
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={grupo === g}
                  onClick={() => {
                    setGrupo(g);
                    setConfirmando(false);
                  }}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-[transform,background-color] duration-150 active:scale-[0.97] ${
                    grupo === g
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-primary/30 bg-cream text-primary"
                  }`}
                >
                  {GRUPOS[g]} ({cuantos})
                </button>
              );
            })}
          </div>
        </fieldset>

        {grupo === "elegir" && (
          <div className="rounded-xl border border-primary/20 p-2">
            <input
              aria-label="Buscar cliente para el aviso"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre o @Instagram…"
              className={campo}
            />
            <ul className="mt-2 max-h-48 space-y-0.5 overflow-y-auto">
              {visiblesParaElegir.length === 0 && (
                <li className="px-2 py-1 text-xs text-muted-foreground">Nadie coincide.</li>
              )}
              {visiblesParaElegir.map((c) => (
                <li key={c.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm text-primary">
                    <input
                      type="checkbox"
                      checked={elegidos.has(c.id)}
                      onChange={() => alternar(c.id)}
                      className="h-5 w-5 shrink-0 accent-[oklch(0.8_0.13_82)]"
                    />
                    <span className="min-w-0 truncate">
                      {c.nombre_completo}
                      {c.instagram && (
                        <span className="text-muted-foreground">
                          {" "}
                          · @{c.instagram.replace(/^@/, "")}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}

        <input
          aria-label="Título del aviso"
          value={titulo}
          maxLength={60}
          placeholder="Título (ej: 2x1 en galletas hoy)"
          onChange={(e) => setTitulo(e.target.value)}
          className={campo}
        />
        <textarea
          aria-label="Texto del aviso"
          value={texto}
          maxLength={200}
          rows={3}
          placeholder="Mensaje corto y directo"
          onChange={(e) => setTexto(e.target.value)}
          className={campo}
        />

        {confirmando ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmando(false)}
              className="flex-1 rounded-xl border border-primary/40 px-4 py-2.5 text-sm font-semibold text-primary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={enviar}
              disabled={enviando}
              className="flex-1 rounded-xl bg-caramel px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {enviando ? "Enviando…" : `Confirmar (${destinatarios.length})`}
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!listo}
            onClick={() => setConfirmando(true)}
            className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-50"
          >
            Enviar por {canal === "app" ? "la app" : "Wallet"} a {destinatarios.length}{" "}
            {destinatarios.length === 1 ? "cliente" : "clientes"}
          </button>
        )}
        {canal === "app" && conApp.length === 0 && (
          <p className="text-xs text-muted-foreground">
            Aún nadie activó los avisos. Se activan desde la tarjeta del cliente.
          </p>
        )}
        {universo.length > 0 && destinatarios.length === 0 && (
          <p className="text-xs text-muted-foreground">Nadie está en este grupo.</p>
        )}
        {resultado && <p className="text-sm font-semibold text-primary">{resultado}</p>}
      </div>
    </details>
  );
}
