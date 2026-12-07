"""Textos y datos de cada reel (todo sale de las webs oficiales y de Instagram/Facebook públicos de cada sponsor)."""
from pathlib import Path
AQUI = Path(__file__).resolve().parent

REELS = [
    dict(
        clave="hinaco", nombre="HINACO", etiqueta="Constructora · Inmobiliaria",
        handle="@hinacoinmobiliaria", contacto="hinaco.es", acento=(150, 20, 28),
        hechos=[
            "Más de 20 años siendo referente de la construcción en Huesca",
            "Constructora y promotora: fiabilidad, pericia técnica y plazos cumplidos",
            "Obra nueva en Monzón, Huesca y Lleida",
        ],
        caption="🏠 @hinacoinmobiliaria sigue con nosotros en 2027.\n\nMás de 20 años construyendo en Huesca y promoviendo obra nueva en Monzón, Huesca y Lleida. Gracias por seguir apostando por nuestro proyecto deportivo. 💙🚴",
    ),
    dict(
        clave="huescalamagia", nombre="HUESCA LA MAGIA", etiqueta="Tu Provincia · Diputación de Huesca",
        handle="@huescalamagia", contacto="dphuesca.es", acento=(196, 150, 40),
        hechos=[
            "Tu Reto: 8 rutas cicloturistas por las comarcas del Alto Aragón",
            "1.000 km y casi 14.000 m de desnivel positivo en el programa",
            "Quebrantahuesos, La Magia del Grial… Huesca, destino ciclista",
        ],
        caption="🏞️ @huescalamagia sigue con nosotros en 2027.\n\nLa provincia de Huesca es un escenario único para la bici: rutas, montaña y territorio. Gracias por apoyar el ciclismo de base y nuestro proyecto deportivo. 💙🚴",
        nota="Cifras de «Tu Reto» tomadas de la edición presentada por la DPH el 24/11/2025; revisar si cambian en 2027.",
    ),
    dict(
        clave="pratsadvocats", nombre="PRATS ADVOCATS", etiqueta="Despacho de abogados",
        handle="@pratsadvocats", contacto="pratsadvocats.com", acento=(134, 36, 100),
        hechos=[
            "Tráfico, familia, laboral, penal, civil, mercantil y administrativo",
            "Divorcios, herencias, impagados y accidentes de tráfico",
            "Defensa de sus clientes en toda España",
        ],
        caption="⚖️ @pratsadvocats sigue con nosotros en 2027.\n\nUn despacho que defiende a sus clientes en toda España y que sigue defendiendo también nuestros colores. Gracias por vuestro apoyo al proyecto deportivo. 💙🚴",
    ),
    dict(
        clave="club", nombre="GRACIAS, SPONSORS", etiqueta="Hinaco · Club Ciclista Monzón",
        handle="@hinacoccmonzon", contacto="clubciclistamonzon.com", acento=(14, 84, 160),
        hechos=[
            "Hinaco · Huesca La Magia · Prats Advocats",
            "Logicinca · Pedal Store · Fuentes & Rosselló",
            "Talleres Blanco · Altoaragón · Alumbra Energía",
        ],
        titulo_hechos="Siguen con nosotros", nombre_cierre="A TODOS LOS SPONSORS",
        caption="🚲 Seguimos juntos en 2027.\n\nGracias a @hinacoinmobiliaria @huescalamagia @pratsadvocats @logicinca @pedal_store_ @clinicafuentesyrossellomanacor @renaultmonzon @superaltoaragon @alumbraenergia por seguir apoyando nuestro proyecto deportivo. Sin vosotros no habría equipo. 💙",
    ),
    dict(
        clave="logicinca", nombre="LOGICINCA", etiqueta="Logística integral · Monzón",
        handle="@logicinca", contacto="logicinca.com · 679 47 58 14", acento=(30, 90, 168),
        hechos=[
            "Almacenamiento de todo tipo de materiales",
            "Picking, packaging y logística inversa",
            "Expediciones a demanda y sin horarios de carga y descarga",
        ],
        caption="🚛 @logicinca sigue con nosotros en 2027.\n\nLogística integral en el polígono La Armentera de Monzón: almacenaje, picking, packaging y expediciones a demanda. Gracias por rodar con nosotros. 💙🚴",
    ),
    dict(
        clave="pedalstore", nombre="PEDAL STORE", etiqueta="Tienda de bicicletas · Barbastro y Logroño",
        handle="@pedal_store_", contacto="pedalstore.es · 974 31 26 18", acento=(70, 70, 76),
        hechos=[
            "Tienda de bicicletas en Barbastro y Logroño",
            "Taller especializado y asesoramiento real",
            "Orbea, Scott, Amflow, Crussis… MTB, carretera, gravel y eléctricas",
        ],
        caption="🔧 @pedal_store_ sigue con nosotros en 2027.\n\nTienda de bicicletas en Barbastro y Logroño con taller especializado y marcas como Orbea, Scott, Amflow o Crussis. Gracias por seguir al pie del cañón con nuestro proyecto deportivo. 💙🚴",
    ),
    dict(
        clave="fuentesrossello", nombre="FUENTES & ROSSELLÓ", etiqueta="Clínica dental · Manacor y Monzón",
        handle="@clinicafuentesyrossellomanacor", contacto="clinicafuentesrossello.com · 974 401 754", acento=(30, 140, 150),
        hechos=[
            "Cuidamos de tu salud y estética dental",
            "Una clínica hecha para que te sientas como en casa",
            "Última tecnología, sin necesidad de desplazarte",
        ],
        caption="🦷 @clinicafuentesyrossellomanacor sigue con nosotros en 2027.\n\nSalud y estética dental en Manacor y Monzón, con la última tecnología y trato cercano. Gracias por apoyar nuestro proyecto deportivo. 💙🚴",
    ),
    dict(
        clave="talleresblanco", nombre="TALLERES BLANCO", etiqueta="Renault · Dacia · 60 años en Monzón",
        handle="@renaultmonzon", contacto="renaultmonzon.com · 974 401 496", acento=(236, 190, 30),
        hechos=[
            "Concesionario oficial Renault y Dacia",
            "Celebran en 2026 su 60 aniversario en Monzón",
            "Taller, recambios y ocasión en toda la provincia de Huesca",
        ],
        caption="🚗 @renaultmonzon sigue con nosotros en 2027.\n\nServicio oficial Renault y Dacia en Monzón (60 años en 2026): taller, recambios y ocasión. Gracias por acompañar a nuestro equipo en cada kilómetro. 💙🚴",
    ),
    dict(
        clave="altoaragon", nombre="SUPERMERCADOS ALTOARAGÓN", etiqueta="Los supermercados que cuidan de ti",
        handle="@superaltoaragon", contacto="superaltoaragon.es", acento=(60, 130, 60),
        hechos=[
            "Producto fresco, de calidad y de cerca",
            "Más de 100 años alimentando a Huesca",
            "Cuídate y come bien: ¿qué comer después de entrenar?",
        ],
        caption="🛒 @superaltoaragon sigue con nosotros en 2027.\n\nProducto fresco, de calidad y #decerca desde hace más de 100 años. Gracias por llenar nuestros bidones… y nuestras despensas. 💙🚴",
    ),
    dict(
        clave="alumbra", nombre="ALUMBRA ENERGÍA", etiqueta="Luz 100 % verde · Autoconsumo solar",
        handle="@alumbraenergia", contacto="alumbraenergia.es · 900 908 885", acento=(224, 96, 34),
        hechos=[
            "Placas solares llave en mano: instalación y mantenimiento",
            "Garantías: 10 años en inversores y 25 años en paneles",
            "Parque solar El Cascabel: 3,07 MWp en Monzón",
        ],
        caption="⚡ @alumbraenergia sigue con nosotros en 2027.\n\nAutoconsumo solar y luz 100 % renovable, también aquí en Monzón. Gracias por darnos energía para seguir pedaleando. 💙🚴",
    ),
]


def escribir_captions():
    L = ["# Textos para publicar los reels (Instagram)\n",
         "Todos van con `#SeguimosJuntos2027` y mencionan al sponsor. Revisa cada texto antes de publicar.\n"]
    for i, r in enumerate(REELS, 1):
        L.append(f"\n## {i:02d} · {r['nombre'].title()}  —  `videos/{i:02d}-{r['clave']}.mp4`\n")
        L.append(r["caption"] + "\n\n#SeguimosJuntos2027 #ClubCiclistaMonzón #Monzón #Huesca #Ciclismo #Patrocinadores\n")
        if r.get("nota"):
            L.append(f"\n> ⚠️ {r['nota']}\n")
    (AQUI / "captions.md").write_text("\n".join(L), encoding="utf-8")


