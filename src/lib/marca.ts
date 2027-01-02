// Datos de la marca en un solo lugar: cambia aquí y se actualiza toda la app.
export const MARCA = "Dulces del Rey Pirata";
export const PROGRAMA_PUNTOS = "Tokens del Pirata";
export const INSTAGRAM = "dulces.delreypirata";
export const LINK_INSTAGRAM = `https://www.instagram.com/${INSTAGRAM}/`;

// Puntos: $1 de compra = 1 punto (lo suma la función registrar_compra de la base).
// Pack de 4 galletas: atajo del panel para sumar una compra.
export const PRECIO_PACK = 6990;

// Siempre con punto de miles (toLocaleString no lo pone en números de 4 cifras en algunos celulares).
export const conMiles = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ".");
export const pesos = (monto: number) => `$${conMiles(monto)}`;

// Los premios viven en la tabla "premios" y se editan desde el panel.
export type Premio = { id: string; nombre: string; puntos: number };

// Temporal: el premio de 100.000 cambió, pero la base aún tiene el nombre antiguo.
// Solo reemplaza ese nombre exacto; se puede borrar cuando se actualice la tabla "premios".
export const conNombreActual = (premios: Premio[]): Premio[] =>
  premios.map((p) =>
    p.nombre === "6 galletas + 6 cookie tarts"
      ? { ...p, nombre: "20 a elección: galletas o cookie tarts" }
      : p,
  );

export const proximoPremio = (puntos: number, premios: Premio[]) =>
  premios.find((p) => p.puntos > puntos) ?? null;
export const premiosDisponibles = (puntos: number, premios: Premio[]) =>
  premios.filter((p) => p.puntos <= puntos);

// Origen del cliente: "universidad" (entró con Instagram) o "concepcion" (entró con correo).
// Los puntos y premios son iguales para ambos; solo cambian el registro y el permiso de promos.
export type Programa = "universidad" | "concepcion";
export const ETIQUETA_PROGRAMA: Record<Programa, string> = {
  universidad: "U",
  concepcion: "Concepción",
};

export function programaDe(valor?: string | null): Programa {
  return valor === "concepcion" ? "concepcion" : "universidad";
}

// Prefijo del QR que lee el escáner del panel.
export const PREFIJO_QR = "DRP:";

// Mensaje del botón "Ya llegué a la U" del panel.
export const AVISO_LLEGADA = {
  titulo: "¡Ya llegaron las galletas! 🍪",
  texto: "Estamos en la UBB con galletas frescas. ¡Pasa con tu tarjeta y suma puntos!",
};
