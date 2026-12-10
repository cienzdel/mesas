"""Sube la lista del Paso del Ecuador a la hoja privada del Apps Script (pestaña Censo).

Pueden crear mesa y recibir su propio enlace sólo quienes pudieron votar el sitio de la cena
(LimeSurvey 902801): el estudiantado de 2.º y las excepciones añadidas entonces. El resto de la
gente, sea o no de Ciencias, entra como invitada.

Ningún CSV se copia al repositorio: se leen de su carpeta y se mandan por HTTPS a la aplicación
web, que sólo los acepta con la clave de organización.

    python herramientas/subir_censo.py --url URL --clave CLAVE --censo CENSO.csv LISTA.csv [LISTA.csv ...]

LISTA.csv: participantes de LimeSurvey (firstname,lastname,email,...,attribute_1=grado,attribute_2=origen),
  p. ej. salida/participantes_902801.csv, recursos_*.csv, anadidos_*.csv y prueba_840878.csv.
--censo: el censo del Consejo (Apellidos;Nombre;Plan | Grupo | Curso;NIP;Correo;...). Sólo se usa
  para completar grado, curso y grupo de quien está en las listas; no añade a nadie.
--quitar CORREO: deja fuera a alguien (repetible).
Con --probar sólo cuenta, sin enviar nada.
"""
import argparse
import csv
import json
import re
import sys
import urllib.request

# FisMat antes que Física: el plan 577 es «Programa conjunto en Física-Matemáticas (FisMat)».
GRADOS = {
    'FisMat': 'FisMat', 'Biotecnología': 'Biotecnología', 'Física': 'Física', 'Geología': 'Geología', 'Matemáticas': 'Matemáticas',
    'Óptica y Optometría': 'Óptica y Optometría', 'Química': 'Química',
}


def leer(ruta):
    with open(ruta, encoding='utf-8-sig', newline='') as f:
        muestra = f.read(4096)
        f.seek(0)
        return list(csv.DictReader(f, delimiter=';' if muestra.count(';') > muestra.count(',') else ','))


def grado_de(plan):
    for clave, nombre in GRADOS.items():
        if clave in plan:
            return nombre
    return re.sub(r'^\d+-(Graduado en |Programa conjunto en )?', '', plan).replace(' (Z)', '').strip()


def curso_num(c):
    m = re.search(r'\d+', c or '')
    return int(m.group()) if m else 0


def del_censo(fila):
    correo = (fila.get('Correo') or '').strip()
    nip = (fila.get('NIP') or '').strip()
    if not correo:
        m = re.search(r'<([^>]+@unizar\.es)>', fila.get('Otras coincidencias') or '')
        correo = m.group(1) if m else (nip + '@unizar.es' if nip else '')
    planes = [p.strip() for p in (fila.get('Plan | Grupo | Curso') or '').split('/') if p.strip()]
    trozos = [[x.strip() for x in p.split('|')] + ['', '', ''] for p in planes]
    # Con varios planes, el del curso más alto (como en la votación del Paso del Ecuador).
    elegido = max(trozos, key=lambda t: curso_num(t[2])) if trozos else ['', '', '']
    return {'correo': correo.lower(), 'nip': nip, 'grado': grado_de(elegido[0]), 'curso': elegido[2], 'grupo': elegido[1]}


def de_lista(fila):
    correo = (fila.get('email') or '').strip().lower()
    grado = (fila.get('attribute_1') or '').strip()
    grado = {'MatInf': 'Matemáticas e Informática', 'Óptica': 'Óptica y Optometría', '-': ''}.get(grado, grado)
    return {'correo': correo, 'nip': correo.split('@')[0], 'nombre': (fila.get('firstname') or '').strip(),
            'apellidos': (fila.get('lastname') or '').strip(), 'grado': grado, 'curso': '', 'grupo': ''}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url')
    ap.add_argument('--clave')
    ap.add_argument('--censo')
    ap.add_argument('--quitar', action='append', default=[])
    ap.add_argument('--probar', action='store_true')
    ap.add_argument('listas', nargs='+')
    a = ap.parse_args()

    censo = {}
    if a.censo:
        for f in leer(a.censo):
            c = del_censo(f)
            if c['correo']:
                censo[c['correo']] = c
    quitar = {q.strip().lower() for q in a.quitar}

    filas, vistos = [], set()
    for ruta in a.listas:
        for f in leer(ruta):
            p = de_lista(f)
            if not p['correo'] or p['correo'] in vistos or p['correo'] in quitar:
                continue
            vistos.add(p['correo'])
            c = censo.get(p['correo'])
            if c:
                p.update({k: c[k] for k in ('nip', 'grado', 'curso', 'grupo') if c[k]})
            filas.append(p)
    print(f'{len(filas)} personas en la lista ({sum(1 for f in filas if f["correo"] in censo)} cruzadas con el censo, '
          f'{sum(1 for f in filas if not f["grado"])} sin grado)')
    if a.probar:
        return
    if not a.url or not a.clave:
        sys.exit('Faltan --url y --clave')
    cuerpo = json.dumps({'accion': 'cargarCenso', 'clave': a.clave, 'filas': filas}).encode('utf-8')
    pet = urllib.request.Request(a.url, data=cuerpo, headers={'Content-Type': 'text/plain;charset=utf-8'})
    with urllib.request.urlopen(pet, timeout=120) as r:
        print(r.read().decode('utf-8'))


if __name__ == '__main__':
    main()
