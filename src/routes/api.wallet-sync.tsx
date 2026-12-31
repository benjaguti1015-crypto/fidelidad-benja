import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json" },
  });

// El admin la llama tras una compra o un canje para que el pase de Wallet se actualice.
export const Route = createFileRoute("/api/wallet-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer /i, "");
        if (!token) return json({ error: "Inicia sesión." }, 401);

        const url = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
        const clave =
          process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
        if (!url || !clave) return json({ error: "Faltan variables de Supabase." }, 500);
        const { data: usuario } = await createClient(url, clave, {
          auth: { persistSession: false },
        }).auth.getUser(token);
        if (!usuario.user) return json({ error: "Sesión no válida." }, 401);

        const { configWallet, leerTarjeta, actualizarPase, enviarMensajePase, tokenApi } =
          await import("@/lib/wallet.server");
        const { conMiles } = await import("@/lib/marca");
        const cfg = configWallet();
        if (!cfg) return json({ actualizado: false });

        const cuerpo = (await request.json().catch(() => null)) as {
          enlace?: unknown;
          puntosAntes?: unknown;
        } | null;
        const enlace = typeof cuerpo?.enlace === "string" ? cuerpo.enlace : "";
        if (!/^[\w-]{1,64}$/.test(enlace)) return json({ error: "Enlace no válido." }, 400);

        try {
          const tarjeta = await leerTarjeta(enlace);
          if (!tarjeta) return json({ actualizado: false });
          const actualizado = await actualizarPase(cfg, enlace, tarjeta);
          // Si la compra alcanzó un premio nuevo, se avisa en el pase (aviso de su tarjeta, no promo).
          const antes = cuerpo?.puntosAntes;
          const premio =
            typeof antes === "number"
              ? tarjeta.premios.filter((p) => p.puntos > antes && p.puntos <= tarjeta.puntos).pop()
              : undefined;
          if (actualizado && premio) {
            await enviarMensajePase(
              cfg,
              await tokenApi(cfg),
              enlace,
              "¡Ya te alcanza un premio! 🍪",
              `Tienes ${conMiles(tarjeta.puntos)} puntos: puedes canjear ${premio.nombre} en tu próxima compra.`,
            );
          }
          console.log(`wallet-sync: ${tarjeta.puntos} puntos, actualizado=${actualizado}`);
          return json({ actualizado, puntos: tarjeta.puntos });
        } catch (e) {
          console.error(e);
          return json({ error: "No se pudo actualizar el pase." }, 500);
        }
      },
    },
  },
});
