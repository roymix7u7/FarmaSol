import { api } from './client';

/** Dirección de envío guardada por el cliente. */
export interface Direccion {
  id: number;
  alias: string | null;
  direccion: string;
  distrito: string | null;
  ciudad: string | null;
  referencia: string | null;
  quienRecibe: string;
  telefonoContacto: string;
  esPredeterminada: boolean;
}

export interface DireccionPayload {
  alias?: string;
  direccion: string;
  distrito?: string;
  ciudad?: string;
  referencia?: string;
  quienRecibe: string;
  telefonoContacto: string;
  esPredeterminada?: boolean;
}

export const direccionesApi = {
  mias() {
    return api.get<Direccion[]>('/direcciones').then((r) => r.data);
  },

  crear(payload: DireccionPayload) {
    return api.post<Direccion>('/direcciones', payload).then((r) => r.data);
  },

  borrar(id: number) {
    return api.delete(`/direcciones/${id}`);
  },
};

/** Lo que el cliente eligió en "Entrega"; lo lee la página de pago. */
export type DatosEntrega =
  | {
      tipoEntrega: 'RECOJO_TIENDA';
      idSede: number;
      recojoNombre: string;
      recojoDni: string;
      /** Para mostrarlo en el resumen: "Sede Centro - Av. ...". */
      resumen: string;
    }
  | {
      tipoEntrega: 'DELIVERY';
      idDireccion: number;
      resumen: string;
    };

const CLAVE = 'datosEntrega';

export function guardarEntrega(datos: DatosEntrega) {
  localStorage.setItem(CLAVE, JSON.stringify(datos));
}

export function leerEntrega(): DatosEntrega | null {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE) || 'null');
    if (datos?.tipoEntrega === 'DELIVERY' && datos.idDireccion) return datos;
    if (datos?.tipoEntrega === 'RECOJO_TIENDA' && datos.idSede) return datos;
  } catch {
    // dato corrupto: se vuelve a elegir
  }
  return null;
}

export function borrarEntrega() {
  localStorage.removeItem(CLAVE);
  localStorage.removeItem('datosRecojo'); // clave anterior, por si quedó de otra versión
}

/** Texto de una dirección en una línea. */
export function lineaDireccion(d: Pick<Direccion, 'direccion' | 'distrito'>) {
  return d.distrito ? `${d.direccion}, ${d.distrito}` : d.direccion;
}
