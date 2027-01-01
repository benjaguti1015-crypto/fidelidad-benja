import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { TarjetaPuntos } from "@/components/TarjetaPuntos";
import { EditarPremios } from "@/components/EditarPremios";
import { EscanerQR } from "@/components/EscanerQR";
import { EnviarAviso } from "@/components/EnviarAviso";
import { esHoyCumpleanos } from "@/lib/fecha";
import {
  ETIQUETA_PROGRAMA,
  PRECIO_PACK,
  PREFIJO_QR,
  conMiles,
  pesos,
  premiosDisponibles,
  programaDe,
  proximoPremio,
  type Premio,
  type Programa,
} from "@/lib/marca";
import { usePremios } from "@/lib/premios";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Panel Pirata | Dulces del Rey Pirata" },
      { name: "robots", content: "noindex, nofollow" },
      {
        name: "description",
        content:
          "Panel de administración de Tokens del Pirata, la tarjeta de puntos de Dulces del Rey Pirata: registra clientes y suma puntos.",
      },
      { property: "og:title", content: "Panel Pirata | Dulces del Rey Pirata" },
      {
        property: "og:description",
        content: "Registra clientes y suma puntos a sus tarjetas.",
      },
    ],
  }),
  component: Admin,
});

type Cliente = {
  id: string;
  nombre_completo: string;
  enlace_unico: string;
  instagram: string | null;
  cumpleanos: string | null;
  puntos: number;
  // Sellos de la tarjeta antigua: ayuda a cargar a mano los puntos de Concepción.
  sellosAntes: number;
  programa: Programa;
  email: string | null;
  acepta_avisos: boolean;
};

type Movimiento = { id: number; tipo: string; puntos: number; detalle: string | null };

function Admin() {
  const [session, setSession] = useState<Session | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setCargando(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  if (cargando) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-muted-foreground">Cargando…</p>
      </main>
    );
  }

  return session ? <Panel /> : <Login />;
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setMensaje(null);
    setCargando(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setMensaje(error.message);
    setCargando(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <form
        onSubmit={enviar}
        className="w-full max-w-sm rounded-3xl border border-primary/30 bg-card p-6 shadow-card"
      >
        <img src="/logo.jpg" alt="Logo Dulces del Rey Pirata" className="mx-auto h-20 w-20" />
        <h1 className="mt-3 text-center text-lg text-primary">Panel del Capitán</h1>
        <p className="mt-1 text-center text-xs uppercase tracking-[0.25em] text-muted-foreground">
          Solo administración
        </p>

        <label className="mt-6 block text-sm font-medium text-primary" htmlFor="email">
          Correo
        </label>
        <input
          id="email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1 w-full rounded-xl border-2 border-primary/40 bg-cream px-3 py-2 text-primary outline-none focus:border-primary"
        />

        <label className="mt-4 block text-sm font-medium text-primary" htmlFor="password">
          Contraseña
        </label>
        <input
          id="password"
          type="password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 w-full rounded-xl border-2 border-primary/40 bg-cream px-3 py-2 text-primary outline-none focus:border-primary"
        />

        {mensaje && <p className="mt-3 text-sm text-destructive">{mensaje}</p>}

        <button
          type="submit"
          disabled={cargando}
          className="mt-6 w-full rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          Entrar
        </button>
      </form>
    </main>
  );
}

