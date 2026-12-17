"""Crea los tres libros de muestra de la prueba 3 y el texto esperado de cada página.

Los textos son originales de este repositorio (licencia MIT). Cada página termina en un
salto de página explícito, así se sabe qué debe salir en cada una sin depender de
otra herramienta. Los PDF se generan después con LibreOffice:

    python crear.py
    soffice --headless --convert-to pdf --outdir . *.docx
"""

import json
from pathlib import Path

from docx import Document
from docx.enum.text import WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt
from PIL import Image, ImageDraw, ImageFont

AQUI = Path(__file__).parent

# Libro 1: una columna, encabezado y pie con número de página, tabla y lista.
BASES = [
    [
        ("h1", "Capítulo 1. Modelo relacional"),
        ("p", "Una base de datos relacional guarda la información en tablas. Cada tabla tiene filas, que son los registros, y columnas, que son los atributos. La idea viene de la teoría de conjuntos: una relación es un conjunto de tuplas que comparten el mismo esquema."),
        ("p", "La clave primaria identifica cada fila sin ambigüedad. Puede ser un solo atributo, como el número de documento, o varios a la vez, como el código de la asignatura junto con el semestre. Ningún valor de la clave primaria puede quedar vacío."),
        ("h2", "1.1 Claves foráneas"),
        ("p", "Una clave foránea es una columna que apunta a la clave primaria de otra tabla. Así se garantiza la integridad referencial: no se puede inscribir a un estudiante en un programa que no existe."),
    ],
    [
        ("h2", "1.2 Tipos de relaciones"),
        ("p", "Entre dos tablas hay tres tipos de relaciones: uno a uno, uno a muchos y muchos a muchos. La última se resuelve con una tabla intermedia que guarda las dos claves foráneas."),
        ("li", "Uno a uno: cada persona tiene un único pasaporte vigente."),
        ("li", "Uno a muchos: un programa académico tiene muchos estudiantes."),
        ("li", "Muchos a muchos: un estudiante cursa varias asignaturas y cada asignatura tiene varios estudiantes."),
        ("p", "¿Cuándo conviene una relación uno a uno? Casi siempre que una parte de los datos se consulta poco o tiene permisos distintos."),
    ],
    [
        ("h1", "Capítulo 2. Lenguaje SQL"),
        ("p", "SQL es el lenguaje estándar para definir y consultar bases de datos relacionales. Se divide en dos grandes partes: el lenguaje de definición de datos, que crea tablas e índices, y el lenguaje de manipulación, que inserta, actualiza, borra y consulta."),
        ("p", "La consulta más común empieza con SELECT, sigue con FROM y suele llevar WHERE para filtrar. Con JOIN se combinan filas de varias tablas que comparten un valor."),
        ("table", [["Cláusula", "Para qué sirve"], ["SELECT", "Elige las columnas"], ["WHERE", "Filtra las filas"], ["GROUP BY", "Agrupa para contar o sumar"], ["ORDER BY", "Ordena el resultado"]]),
    ],
    [
        ("h2", "2.1 Agregaciones"),
        ("p", "Las funciones de agregación resumen muchas filas en un solo valor. COUNT cuenta, SUM suma, AVG promedia, MIN y MAX buscan los extremos. Si la consulta tiene GROUP BY, el resumen se calcula por cada grupo."),
        ("p", "HAVING filtra grupos después de agregarlos, mientras que WHERE filtra filas antes. Confundirlas es uno de los errores más frecuentes en los exámenes."),
    ],
    [
        ("h1", "Capítulo 3. Normalización"),
        ("p", "Normalizar es organizar las tablas para reducir la redundancia y evitar anomalías al insertar, actualizar o borrar. Cada forma normal añade una condición a la anterior."),
        ("h2", "3.1 Primera forma normal"),
        ("p", "La primera forma normal exige valores atómicos: una celda no puede guardar una lista de teléfonos ni un grupo repetido de columnas como telefono1, telefono2 y telefono3."),
    ],
    [
        ("h2", "3.2 Segunda forma normal"),
        ("p", "La segunda forma normal pide que todo atributo que no sea clave dependa de la clave completa. Solo importa cuando la clave es compuesta: si la nota depende del estudiante y de la asignatura, pero el nombre de la asignatura depende solo de su código, ese nombre debe ir a otra tabla."),
    ],
    [
        ("h2", "3.3 Tercera forma normal"),
        ("p", "La tercera forma normal elimina las dependencias transitivas. Si la tabla de estudiantes guarda el código del programa y también el nombre del programa, el nombre depende del código y no del estudiante: hay que moverlo a la tabla de programas."),
        ("p", "En la práctica, muchos diseños se detienen aquí y luego desnormalizan de forma controlada para ganar velocidad en consultas de lectura frecuentes."),
    ],
    [
        ("h1", "Capítulo 4. Índices"),
        ("p", "Un índice es una estructura auxiliar, casi siempre un árbol B, que permite encontrar filas sin recorrer la tabla completa. Acelera las búsquedas y los ordenamientos, pero hace más lentas las escrituras y ocupa espacio."),
        ("p", "Conviene indexar las columnas que aparecen en WHERE, en JOIN y en ORDER BY, y no indexar columnas con muy pocos valores distintos, como un campo de sí o no."),
    ],
]

