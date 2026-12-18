// Contenido de ejemplo de la demo web, escrito para Kaizu.

export interface DemoDoc {
  id: number;
  title: string;
  originalName: string;
  importedAt: string;
  /** "# " título de nivel 1, "## " nivel 2, "- " lista; lo demás, párrafo. */
  lines: string[];
}

export const DOCS: DemoDoc[] = [
  {
    id: 1,
    title: "Redes de computadores: lo esencial",
    originalName: "redes-lo-esencial.docx",
    importedAt: "2026-12-10T14:00:00Z",
    lines: [
      "# 1. Qué es una red",
      "Una red de computadores es un conjunto de equipos que intercambian datos siguiendo reglas comunes. Esas reglas se llaman protocolos y dicen cómo empezar una conversación, en qué formato van los mensajes y qué hacer cuando algo falla.",
      "Según su alcance, una red puede ser local (LAN), como la de una casa o una oficina, o de área amplia (WAN), como la que une ciudades. Internet es una red de redes: miles de redes independientes que aceptan los mismos protocolos.",
      "Cada mensaje viaja partido en paquetes. Un paquete lleva un pedazo de los datos y una cabecera con la dirección de origen, la de destino y la información que necesitan los equipos del camino.",
      "# 2. El modelo por capas",
      "Para no resolver todo de una vez, las redes se organizan en capas. Cada capa ofrece un servicio a la de arriba y usa el de la de abajo, sin necesitar saber cómo funciona por dentro.",
      "El modelo TCP/IP tiene cuatro capas: enlace, red, transporte y aplicación. La capa de enlace mueve tramas entre equipos vecinos; la de red lleva paquetes de un extremo a otro; la de transporte entrega los datos al programa correcto; y la de aplicación define lo que los programas se dicen.",
      "Al enviar, cada capa añade su propia cabecera a los datos que recibe. Este proceso se llama encapsulamiento. Al recibir, cada capa quita la cabecera que le corresponde y pasa el resto hacia arriba.",
      "# 3. Direcciones IP",
      "Una dirección IP identifica a un equipo dentro de una red. En IPv4 tiene 32 bits y se escribe como cuatro números entre 0 y 255, por ejemplo 192.168.1.20. IPv6 usa 128 bits porque las direcciones IPv4 se agotaron.",
      "La máscara de red indica qué parte de la dirección corresponde a la red y qué parte al equipo. Dos equipos con la misma parte de red pueden hablar directamente; si no, el paquete va al enrutador.",
      "Un enrutador decide por dónde seguir a partir de su tabla de enrutamiento. No conoce el camino completo: solo sabe cuál es el siguiente salto más conveniente hacia cada destino.",
      "# 4. TCP y UDP",
      "TCP ofrece una conexión confiable: numera los segmentos, confirma lo que llega y reenvía lo que se pierde. Antes de enviar datos establece la conexión con un saludo de tres pasos: SYN, SYN-ACK y ACK.",
      "UDP envía datagramas sin conexión y sin confirmaciones. Es más simple y rápido, por eso lo prefieren las llamadas de voz, los videojuegos y las transmisiones en vivo, donde llegar tarde es peor que perder un poco.",
      "Los puertos indican a qué programa van los datos dentro de un equipo. Un servidor web suele escuchar en el puerto 443 para HTTPS y el 80 para HTTP.",
      "# 5. Nombres de dominio",
      "Las personas recuerdan nombres y los equipos usan números. El sistema DNS traduce un nombre de dominio, como ejemplo.org, a la dirección IP del servidor que lo atiende.",
      "La consulta baja por una jerarquía: los servidores raíz indican quién atiende el dominio de primer nivel, este indica quién atiende el dominio, y ese servidor da la respuesta final. Las respuestas se guardan un tiempo en caché para no repetir el recorrido.",
    ],
  },
  {
    id: 2,
    title: "La célula y la energía",
    originalName: "celula-y-energia.docx",
    importedAt: "2026-12-12T20:30:00Z",
    lines: [
      "# 1. La célula",
      "La célula es la unidad básica de la vida: el ser vivo más pequeño capaz de alimentarse, crecer y reproducirse. Todos los organismos están hechos de una o de muchas células.",
      "Las células procariotas, como las bacterias, no tienen núcleo y su material genético flota en el citoplasma. Las eucariotas, como las de plantas y animales, guardan su ADN dentro de un núcleo y tienen orgánulos con funciones propias.",
      "La membrana celular separa el interior del exterior y decide qué entra y qué sale. Es una doble capa de lípidos con proteínas que funcionan como puertas y bombas.",
      "# 2. Fotosíntesis",
      "La fotosíntesis convierte la energía de la luz en energía química guardada en azúcar. Ocurre en los cloroplastos de plantas y algas, gracias a un pigmento verde llamado clorofila.",
      "En la fase luminosa, la luz rompe moléculas de agua, se libera oxígeno y se forman ATP y NADPH. En la fase oscura, o ciclo de Calvin, esa energía se usa para fijar el dióxido de carbono del aire y fabricar glucosa.",
      "La ecuación resumida es: seis moléculas de dióxido de carbono y seis de agua, con luz, dan una de glucosa y seis de oxígeno.",
      "# 3. Respiración celular",
      "La respiración celular hace el camino inverso: rompe la glucosa para liberar su energía y guardarla en ATP. En las eucariotas casi todo el proceso ocurre en las mitocondrias.",
      "Tiene tres etapas: la glucólisis, en el citoplasma, parte la glucosa en dos moléculas de piruvato; el ciclo de Krebs termina de oxidarlas; y la cadena de transporte de electrones produce la mayor parte del ATP usando oxígeno.",
      "Sin oxígeno, algunas células recurren a la fermentación, que produce muy poco ATP y deja como resto ácido láctico o alcohol.",
      "# 4. El ATP",
      "El ATP, o adenosín trifosfato, es la moneda de energía de la célula. Al romper el enlace de su último fosfato libera energía que la célula usa para moverse, transportar sustancias y fabricar moléculas.",
      "La célula no guarda grandes reservas de ATP: lo gasta y lo vuelve a fabricar sin parar. Una persona en reposo recicla al día una cantidad de ATP cercana a su propio peso.",
    ],
  },
  {
    id: 3,
    title: "Breve historia de la imprenta",
    originalName: "historia-imprenta.docx",
    importedAt: "2026-12-16T09:15:00Z",
    lines: [
      "# Antes de la imprenta",
      "Durante siglos, los libros se copiaban a mano. Un copista podía tardar meses en terminar un solo ejemplar, y cada copia añadía errores nuevos.",
      "# Los tipos móviles",
      "La idea clave fue fabricar cada letra como una pieza suelta que se podía combinar y volver a usar. En Europa, hacia 1450, la prensa de tipos móviles de metal permitió imprimir cientos de páginas iguales en poco tiempo.",
      "# Consecuencias",
      "Los libros se abarataron, circularon más ideas y más personas aprendieron a leer. La imprenta ayudó a difundir la ciencia, a fijar la ortografía de las lenguas y a que el conocimiento dejara de depender de unos pocos.",
    ],
  },
];

