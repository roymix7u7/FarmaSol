import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { pedidosApi, nombreEstado, type EstadoPedido, type TipoEntrega } from '../api/pedidos';
import { clientesApi, type ClientePerfil } from '../api/clientes';
import { api, mensajeDeError } from '../api/client';
import { desglosar, PrecioUnitario, ResumenPrecios, type LineaPrecio } from '../shared/ResumenPrecios';
import '../Css/global.css';

/** Precio de una línea del pedido. Los pedidos viejos pueden no traer el unitario. */
function lineaDe(d: PedidoDetalle): LineaPrecio {
  const cantidad = d.cantidad || 1;
  return {
    precioRegular: d.precioUnitario ?? (d.subtotal || 0) / cantidad,
    descuentoUnitario: d.descuentoUnitario ?? 0,
    cantidad,
  };
}

export interface PedidoDetalle {
  id?: number;
  idProducto?: number;
  nombreProducto: string;
  /** Solo en el detalle (/pedidos/mios/{id}). */
  imagenUrl?: string | null;
  cantidad: number;
  precioUnitario?: number;
  /** Cuánto se descontó por unidad con la promoción vigente al comprar. */
  descuentoUnitario?: number;
  subtotal: number;
  idRecetaVigente?: number;
  requiereReceta?: boolean;
}

/** Cuántos productos se listan en la tarjeta antes de resumir el resto. */
const PRODUCTOS_EN_VISTA_PREVIA = 3;

export interface PedidoCompleto {
  id: number;
  codigoPedido: string;
  estado: EstadoPedido;
  tipoEntrega?: TipoEntrega;
  requiereReceta?: boolean;
  subtotal?: number;
  descuentoTotal?: number;
  costoEnvio?: number;
  total: number;
  fechaPedido: string;
  fechaConfirmacion?: string | null;
  fechaEntrega?: string | null;
  notas?: string | null;
  motivoCancelacion?: string | null;
  /** Viene en la lista (/pedidos/mios): nombre, cantidad y subtotal de cada línea. */
  productos?: PedidoDetalle[];
  /** Solo en el pedido completo (/pedidos/mios/{id}), al abrir "Ver detalle". */
  detalles?: PedidoDetalle[];
  envioDireccion?: string | null;
  envioDistrito?: string | null;
  envioReferencia?: string | null;
  recojoSede?: string | null;
}

