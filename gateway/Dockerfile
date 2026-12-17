# Der Gateway ist ein nginx mit unserer Konfiguration und den Dateien
# der Chat-Oberfläche. Der Build-Kontext ist das Projekt-Wurzelverzeichnis,
# weil der Ordner web-ui/ neben gateway/ liegt.
FROM nginx:1.27-alpine

# Ersetzt die Standard-Konfiguration des Images durch unsere.
COPY gateway/nginx.conf /etc/nginx/conf.d/default.conf

# Die Oberfläche: index.html, app.js, style.css. Kein Build-Schritt nötig.
COPY web-ui/ /usr/share/nginx/html/

EXPOSE 8080