export interface DemoConcept {
  id: number;
  documentId: number;
  chapter: string;
  name: string;
  summary: string;
  /** Índice del bloque donde nace. */
  block: number;
}

export const CONCEPTS: DemoConcept[] = [
  { id: 1, documentId: 1, chapter: "1. Qué es una red", name: "Protocolo", summary: "Conjunto de reglas que siguen los equipos para comunicarse: cómo empezar, en qué formato y qué hacer si algo falla.", block: 1 },
  { id: 2, documentId: 1, chapter: "1. Qué es una red", name: "Paquete", summary: "Pedazo de un mensaje con una cabecera que lleva el origen, el destino y lo que necesita el camino.", block: 3 },
  { id: 3, documentId: 1, chapter: "2. El modelo por capas", name: "Modelo TCP/IP", summary: "Organización de la red en cuatro capas: enlace, red, transporte y aplicación.", block: 6 },
  { id: 4, documentId: 1, chapter: "2. El modelo por capas", name: "Encapsulamiento", summary: "Cada capa añade su cabecera al enviar y la quita al recibir.", block: 7 },
  { id: 5, documentId: 1, chapter: "3. Direcciones IP", name: "Dirección IP", summary: "Número que identifica a un equipo en la red: 32 bits en IPv4 y 128 en IPv6.", block: 9 },
  { id: 6, documentId: 1, chapter: "3. Direcciones IP", name: "Enrutador", summary: "Equipo que elige el siguiente salto de cada paquete según su tabla de enrutamiento.", block: 11 },
  { id: 7, documentId: 1, chapter: "4. TCP y UDP", name: "TCP", summary: "Transporte confiable con conexión: numera, confirma y reenvía; empieza con el saludo de tres pasos.", block: 13 },
  { id: 8, documentId: 1, chapter: "4. TCP y UDP", name: "UDP", summary: "Transporte sin conexión ni confirmaciones, más rápido; útil para voz, juegos y video en vivo.", block: 14 },
  { id: 9, documentId: 1, chapter: "5. Nombres de dominio", name: "DNS", summary: "Sistema que traduce nombres de dominio a direcciones IP consultando una jerarquía de servidores.", block: 17 },
  { id: 10, documentId: 2, chapter: "1. La célula", name: "Célula", summary: "Unidad básica de la vida, capaz de alimentarse, crecer y reproducirse.", block: 1 },
  { id: 11, documentId: 2, chapter: "1. La célula", name: "Célula eucariota", summary: "Célula con núcleo que guarda el ADN y orgánulos con funciones propias.", block: 2 },
  { id: 12, documentId: 2, chapter: "1. La célula", name: "Membrana celular", summary: "Doble capa de lípidos con proteínas que decide qué entra y qué sale de la célula.", block: 3 },
  { id: 13, documentId: 2, chapter: "2. Fotosíntesis", name: "Fotosíntesis", summary: "Proceso que convierte la luz en energía química guardada en glucosa, en los cloroplastos.", block: 5 },
  { id: 14, documentId: 2, chapter: "2. Fotosíntesis", name: "Ciclo de Calvin", summary: "Fase de la fotosíntesis que usa ATP y NADPH para fijar dióxido de carbono y fabricar glucosa.", block: 6 },
  { id: 15, documentId: 2, chapter: "3. Respiración celular", name: "Respiración celular", summary: "Proceso que rompe la glucosa para guardar su energía en ATP, sobre todo en las mitocondrias.", block: 9 },
  { id: 16, documentId: 2, chapter: "3. Respiración celular", name: "Glucólisis", summary: "Primera etapa de la respiración: parte la glucosa en dos piruvatos, en el citoplasma.", block: 10 },
  { id: 17, documentId: 2, chapter: "4. El ATP", name: "ATP", summary: "Molécula que funciona como moneda de energía de la célula al romper su último fosfato.", block: 13 },
];

