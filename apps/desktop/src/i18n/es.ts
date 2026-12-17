export const es = {
  app: {
    name: "Kaizu",
    tagline: "Tus documentos, convertidos en un mapa para estudiar",
  },
  topbar: {
    search: "Buscar o ejecutar…",
    universe: "Universo",
    import: "Importar",
  },
  universe: {
    label: "Universo de conceptos",
    emptyTitle: "Tu universo está vacío",
    emptyBody:
      "Cada documento que importes se ordena en planetas, satélites y estrellas. Las estrellas brillan más cuanto mejor recuerdas su concepto.",
    hidden: "Universo oculto",
  },
  reader: {
    label: "Lectura",
    emptyKicker: "Para empezar",
    emptyTitle: "Importa tu primer PDF o documento de Word",
    emptyBody:
      "Kaizu lo guarda en tu equipo, lo divide en secciones y te deja leerlo aquí, al lado de tu universo. Nada sale de tu computador.",
    importButton: "Importar documento",
    importSoon: "La importación llega en la siguiente fase.",
    formats: "Formatos: PDF y DOCX",
    shortcutsTitle: "Atajos",
  },
  separator: {
    label: "Ajustar el ancho del universo y la lectura",
  },
  palette: {
    label: "Paleta de comandos",
    placeholder: "Escribe un comando…",
    empty: "No hay comandos con ese nombre.",
    toggleUniverse: "Mostrar u ocultar el universo",
    importDocument: "Importar documento",
    resetLayout: "Restablecer el ancho de los paneles",
    soon: "pronto",
  },
  shortcuts: {
    palette: "Abrir la paleta de comandos",
    universe: "Mostrar u ocultar el universo",
  },
  status: {
    offline: "Versión web de muestra, sin IA ni documentos.",
    profile_alto: "Equipo con tarjeta gráfica potente",
    profile_medio: "Equipo intermedio",
    profile_liviano: "Equipo liviano: universo en 2D",
    documents_one: "{{count}} documento",
    documents_other: "{{count}} documentos",
  },
} as const;