# Libro 2: todo a dos columnas. El riesgo es que el texto salga en desorden.
REDES = [
    [
        ("h1", "Capítulo 1. El modelo OSI"),
        ("p", "El modelo OSI divide la comunicación entre equipos en siete capas. Cada capa ofrece servicios a la de arriba y usa los de la de abajo, de modo que se puede cambiar una tecnología sin rehacer todo lo demás."),
        ("p", "La capa física se encarga de las señales: voltajes en un cable de cobre, pulsos de luz en una fibra o variaciones de una onda de radio. No sabe nada de direcciones ni de mensajes."),
        ("p", "La capa de enlace agrupa los bits en tramas y usa direcciones MAC para entregar dentro de la misma red local. Detecta errores con un código de redundancia cíclica y descarta las tramas dañadas."),
        ("p", "La capa de red, donde vive IP, decide por dónde viaja cada paquete entre redes distintas. Los enrutadores leen la dirección de destino y consultan su tabla para elegir la siguiente parada."),
        ("p", "La capa de transporte entrega los datos a la aplicación correcta mediante puertos. TCP garantiza el orden y reenvía lo que se pierde; UDP no garantiza nada, pero es más rápido."),
        ("p", "Las capas de sesión, presentación y aplicación suelen fundirse en la práctica. HTTP, DNS y el correo electrónico viven ahí, cerca de lo que ve la persona usuaria."),
    ],
    [
        ("h1", "Capítulo 2. TCP/IP"),
        ("p", "El modelo TCP/IP es el que se usa de verdad en Internet. Tiene cuatro capas: acceso a la red, Internet, transporte y aplicación. Nació de un proyecto militar y se volvió el estándar porque funcionaba y era abierto."),
        ("h2", "2.1 Direcciones IPv4"),
        ("p", "Una dirección IPv4 tiene 32 bits, escritos como cuatro números de 0 a 255 separados por puntos. La máscara indica qué parte es la red y qué parte es el equipo: en 192.168.1.0/24, los primeros 24 bits son la red."),
        ("p", "Como solo hay unos cuatro mil millones de direcciones IPv4, casi todas las redes domésticas usan direcciones privadas y salen a Internet con una sola pública gracias a la traducción de direcciones, conocida como NAT."),
        ("h2", "2.2 IPv6"),
        ("p", "IPv6 usa 128 bits y se escribe en hexadecimal, en ocho grupos separados por dos puntos. Sobra espacio para dar una dirección pública a cada dispositivo del planeta, y también simplifica la cabecera de los paquetes."),
    ],
    [
        ("h1", "Capítulo 3. Enrutamiento"),
        ("p", "Enrutar es elegir el camino. Un enrutador tiene una tabla con destinos y la interfaz por la que debe enviar cada paquete; cuando hay varias coincidencias gana la más específica, es decir, la de máscara más larga."),
        ("p", "Las rutas estáticas las escribe a mano quien administra la red. Son predecibles, pero no se adaptan solas si un enlace se cae."),
        ("p", "Los protocolos dinámicos aprenden rutas hablando con los vecinos. RIP cuenta saltos y se usa poco hoy; OSPF calcula el camino más corto con el algoritmo de Dijkstra; BGP conecta a los grandes proveedores y decide por políticas, no solo por distancia."),
        ("p", "Una ruta por defecto, escrita 0.0.0.0/0, recoge todo lo que no coincide con nada más específico. En una casa apunta al módem del proveedor."),
    ],
    [
        ("h1", "Capítulo 4. Seguridad en redes"),
        ("p", "Un cortafuegos filtra el tráfico según reglas: dirección de origen, de destino, puerto y protocolo. Los modernos también miran el estado de la conexión y bloquean respuestas que nadie pidió."),
        ("p", "TLS cifra la comunicación entre el navegador y el servidor. El certificado, firmado por una autoridad en la que el sistema confía, demuestra que el servidor es quien dice ser."),
        ("p", "Una VPN crea un túnel cifrado sobre una red insegura. Sirve para entrar a la red de la universidad desde la casa o para que el café de la esquina no lea lo que se envía."),
        ("p", "El ataque de intermediario ocurre cuando alguien se pone entre dos equipos y lee o cambia lo que pasa. Las defensas son el cifrado de extremo a extremo y verificar los certificados."),
    ],
    [
        ("h2", "4.1 Buenas prácticas"),
        ("p", "Cambiar las contraseñas que trae el enrutador de fábrica, actualizar su programa interno y desactivar la administración remota si no se usa son tres pasos baratos que evitan la mayoría de los problemas en una red doméstica."),
        ("p", "Separar a los invitados en una red aparte impide que un teléfono infectado vea las impresoras y los computadores de la casa."),
        ("p", "Revisar de vez en cuando qué equipos están conectados ayuda a notar intrusos. La mayoría de enrutadores muestra la lista en su página de administración."),
    ],
    [
        ("h2", "4.2 Resumen del capítulo"),
        ("p", "La seguridad en redes se construye por capas, igual que la comunicación: filtros en la frontera, cifrado en el camino y cuidado en cada equipo. Ninguna medida sola basta."),
        ("p", "Para el examen conviene recordar qué protege cada herramienta: el cortafuegos decide quién entra, TLS impide leer y alterar, y la VPN extiende una red privada sobre una pública."),
    ],
]

