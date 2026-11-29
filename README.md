# NEXO Library 2.0 (versión para Vercel)

Biblioteca digital: busca libros en Open Library, explora por temáticas
(ciencia ficción, romance, misterio...), guarda favoritos, arma tu biblioteca
personal con estados de lectura y mira el ranking de los títulos que más consultas.

## Estructura
```
index.html            Página principal
styles.css            Estilos (mismo diseño que la versión Streamlit)
app.js                Lógica de la página
api/openlibrary.py    Función de Vercel (Python) que consulta Open Library
```

## Cómo subirlo a Vercel
1. Sube esta carpeta a un repositorio de GitHub (con `index.html` en la raíz).
2. Entra a https://vercel.com e inicia sesión con GitHub.
3. **Add New → Project**, elige tu repositorio.
4. En *Framework Preset* deja **Other**. No cambies nada más y pulsa **Deploy**.

Vercel te da un link tipo `nexo-library.vercel.app`.

## Probarlo en tu computadora
- Rápido: `python -m http.server 8000` y abre http://localhost:8000
  (ahí la página consulta Open Library directo, sin la función de Vercel).
- Igual que en producción: instala la CLI (`npm i -g vercel`) y ejecuta `vercel dev`.

## Datos guardados
Los favoritos, la biblioteca y el ranking se guardan en el navegador
(localStorage). Son privados de cada persona y de cada dispositivo: si abres
la página en otro navegador o en tu celular, empieza vacía.
