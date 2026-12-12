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
        clave="huescalamagia", nombre="HUESCA LA MAGIA", etiqueta="Marca turística de la provincia de Huesca",
        handle="@huescalamagia", contacto="huescalamagia.es", acento=(255, 228, 166),
        hechos=[
            "Tu Provincia Huesca la Magia: la marca turística de la Diputación de Huesca",
            "World Travel Awards: mejor destino de turismo de aventura de Europa y del Mundo",
            "Premio FITUR de Turismo Activo 2026",
        ],
        caption="🏞️ @huescalamagia sigue con nosotros en 2027.\n\nTu Provincia Huesca la Magia es la marca turística de la provincia: naturaleza, pueblos con encanto, castillos, nieve y aventura, con reconocimientos como el World Travel Awards y el Premio FITUR de Turismo Activo. Gracias por seguir apoyando nuestro proyecto deportivo y por llevar Huesca por España, Europa y el mundo. 💙",
        nota="Premios según la nota de prensa de la DPH (01/10/2026); el World Travel Awards es de 2025 según esa misma nota («el pasado año»).",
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
        handle="@hinacoclubciclistamonzon", contacto="clubciclistamonzon.com", acento=(14, 84, 160),
        hechos=[
            "Hinaco · Huesca La Magia · Prats Advocats",
            "Logicinca · Pedal Store · Fuentes & Rosselló",
            "Talleres Blanco · Altoaragón · Alumbra Energía",
        ],
        titulo_hechos="Siguen con nosotros", nombre_cierre="A TODOS LOS SPONSORS",
        caption="🚲 Seguimos juntos en 2027.\n\nGracias a @hinacoinmobiliaria @huescalamagia @pratsadvocats @logicinca @pedal_store_ @clinicafuentesyrossellomonzon @renaultmonzon @superaltoaragon @alumbraenergia por seguir apoyando nuestro proyecto deportivo. Sin vosotros no habría equipo. 💙",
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
        clave="pedalstore", nombre="PEDAL STORE", etiqueta="Pedal Store Barbastro · Calle Graus 54",
        handle="@pedal_store_", contacto="pedalstore.es · 974 31 26 18", acento=(70, 70, 76),
        hechos=[
            "Tu tienda de bicis en Barbastro · Calle Graus 54",
            "Taller especializado y montaje de tu bici a medida",
            "Bicis de prueba y alquiler · Orbea, Scott, Amflow",
        ],
        caption="🔧 @pedal_store_ sigue con nosotros en 2027.\n\nPedal Store Barbastro (Calle Graus 54): tienda, taller especializado, montaje de bicis a medida, bicis de prueba y alquiler, con marcas como Orbea, Scott o Amflow. Gracias por seguir al pie del cañón con nuestro proyecto deportivo. 💙🚴",
        nota="Datos de la tienda según la ficha de Pedal Store en la Asociación de Empresarios de Guara y su web; fotos de esa misma ficha.",
    ),
    dict(
        clave="fuentesrossello", nombre="FUENTES & ROSSELLÓ", etiqueta="Clínica dental · Monzón",
        handle="@clinicafuentesyrossellomonzon", contacto="fuentesrossellomonzon.com · 974 401 754", acento=(30, 140, 150),
        hechos=[
            "Cuidamos de tu salud y estética dental",
            "Una clínica hecha para que te sientas como en casa",
            "Última tecnología, sin necesidad de desplazarte",
        ],
        caption="🦷 @clinicafuentesyrossellomonzon sigue con nosotros en 2027.\n\nSalud y estética dental en Monzón (Calle Calvario, 10), con la última tecnología y trato cercano. 📩 monzon@dentalfuentesyrossello.com · 974 401 754. Gracias por apoyar nuestro proyecto deportivo. 💙🚴",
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
            "alumbra Conecta: placas + batería incluida desde 5.900 € + IVA",
            "BaterIA SGI: fotovoltaica sin tejado, para tu piso",
            "Parque solar El Cascabel (Monzón, 3,07 MWp) y Litera Meat (Binéfar, 4,79 MWp)",
        ],
        caption="⚡ @alumbraenergia sigue con nosotros en 2027.\n\nLuz 100 % verde y autoconsumo solar para casas, empresas y parques: de las placas con batería de alumbra Conecta a BaterIA, la fotovoltaica para quien no tiene tejado, y proyectos aquí al lado, como el parque solar El Cascabel (Monzón) y la planta de Litera Meat (Binéfar). Gracias por darnos energía para seguir pedaleando. 💙🚴",
    ),
    dict(
        clave="sumate2028", nombre="SÚMATE EN 2028", etiqueta="Buscamos sponsors para 2028",
        handle="@hinacoclubciclistamonzon", contacto="clubciclistamonzon.com", acento=(255, 211, 122),
        hashtags="#SeguimosJuntos2027 #Sponsors2028 #ClubCiclistaMonzón #Monzón #Cinca #Huesca #Ciclismo #Patrocinio",
        hechos=[
            "65 carreras en 8 provincias, 32 podios (10 victorias) y 4.987 km de competición en 2026",
            "Más de 20.000 reproducciones en Instagram en 2 meses",
            "Tu logo en la equipación, en el cierre de cada crónica y en un reel como este",
        ],
        caption="🚲 ¿Tu marca en el equipo en 2028?\n\nMás de 35 años pedaleando juntos en el corazón del Cinca Medio y seguimos creciendo: 65 carreras en 8 provincias, 32 podios (10 victorias) y 4.987 km de competición en 2026, y más de 20.000 reproducciones en Instagram en los últimos 2 meses.\n\nSi tienes un negocio y quieres unir tu marca al deporte de la zona, escríbenos por mensaje directo o entra en clubciclistamonzon.com. ¡Súmate al proyecto 2028! 💙",
        nota="Cifras de la base de datos del club (Memoria de la temporada 2026, datos del 12/12/2026: carreras, podios y km) y de las estadísticas de Instagram de la base (15/10–11/12/2026: 21.025 reproducciones; audiencia 35–54 años: 62 % a 11/12; redondeadas). Actualizarlas antes de publicar si han cambiado. «+35 años» es lo que dice el propio perfil del club.",
    ),
]


def escribir_captions():
    L = ["# Textos para publicar los reels (Instagram)\n",
         "Todos van con `#SeguimosJuntos2027` y mencionan al sponsor. Revisa cada texto antes de publicar.\n"]
    for i, r in enumerate(REELS, 1):
        L.append(f"\n## {i:02d} · {r['nombre'].title()}  —  `videos/{i:02d}-{r['clave']}.mp4`\n")
        L.append(r["caption"] + "\n\n" + r.get("hashtags", "#SeguimosJuntos2027 #ClubCiclistaMonzón #Monzón #Huesca #Ciclismo #Patrocinadores") + "\n")
        if r.get("nota"):
            L.append(f"\n> ⚠️ {r['nota']}\n")
    (AQUI / "captions.md").write_text("\n".join(L), encoding="utf-8")