# Libro 3: símbolos, un estilo de título propio y una página que es solo una imagen.
CALCULO = [
    [
        ("cap", "Capítulo 1. La integral definida"),
        ("p", "La integral definida ∫ₐᵇ f(x) dx mide el área con signo entre la curva y el eje x, desde x = a hasta x = b. Si la función es negativa en un tramo, ese tramo resta."),
        ("p", "Se define como el límite de las sumas de Riemann: se parte el intervalo en n franjas de ancho Δx, se suma f(xᵢ)·Δx y se hace crecer n sin límite."),
        ("h2", "1.1 Teorema fundamental"),
        ("p", "Si F es una antiderivada de f, entonces ∫ₐᵇ f(x) dx = F(b) − F(a). Gracias a este teorema, calcular áreas se vuelve encontrar antiderivadas."),
    ],
    [
        ("h2", "1.2 Propiedades"),
        ("p", "La integral es lineal: la integral de una suma es la suma de las integrales y las constantes salen fuera. Además, ∫ₐᵃ f(x) dx = 0 y cambiar el orden de los límites cambia el signo."),
        ("p", "Ejemplo: ∫₀² x² dx = [x³/3]₀² = 8/3 ≈ 2,667. El resultado es positivo porque x² no es negativa en el intervalo."),
    ],
    [
        ("cap", "Capítulo 2. Sustitución"),
        ("p", "La sustitución deshace la regla de la cadena. Si dentro de la integral aparece una función y también su derivada, se cambia de variable con u = g(x) y du = g′(x) dx."),
        ("p", "Ejemplo: en ∫ 2x·cos(x²) dx, con u = x² queda ∫ cos(u) du = sen(u) + C = sen(x²) + C."),
        ("p", "En una integral definida hay que cambiar también los límites: si x va de 0 a √π, entonces u va de 0 a π."),
    ],
    # Página escaneada: solo una imagen, sin texto seleccionable.
    [("img", "Esta página es una fotografía de un cuaderno. No tiene texto seleccionable.")],
    [
        ("cap", "Capítulo 3. Áreas y volúmenes"),
        ("p", "El área entre dos curvas es la integral de la de arriba menos la de abajo. Primero se buscan los puntos de corte, que son los límites de integración."),
        ("p", "El volumen de un sólido de revolución alrededor del eje x se calcula con discos: V = π ∫ₐᵇ [f(x)]² dx. Si el sólido es hueco se usan arandelas y se resta el radio interior."),
    ],
    [
        ("h2", "3.1 Ejercicio resuelto"),
        ("p", "Volumen al girar y = √x entre x = 0 y x = 4 alrededor del eje x: V = π ∫₀⁴ x dx = π · 16/2 = 8π ≈ 25,13 unidades cúbicas."),
        ("p", "¿Y si se gira alrededor del eje y? Conviene usar cascarones cilíndricos: V = 2π ∫ x·f(x) dx en el intervalo correspondiente."),
    ],
]


