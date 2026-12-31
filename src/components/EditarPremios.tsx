import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { pesos, type Premio } from "@/lib/marca";

const campo =
  "rounded-xl border border-primary/30 bg-cream px-3 py-2.5 text-base text-primary outline-none focus:border-primary";

// Cambiar, agregar o quitar premios. Los clientes ven el cambio en su tarjeta al instante.
export function EditarPremios({ premios }: { premios: Premio[] }) {
  return (
    <details className="mt-3 rounded-2xl border border-primary/30 bg-card px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold text-primary">
        🎁 Premios{" "}
        <span className="font-normal text-muted-foreground">({premios.length} activos)</span>
      </summary>
      <p className="mt-2 text-xs text-muted-foreground">
        $1 de compra = 1 punto. Un premio de 10.000 puntos se gana con $10.000 en compras.
      </p>
      <div className="mt-3 space-y-4">
        {premios.map((p) => (
          <FilaPremio key={`${p.id}-${p.nombre}-${p.puntos}`} premio={p} />
        ))}
        <FilaPremio key={`nuevo-${premios.length}`} />
      </div>
    </details>
  );
}

function FilaPremio({ premio }: { premio?: Premio }) {
  const qc = useQueryClient();
  const [nombre, setNombre] = useState(premio?.nombre ?? "");
  const [puntos, setPuntos] = useState(premio ? String(premio.puntos) : "");
  const [quitando, setQuitando] = useState(false);

  const refrescar = () => qc.invalidateQueries({ queryKey: ["premios"] });

  const guardar = useMutation({
    mutationFn: async () => {
      const fila = { nombre: nombre.trim(), puntos: Number(puntos) };
      const { error } = premio
        ? await supabase.from("premios").update(fila).eq("id", premio.id)
        : await supabase.from("premios").insert(fila);
      if (error) throw error;
    },
    onSuccess: refrescar,
  });

  const quitar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("premios").delete().eq("id", premio!.id);
      if (error) throw error;
    },
    onSuccess: refrescar,
  });

  const valido = nombre.trim().length >= 2 && Number(puntos) >= 1;
  const cambio = !premio || nombre.trim() !== premio.nombre || Number(puntos) !== premio.puntos;
  const etiqueta = premio?.nombre ?? "premio nuevo";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valido && cambio) guardar.mutate();
      }}
    >
      <div className="flex gap-2">
        <input
          aria-label={`Nombre de ${etiqueta}`}
          value={nombre}
          maxLength={80}
          placeholder="Agregar otro premio"
          onChange={(e) => setNombre(e.target.value)}
          className={`${campo} min-w-0 flex-1`}
        />
        <input
          aria-label={`Puntos de ${etiqueta}`}
          value={puntos}
          inputMode="numeric"
          placeholder="Puntos"
          onChange={(e) => setPuntos(e.target.value.replace(/\D/g, "").slice(0, 7))}
          className={`${campo} w-28 text-right`}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3 text-xs">
        <span className="text-muted-foreground">
          {Number(puntos) > 0 && `${pesos(Number(puntos))} en compras`}
        </span>
        <span className="flex gap-4">
          {premio &&
            (quitando ? (
              <>
                <button
                  type="button"
                  onClick={() => setQuitando(false)}
                  className="font-semibold text-primary underline"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={quitar.isPending}
                  onClick={() => quitar.mutate()}
                  className="font-semibold text-destructive underline"
                >
                  Sí, quitar
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setQuitando(true)}
                className="text-muted-foreground underline"
              >
                Quitar
              </button>
            ))}
          {cambio && valido && !quitando && (
            <button
              type="submit"
              disabled={guardar.isPending}
              className="font-semibold text-caramel underline"
            >
              {guardar.isPending ? "Guardando…" : premio ? "Guardar cambio" : "Agregar"}
            </button>
          )}
        </span>
      </div>
      {(guardar.isError || quitar.isError) && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          No se pudo guardar. Inténtalo de nuevo.
        </p>
      )}
    </form>
  );
}
