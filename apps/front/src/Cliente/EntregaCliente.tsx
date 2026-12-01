import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { api, mensajeDeError } from '../api/client';
import {
  direccionesApi,
  guardarEntrega,
  leerEntrega,
  lineaDireccion,
  type Direccion,
} from '../api/direcciones';
import type { Sede } from '../types';
import '../Css/Checkout.css';

type Tipo = 'RECOJO_TIENDA' | 'DELIVERY';

const TELEFONO = /^9\d{8}$/;

const FORM_VACIO = {
  alias: '',
  direccion: '',
  distrito: '',
  referencia: '',
  quienRecibe: '',
  telefonoContacto: '',
};

export function EntregaCliente() {
  const { user } = useAuth();
  const navigate = useNavigate();
  // Si vuelve desde Pago, se recupera lo que ya había elegido.
  const previo = leerEntrega();

  const [tipo, setTipo] = useState<Tipo>(previo?.tipoEntrega ?? 'RECOJO_TIENDA');
  const [error, setError] = useState('');

  // --- Recojo en botica ---
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [idSede, setIdSede] = useState<number | ''>(previo?.tipoEntrega === 'RECOJO_TIENDA' ? previo.idSede : '');
  const [nombreRetira, setNombreRetira] = useState(
    previo?.tipoEntrega === 'RECOJO_TIENDA' ? previo.recojoNombre : user?.nombres || '',
  );
  const [dni, setDni] = useState(previo?.tipoEntrega === 'RECOJO_TIENDA' ? previo.recojoDni : '');

  // --- Envío a domicilio ---
  const [direcciones, setDirecciones] = useState<Direccion[]>([]);
  const [cargandoDirecciones, setCargandoDirecciones] = useState(true);
  const [idDireccion, setIdDireccion] = useState<number | null>(
    previo?.tipoEntrega === 'DELIVERY' ? previo.idDireccion : null,
  );
  const [mostrarForm, setMostrarForm] = useState(false);
  const [form, setForm] = useState({ ...FORM_VACIO, quienRecibe: user?.nombres || '' });
  const [guardando, setGuardando] = useState(false);
  const [errorForm, setErrorForm] = useState('');

  useEffect(() => {
    api.get<Sede[]>('/sedes').then((r) => setSedes(r.data)).catch(() => setSedes([]));
    direccionesApi
      .mias()
      .then((lista) => {
        setDirecciones(lista);
        // Sin dirección elegida: la predeterminada, o la primera.
        setIdDireccion((actual) =>
          actual && lista.some((d) => d.id === actual)
            ? actual
            : (lista.find((d) => d.esPredeterminada) ?? lista[0])?.id ?? null,
        );
        if (lista.length === 0) setMostrarForm(true);
      })
      .catch(() => setDirecciones([]))
      .finally(() => setCargandoDirecciones(false));
  }, []);

  function cambiarTipo(nuevo: Tipo) {
    setTipo(nuevo);
    setError('');
  }

  function campo(nombre: keyof typeof FORM_VACIO, valor: string) {
    setForm((f) => ({ ...f, [nombre]: valor }));
    setErrorForm('');
  }

  async function guardarDireccion() {
    if (form.direccion.trim().length < 5) return setErrorForm('Escribe la dirección completa (calle y número).');
    if (!form.distrito.trim()) return setErrorForm('Indica el distrito.');
    if (!form.quienRecibe.trim()) return setErrorForm('Indica quién recibirá el pedido.');
    if (!TELEFONO.test(form.telefonoContacto)) return setErrorForm('El celular debe tener 9 dígitos y empezar con 9.');

    setGuardando(true);
    try {
      const nueva = await direccionesApi.crear({
        alias: form.alias.trim() || undefined,
        direccion: form.direccion.trim(),
        distrito: form.distrito.trim(),
        ciudad: 'Lima',
        referencia: form.referencia.trim() || undefined,
        quienRecibe: form.quienRecibe.trim(),
        telefonoContacto: form.telefonoContacto,
        esPredeterminada: direcciones.length === 0,
      });
      setDirecciones((lista) => [...lista, nueva]);
      setIdDireccion(nueva.id);
      setMostrarForm(false);
      setForm({ ...FORM_VACIO, quienRecibe: user?.nombres || '' });
      setError('');
    } catch (err) {
      setErrorForm(mensajeDeError(err, 'No se pudo guardar la dirección'));
    } finally {
      setGuardando(false);
    }
  }

  function handleIrAPagar(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (tipo === 'RECOJO_TIENDA') {
      const sede = sedes.find((s) => s.id === idSede);
      if (!sede) return setError('Elige la sede donde recogerás tu pedido.');
      if (!nombreRetira.trim()) return setError('Completa el nombre de quien retira.');
      if (dni.length !== 8) return setError('El DNI debe tener exactamente 8 dígitos.');
      guardarEntrega({
        tipoEntrega: 'RECOJO_TIENDA',
        idSede: sede.id,
        recojoNombre: nombreRetira.trim(),
        recojoDni: dni,
        resumen: `${sede.nombre} — ${sede.direccion}`,
      });
    } else {
      const dir = direcciones.find((d) => d.id === idDireccion);
      if (!dir) {
        return setError(
          mostrarForm
            ? 'Guarda la dirección nueva antes de continuar.'
            : 'Elige la dirección donde quieres recibir tu pedido.',
        );
      }
      guardarEntrega({ tipoEntrega: 'DELIVERY', idDireccion: dir.id, resumen: lineaDireccion(dir) });
    }
    void navigate('/cliente/pago');
  }

  return (
    <div className="checkout-body">
      <div className="checkout-container">
        <header className="checkout-header-card">
          <div className="logo-container" style={{ cursor: 'pointer' }} onClick={() => navigate('/')}>
            <img src="/img/farmsol-transparente.png" alt="FarmaSOL Logo" className="logo-img" />
          </div>

          <div className="checkout-steps">
            <div className="step completed">
              <span className="step-num"><i className="fa-solid fa-check"></i></span>
              <span className="step-text completed">Carrito</span>
            </div>
            <span className="step-divider">----------</span>
            <div className="step active">
              <span className="step-num">2</span>
              <span className="step-text">Entrega</span>
            </div>
            <span className="step-divider">----------</span>
            <div className="step">
              <span className="step-num inactive">3</span>
              <span className="step-text inactive">Pago</span>
            </div>
          </div>

          <div className="user-profile">
            <i className="fa-solid fa-user"></i> {user?.nombres}
          </div>
        </header>

        <main className="delivery-main-section">
          <h2 className="main-heading">¿Cómo quieres recibir tu pedido?</h2>

          <div className="delivery-options" role="radiogroup" aria-label="Tipo de entrega">
            <button
              type="button"
              role="radio"
              aria-checked={tipo === 'RECOJO_TIENDA'}
              className={`delivery-card ${tipo === 'RECOJO_TIENDA' ? 'active' : ''}`}
              onClick={() => cambiarTipo('RECOJO_TIENDA')}
            >
              <span className="card-icon"><i className="fa-solid fa-store"></i></span>
              <span className="card-info">
                <span className="card-titulo">Retiro en botica</span>
                <span className="card-sub">Gratis · Recógelo en la sede que elijas</span>
              </span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={tipo === 'DELIVERY'}
              className={`delivery-card ${tipo === 'DELIVERY' ? 'active' : ''}`}
              onClick={() => cambiarTipo('DELIVERY')}
            >
              <span className="card-icon"><i className="fa-solid fa-truck-fast"></i></span>
              <span className="card-info">
                <span className="card-titulo">Envío a domicilio</span>
                <span className="card-sub">Gratis · Te lo llevamos a tu casa</span>
              </span>
            </button>
          </div>

          <form className="form-grid" onSubmit={handleIrAPagar} noValidate>
            {error && (
              <div className="form-error full-width" role="alert">
                <i className="fa-solid fa-circle-exclamation"></i> {error}
              </div>
            )}

            {tipo === 'RECOJO_TIENDA' ? (
              <>
                <div className="form-group full-width">
                  <label htmlFor="sede">Elige la sede de FarmaSOL para recoger *</label>
                  <div className="select-wrapper">
                    <select
                      id="sede"
                      className="form-select"
                      value={idSede}
                      onChange={(e) => { setIdSede(e.target.value ? Number(e.target.value) : ''); setError(''); }}
                    >
                      <option value="">— Elige una sede —</option>
                      {sedes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nombre} — {s.direccion} {s.horario ? `(${s.horario})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="retira">Nombre completo de quien retira *</label>
                  <input
                    id="retira"
                    type="text"
                    value={nombreRetira}
                    onChange={(e) => { setNombreRetira(e.target.value); setError(''); }}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="dni">DNI / Documento *</label>
                  <input
                    id="dni"
                    type="text"
                    inputMode="numeric"
                    value={dni}
                    onChange={(e) => { setDni(e.target.value.replace(/\D/g, '').slice(0, 8)); setError(''); }}
                    placeholder="72849102"
                  />
                </div>

                <div className="form-alert full-width">
                  <i className="fa-solid fa-circle-info"></i>
                  <span>Recuerda llevar tu DNI físico al momento de retirarlo.</span>
                </div>
              </>
            ) : (
              <>
                <div className="full-width">
                  <span className="direccion-titulo">Dirección de entrega *</span>
                  {cargandoDirecciones ? (
                    <p className="direccion-cargando">Cargando tus direcciones…</p>
                  ) : (
                    <div className="direccion-lista" role="radiogroup" aria-label="Direcciones guardadas">
                      {direcciones.map((d) => (
                        <label
                          key={d.id}
                          className={`direccion-opcion ${idDireccion === d.id ? 'active' : ''}`}
                        >
                          <input
                            type="radio"
                            name="direccion"
                            checked={idDireccion === d.id}
                            onChange={() => { setIdDireccion(d.id); setError(''); }}
                          />
                          <span className="direccion-texto">
                            <strong>
                              {d.alias || 'Dirección'}
                              {d.esPredeterminada && <span className="direccion-badge">Principal</span>}
                            </strong>
                            <span>{lineaDireccion(d)}</span>
                            {d.referencia && <small>Ref.: {d.referencia}</small>}
                            <small>Recibe {d.quienRecibe} · {d.telefonoContacto}</small>
                          </span>
                        </label>
                      ))}

                      {!mostrarForm && (
                        <button type="button" className="direccion-agregar" onClick={() => setMostrarForm(true)}>
                          <i className="fa-solid fa-plus"></i> Agregar otra dirección
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {mostrarForm && (
                  <div className="direccion-nueva full-width">
                    <h3 className="form-title">Nueva dirección</h3>
                    {errorForm && (
                      <div className="form-error" role="alert">
                        <i className="fa-solid fa-circle-exclamation"></i> {errorForm}
                      </div>
                    )}
                    <div className="form-grid">
                      <div className="form-group full-width">
                        <label htmlFor="dir">Dirección *</label>
                        <input
                          id="dir"
                          type="text"
                          maxLength={255}
                          value={form.direccion}
                          onChange={(e) => campo('direccion', e.target.value)}
                          placeholder="Av. Arequipa 1234, dpto. 502"
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="distrito">Distrito *</label>
                        <input
                          id="distrito"
                          type="text"
                          maxLength={100}
                          value={form.distrito}
                          onChange={(e) => campo('distrito', e.target.value)}
                          placeholder="Miraflores"
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="alias">Nombre de la dirección</label>
                        <input
                          id="alias"
                          type="text"
                          maxLength={50}
                          value={form.alias}
                          onChange={(e) => campo('alias', e.target.value)}
                          placeholder="Casa, Trabajo…"
                        />
                      </div>
                      <div className="form-group full-width">
                        <label htmlFor="ref">Referencia</label>
                        <input
                          id="ref"
                          type="text"
                          maxLength={255}
                          value={form.referencia}
                          onChange={(e) => campo('referencia', e.target.value)}
                          placeholder="Frente al parque, puerta verde"
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="recibe">¿Quién recibe? *</label>
                        <input
                          id="recibe"
                          type="text"
                          maxLength={120}
                          value={form.quienRecibe}
                          onChange={(e) => campo('quienRecibe', e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="tel">Celular de contacto *</label>
                        <input
                          id="tel"
                          type="tel"
                          inputMode="numeric"
                          value={form.telefonoContacto}
                          onChange={(e) => campo('telefonoContacto', e.target.value.replace(/\D/g, '').slice(0, 9))}
                          placeholder="987654321"
                        />
                      </div>
                    </div>
                    <div className="direccion-acciones">
                      {direcciones.length > 0 && (
                        <button
                          type="button"
                          className="back-link"
                          onClick={() => { setMostrarForm(false); setErrorForm(''); }}
                        >
                          Cancelar
                        </button>
                      )}
                      <button type="button" className="btn-guardar-dir" onClick={() => void guardarDireccion()} disabled={guardando}>
                        {guardando ? 'Guardando…' : 'Guardar dirección'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="form-alert full-width">
                  <i className="fa-solid fa-circle-info"></i>
                  <span>El envío es gratis. Te llamaremos al celular indicado para coordinar la entrega.</span>
                </div>
              </>
            )}

            <div className="form-footer full-width" style={{ gridColumn: '1 / -1' }}>
              <a
                href="#"
                className="back-link"
                onClick={(e) => { e.preventDefault(); void navigate('/carrito'); }}
              >
                ← Volver al Carrito
              </a>

              <button type="submit" className="btn-pay">
                Ir a Pagar →
              </button>
            </div>
          </form>
        </main>
      </div>
    </div>
  );
}