def set_font(doc):
    for name in ("Normal", "Heading 1", "Heading 2", "Heading 3", "List Bullet"):
        style = doc.styles[name]
        style.font.name = "Liberation Serif"
        rpr = style.element.get_or_add_rPr()
        fonts = rpr.find(qn("w:rFonts"))
        if fonts is None:
            fonts = OxmlElement("w:rFonts")
            rpr.append(fonts)
        for attr in ("w:ascii", "w:hAnsi", "w:cs"):
            fonts.set(qn(attr), "Liberation Serif")
    doc.styles["Normal"].font.size = Pt(12)


def custom_chapter_style(doc):
    """Un estilo propio llamado «Capítulo»: tamaño de título, pero sin el nombre Heading."""
    from docx.enum.style import WD_STYLE_TYPE

    style = doc.styles.add_style("Capítulo", WD_STYLE_TYPE.PARAGRAPH)
    style.base_style = doc.styles["Normal"]
    style.font.size = Pt(20)
    style.font.bold = True
    ppr = style.element.get_or_add_pPr()
    lvl = OxmlElement("w:outlineLvl")
    lvl.set(qn("w:val"), "0")
    ppr.append(lvl)
    return style


def two_columns(doc):
    sect = doc.sections[0]._sectPr
    cols = OxmlElement("w:cols")
    cols.set(qn("w:num"), "2")
    cols.set(qn("w:space"), "567")
    sect.append(cols)


def header_footer(doc, title):
    sec = doc.sections[0]
    sec.header.paragraphs[0].text = title
    p = sec.footer.paragraphs[0]
    p.add_run("Página ")
    run = p.add_run()
    for kind, text in (("begin", None), (None, "PAGE"), ("end", None)):
        if kind:
            el = OxmlElement("w:fldChar")
            el.set(qn("w:fldCharType"), kind)
        else:
            el = OxmlElement("w:instrText")
            el.set(qn("xml:space"), "preserve")
            el.text = text
        run._r.append(el)


def scanned_image(text, path):
    img = Image.new("RGB", (1240, 1600), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 34)
    y = 120
    for line in ("Apuntes de clase, 3 de marzo", "", text[:40], text[40:]):
        draw.text((110, y), line, fill=(40, 40, 60), font=font)
        y += 60
    img.save(path)


def build(name, pages, *, columns=False, header=None, chapter_style=False):
    doc = Document()
    set_font(doc)
    cap = custom_chapter_style(doc) if chapter_style else None
    if columns:
        two_columns(doc)
    if header:
        header_footer(doc, header)
    truth = {"pages": [], "headings": [], "header": header}
    for index, page in enumerate(pages):
        expected = []
        image_only = False
        half = len(page) // 2
        for position, (kind, content) in enumerate(page):
            if columns and position == half:
                # Parte la página en las dos columnas, para probar el orden de lectura.
                doc.add_paragraph().add_run().add_break(WD_BREAK.COLUMN)
            if kind in ("h1", "h2", "h3"):
                doc.add_heading(content, level=int(kind[1]))
                truth["headings"].append([int(kind[1]), content])
                expected.append(content)
            elif kind == "cap":
                doc.add_paragraph(content, style=cap)
                truth["headings"].append([1, content])
                expected.append(content)
            elif kind == "p":
                doc.add_paragraph(content)
                expected.append(content)
            elif kind == "li":
                doc.add_paragraph(content, style="List Bullet")
                expected.append(content)
            elif kind == "table":
                table = doc.add_table(rows=len(content), cols=len(content[0]))
                table.style = "Table Grid"
                for r, row in enumerate(content):
                    for c, cell in enumerate(row):
                        table.cell(r, c).text = cell
                        expected.append(cell)
            elif kind == "img":
                path = AQUI / f"{name}-escaneada.png"
                scanned_image(content, path)
                doc.add_picture(str(path), width=Cm(15))
                path.unlink()
                image_only = True
        truth["pages"].append({"expected": expected, "imageOnly": image_only})
        if index < len(pages) - 1:
            doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
    doc.save(AQUI / f"{name}.docx")
    return truth


def main():
    truth = {
        "bases-de-datos": build("bases-de-datos", BASES, header="Bases de datos · Apuntes de prueba"),
        "redes": build("redes", REDES, columns=True),
        "calculo": build("calculo", CALCULO, chapter_style=True),
    }
    (AQUI / "esperado.json").write_text(json.dumps(truth, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