/** Tarjetas: [concepto, pregunta, respuesta, historia]. La historia dice cómo va su repaso. */
export type History = "new" | "due" | "fresh" | "fading";

export const CARDS: [number, string, string, History][] = [
  [1, "¿Qué es un protocolo de red?", "Un conjunto de reglas comunes para comunicarse: cómo empezar, el formato de los mensajes y qué hacer si algo falla.", "fresh"],
  [2, "¿Qué lleva la cabecera de un paquete?", "La dirección de origen, la de destino y la información que necesitan los equipos del camino.", "fresh"],
  [3, "¿Cuáles son las cuatro capas del modelo TCP/IP?", "Enlace, red, transporte y aplicación.", "due"],
  [3, "¿Qué hace la capa de transporte?", "Entrega los datos al programa correcto dentro del equipo.", "due"],
  [4, "¿Qué es el encapsulamiento?", "Que cada capa añade su cabecera al enviar y la quita al recibir.", "fading"],
  [5, "¿Cuántos bits tiene una dirección IPv4 y una IPv6?", "IPv4 tiene 32 bits e IPv6 tiene 128.", "fresh"],
  [5, "¿Para qué sirve la máscara de red?", "Para saber qué parte de la dirección es la red y qué parte es el equipo.", "fading"],
  [6, "¿Conoce un enrutador el camino completo de un paquete?", "No: solo sabe el siguiente salto más conveniente según su tabla de enrutamiento.", "due"],
  [7, "¿Cuáles son los tres pasos del saludo de TCP?", "SYN, SYN-ACK y ACK.", "fading"],
  [7, "¿Qué hace TCP cuando se pierde un segmento?", "Lo reenvía, porque confirma lo que llega.", "new"],
  [8, "¿Por qué los videojuegos prefieren UDP?", "Porque llegar tarde es peor que perder un poco, y UDP no espera confirmaciones.", "new"],
  [9, "¿Qué traduce el DNS?", "Nombres de dominio a direcciones IP.", "new"],
  [10, "¿Qué es una célula?", "La unidad básica de la vida, capaz de alimentarse, crecer y reproducirse.", "fresh"],
  [11, "¿Qué diferencia a una célula eucariota de una procariota?", "La eucariota guarda su ADN en un núcleo y tiene orgánulos; la procariota no tiene núcleo.", "due"],
  [12, "¿De qué está hecha la membrana celular?", "De una doble capa de lípidos con proteínas que hacen de puertas y bombas.", "fresh"],
  [13, "¿Dónde ocurre la fotosíntesis?", "En los cloroplastos de plantas y algas, gracias a la clorofila.", "fresh"],
  [13, "¿Qué se libera en la fase luminosa?", "Oxígeno, al romperse las moléculas de agua.", "due"],
  [14, "¿Qué fabrica el ciclo de Calvin?", "Glucosa, fijando el dióxido de carbono del aire.", "fading"],
  [15, "¿Dónde ocurre casi toda la respiración celular?", "En las mitocondrias.", "new"],
  [16, "¿Qué produce la glucólisis?", "Dos moléculas de piruvato a partir de una de glucosa.", "new"],
  [17, "¿Por qué se dice que el ATP es la moneda de energía?", "Porque al romper su último fosfato libera energía que la célula usa para casi todo.", "new"],
];

