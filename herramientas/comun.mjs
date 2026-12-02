// Utilidades compartidas por dev.mjs y pruebas.mjs.
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');

// Carga servidor/api.js igual que lo haría Apps Script: como script global.
export async function cargarApi() {
  const codigo = await readFile(join(raiz, 'servidor', 'api.js'), 'utf8');
  const ctx = createContext({ console, Date, JSON, Math, String, Array, Object, isNaN });
  runInContext(codigo, ctx, { filename: 'api.js' });
  return { procesar: ctx.procesar, COLUMNAS: ctx.COLUMNAS };
}

// Censo inventado para probar: 40 personas con NIP 900001… y correo NIP@unizar.es.
export function censoFalso() {
  const nombres = ['Lucía', 'Javier', 'Marta', 'Pablo', 'Elena', 'Daniel', 'Sara', 'Hugo', 'Irene', 'Andrés'];
  const apellidos = ['Martín Gil', 'Sanz López', 'Ruiz Blasco', 'Navarro Lahoz', 'Gracia Pérez', 'Ibáñez Royo', 'Lázaro Martínez', 'Bernal Sancho'];
  const grados = ['Física', 'Matemáticas', 'Química', 'Biotecnología', 'Geología', 'Óptica y Optometría'];
  return Array.from({ length: 40 }, (_, i) => {
    const nip = String(900001 + i);
    return {
      correo: `${nip}@unizar.es`, nip, nombre: nombres[i % nombres.length], apellidos: apellidos[i % apellidos.length],
      grado: grados[i % grados.length], curso: '2º', grupo: 'G' + ((i % 3) + 1),
    };
  });
}
