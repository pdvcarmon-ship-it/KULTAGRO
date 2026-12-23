// El titular se guarda separado (nombre, 1º y 2º apellido). En los datos antiguos, todo el
// nombre está en `titularNombre`, así que al unirlos el resultado sigue siendo correcto.
export const nombreCompletoTitular = (de: { titularNombre?: string; titularApellido1?: string; titularApellido2?: string }) =>
  [de.titularNombre, de.titularApellido1, de.titularApellido2].map(x => (x || '').trim()).filter(Boolean).join(' ')