export const PROPOSALS: { documentId: number; chapter: string; name: string; summary: string; block: number }[] = [
  { documentId: 1, chapter: "4. TCP y UDP", name: "Puerto", summary: "Número que indica a qué programa van los datos dentro de un equipo.", block: 15 },
  { documentId: 2, chapter: "3. Respiración celular", name: "Fermentación", summary: "Vía sin oxígeno que produce poco ATP y deja ácido láctico o alcohol.", block: 11 },
];

export const CARD_PROPOSALS: [number, string, string][] = [
  [9, "¿Por qué las respuestas del DNS se guardan en caché?", "Para no repetir todo el recorrido por la jerarquía de servidores en cada consulta."],
  [17, "¿Guarda la célula grandes reservas de ATP?", "No: lo gasta y lo vuelve a fabricar sin parar."],
];

export const SUMMARIES: Record<number, { title: string; summary: string }[]> = {
  1: [
    { title: "Redes y capas", summary: "Una red es un grupo de equipos que se comunican con protocolos y mandan los mensajes en paquetes. Para ordenar el trabajo se usan capas: el modelo TCP/IP tiene cuatro y cada una añade su cabecera al enviar." },
    { title: "Direcciones, transporte y nombres", summary: "La dirección IP identifica a cada equipo y los enrutadores eligen el siguiente salto. TCP entrega de forma confiable y UDP de forma rápida, y el DNS traduce nombres de dominio a direcciones." },
  ],
  2: [
    { title: "La célula", summary: "La célula es la unidad básica de la vida. Las eucariotas tienen núcleo y orgánulos, y la membrana controla lo que entra y sale." },
    { title: "Energía: fotosíntesis, respiración y ATP", summary: "La fotosíntesis guarda la energía de la luz en glucosa y la respiración la libera en las mitocondrias para fabricar ATP, la moneda de energía que la célula gasta y recicla sin parar." },
  ],
};