export function PedidosCliente() {
  const navigate = useNavigate();
  const [pedidos, setPedidos] = useState<PedidoCompleto[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [pedidoSeleccionado, setPedidoSeleccionado] = useState<PedidoCompleto | null>(null);
  const [abriendoId, setAbriendoId] = useState<number | null>(null);

  // Datos del cliente para la tarjeta lateral (antes estaban escritos a mano).
  const [perfil, setPerfil] = useState<ClientePerfil | null>(null);
  useEffect(() => {
    clientesApi.miPerfil().then(setPerfil).catch(() => setPerfil(null));
  }, []);
  const nombreCompleto = perfil ? `${perfil.nombres ?? ''} ${perfil.apellidos ?? ''}`.trim() : '';
  const iniciales = (nombreCompleto.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('') || 'C').toUpperCase();

  // Estados para el flujo de cancelación de pedido con motivo
  const [modalCancelarAbierto, setModalCancelarAbierto] = useState(false);
  const [pedidoACancelar, setPedidoACancelar] = useState<PedidoCompleto | null>(null);
  const [motivoCancelacion, setMotivoCancelacion] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [errorCancelacion, setErrorCancelacion] = useState('');

  const motivosPredefinidos = [
    'Me equivoqué de productos',
    'Encontré un precio mejor en otro lado',
    'Demora en la confirmación o entrega',
    'Ya no necesito los medicamentos',
    'Otro motivo'
  ];

  useEffect(() => {
    cargarPedidos();
  }, []);

  async function cargarPedidos() {
    try {
      const data = await pedidosApi.misPedidos();
      setPedidos((data as unknown as PedidoCompleto[]) || []);
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudieron cargar tus pedidos'));
    } finally {
      setCargando(false);
    }
  }

  /** La lista trae un resumen; el detalle (precios, recetas, entrega) se pide al abrirlo. */
  async function abrirDetalle(p: PedidoCompleto) {
    setAbriendoId(p.id);
    try {
      const completo = await pedidosApi.miPedido(p.id);
      setPedidoSeleccionado(completo as unknown as PedidoCompleto);
    } catch (err) {
      alert(mensajeDeError(err, 'No se pudo cargar el detalle del pedido'));
    } finally {
      setAbriendoId(null);
    }
  }

  async function descargarPdf(idPedido: number, codigo: string) {
    try {
      const response = await api.get(`/pedidos/${idPedido}/comprobante`, { responseType: 'blob' });
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Comprobante-${codigo || idPedido}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      alert('No se pudo descargar el comprobante en PDF');
    }
  }

  async function verReceta(pedido: PedidoCompleto) {
    try {
      let recetaId = pedido.detalles?.find(d => d.idRecetaVigente)?.idRecetaVigente;

      if (!recetaId) {
        const resRecetas = await api.get(`/pedidos/${pedido.id}/recetas`);
        if (resRecetas.data && resRecetas.data.length > 0) {
          recetaId = resRecetas.data[0].id;
        }
      }

      if (!recetaId) {
        alert('Este pedido aún no tiene un ID de receta digital asociado.');
        return;
      }

      const response = await api.get(`/recetas/${recetaId}/archivo`, { responseType: 'blob' });

      if (!response.data || response.data.size < 10) {
        alert('El archivo de la receta está vacío o no se encontró en el servidor.');
        return;
      }

      const contentType = (response.headers['content-type'] as string) || 'image/jpeg';
      const blob = new Blob([response.data], { type: contentType });
      const url = window.URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (err) {
      console.error("Error al abrir la receta:", err);
      alert('No se pudo cargar el archivo de la receta médica desde el servidor.');
    }
  }

 async function confirmarCancelacion(e: React.FormEvent) {
    e.preventDefault();
    if (!pedidoACancelar || !motivoCancelacion.trim()) {
      setErrorCancelacion('Por favor selecciona o escribe un motivo de cancelación.');
      return;
    }

    setCancelando(true);
    setErrorCancelacion('');
    try {
      // ✅ Solución: Ruta limpia sin duplicar el prefijo /api/
      await api.patch(`/pedidos/mios/${pedidoACancelar.id}/cancelar`, {
        motivo: motivoCancelacion.trim()
      });

      alert('Tu pedido ha sido cancelado exitosamente.');
      setModalCancelarAbierto(false);
      setPedidoACancelar(null);
      setMotivoCancelacion('');
      setPedidoSeleccionado(null);
      await cargarPedidos();
    } catch (err) {
      setErrorCancelacion(mensajeDeError(err, 'No se pudo cancelar el pedido.'));
    } finally {
      setCancelando(false);
    }
  }

  if (cargando) {
    return (
      <div style={{ padding: '80px 20px', textAlign: 'center', color: '#6b7280', fontSize: 16, fontWeight: 500 }}>
        Cargando tus pedidos...
      </div>
    );
  }

  return (
    <div className="pedidos-layout">  
      {/* Panel Lateral de Usuario */}
      <div style={{ background: '#ffffff', border: '1px solid #e5e7eb', borderRadius: 20, padding: 28, height: 'fit-content', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)', textAlign: 'center' }}>
        <div style={{ width: 84, height: 84, background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)', color: '#fff', borderRadius: '50%', margin: '0 auto 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32, fontWeight: 'bold', boxShadow: '0 10px 15px -3px rgba(5, 150, 105, 0.2)' }}>
          {iniciales}
        </div>
        <h3 style={{ fontSize: 18, fontWeight: 700, color: '#111827', marginBottom: 4 }}>{nombreCompleto}</h3>
        <p style={{ fontSize: 13, color: '#6b7280', marginBottom: 24, wordBreak: 'break-all' }}>{perfil?.correo ?? ''}</p>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button 
            onClick={() => navigate('/mi-perfil')} 
            style={{ width: '100%', padding: '12px 16px', background: '#f9fafb', color: '#374151', border: '1px solid #e5e7eb', borderRadius: 12, fontWeight: 600, fontSize: 14, cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10 }}
          >
            <span>👤</span> Mi Perfil
          </button>
          <button 
            style={{ width: '100%', padding: '12px 16px', background: '#059669', color: '#fff', border: 'none', borderRadius: 12, fontWeight: 600, fontSize: 14, cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10, boxShadow: '0 4px 12px rgba(5, 150, 105, 0.25)' }}
          >
            <span>📦</span> Mis Pedidos
          </button>
        </div>
      </div>

      {/* Contenido Principal */}
      <div>
        <div style={{ marginBottom: 28 }}>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: '#111827', marginBottom: 6 }}>Mis Pedidos</h1>
          <p style={{ color: '#6b7280', fontSize: 14 }}>Revisa el estado, la fecha e historial detallado de tus compras en Farmasol.</p>
        </div>

        {error && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '14px 18px', borderRadius: 12, marginBottom: 24, fontSize: 14, fontWeight: 500 }}>
            {error}
          </div>
        )}

        {pedidos.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '80px 20px', background: '#ffffff', border: '1px solid #e5e7eb', borderRadius: 20 }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>🛒</div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#111827', marginBottom: 8 }}>Aún no tienes pedidos registrados</h3>
            <p style={{ color: '#6b7280', fontSize: 14, marginBottom: 24 }}>Explora nuestro catálogo y realiza tu primera compra de forma segura.</p>
            <button onClick={() => navigate('/')} style={{ padding: '12px 28px', background: '#059669', color: '#fff', border: 'none', borderRadius: 12, fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>
              Ir a la tienda
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {pedidos.map((p) => {
              const lineas = p.productos ?? p.detalles ?? [];
              const visibles = lineas.slice(0, PRODUCTOS_EN_VISTA_PREVIA);
              const ocultos = lineas.length - visibles.length;
              const esEntregado = p.estado === 'ENTREGADO';
              const esEnCamino = p.estado === 'EN_CAMINO' || p.estado === 'CONFIRMADO';
              const colorBadgeBg = esEntregado ? '#d1fae5' : (esEnCamino ? '#fef3c7' : '#fee2e2');
              const colorBadgeText = esEntregado ? '#065f46' : (esEnCamino ? '#92400e' : '#991b1b');

              return (
                <div key={p.id} style={{ background: '#ffffff', border: '1px solid #e5e7eb', borderRadius: 16, overflow: 'hidden', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.02)' }}>
                  
                  {/* Cabecera de la tarjeta */}
                  <div style={{ padding: '18px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f3f4f6', background: '#fafafa' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ width: 40, height: 40, background: '#e6f4ea', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, color: '#059669' }}>
                        📦
                      </div>
                      <div>
                        <h3 style={{ fontSize: 16, fontWeight: 700, color: '#111827', marginBottom: 2 }}>{p.codigoPedido}</h3>
                        <span style={{ fontSize: 12, color: '#6b7280' }}>Fecha: {new Date(p.fechaPedido).toLocaleDateString()}</span>
                      </div>
                    </div>
                    <span style={{ background: colorBadgeBg, color: colorBadgeText, padding: '6px 14px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
                      {nombreEstado(p.estado, p.tipoEntrega)}
                    </span>
                  </div>

                  {/* Cuerpo */}
                  <div style={{ padding: '20px 24px' }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#4b5563', marginBottom: 8, textTransform: 'uppercase' }}>
                      {lineas.length === 1 ? '1 producto' : `${lineas.length} productos`}
                    </div>
                    {visibles.map((d, idx) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, marginBottom: 6, color: '#1f2937' }}>
                        <span>
                          {d.nombreProducto} <span style={{ color: '#6b7280', fontSize: 13 }}>(x{d.cantidad})</span>
                          {d.requiereReceta && (
                            <span style={{ marginLeft: 6, background: '#fef3c7', color: '#92400e', padding: '1px 6px', borderRadius: 6, fontSize: 11, fontWeight: 700 }}>Rx</span>
                          )}
                        </span>
                        <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>S/ {(d.subtotal || 0).toFixed(2)}</span>
                      </div>
                    ))}
                    {ocultos > 0 && (
                      <button
                        onClick={() => abrirDetalle(p)}
                        style={{ background: 'none', border: 'none', padding: 0, color: '#059669', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
                      >
                        y {ocultos} {ocultos === 1 ? 'producto más' : 'productos más'}…
                      </button>
                    )}
                    
                    <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px dashed #e5e7eb', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 13, color: '#6b7280' }}>Total a pagar</span>
                      <span style={{ fontSize: 16, fontWeight: 800, color: '#059669' }}>S/ {(p.total || 0).toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Pie de tarjeta */}
                  <div style={{ padding: '14px 24px', background: '#fdfdfd', borderTop: '1px solid #f3f4f6', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                    {p.estado === 'PENDIENTE' && (
                      <button
                        onClick={() => {
                          setPedidoACancelar(p);
                          setMotivoCancelacion('');
                          setErrorCancelacion('');
                          setModalCancelarAbierto(true);
                        }}
                        style={{ padding: '9px 18px', background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: 10, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}
                      >
                        Cancelar pedido
                      </button>
                    )}
                    <button
                      onClick={() => abrirDetalle(p)}
                      disabled={abriendoId === p.id}
                      style={{ padding: '9px 22px', background: '#059669', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600, fontSize: 13, cursor: 'pointer', boxShadow: '0 2px 8px rgba(5, 150, 105, 0.2)' }}
                    >
                      {abriendoId === p.id ? 'Cargando…' : 'Ver detalle'}
                    </button>
                  </div>

                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de Detalle */}
      {pedidoSeleccionado && (() => {
        const estado = pedidoSeleccionado.estado;
        const pasoPagado = true;
        const pasoValidado = estado === 'CONFIRMADO' || estado === 'EN_CAMINO' || estado === 'ENTREGADO';
        const pasoEmpacado = estado === 'EN_CAMINO' || estado === 'ENTREGADO';
        const pasoEntregado = estado === 'ENTREGADO';
        const esEnvio = pedidoSeleccionado.tipoEntrega === 'DELIVERY';

        return (
          <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', background: 'rgba(0, 0, 0, 0.5)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
            <div style={{ background: '#ffffff', borderRadius: 20, width: '100%', maxWidth: 700, padding: 28, boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)', position: 'relative', maxHeight: '92vh', overflowY: 'auto' }}>
              
              {/* Cabecera del Modal */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
                    <h2 style={{ fontSize: 20, fontWeight: 800, color: '#111827', margin: 0 }}>Detalle del Pedido #{pedidoSeleccionado.codigoPedido}</h2>
                    <span style={{ background: pedidoSeleccionado.estado === 'CANCELADO' ? '#fee2e2' : '#d1fae5', color: pedidoSeleccionado.estado === 'CANCELADO' ? '#991b1b' : '#065f46', padding: '3px 10px', borderRadius: 12, fontSize: 11, fontWeight: 700 }}>
                      {nombreEstado(pedidoSeleccionado.estado, pedidoSeleccionado.tipoEntrega)}
                    </span>
                  </div>
                  <span style={{ fontSize: 12, color: '#6b7280' }}>Comprado el {new Date(pedidoSeleccionado.fechaPedido).toLocaleString()}</span>
                </div>
                <button 
                  onClick={() => setPedidoSeleccionado(null)}
                  style={{ background: '#f3f4f6', border: 'none', width: 32, height: 32, borderRadius: '50%', fontSize: 14, cursor: 'pointer', color: '#4b5563', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}
                >
                  ✕
                </button>
              </div>

              {/* Si fue cancelado, mostrar motivo */}
              {pedidoSeleccionado.estado === 'CANCELADO' && pedidoSeleccionado.motivoCancelacion && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: '12px 16px', marginBottom: 16, fontSize: 13, color: '#991b1b' }}>
                  <strong>Motivo de cancelación:</strong> {pedidoSeleccionado.motivoCancelacion}
                </div>
              )}

              {/* Barra de Seguimiento en Vivo Dinámica */}
              {pedidoSeleccionado.estado !== 'CANCELADO' && (
                <div style={{ background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 12, padding: '14px 18px', marginBottom: 20 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: 10 }}>Seguimiento del pedido</span>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 600, flexWrap: 'wrap', gap: 8 }}>
                    <span style={{ color: pasoPagado ? '#059669' : '#9ca3af' }}>{pasoPagado ? '✅' : '⏳'} Pagado</span> ─── 
                    <span style={{ color: pasoValidado ? '#059669' : '#9ca3af' }}>{pasoValidado ? '✅' : '⏳'} Validado</span> ─── 
                    <span style={{ color: pasoEmpacado ? '#059669' : '#9ca3af' }}>{pasoEmpacado ? '✅' : '⏳'} {esEnvio ? 'En camino' : 'Listo para recoger'}</span> ─── 
                    <span style={{ color: pasoEntregado ? '#059669' : '#9ca3af' }}>{pasoEntregado ? '✅' : '⏳'} Entregado</span>
                  </div>
                </div>
              )}

              {/* Dónde se entrega */}
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 12, padding: '12px 16px', marginBottom: 20 }}>
                <span style={{ fontSize: 22, lineHeight: 1 }} aria-hidden>{esEnvio ? '🚚' : '🏪'}</span>
                <div style={{ fontSize: 13, color: '#065f46', lineHeight: 1.5 }}>
                  <strong style={{ display: 'block', fontSize: 14 }}>{esEnvio ? 'Envío a domicilio' : 'Recojo en botica'}</strong>
                  {esEnvio
                    ? <>{pedidoSeleccionado.envioDireccion ?? '—'}{pedidoSeleccionado.envioDistrito ? `, ${pedidoSeleccionado.envioDistrito}` : ''}{pedidoSeleccionado.envioReferencia ? <span style={{ display: 'block', color: '#047857' }}>Ref.: {pedidoSeleccionado.envioReferencia}</span> : null}</>
                    : <>{pedidoSeleccionado.recojoSede ?? '—'}<span style={{ display: 'block', color: '#047857' }}>Lleva tu DNI para recogerlo.</span></>}
                </div>
              </div>

              {/* Productos */}
              <div style={{ marginBottom: 16 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: 8 }}>Productos en el pedido</span>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {pedidoSeleccionado.detalles?.map((d, i) => (
                    <div key={i} style={{ border: '1px solid #e5e7eb', borderRadius: 12, padding: 14, background: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {d.imagenUrl ? (
                          <div style={{ position: 'relative', width: 64, height: 64, flexShrink: 0, borderRadius: 10, border: '1px solid #e5e7eb', background: '#fff', overflow: 'hidden' }}>
                            <img src={d.imagenUrl} alt={d.nombreProducto} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                            {d.requiereReceta && (
                              <span style={{ position: 'absolute', top: 3, left: 3, background: '#fef3c7', color: '#92400e', padding: '0 5px', borderRadius: 5, fontSize: 10, fontWeight: 800 }}>Rx</span>
                            )}
                          </div>
                        ) : (
                          <div style={{ width: 64, height: 64, flexShrink: 0, background: d.requiereReceta ? '#fef3c7' : '#e6f4ea', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: d.requiereReceta ? '#92400e' : '#059669', fontSize: d.requiereReceta ? 12 : 22 }}>
                            {d.requiereReceta ? 'Rx' : '💊'}
                          </div>
                        )}
                        <div>
                          <strong style={{ display: 'block', color: '#111827', fontSize: 14, marginBottom: 2 }}>{d.nombreProducto}</strong>
                          <span style={{ fontSize: 12, color: '#6b7280', display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {d.cantidad} {d.cantidad === 1 ? 'unidad' : 'unidades'} ×
                            <PrecioUnitario linea={lineaDe(d)} enLinea />
                          </span>
                        </div>
                      </div>
                      <span style={{ textAlign: 'right' }}>
                        <strong style={{ display: 'block', fontWeight: 800, color: '#111827', fontSize: 15 }}>
                          S/ {(d.subtotal || 0).toFixed(2)}
                        </strong>
                        {(d.descuentoUnitario ?? 0) > 0 && (
                          <span className="precio-linea-ahorro">
                            Ahorraste S/ {((d.descuentoUnitario ?? 0) * d.cantidad).toFixed(2)}
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Receta Médica Asociada */}
              {pedidoSeleccionado.requiereReceta && (
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 12, padding: '14px 18px', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#166534', marginBottom: 2 }}>📄 Receta Médica Asociada</span>
                    <span style={{ fontSize: 12, color: '#15803d' }}>receta_digital_{pedidoSeleccionado.codigoPedido}.pdf (Auditado y Aprobado por Químico Farmacéutico)</span>
                  </div>
                  <button 
                    onClick={() => verReceta(pedidoSeleccionado)}
                    style={{ padding: '7px 16px', background: '#ffffff', border: '1px solid #86efac', color: '#15803d', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}
                  >
                    Ver Receta
                  </button>
                </div>
              )}

              {/* Totales */}
              <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 14, marginBottom: 20 }}>
                <ResumenPrecios
                  desglose={desglosar(
                    (pedidoSeleccionado.detalles ?? []).map(lineaDe),
                    pedidoSeleccionado.total || 0,
                    pedidoSeleccionado.costoEnvio || 0,
                  )}
                  entrega={pedidoSeleccionado.tipoEntrega === 'DELIVERY' ? 'Envío a domicilio' : 'Recojo en botica'}
                  etiquetaTotal={pedidoSeleccionado.estado === 'CANCELADO' ? 'Total (cancelado)' : 'Total pagado'}
                  pagado
                />
              </div>

              {/* Botones inferiores */}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                {pedidoSeleccionado.estado === 'PENDIENTE' && (
                  <button
                    onClick={() => {
                      setPedidoACancelar(pedidoSeleccionado);
                      setMotivoCancelacion('');
                      setErrorCancelacion('');
                      setModalCancelarAbierto(true);
                    }}
                    style={{ padding: '10px 18px', background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: 10, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}
                  >
                    Cancelar este pedido
                  </button>
                )}
                <button
                  onClick={() => descargarPdf(pedidoSeleccionado.id, pedidoSeleccionado.codigoPedido)}
                  style={{ padding: '10px 18px', background: '#f3f4f6', color: '#111827', border: '1px solid #d1d5db', borderRadius: 10, fontWeight: 600, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  📥 Descargar Comprobante PDF
                </button>
                <button
                  onClick={() => setPedidoSeleccionado(null)}
                  style={{ padding: '10px 22px', background: '#059669', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600, fontSize: 13, cursor: 'pointer', boxShadow: '0 4px 12px rgba(5, 150, 105, 0.25)' }}
                >
                  Cerrar Detalle
                </button>
              </div>

            </div>
          </div>
        );
      })()}

      {/* Modal Secundario para Motivo de Cancelación */}
      {modalCancelarAbierto && pedidoACancelar && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', background: 'rgba(0, 0, 0, 0.6)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 20 }}>
          <div style={{ background: '#ffffff', borderRadius: 16, width: '100%', maxWidth: 480, padding: 24, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#111827', marginBottom: 8 }}>
              Cancelar Pedido #{pedidoACancelar.codigoPedido}
            </h3>
            <p style={{ fontSize: 13, color: '#6b7280', marginBottom: 16 }}>
              Lamentamos that desees cancelar tu compra. Por favor, indícanos el motivo:
            </p>

            {errorCancelacion && (
              <div style={{ background: '#fef2f2', color: '#dc2626', padding: '10px 12px', borderRadius: 8, fontSize: 13, marginBottom: 16 }}>
                {errorCancelacion}
              </div>
            )}

            <form onSubmit={confirmarCancelacion} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 6 }}>
                  Motivo principal *
                </label>
                <select
                  value={motivoCancelacion}
                  onChange={(e) => setMotivoCancelacion(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 14, backgroundColor: '#fff' }}
                  required
                >
                  <option value="">— Selecciona un motivo —</option>
                  {motivosPredefinidos.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              {motivoCancelacion === 'Otro motivo' && (
                <div>
                  <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 6 }}>
                    Especifica los detalles *
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Escribe aquí el motivo..."
                    onChange={(e) => setMotivoCancelacion(e.target.value)}
                    style={{ width: '100%', padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
                    required
                  />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => setModalCancelarAbierto(false)}
                  disabled={cancelando}
                  style={{ padding: '10px 16px', background: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db', borderRadius: 8, fontWeight: 600, fontSize: 14, cursor: 'pointer' }}
                >
                  Volver
                </button>
                <button
                  type="submit"
                  disabled={cancelando}
                  style={{ padding: '10px 20px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 600, fontSize: 14, cursor: 'pointer' }}
                >
                  {cancelando ? 'Cancelando...' : 'Confirmar Cancelación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}