function Panel() {
  const qc = useQueryClient();
  const [busqueda, setBusqueda] = useState("");
  const [filtroPrograma, setFiltroPrograma] = useState<"todos" | Programa>("todos");
  const [filtroPuntos, setFiltroPuntos] = useState<"todos" | "premio" | "cerca" | "cero">("todos");
  const [nuevo, setNuevo] = useState("");
  const [verTarjeta, setVerTarjeta] = useState<Cliente | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [compra, setCompra] = useState<Cliente | null>(null);
  const [eliminar, setEliminar] = useState<Cliente | null>(null);
  const [canje, setCanje] = useState<Cliente | null>(null);
  const [anular, setAnular] = useState<{ cliente: Cliente; mov: Movimiento } | null>(null);
  const [escaneando, setEscaneando] = useState(false);

  const { data: premios = [] } = usePremios();

  const eliminarCliente = useMutation({
    mutationFn: async (clienteId: string) => {
      const { error: e1 } = await supabase.from("fidelidad").delete().eq("cliente_id", clienteId);
      if (e1) throw e1;
      const { error: e2 } = await supabase.from("clientes").delete().eq("id", clienteId);
      if (e2) throw e2;
    },
    onSuccess: (_v, clienteId) => {
      qc.setQueryData<Cliente[]>(["clientes"], (old) =>
        (old ?? []).filter((c) => c.id !== clienteId),
      );
      setEliminar(null);
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "No se pudo eliminar la tarjeta."),
  });

  const { data: clientes = [], isLoading } = useQuery({
    queryKey: ["clientes"],
    queryFn: async (): Promise<Cliente[]> => {
      const { data, error } = await supabase
        .from("clientes")
        .select(
          "id, nombre_completo, enlace_unico, instagram, cumpleanos, programa, email, acepta_avisos, fidelidad(puntos, sellos_actuales)",
        )
        .order("nombre_completo");
      if (error) throw error;
      return (data ?? []).map((c) => {
        const f = (c as { fidelidad: unknown }).fidelidad;
        const fila = Array.isArray(f) ? f[0] : f;
        return {
          id: c.id,
          nombre_completo: c.nombre_completo,
          enlace_unico: c.enlace_unico,
          instagram: c.instagram,
          cumpleanos: c.cumpleanos,
          puntos: (fila as { puntos: number } | null)?.puntos ?? 0,
          sellosAntes: (fila as { sellos_actuales: number } | null)?.sellos_actuales ?? 0,
          programa: programaDe(c.programa),
          email: c.email,
          acepta_avisos: c.acepta_avisos,
        };
      });
    },
    staleTime: 0,
    refetchInterval: 5000,
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
  });

  const { data: acumulacionActiva = true } = useQuery({
    queryKey: ["configuracion"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("configuracion")
        .select("acumulacion_activa")
        .maybeSingle();
      if (error) throw error;
      return data?.acumulacion_activa ?? true;
    },
    refetchInterval: 10000,
  });

  const cambiarAcumulacion = useMutation({
    mutationFn: async (valor: boolean) => {
      const { error } = await supabase
        .from("configuracion")
        .update({ acumulacion_activa: valor })
        .eq("id", true);
      if (error) throw error;
      return valor;
    },
    onSuccess: (valor) => qc.setQueryData(["configuracion"], valor),
    onError: (err) =>
      setError(err instanceof Error ? err.message : "No se pudo cambiar el ajuste."),
  });

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase().replace(/^@/, "");
    return clientes.filter((c) => {
      if (filtroPrograma !== "todos" && c.programa !== filtroPrograma) return false;
      if (filtroPuntos === "premio" && !premiosDisponibles(c.puntos, premios).length) return false;
      if (filtroPuntos === "cero" && c.puntos !== 0) return false;
      if (filtroPuntos === "cerca") {
        const proximo = proximoPremio(c.puntos, premios);
        if (!proximo || proximo.puntos - c.puntos > PRECIO_PACK) return false;
      }
      if (!q) return true;
      return (
        c.nombre_completo.toLowerCase().includes(q) ||
        (c.instagram ?? "").toLowerCase().replace(/^@/, "").includes(q) ||
        (c.email ?? "").toLowerCase().includes(q)
      );
    });
  }, [clientes, busqueda, filtroPrograma, filtroPuntos, premios]);

  // Correos de quienes aceptaron promociones (para campañas de correo).
  const correosConPermiso = useMemo(
    () => clientes.filter((c) => c.email && c.acepta_avisos).map((c) => c.email!),
    [clientes],
  );

  // Actualiza el pase de Google Wallet (si el cliente lo guardó); no bloquea el panel.
  // Con puntosAntes, si alcanzó un premio nuevo también se le avisa en el pase.
  function sincronizarWallet(enlace: string, puntosAntes?: number) {
    supabase.auth.getSession().then(({ data }) =>
      fetch("/api/wallet-sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({ enlace, puntosAntes }),
      }).catch(() => {}),
    );
  }

  // Compra, canje o anulación: las tres devuelven los puntos que le quedan al cliente.
  const mover = useMutation({
    mutationFn: async (
      m: { cliente: Cliente } & (
        { monto: number } | { premioId: string; montoCompra: number } | { anularId: number }
      ),
    ) => {
      const llamada =
        "monto" in m
          ? supabase.rpc("registrar_compra", { p_cliente_id: m.cliente.id, p_monto: m.monto })
          : "premioId" in m
            ? supabase.rpc("canjear_puntos", {
                p_cliente_id: m.cliente.id,
                p_premio_id: m.premioId,
              })
            : supabase.rpc("anular_movimiento", { p_movimiento_id: m.anularId });
      const { data, error } = await llamada;
      if (error) throw error;
      if (!("premioId" in m)) return data;
      // Todo canje va con una compra. Se suma después: sus puntos no sirven para este mismo premio.
      const compraHoy = await supabase.rpc("registrar_compra", {
        p_cliente_id: m.cliente.id,
        p_monto: m.montoCompra,
      });
      if (compraHoy.error) {
        throw new Error(
          `El premio quedó canjeado, pero la compra de ${pesos(m.montoCompra)} no se sumó. Agrégala con «Sumar compra».`,
        );
      }
      return compraHoy.data;
    },
    onMutate: () => setError(null),
    onSuccess: (puntos, m) => {
      sincronizarWallet(m.cliente.enlace_unico, "monto" in m ? puntos - m.monto : undefined);
      qc.setQueryData<Cliente[]>(["clientes"], (old) =>
        (old ?? []).map((c) => (c.id === m.cliente.id ? { ...c, puntos } : c)),
      );
    },
    onError: (err) =>
      setError(mensajeDe(err, "No se pudo guardar. Revisa los puntos antes de repetir.")),
    onSettled: () => {
      setCompra(null);
      setCanje(null);
      setAnular(null);
      qc.invalidateQueries({ queryKey: ["clientes"] });
    },
  });

  async function buscarUltimo(cliente: Cliente) {
    setError(null);
    const { data, error } = await supabase
      .from("movimientos")
      .select("id, tipo, puntos, detalle")
      .eq("cliente_id", cliente.id)
      .is("anulado_en", null)
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return setError("No se pudo revisar el historial. Inténtalo de nuevo.");
    if (!data || data.tipo === "conversion")
      return setError(`${cliente.nombre_completo} no tiene compras ni canjes que anular.`);
    setAnular({ cliente, mov: data });
  }

  const crear = useMutation({
    mutationFn: async (nombre: string) => {
      const { error } = await supabase.from("clientes").insert({ nombre_completo: nombre.trim() });
      if (error) throw error;
    },
    onSuccess: () => {
      setNuevo("");
      qc.invalidateQueries({ queryKey: ["clientes"] });
    },
  });

  const cumpleaneros = useMemo(
    () => clientes.filter((c) => esHoyCumpleanos(c.cumpleanos)),
    [clientes],
  );

  return (
    <main className="min-h-screen bg-background px-4 py-6">
      <div className="mx-auto w-full max-w-sm">
        <header className="flex items-center gap-3">
          <img
            src="/logo.jpg"
            alt="Logo Dulces del Rey Pirata"
            className="h-10 w-10 rounded-full border border-primary/20"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-lg leading-tight text-primary">Panel del Capitán</h1>
            <p className="text-xs text-muted-foreground">
              {clientes.length} clientes ·{" "}
              {clientes.filter((c) => premiosDisponibles(c.puntos, premios).length > 0).length} con
              premio disponible
            </p>
          </div>
          <a
            href="/reloj"
            className="rounded-lg border border-primary/40 px-3 py-1.5 text-xs font-semibold text-primary"
          >
            Juego
          </a>
          <button
            onClick={async () => {
              await qc.cancelQueries();
              qc.clear();
              await supabase.auth.signOut();
            }}
            className="rounded-lg border border-primary/40 px-3 py-1.5 text-xs font-semibold text-primary"
          >
            Salir
          </button>
        </header>

        <button
          onClick={() => {
            setError(null);
            setEscaneando(true);
          }}
          className="mt-4 w-full rounded-xl bg-caramel px-3 py-3.5 text-base font-bold text-primary-foreground transition-transform active:scale-[0.98]"
        >
          📷 Escanear QR
        </button>

        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={acumulacionActiva}
              aria-label="Activar o desactivar la acumulación de puntos"
              disabled={cambiarAcumulacion.isPending}
              onClick={() => cambiarAcumulacion.mutate(!acumulacionActiva)}
              className={`relative h-8 w-14 shrink-0 rounded-full border border-primary/60 transition-colors disabled:opacity-60 ${
                acumulacionActiva ? "bg-caramel" : "bg-cream"
              }`}
            >
              <span
                className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-primary transition-transform ${
                  acumulacionActiva ? "translate-x-6" : ""
                }`}
              />
            </button>
            <span className="text-sm font-semibold text-primary">
              {acumulacionActiva ? "Sumando puntos" : "Pausado"}
            </span>
          </div>
          <button
            onClick={() => {
              navigator.clipboard.writeText(`${window.location.origin}/registro`);
              setCopiado("registro");
              setTimeout(() => setCopiado(null), 1500);
            }}
            className="text-xs font-semibold text-primary underline"
          >
            {copiado === "registro" ? "¡Copiado!" : "Copiar enlace de registro"}
          </button>
        </div>

        {correosConPermiso.length > 0 && (
          <button
            onClick={() => {
              navigator.clipboard.writeText(correosConPermiso.join(", "));
              setCopiado("correos");
              setTimeout(() => setCopiado(null), 1500);
            }}
            className="mt-2 text-xs font-semibold text-primary underline"
          >
            {copiado === "correos"
              ? "¡Correos copiados!"
              : `Copiar correos con permiso de promociones (${correosConPermiso.length})`}
          </button>
        )}

        {!acumulacionActiva && (
          <p className="mt-3 rounded-xl border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">
            ⚠️ Acumulación pausada por falta de stock. No se pueden sumar puntos.
          </p>
        )}

        {cumpleaneros.length > 0 && (
          <div className="mt-3 rounded-2xl border border-gold bg-gold/20 px-4 py-3 text-sm text-primary">
            <p className="font-semibold">🎂 Hoy está de cumpleaños:</p>
            <ul className="mt-1 space-y-0.5">
              {cumpleaneros.map((c) => (
                <li key={c.id}>
                  {c.nombre_completo}
                  {c.instagram && (
                    <span className="text-muted-foreground">
                      {" "}
                      · @{c.instagram.replace(/^@/, "")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <details className="mt-4 rounded-2xl border border-primary/30 bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold text-primary">
            ＋ Nuevo cliente{" "}
            <span className="font-normal text-muted-foreground">(parte con 0 puntos)</span>
          </summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (nuevo.trim()) crear.mutate(nuevo);
            }}
            className="mt-3"
          >
            <input
              id="nuevo"
              aria-label="Nombre completo"
              value={nuevo}
              maxLength={80}
              placeholder="Nombre completo"
              onChange={(e) => setNuevo(e.target.value)}
              className="w-full rounded-xl border border-primary/30 bg-cream px-3 py-2.5 text-base text-primary outline-none focus:border-primary"
            />
            <button
              type="submit"
              disabled={crear.isPending}
              className="mt-3 w-full rounded-xl bg-primary px-4 py-2.5 font-semibold text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              Registrar
            </button>
          </form>
        </details>

        <EditarPremios premios={premios} />
        <EnviarAviso clientes={clientes} premios={premios} />

        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por nombre, @Instagram o correo…"
          className="mt-4 w-full rounded-xl border border-primary/30 bg-cream px-3 py-2.5 text-base text-primary outline-none focus:border-primary"
        />

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {(
            [
              ["todos", "Todos"],
              ["concepcion", "Concepción"],
              ["universidad", "U"],
            ] as const
          ).map(([valor, texto]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={filtroPrograma === valor}
              onClick={() => setFiltroPrograma(valor)}
              className={`h-9 rounded-full border px-3 text-xs font-semibold transition-transform active:scale-[0.97] ${
                filtroPrograma === valor
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-primary/30 bg-cream text-primary"
              }`}
            >
              {texto}
            </button>
          ))}
          <select
            aria-label="Filtrar por puntos"
            value={filtroPuntos}
            onChange={(e) => setFiltroPuntos(e.target.value as typeof filtroPuntos)}
            className="ml-auto h-9 rounded-full border border-primary/30 bg-cream px-3 text-xs font-semibold text-primary outline-none focus:border-primary"
          >
            <option value="todos">Todos los puntos</option>
            <option value="premio">🎁 Con premio</option>
            <option value="cerca">⭐ A 1 pack de un premio</option>
            <option value="cero">Sin puntos</option>
          </select>
        </div>
        {(filtroPrograma !== "todos" || filtroPuntos !== "todos" || busqueda.trim()) && (
          <p className="mt-2 text-xs text-muted-foreground">
            Mostrando {filtrados.length} de {clientes.length} clientes ·{" "}
            <button
              type="button"
              onClick={() => {
                setFiltroPrograma("todos");
                setFiltroPuntos("todos");
                setBusqueda("");
              }}
              className="font-semibold text-primary underline"
            >
              Quitar filtros
            </button>
          </p>
        )}

        {error && (
          <p className="mt-4 rounded-xl border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <section className="mt-4 space-y-3 pb-10">
          {isLoading && <p className="text-sm text-muted-foreground">Cargando clientes…</p>}
          {!isLoading && filtrados.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {clientes.length ? "Nadie coincide con los filtros." : "Sin clientes todavía."}
            </p>
          )}
          {filtrados.map((c) => {
            const disponibles = premiosDisponibles(c.puntos, premios);
            const proximo = proximoPremio(c.puntos, premios);
            return (
              <div key={c.id} className="rounded-2xl border border-primary/30 bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-primary">
                      {c.nombre_completo}{" "}
                      <span className="ml-1 rounded-full border border-primary/30 px-2 py-0.5 align-middle text-[10px] font-semibold text-muted-foreground">
                        {ETIQUETA_PROGRAMA[c.programa]}
                      </span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {c.instagram && `@${c.instagram.replace(/^@/, "")}`}
                      {c.email}
                      {copiado === c.id && (
                        <span className="font-semibold text-primary"> · ¡Enlace copiado!</span>
                      )}
                    </p>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        aria-label={`Más opciones de ${c.nombre_completo}`}
                        className="-mr-2 -mt-1 h-10 w-10 shrink-0 rounded-full text-xl font-bold text-primary"
                      >
                        ⋯
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() => {
                          navigator.clipboard.writeText(
                            `${window.location.origin}/t/${c.enlace_unico}`,
                          );
                          setCopiado(c.id);
                          setTimeout(() => setCopiado(null), 1500);
                        }}
                      >
                        Copiar enlace
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setVerTarjeta(c)}>
                        Ver tarjeta
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => buscarUltimo(c)}>
                        Anular último movimiento
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => setEliminar(c)}
                        className="text-destructive focus:text-destructive"
                      >
                        Eliminar
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <p className="mt-1 text-sm text-muted-foreground">
                  <b className="text-lg text-primary">{conMiles(c.puntos)}</b> puntos
                  {proximo &&
                    ` · faltan ${conMiles(proximo.puntos - c.puntos)} para ${proximo.nombre}`}
                </p>

                {c.programa === "concepcion" && c.puntos === 0 && c.sellosAntes > 0 && (
                  <p className="text-xs text-caramel">
                    Tenía {c.sellosAntes} sellos: suma lo que te ha comprado.
                  </p>
                )}

                <div className="mt-3 flex items-center gap-2">
                  <button
                    onClick={() => setCompra(c)}
                    disabled={!acumulacionActiva}
                    className="h-11 flex-1 rounded-full bg-caramel font-semibold text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-40"
                  >
                    {acumulacionActiva ? "Sumar compra" : "Pausado"}
                  </button>
                  {disponibles.length > 0 && (
                    <button
                      onClick={() => setCanje(c)}
                      disabled={!acumulacionActiva}
                      className="h-11 flex-1 rounded-full border border-gold bg-gold/20 text-sm font-semibold text-primary transition-transform active:scale-[0.98] disabled:opacity-40"
                    >
                      🎁 Canjear
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      </div>

      {escaneando && (
        <EscanerQR
          onCerrar={() => setEscaneando(false)}
          onLeer={(texto) => {
            setEscaneando(false);
            const usuario = texto
              .trim()
              .replace(new RegExp(`^${PREFIJO_QR}`, "i"), "")
              .replace(/^@/, "")
              .toLowerCase();
            // QR de la U = Instagram; QR de Concepción = código único de la tarjeta.
            const cliente = clientes.find(
              (c) =>
                c.enlace_unico.toLowerCase() === usuario ||
                (c.instagram ?? "").replace(/^@/, "").toLowerCase() === usuario,
            );
            if (!cliente) {
              setError(`No encontramos ningún cliente con el QR leído (${usuario}).`);
              return;
            }
            if (acumulacionActiva) setCompra(cliente);
            else setError("Acumulación pausada por falta de stock temporal.");
          }}
        />
      )}

      {verTarjeta && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
          onClick={() => setVerTarjeta(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-sm overflow-y-auto"
          >
            <TarjetaPuntos
              nombre={verTarjeta.nombre_completo}
              puntos={clientes.find((c) => c.id === verTarjeta.id)?.puntos ?? 0}
              premios={premios}
              instagram={verTarjeta.instagram}
            />
            <button
              onClick={() => setVerTarjeta(null)}
              className="mx-auto mt-4 block rounded-xl bg-primary px-6 py-2 font-semibold text-primary-foreground"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {compra && (
        <ModalCompra
          key={compra.id}
          cliente={compra}
          premios={premios}
          guardando={mover.isPending}
          onCerrar={() => setCompra(null)}
          onGuardar={(monto) => mover.mutate({ cliente: compra, monto })}
          onCanjear={() => {
            setCompra(null);
            setCanje(compra);
          }}
        />
      )}

      {canje && (
        <ModalCanje
          key={canje.id}
          cliente={canje}
          premios={premios}
          guardando={mover.isPending}
          onCerrar={() => setCanje(null)}
          onCanjear={(premioId, montoCompra) =>
            mover.mutate({ cliente: canje, premioId, montoCompra })
          }
        />
      )}

      {anular && (
        <Modal titulo="¿Anular último movimiento?" onCerrar={() => setAnular(null)}>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            {anular.mov.tipo === "compra"
              ? `Compra de ${pesos(anular.mov.puntos)}: se le quitan esos puntos a`
              : `Canje de ${anular.mov.detalle}: se le devuelven ${conMiles(-anular.mov.puntos)} puntos a`}
          </p>
          <p className="text-center font-bold text-primary">
            Pirata: {anular.cliente.nombre_completo}
          </p>
          <BotonesModal
            texto="Anular"
            guardando={mover.isPending}
            onCancelar={() => setAnular(null)}
            onAceptar={() => mover.mutate({ cliente: anular.cliente, anularId: anular.mov.id })}
          />
        </Modal>
      )}

      {eliminar && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
          onClick={() => setEliminar(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl border border-destructive/50 bg-card p-6 shadow-card"
          >
            <p className="text-center text-lg font-semibold text-destructive">¿Eliminar tarjeta?</p>
            <p className="mt-2 text-center text-sm text-muted-foreground">
              Se eliminará permanentemente la tarjeta de
            </p>
            <p className="text-center font-bold text-primary">Pirata: {eliminar.nombre_completo}</p>
            <p className="mt-2 text-center text-xs text-muted-foreground">
              Perderá sus {conMiles(eliminar.puntos)} puntos y su enlace dejará de funcionar.
            </p>

            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setEliminar(null)}
                className="flex-1 rounded-xl border-2 border-primary/50 px-4 py-2.5 font-semibold text-primary"
              >
                Cancelar
              </button>
              <button
                onClick={() => eliminarCliente.mutate(eliminar.id)}
                disabled={eliminarCliente.isPending}
                className="flex-1 rounded-xl bg-destructive px-4 py-2.5 font-semibold text-primary-foreground disabled:opacity-60"
              >
                {eliminarCliente.isPending ? "Eliminando…" : "Eliminar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

// Los errores de Supabase traen .message pero no siempre son instancias de Error.
function mensajeDe(err: unknown, porDefecto: string) {
  const mensaje = (err as { message?: unknown } | null)?.message;
  return typeof mensaje === "string" && mensaje ? mensaje : porDefecto;
}

function Modal({
  titulo,
  onCerrar,
  children,
}: {
  titulo: string;
  onCerrar: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
      onClick={onCerrar}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-xs overflow-y-auto rounded-3xl border border-primary/30 bg-card p-6 shadow-card"
      >
        <p className="text-center text-lg font-semibold text-primary">{titulo}</p>
        {children}
      </div>
    </div>
  );
}

function BotonesModal({
  texto,
  guardando,
  deshabilitado = false,
  onCancelar,
  onAceptar,
}: {
  texto: string;
  guardando: boolean;
  deshabilitado?: boolean;
  onCancelar: () => void;
  onAceptar?: () => void;
}) {
  return (
    <div className="mt-6 flex gap-3">
      <button
        type="button"
        onClick={onCancelar}
        className="flex-1 rounded-xl border border-primary/50 px-4 py-2.5 font-semibold text-primary"
      >
        Cancelar
      </button>
      <button
        type={onAceptar ? "button" : "submit"}
        onClick={onAceptar}
        disabled={guardando || deshabilitado}
        className="flex-1 rounded-xl bg-caramel px-4 py-2.5 font-semibold text-primary-foreground disabled:opacity-50"
      >
        {guardando ? "Guardando…" : texto}
      </button>
    </div>
  );
}

function CampoMonto({
  monto,
  onMonto,
  autoFocus = false,
}: {
  monto: number;
  onMonto: (monto: number) => void;
  autoFocus?: boolean;
}) {
  return (
    <>
      <input
        autoFocus={autoFocus}
        aria-label="Monto de la compra en pesos"
        inputMode="numeric"
        placeholder="$0"
        value={monto ? pesos(monto) : ""}
        onChange={(e) => onMonto(Number(e.target.value.replace(/\D/g, "").slice(0, 6)))}
        className="mt-4 w-full rounded-xl border border-primary/30 bg-cream px-3 py-3 text-center text-2xl font-bold text-primary outline-none focus:border-primary"
      />
      <div className="mt-2 grid grid-cols-3 gap-2">
        {[1, 2, 3].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onMonto(n * PRECIO_PACK)}
            className="h-11 rounded-xl border border-primary/30 bg-cream text-sm font-semibold text-primary transition-transform active:scale-[0.97]"
          >
            {n} {n === 1 ? "pack" : "packs"}
          </button>
        ))}
      </div>
    </>
  );
}

function ModalCompra({
  cliente,
  premios,
  guardando,
  onCerrar,
  onGuardar,
  onCanjear,
}: {
  cliente: Cliente;
  premios: Premio[];
  guardando: boolean;
  onCerrar: () => void;
  onGuardar: (monto: number) => void;
  onCanjear: () => void;
}) {
  const [monto, setMonto] = useState(0);

  return (
    <Modal titulo="¿Cuánto compró?" onCerrar={onCerrar}>
      <p className="mt-1 text-center text-sm text-muted-foreground">
        <b className="text-primary">{cliente.nombre_completo}</b> · {conMiles(cliente.puntos)}{" "}
        puntos
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (monto >= 100 && !guardando) onGuardar(monto);
        }}
      >
        <CampoMonto monto={monto} onMonto={setMonto} autoFocus />
        {monto >= 100 && (
          <p className="mt-3 text-center text-sm text-muted-foreground">
            Queda con <b className="text-primary">{conMiles(cliente.puntos + monto)} puntos</b>
          </p>
        )}
        <BotonesModal
          texto="Sumar"
          guardando={guardando}
          deshabilitado={monto < 100}
          onCancelar={onCerrar}
        />
      </form>
      {premiosDisponibles(cliente.puntos, premios).length > 0 && (
        <button
          type="button"
          onClick={onCanjear}
          className="mt-4 w-full text-center text-sm font-semibold text-primary underline"
        >
          🎁 Tiene premio disponible: canjear
        </button>
      )}
    </Modal>
  );
}

function ModalCanje({
  cliente,
  premios,
  guardando,
  onCerrar,
  onCanjear,
}: {
  cliente: Cliente;
  premios: Premio[];
  guardando: boolean;
  onCerrar: () => void;
  onCanjear: (premioId: string, montoCompra: number) => void;
}) {
  const [elegido, setElegido] = useState<Premio | null>(null);
  const [monto, setMonto] = useState(0);

  return (
    <Modal titulo="¿Qué premio canjea?" onCerrar={onCerrar}>
      <p className="mt-1 text-center text-sm text-muted-foreground">
        <b className="text-primary">{cliente.nombre_completo}</b> · {conMiles(cliente.puntos)}{" "}
        puntos
      </p>
      <div className="mt-4 space-y-2">
        {premiosDisponibles(cliente.puntos, premios).map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={elegido?.id === p.id}
            onClick={() => setElegido(p)}
            className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left text-sm font-semibold text-primary ${
              elegido?.id === p.id ? "border-gold bg-gold/20" : "border-primary/30 bg-cream"
            }`}
          >
            {p.nombre}
            <span className="shrink-0 text-caramel">{conMiles(p.puntos)}</span>
          </button>
        ))}
      </div>
      <p className="mt-5 text-center text-sm font-semibold text-primary">¿Cuánto compra hoy?</p>
      <p className="text-center text-xs text-muted-foreground">
        Sin una compra nueva no se entrega el premio.
      </p>
      <CampoMonto monto={monto} onMonto={setMonto} />
      {elegido && monto >= 100 && (
        <p className="mt-3 text-center text-sm text-muted-foreground">
          Queda con{" "}
          <b className="text-primary">{conMiles(cliente.puntos - elegido.puntos + monto)} puntos</b>
        </p>
      )}
      <BotonesModal
        texto="Canjear"
        guardando={guardando}
        deshabilitado={!elegido || monto < 100}
        onCancelar={onCerrar}
        onAceptar={() => elegido && onCanjear(elegido.id, monto)}
      />
    </Modal>
  );
}
