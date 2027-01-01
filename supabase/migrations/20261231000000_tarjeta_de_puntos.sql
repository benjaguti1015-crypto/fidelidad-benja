-- Tarjeta de puntos: reemplaza los sellos. $1 de compra = 1 punto.
-- Las columnas de sellos quedan guardadas como respaldo, pero la app ya no las usa.

-- 1. Puntos por cliente, conversión de sellos e historial.
CREATE TABLE IF NOT EXISTS public.movimientos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('conversion', 'compra', 'canje')),
  puntos integer NOT NULL,          -- positivo suma, negativo resta
  monto integer,                    -- pesos, solo en compras
  detalle text,                     -- nombre del premio en los canjes
  anulado_en timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS movimientos_cliente ON public.movimientos (cliente_id, id DESC);

ALTER TABLE public.movimientos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.movimientos FROM anon, authenticated;
GRANT SELECT ON public.movimientos TO authenticated;
GRANT ALL ON public.movimientos TO service_role;
DROP POLICY IF EXISTS "Admins leen movimientos" ON public.movimientos;
CREATE POLICY "Admins leen movimientos" ON public.movimientos FOR SELECT TO authenticated USING (true);

-- Clientes de la U: cada sello vale $2.500 = 2.500 puntos.
-- Concepción parte en 0: el admin carga lo que pagó cada uno con "Sumar compra".
-- Solo corre la primera vez (cuando se crea la columna).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'fidelidad' AND column_name = 'puntos'
  ) THEN
    ALTER TABLE public.fidelidad
      ADD COLUMN puntos integer NOT NULL DEFAULT 0 CHECK (puntos >= 0);
    UPDATE public.fidelidad f SET puntos = f.sellos_actuales * 2500
    FROM public.clientes c WHERE c.id = f.cliente_id AND c.programa = 'universidad';
    INSERT INTO public.movimientos (cliente_id, tipo, puntos, detalle)
    SELECT cliente_id, 'conversion', puntos, sellos_actuales || ' sellos'
    FROM public.fidelidad WHERE puntos > 0;
  END IF;
END $$;

-- 2. Premios: se editan desde el panel.
CREATE TABLE IF NOT EXISTS public.premios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL CHECK (length(btrim(nombre)) BETWEEN 2 AND 80),
  puntos integer NOT NULL CHECK (puntos BETWEEN 1 AND 10000000),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.premios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.premios FROM anon, authenticated;
GRANT SELECT ON public.premios TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.premios TO authenticated;
GRANT ALL ON public.premios TO service_role;
DROP POLICY IF EXISTS "Premios visibles para todos" ON public.premios;
CREATE POLICY "Premios visibles para todos" ON public.premios
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Admins gestionan premios" ON public.premios;
CREATE POLICY "Admins gestionan premios" ON public.premios
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

INSERT INTO public.premios (nombre, puntos)
SELECT v.nombre, v.puntos
FROM (VALUES
  ('1 galleta', 10000),
  ('1 cookie tart', 20000),
  ('2 galletas + 1 cookie tart', 30000),
  ('Pack del Rey + 2 cookie tarts', 50000),
  ('6 galletas + 6 cookie tarts', 100000)
) AS v(nombre, puntos)
WHERE NOT EXISTS (SELECT 1 FROM public.premios);

-- 3. Las tarjetas nuevas parten en 0 puntos.
CREATE OR REPLACE FUNCTION public.crear_fidelidad()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.fidelidad (cliente_id) VALUES (NEW.id);
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crear_fidelidad() FROM PUBLIC, anon, authenticated;

-- 4. Se eliminan las funciones de sellos: así nadie suma sellos que no contarían.
DROP FUNCTION IF EXISTS public.ajustar_sellos(uuid, integer);
DROP FUNCTION IF EXISTS public.canjear_premio(uuid, integer);

