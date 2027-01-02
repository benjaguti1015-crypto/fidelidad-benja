import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { conNombreActual, type Premio } from "@/lib/marca";

// Premios ordenados del más barato al más caro (las funciones de marca.ts cuentan con ese orden).
export function usePremios() {
  return useQuery({
    queryKey: ["premios"],
    queryFn: async (): Promise<Premio[]> => {
      const { data, error } = await supabase
        .from("premios")
        .select("id, nombre, puntos")
        .order("puntos");
      if (error) throw error;
      return conNombreActual(data);
    },
    refetchInterval: 60000,
  });
}
