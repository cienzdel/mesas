"""Sube el censo de Ciencias a la hoja privada del Apps Script (pestaña Censo).

El CSV no se copia nunca al repositorio: se lee de su carpeta y se manda por HTTPS a la
aplicación web, que sólo lo acepta con la clave de organización.

    python herramientas/subir_censo.py --url URL_APLICACION --clave CLAVE CENSO.csv [EXTRA.csv ...]

CENSO.csv: el del Consejo (Apellidos;Nombre;Plan | Grupo | Curso;NIP;Correo;Otras coincidencias).
EXTRA.csv: altas que no están en el censo, en el formato de LimeSurvey que usa la votación del
Paso del Ecuador (firstname,lastname,email,...,attribute_1=grado). Se añaden si no están ya.
Con --probar sólo cuenta las filas, sin enviar nada.
"""
import argparse
import csv
import json
import re
import sys
import urllib.request

GRADOS = {
    'Biotecnología': 'Biotecnología', 'Física': 'Física', 'Geología': 'Geología', 'Matemáticas': 'Matemáticas',
    'Óptica y Optometría': 'Óptica y Optometría', 'Química': 'Química', 'Física-Matemáticas': 'Física y Matemáticas',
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
    return {'correo': correo, 'nip': nip or correo.split('@')[0], 'nombre': (fila.get('Nombre') or '').strip(),
            'apellidos': (fila.get('Apellidos') or '').strip(), 'grado': grado_de(elegido[0]), 'curso': elegido[2], 'grupo': elegido[1]}


def de_extra(fila):
    correo = (fila.get('email') or '').strip()
    grado = (fila.get('attribute_1') or '').strip()
    return {'correo': correo, 'nip': correo.split('@')[0], 'nombre': (fila.get('firstname') or '').strip(),
            'apellidos': (fila.get('lastname') or '').strip(), 'grado': {'MatInf': 'Matemáticas e Informática'}.get(grado, grado), 'curso': '', 'grupo': ''}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url')
    ap.add_argument('--clave')
    ap.add_argument('--probar', action='store_true')
    ap.add_argument('censo')
    ap.add_argument('extras', nargs='*')
    a = ap.parse_args()

    filas = [del_censo(f) for f in leer(a.censo)]
    vistos = {f['correo'].lower() for f in filas if f['correo']}
    for ruta in a.extras:
        for f in leer(ruta):
            e = de_extra(f)
            if e['correo'] and e['correo'].lower() not in vistos:
                filas.append(e)
                vistos.add(e['correo'].lower())
    filas = [f for f in filas if f['correo']]
    sin_grado = sum(1 for f in filas if not f['grado'])
    print(f'{len(filas)} personas ({sin_grado} sin grado)')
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
