# 06 · Seguridad y privacidad

- **Todo local.** Ninguna telemetría. La única conexión es la descarga del modelo, a una dirección fija, con tu permiso y hash verificado.
- **Documentos no confiables.** Un PDF o DOCX puede traer texto que intente darle órdenes a la IA. El modelo no tiene herramientas ni acceso a archivos: solo devuelve texto. El texto de los documentos va delimitado y el resultado se muestra como texto, nunca como HTML ejecutable.
- **PDF.js** con scripts del PDF desactivados y sin `eval`.
- **DOCX:** límites de tamaño descomprimido y de número de archivos para evitar bombas zip.
- **Tauri:** CSP estricta, permisos (capabilities) mínimos, sin acceso general al sistema de archivos desde la interfaz.
- **Motor de IA:** escucha solo en 127.0.0.1 en un puerto libre; se apaga con la app.
- **Citas:** una cita que no corresponda a un fragmento entregado se descarta (ver 03).
- **Repositorio:** sin secretos; no hay llaves ni cuentas que guardar.