-- 5. Registrar una compra. Devuelve los puntos que quedan.
CREATE OR REPLACE FUNCTION public.registrar_compra(p_cliente_id uuid, p_monto integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF p_monto IS NULL OR p_monto < 100 OR p_monto > 500000 THEN
    RAISE EXCEPTION 'El monto debe estar entre $100 y $500.000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.configuracion WHERE NOT acumulacion_activa) THEN
    RAISE EXCEPTION 'Acumulación de puntos pausada';
  END IF;

  UPDATE public.fidelidad SET puntos = puntos + p_monto, updated_at = now()
  WHERE cliente_id = p_cliente_id
  RETURNING puntos INTO v_total;
  IF v_total IS NULL THEN RAISE EXCEPTION 'Cliente sin tarjeta'; END IF;

  INSERT INTO public.movimientos (cliente_id, tipo, puntos, monto)
  VALUES (p_cliente_id, 'compra', p_monto, p_monto);
  RETURN v_total;
END;
$$;

-- 6. Canjear un premio: descuenta sus puntos. Devuelve los que quedan.
CREATE OR REPLACE FUNCTION public.canjear_puntos(p_cliente_id uuid, p_premio_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_premio public.premios;
  v_total integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;
  SELECT * INTO v_premio FROM public.premios WHERE id = p_premio_id;
  IF v_premio.id IS NULL THEN RAISE EXCEPTION 'Ese premio ya no existe'; END IF;

  UPDATE public.fidelidad SET puntos = puntos - v_premio.puntos, updated_at = now()
  WHERE cliente_id = p_cliente_id AND puntos >= v_premio.puntos
  RETURNING puntos INTO v_total;
  IF v_total IS NULL THEN RAISE EXCEPTION 'No le alcanzan los puntos para ese premio'; END IF;

  INSERT INTO public.movimientos (cliente_id, tipo, puntos, detalle)
  VALUES (p_cliente_id, 'canje', -v_premio.puntos, v_premio.nombre);
  RETURN v_total;
END;
$$;

-- 7. Anular el último movimiento (compra o canje) por si hubo un error.
--    Recibe el id que vio el admin: si entró otro movimiento entremedio, no anula nada.
CREATE OR REPLACE FUNCTION public.anular_movimiento(p_movimiento_id bigint)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cliente uuid;
  v_mov public.movimientos;
  v_total integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;
  SELECT cliente_id INTO v_cliente FROM public.movimientos WHERE id = p_movimiento_id;
  PERFORM 1 FROM public.fidelidad WHERE cliente_id = v_cliente FOR UPDATE;

  SELECT * INTO v_mov FROM public.movimientos
  WHERE cliente_id = v_cliente AND anulado_en IS NULL
  ORDER BY id DESC LIMIT 1;
  IF v_mov.id IS DISTINCT FROM p_movimiento_id OR v_mov.tipo = 'conversion' THEN
    RAISE EXCEPTION 'Solo se puede anular el último movimiento';
  END IF;

  UPDATE public.movimientos SET anulado_en = now() WHERE id = v_mov.id;
  UPDATE public.fidelidad SET puntos = puntos - v_mov.puntos, updated_at = now()
  WHERE cliente_id = v_cliente
  RETURNING puntos INTO v_total;
  RETURN v_total;
END;
$$;

-- 8. Datos públicos de la tarjeta (sin correo) para la página y Google Wallet.
CREATE OR REPLACE FUNCTION public.tarjeta_puntos(p_enlace text)
RETURNS TABLE(programa text, nombre_completo text, puntos integer, instagram text, cumpleanos text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.programa, c.nombre_completo, COALESCE(f.puntos, 0), c.instagram, c.cumpleanos::text
  FROM public.clientes c
  LEFT JOIN public.fidelidad f ON f.cliente_id = c.id
  WHERE c.enlace_unico = p_enlace
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.registrar_compra(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.canjear_puntos(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.anular_movimiento(bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tarjeta_puntos(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_compra(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.canjear_puntos(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.anular_movimiento(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tarjeta_puntos(text) TO anon, authenticated;
