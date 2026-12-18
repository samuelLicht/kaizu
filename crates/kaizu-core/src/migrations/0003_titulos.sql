-- Los títulos que salían del nombre del archivo quedaban en minúscula
-- («redes»). Desde la versión 0.3 empiezan con mayúscula; esto arregla los
-- documentos ya importados. Solo toca títulos que están todos en minúscula.
UPDATE documents
SET title = upper(substr(title, 1, 1)) || substr(title, 2)
WHERE title = lower(title)
  AND substr(title, 1, 1) BETWEEN 'a' AND 'z';
